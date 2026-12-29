import { worldPoint } from '../world/scale';
import { CubicBezierCurve3, Euler, PerspectiveCamera, Vector3 } from 'three';
import {
    floorAt,
    poses,
    courtZ,
    easelApproach,
    courtRadius,
    lanePoint,
    oliveCourtView,
    rooms,
    polar,
    mounts,
    portraitPose,
    screenStart,
    tree,
    type Place,
} from '../world/groundPlan';
import { observationMounts } from '../world/observations';
import { artworkById } from '../editorial/collection';
export type { Place } from '../world/groundPlan';

const position = new Vector3();
const look = new Vector3();
const euler = new Euler(0, 0, 0, 'YXZ');
type Pose = { position: readonly number[]; target: readonly number[] };

type TimedPose = { eye: Vector3; gaze: Vector3; time: number; stop?: Place; hold?: number };
const specs: { id: Place; title: string; detail: string }[] = [
    { id: 'outside', title: 'Plaza de acceso', detail: 'La fachada del museo' },
    { id: 'entry', title: 'Vestíbulo', detail: 'Byron Gálvez, el artista' },
    { id: 'sculpture', title: 'Esculturas del patio', detail: 'Tres figuras bajo el tragaluz' },
    ...rooms.map((r) => ({ id: r.id, title: r.title, detail: `${r.number} · ${r.title}` })),
];
const route: TimedPose[] = [];
function key(p: readonly number[], target: readonly number[], stop?: Place) {
    route.push({
        eye: new Vector3().fromArray(worldPoint(p)),
        gaze: new Vector3().fromArray(worldPoint(target)),
        time: 0,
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
at('sculpture');
// Enter once on the right, follow the works in order, then return on the left.
// The benches sit inside this lane and the lift opens onto it from the court.
const opening = (rooms[0].start + screenStart) / 2;
key(polar(courtRadius - 1.6, opening, 1.65), poses.music.position);
key(polar(courtRadius + 0.95, opening, 1.65), poses.music.target);
for (const room of rooms) {
    at(room.id);
    const prints = observationMounts.filter((work) => work.room === room.id);
    const works = mounts.filter((work) => work.room === room.id);
    // Begin facing the room text and the first still. Turn through a view
    // along the aisle instead of pivoting between opposite pictures.
    const first = prints[0];
    const hasLeadIn = first.angle < works[0].angle;
    if (hasLeadIn) key(lanePoint(first.angle, 1.65, 0.41), first.position);
    const angle = hasLeadIn ? (first.angle + works[0].angle) / 2 : works[0].angle - 0.036;
    key(lanePoint(angle, 1.65), lanePoint(angle + 0.21, 1.84));
    for (const work of works) {
        key(lanePoint(work.angle - 0.018, 1.65, 0.64), work.position);
        if (artworkById.get(work.id)?.video) {
            // Two equal poses give the spline zero-speed tangents on both
            // sides. Include the gaze and viewing time in the tour clock.
            route.push({ ...route[route.length - 1], hold: 4.5 });
        }
    }
    const end = works.at(-1)!.angle;
    key(lanePoint(end + 0.038, 1.65, 0.54), lanePoint(Math.min(end + 0.24, rooms.at(-1)!.end), 1.84));
    for (const print of prints) {
        if (print.angle > end + 0.08) key(lanePoint(print.angle, 1.65, 0.39), print.position);
    }
}
key(polar(12.85, -opening, 1.65), polar(8, -opening, 1.75));
key(polar(courtRadius, -opening, 1.65), [tree.x, 2.6, tree.z]);
key([-4.75, 1.65, courtZ + 5.5], [tree.x, 2.7, tree.z]);
key([-2.2, 1.65, courtZ + 1.15], [tree.x, 2.9, tree.z]);
key([-1.65, 1.65, courtZ - 3.5], portraitPose.target);
key(portraitPose.position, portraitPose.target);
// Give the camera enough time to turn, especially at the two open ends.
const guideViews = route.map((k) => {
    const c = new PerspectiveCamera();
    c.position.copy(k.eye);
    c.lookAt(k.gaze);
    return c.quaternion;
});
for (let i = 1; i < route.length; i++) {
    const distance = route[i].eye.distanceTo(route[i - 1].eye);
    const angle = guideViews[i - 1].angleTo(guideViews[i]);
    route[i].time = route[i - 1].time + (route[i].hold ?? Math.max(distance / 1.65, angle / 0.54, 1.3));
}
export const tourDuration = route.at(-1)!.time;
export const stops = route.flatMap((k) =>
    k.stop ? [{ ...specs.find((s) => s.id === k.stop)!, t: k.time / tourDuration }] : [],
);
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
// A phone in portrait orientation needs a longer view to fit both ends
// of the signature. Keep the crosshair on the photograph below it.
function portraitStepBack(camera: PerspectiveCamera) {
    const halfWidth = 2.7;
    const distance = halfWidth / (Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const end = route.at(-1)!;
    return Math.max(0, Math.min(12.5, distance) - (end.eye.z - end.gaze.z));
}
export function sampleRoute(camera: PerspectiveCamera, progress: number) {
    const time = Math.min(1, Math.max(0, progress)) * tourDuration;
    const end = route.findIndex((k, i) => i > 0 && k.time >= time);
    const a = route[end - 1],
        b = route[end],
        f = (time - a.time) / (b.time - a.time);
    track[end - 1].getPoint(f, camera.position);
    const eased = f * f * (3 - 2 * f);
    if (end === route.length - 1) {
        camera.position.z += eased * portraitStepBack(camera);
        camera.lookAt(b.gaze);
    } else camera.quaternion.slerpQuaternions(guideViews[end - 1], guideViews[end], eased);
}

export function placeCamera(camera: PerspectiveCamera, pose: Pose) {
    camera.position.fromArray(worldPoint(pose.position));
    if (pose === portraitPose) camera.position.z += portraitStepBack(camera);
    camera.lookAt(look.fromArray(worldPoint(pose.target)));
}
export function turn(camera: PerspectiveCamera, dx: number, dy: number) {
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    euler.y -= dx;
    euler.x = Math.max(-1.27, Math.min(1.27, euler.x - dy));
    camera.quaternion.setFromEuler(euler);
}
export function walk(
    camera: PerspectiveCamera,
    side: number,
    forward: number,
    distance: number,
    surfaceAt: typeof floorAt,
) {
    if (!side && !forward) return;
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    position.set(side, 0, -forward);
    if (position.lengthSq() > 1) position.normalize();
    position.applyAxisAngle(up, euler.y).multiplyScalar(distance);
    const p = camera.position;
    const floorX = surfaceAt(p.x + position.x, p.z, p.y);
    if (floorX !== null) {
        p.x += position.x;
        p.y = floorX + 1.65;
    }
    const floorZ = surfaceAt(p.x, p.z + position.z, p.y);
    if (floorZ !== null) {
        p.z += position.z;
        p.y = floorZ + 1.65;
    }
}
const up = new Vector3(0, 1, 0);
