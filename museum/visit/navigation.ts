import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { canWalk, poses } from '../world';

export type Place = keyof typeof poses;
export const stops: { id: Place; title: string; detail: string; t: number }[] = [
    { id: 'entry', title: 'Vestíbulo', detail: 'La luz del patio', t: 0 },
    { id: 'threshold', title: 'El umbral', detail: 'Del patio a la pintura', t: 0.58 },
    { id: 'gallery', title: 'La figura humana', detail: 'Primera sala', t: 1 },
];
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

export function sampleRoute(camera: PerspectiveCamera, progress: number) {
    const t = Math.max(0, Math.min(1, progress));
    const i = waypoints.findIndex((key, index) => index > 0 && key.t >= t);
    const a = waypoints[i - 1],
        b = waypoints[i];
    const fraction = (t - a.t) / (b.t - a.t);
    camera.position.lerpVectors(a.point, b.point, fraction);
    camera.quaternion.slerpQuaternions(a.rotation, b.rotation, fraction * fraction * (3 - 2 * fraction));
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
    if (canWalk(p.x + position.x, p.z)) p.x += position.x;
    if (canWalk(p.x, p.z + position.z)) p.z += position.z;
}
const up = new Vector3(0, 1, 0);
