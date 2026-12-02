import { Matrix4, PlaneGeometry, ShaderMaterial, type Group } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export type FloorQuality = 'high' | 'balanced' | 'light';

// A single horizontal floor spans the two rooms. A small projected reflection
// captures only changing viewpoints; the underlying PBR floor retains its bake.
const stoneShader = {
    name: 'Pulido de piedra',
    uniforms: { tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null } },
    vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 projected;
        varying vec3 worldPoint;
        void main() {
            projected = textureMatrix * vec4(position, 1.0);
            worldPoint = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
    fragmentShader: `
        uniform sampler2D tDiffuse;
        varying vec4 projected;
        varying vec3 worldPoint;
        void main() {
            vec2 uv = projected.xy / projected.w;
            vec3 eye = normalize(cameraPosition - worldPoint);
            float grazing = 1.0 - clamp(eye.y, 0.0, 1.0);
            vec2 spread = vec2(0.006, 0.012) * (1.3 - 0.55 * grazing);
            vec3 sheen = texture2D(tDiffuse, uv).rgb * 0.24;
            sheen += (texture2D(tDiffuse, uv+spread).rgb + texture2D(tDiffuse, uv-spread).rgb) * 0.19;
            sheen += (texture2D(tDiffuse, uv+vec2(spread.x,-spread.y)).rgb +
                      texture2D(tDiffuse, uv+vec2(-spread.x,spread.y)).rgb) * 0.19;
            vec2 edge = min(uv, 1.0-uv);
            float coverage = smoothstep(0.0, 0.025, min(edge.x,edge.y));
            gl_FragColor = vec4(sheen, coverage * (0.045 + 0.38 * grazing*grazing));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`,
};

export function polishedFloor(root: Group, hdrTargets: boolean) {
    let reflector: Reflector | null = null;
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
        const plane = new Reflector(new PlaneGeometry(16.1, 27.1), {
            shader: stoneShader,
            textureWidth: 320,
            textureHeight: 192,
            multisample: 0,
            clipBias: 0.001,
        });
        plane.name = 'Reflejo del pavimento';
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(0, 0.004, -5.48);
        const mat = plane.material as ShaderMaterial;
        mat.transparent = true;
        mat.depthWrite = false;
        const reflect = plane.onBeforeRender.bind(plane);
        const lastView = new Matrix4(),
            lastProjection = new Matrix4();
        let lastTime = -Infinity;
        plane.onBeforeRender = (...args) => {
            const camera = args[2];
            if (performance.now() - lastTime < 65) return;
            if (lastView.equals(camera.matrixWorld) && lastProjection.equals(camera.projectionMatrix)) return;
            lastView.copy(camera.matrixWorld);
            lastProjection.copy(camera.projectionMatrix);
            lastTime = performance.now();
            reflect(...args);
        };
        reflector = plane;
        root.add(plane);
    };
    return { setQuality, dispose: drop };
}
