import { MeshBasicMaterial, Shape, ShapeGeometry } from 'three';
import { canvasMap } from './exteriorMaterials';
import { courtZ, courtRadius, entranceBays, foyerBackZ, portalWidth } from './groundPlan';
import { Reflector } from 'three/addons/objects/Reflector.js';

export type FloorQuality = 'high' | 'balanced' | 'light';

// Share the same soft contact falloff across the architecture and the movable props.
export function contactShade() {
    const map = canvasMap(128, 128, (ctx) => {
        const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
        gradient.addColorStop(0, 'rgba(40,26,12,.55)');
        gradient.addColorStop(0.62, 'rgba(40,26,12,.34)');
        gradient.addColorStop(1, 'rgba(40,26,12,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 128);
    });
    return new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
}

// A single optical plane connects the court, passage and portico. The
// vestibule marble is a little more polished than the courtyard stone.
const halfDoorway = portalWidth / 2, halfFoyer = entranceBays.at(-1)!;
const landingZ = 11;
const stoneShader = {
    name: 'Pulido de piedra',
    uniforms: { strength: { value: 0 }, tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null } },
    vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 projected;
        varying vec3 worldPoint;
        varying vec2 plan;
        void main() {
            plan = vec2(position.x, -position.y);
            projected = textureMatrix * vec4(position, 1.0);
            worldPoint = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float strength;
        varying vec4 projected;
        varying vec3 worldPoint;
        varying vec2 plan;
        void main() {
            if (strength <= 0. || projected.w <= 0.) discard;
            vec2 uv = projected.xy / projected.w;
            vec3 eye = normalize(cameraPosition - worldPoint);
            float grazing = 1.0 - clamp(eye.y, 0.0, 1.0);
            float polished = smoothstep(-2., 4., plan.y);
            vec2 spread = vec2(.008, .014) * (1.3 - .55 * grazing) * (1. - .4 * polished);
            vec3 sheen = texture2D(tDiffuse, uv).rgb * 0.24;
            sheen += (texture2D(tDiffuse, uv+spread).rgb + texture2D(tDiffuse, uv-spread).rgb) * 0.19;
            sheen += (texture2D(tDiffuse, uv+vec2(spread.x,-spread.y)).rgb +
                      texture2D(tDiffuse, uv+vec2(-spread.x,spread.y)).rgb) * 0.19;
            vec2 edge = min(uv, 1.0-uv);
            float coverage = smoothstep(0.0, 0.025, min(edge.x,edge.y));
            float court = ${courtRadius.toFixed(2)} - length(plan - vec2(0., ${courtZ.toFixed(2)}));
            float passage = min(${halfDoorway.toFixed(2)} - abs(plan.x), plan.y + 4.);
            float foyer = min(${halfFoyer.toFixed(2)} - abs(plan.x), plan.y - ${foyerBackZ.toFixed(2)});
            float border = min(max(court, max(passage, foyer)), ${landingZ.toFixed(2)} - plan.y);
            coverage *= smoothstep(.0, .65, border);
            sheen /= 1.0 + max(0.0, max(sheen.r, max(sheen.g, sheen.b)) - 1.0) * 0.35;
            float fresnel = .035 + .14 * pow(grazing, 2.5);
            gl_FragColor = vec4(sheen, strength * coverage * fresnel * (1. + .26 * polished));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`,
};

export function polishedFloor() {
    const outline = new Shape();
    const opening = Math.asin(halfDoorway / courtRadius);
    for (let i = 0; i <= 96; i++) {
        const angle = opening + (Math.PI * 2 - 2 * opening) * i / 96;
        const x = Math.sin(angle) * courtRadius, z = courtZ + Math.cos(angle) * courtRadius;
        if (i === 0) outline.moveTo(x, -z);
        else outline.lineTo(x, -z);
    }
    outline.lineTo(-halfDoorway, -foyerBackZ);
    outline.lineTo(-halfFoyer, -foyerBackZ);
    outline.lineTo(-halfFoyer, -landingZ);
    outline.lineTo(halfFoyer, -landingZ);
    outline.lineTo(halfFoyer, -foyerBackZ);
    outline.lineTo(halfDoorway, -foyerBackZ);
    outline.closePath();
    const plane = new Reflector(new ShapeGeometry(outline), {
        shader: stoneShader,
        multisample: 0,
        clipBias: .001,
    });
    plane.name = 'Reflejo continuo del atrio y el vestíbulo';
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = .005;
    return plane;
}
