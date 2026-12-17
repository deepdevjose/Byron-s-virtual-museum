import { worldPoint } from '../world/scale';
import { CubicBezierCurve3, Euler, PerspectiveCamera, Vector3 } from 'three';
import { floorAt, poses } from '../world';
import { courtZ, easelApproach, innerRadius, oliveCourtView, rooms, polar, type Place } from '../world/groundPlan';
export type { Place } from '../world/groundPlan';

const position = new Vector3();
const look = new Vector3();
const euler = new Euler(0, 0, 0, 'YXZ');
type Pose = { position: readonly number[]; target: readonly number[] };

type TimedPose = { eye: Vector3; gaze: Vector3; time: number; stop?: Place };
const specs: { id: Place; title: string; detail: string }[] = [
    { id: 'outside', title: 'Plaza de acceso', detail: 'La fachada del museo' },
    { id: 'entry', title: 'Vestíbulo', detail: 'Byron Gálvez, el artista' },
    ...rooms.map((r) => ({ id: r.id, title: r.title, detail: r.title })),
];
const route: TimedPose[] = [];
function key(p: readonly number[], target?: readonly number[], stop?: Place) {
    const eye = new Vector3().fromArray(worldPoint(p));
    const previous = route.at(-1);
    const distance = previous ? eye.distanceTo(previous.eye) : 0;
    if (previous && distance < 0.001) {
        if (stop) previous.stop = stop;
        if (target) previous.gaze.fromArray(worldPoint(target));
        return;
    }
    const time = previous ? previous.time + Math.max(distance / 1.65, 1.3) : 0;
    route.push({
        eye,
        gaze: target ? new Vector3().fromArray(worldPoint(target)) : new Vector3(NaN, 0, 0),
        time,
        stop,
    });
}
function at(id: Place) {
    key(poses[id].position, poses[id].target, id);
}
at('outside');
key([0, 0.9, 17], [0, 3, 7.4]);
key([0, 1.65, 11], [0, 2, 0]);
key(poses.entry.position, poses.entry.target);
key([0.58, 1.65, 2.35], [0, 2, courtZ]);
key(easelApproach.position, easelApproach.target, 'entry');
key(oliveCourtView.position, oliveCourtView.target);
let previousAngle = 0;
for (const room of rooms) {
    for (let i = 1; i <= 4; i++) {
        const angle = previousAngle + ((room.angle - previousAngle) * i) / 4;
        key(polar(6.2, angle, 1.65), polar(13, room.angle, 2));
    }
    key(polar(innerRadius, room.angle, 1.65), room.pose.target);
    at(room.id);
    if (room !== rooms.at(-1)) {
        key(polar(innerRadius, room.angle, 1.65), polar(5, room.angle + 0.3, 1.8));
        key(polar(6.2, room.angle, 1.65));
    }
    previousAngle = room.angle;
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
    // A tight turn is authored as a corner so the camera stays in the doorway.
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
    camera.position.fromArray(worldPoint(pose.position));
    camera.lookAt(look.fromArray(worldPoint(pose.target)));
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
    const floorX = floorAt(p.x + position.x, p.z, p.y);
    if (floorX !== null) {
        p.x += position.x;
        p.y = floorX + 1.65;
    }
    const floorZ = floorAt(p.x, p.z + position.z, p.y);
    if (floorZ !== null) {
        p.z += position.z;
        p.y = floorZ + 1.65;
    }
}
const up = new Vector3(0, 1, 0);
