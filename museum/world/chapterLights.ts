import { Color, MathUtils, type Material } from 'three';
import { courtZ, rooms, type HallId, type Place } from './groundPlan';
import { metresPerPlanUnit } from './scale';

const scores = {
    music:    { colors: ['#ffb959', '#cc81bd'], speed: 0.64, level: 0.83, radius: 2.2, orbit: 0.26 },
    material: { colors: ['#ffdf63', '#f69a49'], speed: 0.39, level: 0.86, radius: 2, orbit: 1.24 },
    gallery:  { colors: ['#e58fa9', '#ffcab1'], speed: 0.22, level: 0.74, radius: 2.5, orbit: 0.37 },
    light:    { colors: ['#8caedb', '#e9f3ff'], speed: 0.15, level: 0.39, radius: 2.9, orbit: 0.16 },
};

// Shared uniforms keep the tracks, plaster and reflected light in each chapter
// on one dimmer. The baked gallery shaders still provide the individual reading lights.
export function createChapterLights() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const circuits = rooms.map(({ id }) => {
        const score = scores[id];
        return { id, score, level: { value: 1 }, fixture: { value: 1 }, show: { value: 0 }, phase: { value: 0 },
            pulse: { value: 0 }, a: { value: new Color(score.colors[0]) }, b: { value: new Color(score.colors[1]) } };
    });
    function bind(id: HallId, material: Material, kind: 'surface' | 'lamp' | 'picture' = 'surface') {
        const circuit = circuits.find(c => c.id === id)!;
        const compile = material.onBeforeCompile.bind(material);
        const key = material.customProgramCacheKey();
        material.customProgramCacheKey = () => key + (kind === 'picture' ? '-chapter-dimmer' : '-chapter-wash');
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
                    ${kind !== 'picture' ? `
                    float bearing = atan(chapterPos.x, chapterPos.z - (${(courtZ * metresPerPlanUnit).toFixed(1)}));
                    float along = bearing * 30.0 + orbit * cos(chapterPhase);
                    float across = length(vec2(chapterPos.x, chapterPos.z - (${(courtZ * metresPerPlanUnit).toFixed(1)})));
                    float turn = orbit * sin(chapterPhase + 0.3 * across);
                    float sweep = sin(along * 0.28 + chapterPhase) * 1.28 + 2.5 + turn;
                    float heightDelta = (chapterPos.y - sweep) / sweepRadius;
                    float ribbon = exp(-heightDelta * heightDelta * 1.8);
                    float lobe = 0.5 + 0.5 * cos(along * 0.67 - chapterPhase * 1.4 + 0.3 * chapterPos.y);
                    vec3 hue = mix(tintA, tintB, 0.5 + 0.5 * sin(along * 0.23 + chapterPhase));
                    outgoingLight += diffuseColor.rgb * hue * ribbon * (0.12 + lobe * lobe) * chapterShow * (0.7 + 0.65 * chapterPulse);
                    ` : ''}
                    #include <opaque_fragment>`);
        };
    }
    function update(room: Place, dt: number, pulse: number) {
        const active = circuits.findIndex(c => c.id === room);
        const step = Math.min(dt, 0.25);
        for (const [i, c] of circuits.entries()) {
            const distance = Math.abs(i - active);
            const level = active < 0 ? 1 : distance === 0 ? c.score.level : distance === 1 ? 0.105 : 0.018;
            c.level.value = MathUtils.damp(c.level.value, level, 4, step);
            c.fixture.value = MathUtils.damp(c.fixture.value, active >= 0 && distance > 1 ? 0 : level, 4, step);
            c.show.value = MathUtils.damp(c.show.value, i === active ? 1 : 0, 3, step);
            c.pulse.value = reduced.matches ? 0 : MathUtils.damp(c.pulse.value, i === active ? pulse : 0, 10, step);
            if (!reduced.matches && c.show.value > 0.001) c.phase.value += step * c.score.speed * (0.7 + c.pulse.value);
        }
    }
    return { bind, update };
}
