import { CircleGeometry, Matrix4, MeshBasicMaterial, ShaderMaterial, type Group } from 'three';
import { canvasMap } from './exteriorMaterials';
import { courtZ, courtRadius } from './groundPlan';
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

// A restrained sheen under the skylight. Blend out before the edge so the
// projected reflection never draws a dark circle around the polished stone.
const stoneShader = {
    name: 'Pulido de piedra',
    uniforms: { tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null } },
    vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 projected;
        varying vec3 worldPoint;
        varying vec2 floorUv;
        void main() {
            floorUv = uv;
            projected = textureMatrix * vec4(position, 1.0);
            worldPoint = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        varying vec4 projected;
        varying vec3 worldPoint;
        varying vec2 floorUv;
        void main() {
            vec2 uv = projected.xy / projected.w;
            vec3 eye = normalize(cameraPosition - worldPoint);
            float grazing = 1.0 - clamp(eye.y, 0.0, 1.0);
            vec2 spread = vec2(0.009, 0.016) * (1.3 - 0.55 * grazing);
            vec3 sheen = texture2D(tDiffuse, uv).rgb * 0.24;
            sheen += (texture2D(tDiffuse, uv+spread).rgb + texture2D(tDiffuse, uv-spread).rgb) * 0.19;
            sheen += (texture2D(tDiffuse, uv+vec2(spread.x,-spread.y)).rgb +
                      texture2D(tDiffuse, uv+vec2(-spread.x,spread.y)).rgb) * 0.19;
            vec2 edge = min(uv, 1.0-uv);
            float coverage = smoothstep(0.0, 0.025, min(edge.x,edge.y));
            coverage *= 1.0 - smoothstep(.34, .50, length(floorUv - .5));
            sheen /= 1.0 + max(0.0, max(sheen.r, max(sheen.g, sheen.b)) - 1.0) * 0.35;
            gl_FragColor = vec4(sheen, coverage * (0.026 + 0.095 * grazing*grazing));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`,
};

export function polishedFloor(root: Group, hdrTargets: boolean) {
    let reflector: Reflector | null = null;
    let dirty = true;
    const drop = () => {
        if (!reflector) return;
        root.remove(reflector);
        reflector.dispose();
        reflector.geometry.dispose();
        reflector = null;
    };
    const setQuality = (quality: FloorQuality) => {
        if (quality !== 'high' || !hdrTargets) {
            drop();
            return;
        }
        if (reflector) return;
        const plane = new Reflector(new CircleGeometry(courtRadius - 0.28, 80), {
            shader: stoneShader,
            textureWidth: 320,
            textureHeight: 192,
            multisample: 0,
            clipBias: 0.001,
        });
        plane.name = 'Reflejo del pavimento';
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(0, 0.004, courtZ);
        const mat = plane.material as ShaderMaterial;
        mat.transparent = true;
        mat.depthWrite = false;
        const reflect = plane.onBeforeRender.bind(plane);
        const lastView = new Matrix4(),
            lastProjection = new Matrix4();
        let lastTime = -Infinity;
        plane.onBeforeRender = (...args) => {
            if (args[0].getRenderTarget()) return;
            const camera = args[2];
            if (performance.now() - lastTime < 65) return;
            if (!dirty && lastView.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix)) return;
            dirty = false;
            lastView.copy(camera.matrixWorld);
            lastProjection.copy(camera.projectionMatrix);
            lastTime = performance.now();
            reflect(...args);
        };
        reflector = plane;
        root.add(plane);
    };
    return {
        setQuality,
        setVisible(visible: boolean) {
            if (!reflector || reflector.visible === visible) return;
            reflector.visible = visible;
            dirty = true;
        },
        invalidate: () => {
            dirty = true;
        },
        dispose: drop,
    };
}
