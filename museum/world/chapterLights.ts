import { Color, MathUtils, Mesh, type Material, type Object3D } from 'three';
import { courtZ, rooms, type HallId, type Place } from './groundPlan';
import { metresPerPlanUnit } from './scale';

const scores = {
    music:    { colors: ['#ffb959', '#cc81bd'], speed: 0.64, level: 0.83, radius: 2.2, orbit: 0.26 },
    material: { colors: ['#ffdf63', '#f69a49'], speed: 0.39, level: 0.86, radius: 2, orbit: 1.24 },
    gallery:  { colors: ['#e58fa9', '#ffcab1'], speed: 0.22, level: 0.74, radius: 2.5, orbit: 0.37 },
    light:    { colors: ['#8caedb', '#e9f3ff'], speed: 0.15, level: 0.39, radius: 2.9, orbit: 0.16 },
};

const adjacent = 0.105;
const distant = 0.018;

// A plain dimmer also reaches baked light, reflections and unlit prints.
function dimmer(material: Material, level: { value: number }) {
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + '-room-dimmer';
    material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        shader.uniforms.roomLevel = level;
        shader.fragmentShader = 'uniform float roomLevel;\n' + shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            'outgoingLight *= roomLevel;\n#include <opaque_fragment>',
        );
    };
}

// Keep the light on the canvas independent of the surrounding colour wash.
export function createChapterLights() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const court = { value: 1 };
    const courtMaterials = new WeakSet<Material>();
    function bindCourt(material: Material) {
        if (courtMaterials.has(material)) return;
        courtMaterials.add(material);
        dimmer(material, court);
    }
    function bindCourtObject(group: Object3D) {
        group.traverseVisible((object) => {
            if (!(object instanceof Mesh)) return;
            if (Array.isArray(object.material)) object.material.forEach(bindCourt);
            else bindCourt(object.material);
        });
    }
    const circuits = rooms.map(({ id }) => {
        const score = scores[id];
        return { id, score, films: new Set<{ value: number }>(), level: { value: 1 }, reading: { value: 1 }, fixture: { value: 1 }, show: { value: 0 }, phase: { value: 0 },
            pulse: { value: 0 }, a: { value: new Color(score.colors[0]) }, b: { value: new Color(score.colors[1]) } };
    });
    function registerFilm(id: HallId, blend: { value: number }) {
        circuits.find(c => c.id === id)!.films.add(blend);
    }
    function bind(id: HallId, material: Material, kind: 'surface' | 'lamp' | 'picture' = 'surface') {
        const circuit = circuits.find(c => c.id === id)!;
        if (kind === 'picture') return dimmer(material, circuit.reading);
        const compile = material.onBeforeCompile.bind(material);
        const key = material.customProgramCacheKey();
        material.customProgramCacheKey = () => key + '-chapter-wash';
        material.onBeforeCompile = (shader, renderer) => {
            compile(shader, renderer);
            Object.assign(shader.uniforms, {
                chapterLevel: kind === 'lamp' ? circuit.fixture : circuit.level, chapterShow: circuit.show, chapterPhase: circuit.phase,
                chapterPulse: circuit.pulse, tintA: circuit.a, tintB: circuit.b, sweepRadius: { value: circuit.score.radius }, orbit: { value: circuit.score.orbit },
            });
            shader.vertexShader = 'varying vec3 chapterPos;\n' + shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\n chapterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
            shader.fragmentShader = 'varying vec3 chapterPos; uniform float chapterLevel, chapterShow, chapterPhase, chapterPulse, sweepRadius, orbit; uniform vec3 tintA, tintB;\n' +
                shader.fragmentShader.replace('#include <opaque_fragment>', `
                    outgoingLight *= chapterLevel;
                    if (chapterShow > 0.001) {
                        vec2 plan = chapterPos.xz - vec2(0., ${(courtZ * metresPerPlanUnit).toFixed(1)});
                        float along = atan(plan.x, plan.y) * 5.0 + orbit * cos(chapterPhase);
                        float turn = orbit * sin(chapterPhase + 0.3 * length(plan));
                        float wave = sin(along + chapterPhase);
                        float heightDelta = (chapterPos.y - (wave * 1.42 + 2.7 + turn)) / sweepRadius;
                        float ribbon = exp(-heightDelta * heightDelta * 1.8);
                        float lobe = 0.5 + 0.5 * cos(4.0 * along - chapterPhase * 1.4 + 0.3 * chapterPos.y);
                        vec3 hue = mix(tintA, tintB, 0.5 + 0.5 * wave);
                        float returnGain = mix(0.25, 1.0, smoothstep(0.0, 1.2, chapterPos.y)) *
                            (1.0 - 0.76 * smoothstep(4.4, 6.9, chapterPos.y));
                        outgoingLight += diffuseColor.rgb * hue * ribbon * (0.08 + lobe * lobe) * returnGain *
                            chapterShow * (0.48 + 0.42 * chapterPulse);
                    }
                    #include <opaque_fragment>`);
        };
    }
    function endBay(i: number) {
        return i === 0 || i === circuits.length - 1;
    }
    function update(room: Place, dt: number, pulse: number) {
        const active = circuits.findIndex(c => c.id === room);
        const step = Math.min(dt, 0.25);
        // Entry and the statues share the open court. Only the two ends of
        // the promenade connect to it. Outside, preserve the original view in.
        const inCourt = room === 'entry' || room === 'sculpture';
        const outside = room === 'outside';
        const courtTarget = outside || inCourt ? 1 : endBay(active) ? adjacent : distant;
        court.value = MathUtils.damp(court.value, courtTarget, 4, step);
        for (const [i, c] of circuits.entries()) {
            const nearby = inCourt ? endBay(i) : active >= 0 && Math.abs(i - active) === 1;
            const level = outside ? 1 : i === active ? c.score.level : nearby ? adjacent : distant;
            // Follow actual decoded frames, so buffering or denied playback
            // never darkens the room. The track head keeps its colour and output.
            let film = 0;
            if (i === active) for (const blend of c.films) film = Math.max(film, blend.value);
            c.level.value = MathUtils.damp(c.level.value, level * (1 - .22 * film), 4, step);
            // A separate reading light preserves detail even in the blue candle room.
            c.reading.value = MathUtils.damp(c.reading.value, i === active ? MathUtils.lerp(level, 1, 0.68) : level, 4, step);
            const fixture = outside || i === active || nearby ? level : 0;
            c.fixture.value = MathUtils.damp(c.fixture.value, fixture, 4, step);
            c.show.value = MathUtils.damp(c.show.value, i === active ? 1 - .85 * film : 0, 3, step);
            c.pulse.value = reduced.matches ? 0 : MathUtils.damp(c.pulse.value, i === active ? pulse : 0, 10, step);
            if (!reduced.matches && c.show.value > 0.001) c.phase.value += step * c.score.speed * (0.7 + c.pulse.value);
        }
    }
    return {
        bind, bindCourt, bindCourtObject, registerFilm, update,
        circuit(id: HallId) { return circuits.find(c => c.id === id)!; },
        get courtLevel() { return court.value; },
    };
}
