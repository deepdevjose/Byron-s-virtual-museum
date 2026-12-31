import {
    BufferGeometry, CustomBlending, Float32BufferAttribute, OneFactor, OneMinusSrcAlphaFactor,
    Points, ShaderMaterial, SrcAlphaFactor, ZeroFactor,
} from 'three';
import { seeded } from './exteriorMaterials';
import { jacarandaSites } from './gardenPlan';
import { archiveInnerRadius, archiveRoom, courtZ, polar, rooms } from './groundPlan';
import type { FloorQuality } from './polishedFloor';
import { metresPerPlanUnit as unit } from './scale';

// All positions stay in world metres, including when the visitor switches to the drone.
export function airParticles() {
    const random = seeded(1789);
    const positions: number[] = [], seeds: number[] = [];
    const add = (x: number, y: number, z: number, petal = 0) => {
        positions.push(x * unit, y, z * unit);
        seeds.push(random(), random(), petal);
    };
    // Interleave the emitters so that reducing the draw range preserves every zone.
    for (let i = 0; i < 260; i++) {
        const angle = random() * Math.PI * 2, r = 8.9 * Math.sqrt(random());
        add(r * Math.cos(angle), .45 + random() * 8.9, courtZ + r * Math.sin(angle));
        add((random() - .5) * 10, .42 + random() * 6.1, 4.4 + 3.6 * random());
        const arc = archiveRoom.start + random() * (archiveRoom.end - archiveRoom.start);
        const inner = archiveInnerRadius(arc);
        add(...polar(inner + (archiveRoom.outer - inner) * random(), arc, archiveRoom.floor + .5 + 3.2 * random()));
        const hall = rooms[i % rooms.length];
        add(...polar(13 + random() * 1.7, hall.start + (hall.end - hall.start) * random(), .55 + random() * 4.2));
        const [x, z, height, spread] = jacarandaSites[i % jacarandaSites.length];
        add(x + spread * Math.cos(angle) * .74, height * 1.38, z + spread * Math.sin(angle) * .74, 1);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new Float32BufferAttribute(seeds, 3));
    const uniforms = { clock: { value: 0 }, night: { value: 0 }, pixels: { value: 1 } };
    const material = new ShaderMaterial({
        transparent: true, depthWrite: false, uniforms,
        // Preserve the opaque art mask even when a speck crosses a canvas.
        blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
        vertexShader: `
            attribute vec3 seed;
            uniform float clock, night, pixels;
            varying vec4 tint;
            varying vec3 spin;
            void main() {
                float a = 6.283185 * seed.x + clock * (.29 + .21 * seed.y);
                float petal = seed.z;
                vec3 p = position;
                float opacity;
                if (petal > .5) {
                    float fall = fract(seed.x + clock * (.042 + seed.y * .038));
                    p.y = mix(p.y, -.57, fall);
                    p.xz += vec2(.44 * cos(a*2.2) + fall*1.55, .65 * sin(a*1.4));
                    opacity = .78 * smoothstep(.0,.12,fall) * (1. - smoothstep(.91,1.,fall));
                    tint.rgb = mix(vec3(.33,.12,.59),vec3(.71,.48,.95),seed.y) * (1. - .78*night);
                } else {
                    p += vec3(.25*sin(a), .22*cos(a*.63), .19*sin(a*.83));
                    opacity = (.11 + .22 * pow(.5 + .5*cos(a*1.4), 4.)) * (1. - .54*night);
                    tint.rgb = mix(vec3(1.45,1.15,.73),vec3(.68,.76,1.),night);
                }
                vec4 v = modelViewMatrix * vec4(p, 1.);
                float d = length(v.xyz);
                tint.a = opacity * smoothstep(.36,1.3,d) * (1. - smoothstep(.45,1.,d/mix(11.,34.,petal)));
                spin = vec3(cos(a*2.5),sin(a*2.5),petal);
                gl_PointSize = clamp(pixels * mix(.009,.073,petal) * (.67+.55*seed.y) / max(.5,-v.z), 1.3, 23.);
                gl_Position = projectionMatrix * v;
            }`,
        fragmentShader: `
            varying vec4 tint;
            varying vec3 spin;
            void main() {
                vec2 q = gl_PointCoord * 2. - 1.;
                float cover = exp(-3.5*dot(q,q));
                if (spin.z > .5) {
                    q = mat2(spin.x,-spin.y,spin.y,spin.x) * q;
                    q.x = (q.x + .18*q.y*q.y) / (.22 + .4*abs(spin.x));
                    cover = 1. - smoothstep(.48,1.,dot(q,q));
                }
                gl_FragColor = vec4(tint.rgb, tint.a * cover);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const particles = new Points(geometry, material);
    particles.name = 'Motas de luz y pétalos de jacaranda';
    particles.scale.set(1 / unit, 1, 1 / unit);
    particles.onBeforeRender = (renderer, _, camera) => {
        const height = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
        uniforms.pixels.value = height * camera.projectionMatrix.elements[5] * .5;
    };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    return {
        particles,
        setQuality(quality: FloorQuality) {
            geometry.setDrawRange(0, quality === 'high' ? positions.length / 3 : quality === 'balanced' ? 820 : 320);
        },
        update(elapsed: number, night: number) {
            particles.visible = !reduced.matches;
            if (particles.visible) uniforms.clock.value += Math.min(.1, elapsed);
            uniforms.night.value = night;
        },
    };
}
