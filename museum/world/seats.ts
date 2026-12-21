import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { archiveBenchCenter, archiveRoom, artworkCenterHeight, facadeRadius, galleryBenchSize, polar, rooms, tree, type Point, type Pose } from './groundPlan';
import { benchX, seatingBays } from './gardenPlan';
import { metresPerPlanUnit as scale } from './scale';

type Seat = { id: string; pose: Pose; yaw: number; width: number; depth: number; cushion: number };
export const seats: Seat[] = [];
function seat(id: string, center: Point, target: Point, yaw: number, width: number, depth: number, cushion: number) {
    const [x, floor, z] = center;
    seats.push({ id: 'seat-' + id, pose: { position: [x, floor + cushion + 0.69, z], target },
        yaw, width, depth, cushion: floor + cushion });
}
for (const room of rooms) {
    seat(room.id, room.benchCenter, polar(facadeRadius(room.angle), room.angle, artworkCenterHeight),
        room.benchYaw, galleryBenchSize.width, galleryBenchSize.depth, galleryBenchSize.height);
}
seat('archive', archiveBenchCenter, [(archiveRoom.left + archiveRoom.right) / 2, archiveRoom.floor + 1.78, archiveRoom.back + 0.15],
    0, galleryBenchSize.width, galleryBenchSize.depth, galleryBenchSize.height);
for (const side of [-1, 1]) {
    seat('foyer-' + side, [side * 4.52, 0, 4.69], [side * 0.7, 1.2, 10.6], 0, 2.38, 0.72, 0.57);
    seatingBays.forEach((z, i) =>
        seat('garden-' + side + '-' + i, [side * benchX, -0.75, z], [0, -0.55, z - 2.2], Math.PI / 2, 3.02, 0.7, 0.54),
    );
}
// Four places on the stone rim of the olive planter look out towards the galleries.
for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * Math.PI / 2, dx = Math.sin(a), dz = Math.cos(a);
    const r = tree.radius - 0.1;
    seat('olive-' + i, [tree.x + dx * r, 0, tree.z + dz * r],
        [tree.x + dx * 8, 1.95, tree.z + dz * 8], a, 1.55, 0.39, 0.544);
}

export function seatWithinReach(x: number, y: number, z: number) {
    let nearest: Seat | undefined, best = 2.15;
    for (const seat of seats) {
        const [sx, , sz] = seat.pose.position;
        if (Math.abs(y - seat.cushion - 1) > 0.72) continue;
        const dx = x - sx * scale, dz = z - sz * scale;
        const along = Math.abs(dx * Math.cos(seat.yaw) - dz * Math.sin(seat.yaw));
        const across = Math.abs(dx * Math.sin(seat.yaw) + dz * Math.cos(seat.yaw));
        const distance = Math.hypot(Math.max(0, along - seat.width / 2), Math.max(0, across - seat.depth / 2));
        if (distance < best) { nearest = seat; best = distance; }
    }
    return nearest;
}
export function addSeatTargets(parent: Group, targets: Mesh[]) {
    const material = new MeshBasicMaterial();
    material.visible = false;
    for (const seat of seats) {
        // The physical wood and stone are batched with the architecture. This single
        // non-rendering surface lets the raycaster identify each individual seat.
        const target = new Mesh(new BoxGeometry(seat.width / scale, 0.32, seat.depth / scale), material);
        target.position.set(seat.pose.position[0], seat.cushion - 0.1, seat.pose.position[2]);
        target.rotation.y = seat.yaw;
        target.name = target.userData.action = seat.id;
        parent.add(target);
        targets.push(target);
    }
}
