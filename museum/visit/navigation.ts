import { CubicBezierCurve3, Euler, PerspectiveCamera, Vector3 } from 'three';
import { floorAt, poses } from '../world';
import { wingRooms, wingApproaches, wingStairRoute } from '../world/wings';

export type Place = keyof typeof poses;
const position = new Vector3();
const look = new Vector3();
const euler = new Euler(0, 0, 0, 'YXZ');
type Pose = { position: readonly number[]; target: readonly number[] };

// Keep the camera east of the planter and pass through the centre of the door.
const keys: { t: number; pose: Pose }[] = [
    { t: 0, pose: poses.entry },
    { t: 0.22, pose: { position: [2.6, 1.65, 1], target: [-0.6, 2.05, -5] } },
    { t: 0.4, pose: { position: [1.3, 1.65, -3.5], target: [0, 2.1, -13] } },
    { t: 0.58, pose: poses.threshold },
    { t: 0.74, pose: { position: [0.1, 1.65, -9.2], target: [0, 2.15, -17] } },
    { t: 1, pose: poses.gallery },
];
const waypoints = keys.map(({ t, pose }) => {
    const view = new PerspectiveCamera();
    view.position.fromArray(pose.position);
    view.lookAt(look.fromArray(pose.target));
    return { t, point: view.position, rotation: view.quaternion };
});

