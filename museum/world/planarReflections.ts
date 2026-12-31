import { MathUtils, Matrix4, Vector3, type ShaderMaterial } from 'three';
import type { Reflector } from 'three/addons/objects/Reflector.js';
import type { FloorQuality } from './polishedFloor';

// Width and minimum interval in milliseconds. The three surfaces share a
// single scene capture budget, including during the opening shot and flight.
const limits = {
    floor: { high: [512, 65], balanced: [320, 125], range: 55 },
    glass: { high: [480, 90], balanced: [288, 165], range: 84 },
    water: { high: [640, 50], balanced: [384, 100], range: 62 },
};
type Surface = keyof typeof limits;

export function planarReflections(hdrTargets: boolean) {
    const mirrors: Reflector[] = [];
    const configure: ((quality: FloorQuality) => void)[] = [];
    let captured = false, revision = 0, timeRevision = 0;
    let waiting: Reflector | undefined, priority: Reflector | undefined;
    let floor: Reflector | undefined;
    let enabled = false;

    function register(kind: Surface, mirror: Reflector) {
        const material = mirror.material as ShaderMaterial;
        const strength = material.uniforms.strength;
        const target = mirror.getRenderTarget();
        const capture = mirror.onBeforeRender.bind(mirror);
        const view = new Matrix4(), projection = new Matrix4();
        const eye = new Vector3(), plane = new Vector3();
        const profile = limits[kind];
        let last = -Infinity, interval = 0, version = -1, capturedTime = -1;
        material.transparent = true;
        material.depthWrite = false;
        material.addEventListener('dispose', () => target.dispose());
        mirror.visible = false;
        if (kind === 'floor') floor = mirror;
        mirrors.push(mirror);
        configure.push((quality) => {
            mirror.visible = enabled;
            strength.value = 0;
            last = -Infinity;
            if (quality === 'light' || !enabled) {
                target.setSize(1, 1);
                return;
            }
            const [width, delay] = profile[quality];
            target.setSize(width, Math.round(width * 9 / 16));
            interval = delay;
        });
        mirror.onBeforeRender = (...args) => {
            const [renderer, , camera] = args;
            // The main camera may be drawing to the HDR colour/depth buffer.
            // Only a virtual mirror camera must be excluded here.
            if (mirrors.some((other) => other.camera === camera)) return;
            if (capturedTime !== timeRevision) last = -Infinity;
            eye.setFromMatrixPosition(camera.matrixWorld);
            plane.setFromMatrixPosition(mirror.matrixWorld);
            const facing = kind === 'glass' ? eye.z > plane.z : eye.y > plane.y;
            const distance = eye.distanceTo(plane);
            if (!facing || distance >= profile.range) {
                strength.value = 0;
                last = -Infinity;
                return;
            }
            const now = performance.now();
            const still = version === revision && view.equals(camera.matrixWorld) && projection.equals(camera.projectionMatrix);
            const due = now - last >= (still ? 650 : interval);
            if (due && (captured || (priority && priority !== mirror))) {
                // A slow frame should not let the first surface in draw order
                // monopolise all subsequent captures.
                waiting ??= mirror;
            } else if (due) {
                captured = true;
                // A reflection must not sample another stale mirror or render a
                // second virtual camera. Leave the underlying glass/water visible.
                const visible = mirrors.filter((other) => other !== mirror && other.visible);
                for (const other of visible) other.visible = false;
                try {
                    capture(...args);
                } finally {
                    for (const other of visible) other.visible = true;
                }
                view.copy(camera.matrixWorld);
                projection.copy(camera.projectionMatrix);
                last = now;
                version = revision;
                capturedTime = timeRevision;
            }
            strength.value = last === -Infinity ? 0 : 1 - MathUtils.smoothstep(distance, profile.range * .72, profile.range);
        };
        return mirror;
    }

    return {
        register,
        beginFrame(showFloor: boolean) {
            captured = false;
            priority = waiting;
            waiting = undefined;
            if (floor) floor.visible = enabled && showFloor;
        },
        setQuality(quality: FloorQuality) {
            enabled = hdrTargets && quality !== 'light';
            for (const resize of configure) resize(quality);
            captured = false;
            waiting = priority = undefined;
        },
        invalidate() {
            revision++;
        },
        changeTime() {
            // Settings can render a paused preview without calling updateView.
            timeRevision++;
            captured = false;
            waiting = priority = undefined;
        },
    };
}

export type PlanarReflections = ReturnType<typeof planarReflections>;