// Fixed reference trajectory used by the archived hardware measurements.
export function sampleBenchmarkRoute(camera: PerspectiveCamera, progress: number) {
    const t = Math.max(0, Math.min(1, progress));
    const i = waypoints.findIndex((key, index) => index > 0 && key.t >= t);
    const a = waypoints[i - 1],
        b = waypoints[i];
    const fraction = (t - a.t) / (b.t - a.t);
    camera.position.lerpVectors(a.point, b.point, fraction);
    camera.quaternion.slerpQuaternions(a.rotation, b.rotation, fraction * fraction * (3 - 2 * fraction));
}
type TimedPose = { eye: Vector3; gaze: Vector3; time: number; stop?: Place };
type StopSpec = {
    id: Place;
    title: string;
    detail: string;
    floor: 0 | 1;
    plan: { x: number; z: number; width: number; depth: number };
};
function stopSpec(
    id: Place,
    title: string,
    detail: string,
    floor: 0 | 1,
    x: number,
    z: number,
    width: number,
    depth: number,
): StopSpec {
    return { id, title, detail, floor, plan: { x, z, width, depth } };
}
const specs = [
    stopSpec('outside', 'Plaza de acceso', 'La fachada del museo', 0, 0, 20.5, 17, 25),
    stopSpec('entry', 'Vestíbulo', 'La luz del patio', 0, 0, 0, 16, 16),
    stopSpec('threshold', 'El umbral', 'Del patio a la pintura', 0, 0, -7.7, 3.6, 1.3),
    stopSpec('gallery', 'La figura humana', 'Primera sala', 0, 0, -13.35, 9.5, 11.3),
    stopSpec('promenade', 'Galería de enlace', 'Las salas de planta baja', 0, 18.65, -11.8, 28, 3),
    stopSpec('stair', 'Escalera', 'El descanso entre plantas', 0, 10, -6.35, 6.6, 7.9),
    stopSpec('upperPromenade', 'Galería superior', 'El recorrido de planta alta', 1, 18.65, -11.8, 28, 3),
    ...wingRooms.map((r) =>
        stopSpec(
            r.id,
            r.title,
            r.title,
            r.floor,
            (r.bounds[0] + r.bounds[1]) / 2,
            (r.bounds[2] + r.bounds[3]) / 2,
            r.bounds[1] - r.bounds[0],
            r.bounds[3] - r.bounds[2],
        ),
    ),
];
const route: TimedPose[] = [];
function key(p: readonly number[], target?: readonly number[], stop?: Place) {
    const eye = new Vector3().fromArray(p);
    const previous = route.at(-1);
    const distance = previous ? eye.distanceTo(previous.eye) : 0;
    if (previous && distance < 0.001) {
        if (stop) previous.stop = stop;
        if (target) previous.gaze.fromArray(target);
        return;
    }
    const time = previous ? previous.time + Math.max(distance / 1.65, 1.3) : 0;
    route.push({ eye, gaze: target ? new Vector3().fromArray(target) : new Vector3(NaN, 0, 0), time, stop });
}
function at(id: Place) {
    key(poses[id].position, poses[id].target, id);
}
at('outside');
key([0, 0.9, 17], [0, 3, 7.4]);
key([0, 1.65, 11], [0, 2, 0]);
key([0, 1.65, 7.65], [-1.3, 2, 0]);
at('entry');
key([2.6, 1.65, 1], [-0.6, 2.05, -5]);
key([1.3, 1.65, -3.5], [0, 2.1, -13]);
at('threshold');
key([0.1, 1.65, -9.2], [0, 2.15, -17]);
at('gallery');
key([3.25, 1.65, -11.8], [8, 1.8, -11.8]);
at('promenade');
for (const floor of [0, 1]) {
    if (floor === 1) {
        key([8.5, 1.65, -11.8]);
        let visitedLanding = false;
        for (const point of wingStairRoute) {
            if (!visitedLanding && Math.abs(point[1] - 3.9) < 0.01 && point[0] > 9.9) {
                at('stair');
                visitedLanding = true;
            }
            key(point);
        }
        at('upperPromenade');
    }
    const rooms = wingRooms.filter((r) => r.floor === floor);
    for (const room of rooms) {
        const approach = wingApproaches[room.id];
        for (const point of approach.slice(0, -1)) key(point);
        at(room.id);
        if (room.id !== rooms.at(-1)?.id || floor === 0) {
            for (const point of approach.slice(0, -1).reverse()) key(point);
        }
    }
}
export const tourDuration = route.at(-1)!.time;
export const stops = route.flatMap((k) =>
    k.stop ? [{ ...specs.find((s) => s.id === k.stop)!, t: k.time / tourDuration }] : [],
);
// Intermediate keys look along the path; composed room views keep their authored target.
for (let i = 0; i < route.length; i++) {
    const k = route[i];
    if (Number.isNaN(k.gaze.x)) {
        const next = route[i + 1].eye;
        k.gaze.copy(next).sub(k.eye).normalize().multiplyScalar(4).add(k.eye);
    }
}
const guideViews = route.map((k) => {
    const c = new PerspectiveCamera();
    c.position.copy(k.eye);
    c.lookAt(k.gaze);
    return c.quaternion;
});
const tangents = route.map((k, i) => {
    if (!i || i === route.length - 1 || k.stop) return new Vector3();
    const prev = route[i - 1],
        next = route[i + 1];
    const incoming = k.eye.clone().sub(prev.eye),
        outgoing = next.eye.clone().sub(k.eye);
    // A tight turn is authored as a corner so the camera stays on its stair flight.
    if (incoming.clone().normalize().dot(outgoing.clone().normalize()) < 0.65) return new Vector3();
    return next.eye
        .clone()
        .sub(prev.eye)
        .divideScalar(next.time - prev.time);
});
const track = route.slice(1).map((b, i) => {
    const a = route[i],
        span = (b.time - a.time) / 3;
    return new CubicBezierCurve3(
        a.eye,
        a.eye.clone().addScaledVector(tangents[i], span),
        b.eye.clone().addScaledVector(tangents[i + 1], -span),
        b.eye,
    );
});
export function sampleRoute(camera: PerspectiveCamera, progress: number) {
    const time = Math.min(1, Math.max(0, progress)) * tourDuration;
    const end = route.findIndex((k, i) => i > 0 && k.time >= time);
    const a = route[end - 1],
        b = route[end],
        f = (time - a.time) / (b.time - a.time);
    track[end - 1].getPoint(f, camera.position);
    camera.quaternion.slerpQuaternions(guideViews[end - 1], guideViews[end], f * f * (3 - 2 * f));
}

export function placeCamera(camera: PerspectiveCamera, pose: Pose) {
    camera.position.fromArray(pose.position);
    camera.lookAt(look.fromArray(pose.target));
}
export function turn(camera: PerspectiveCamera, dx: number, dy: number) {
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    euler.y -= dx;
    euler.x = Math.max(-1.27, Math.min(1.27, euler.x - dy));
    camera.quaternion.setFromEuler(euler);
}
export function walk(camera: PerspectiveCamera, side: number, forward: number, distance: number) {
    if (!side && !forward) return;
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    position.set(side, 0, -forward);
    if (position.lengthSq() > 1) position.normalize();
    position.applyAxisAngle(up, euler.y).multiplyScalar(distance);
    const p = camera.position;
    const floorX = floorAt(p.x + position.x, p.z, p.y - 1.65);
    if (floorX !== null) {
        p.x += position.x;
        p.y = floorX + 1.65;
    }
    const floorZ = floorAt(p.x, p.z + position.z, p.y - 1.65);
    if (floorZ !== null) {
        p.z += position.z;
        p.y = floorZ + 1.65;
    }
}
const up = new Vector3(0, 1, 0);
