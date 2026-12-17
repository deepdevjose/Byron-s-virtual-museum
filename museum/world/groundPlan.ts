import { metresPerPlanUnit } from './scale';
import {
    avenueLightX,
    avenueLightZ,
    planterX,
    planterHalfWidth,
    planterHalfLength,
    backArcadeZ,
    rearWalkStart,
    sideArcadeStart,
    arcadeColumns,
    benchX,
    seatingBays,
    bollardOffset,
    poolDepth,
    poolWidth,
    poolZ,
    walkEndZ,
} from './gardenPlan';

// Coordinates in the horizontal floor plan. Zero radians points towards the entrance.
export const courtZ = -12;
export const innerRadius = 10.4;
export const outerRadius = 16;
export const doorAngle = 0.195 / metresPerPlanUnit;
export const portalWidth = 5.6;
export const foyerBackZ = 3.9;
// Finished elevations in metres, independent of the horizontal plan scale.
export const foyerHeight = 10.8;
export const passageHeight = 6.4;
export const courtHeight = 10.4;
export const galleryHeight = 7.2;
export const galleryDoorHeight = 4.6;
export const artworkCenterHeight = 1.98;
export const entranceHalfDoor = 1.75 / metresPerPlanUnit;
export const entranceBays = [
    -6.45,
    -5.21,
    -4.02,
    -2.88,
    -1.75,
    -entranceHalfDoor,
    0,
    entranceHalfDoor,
    1.75,
    2.88,
    4.02,
    5.21,
    6.45,
];
export const entranceGlassZ = (x: number) => 8.58 - 0.055 * x * x;
export type Point = [number, number, number];
export type Pose = { position: Point; target: Point };
export const gardenViews = {
    pisal: { position: [0, 1.65, 10.5], target: [0, 0.95, poolZ] },
    fountain: { position: [-6.6, 0.9, backArcadeZ - 1.22], target: [0.4, 2.85, poolZ - 9] },
} satisfies Record<string, Pose>;
const degree = Math.PI / 180;
export function polar(r: number, angle: number, y = 0): Point {
    return [r * Math.sin(angle), y, courtZ + r * Math.cos(angle)];
}

export const gardens = [-1, 1].map((side) => {
    const shape = [
        [portalWidth / 2, -1.15],
        [3.4, -1.15],
        [4.76, 2.7],
        [portalWidth / 2, 2.7],
    ];
    return shape.map(([x, z]): Point => [side * x, 0, z]);
});

export const halls = [
    {
        id: 'material',
        title: 'Abstracción y materia',
        works: ['naturaleza-muerta', 'frutas', 'copas', 'galería-norte-2', 'galería-norte-1'],
    },
    {
        id: 'gallery',
        title: 'La figura humana',
        works: ['maquillaje', 'compositoras', 'veladoras', 'mujeres', 'vanidad'],
    },
    {
        id: 'light',
        title: 'Luz y movimiento',
        works: ['amanecer', 'vela', 'luz', 'vela-2', 'paisaje-nocturno', 'baile'],
    },
    { id: 'sculpture', title: 'Escultura y volumen', works: ['bailarina', 'escultura-de-pie', 'escultura-sentada'] },
    {
        id: 'publicArt',
        title: 'Arte público',
        works: ['galería-sur-1', 'mosaico-homenaje-a-la-mujer', 'rocas-y-cielo', 'galería-sur-2'],
    },
    {
        id: 'legacy',
        title: 'Legado',
        works: ['flautistas', 'violoncello', 'byron-galvez', 'musicos', 'musicos-en-marcha', 'mujer-veladora'],
    },
] as const;
export type HallId = (typeof halls)[number]['id'];
export type Place = HallId | 'outside' | 'entry' | 'archive';
export const archiveRoom = {
    left: -10.8,
    right: 0,
    back: -28,
    front: -22.9,
    floor: galleryHeight + 0.42,
    height: 4.8,
};
export const liftZ = -25.25;
export type LiftFloor = 'sculpture' | 'archive';
// The shaft fits against the shared partition. Width and depth are in metres.
export const liftWidth = 3.24;
export const liftDepth = 2.68;
export const liftFrontX = archiveRoom.right - liftDepth / metresPerPlanUnit;
export const liftHalfSpan = liftWidth / (2 * metresPerPlanUnit);
export function liftLobbyPose(level: LiftFloor): Pose {
    const floor = level === 'archive' ? archiveRoom.floor : 0;
    return {
        position: [liftFrontX - 2.22 / metresPerPlanUnit, floor + 1.65, liftZ + 0.26],
        target: [liftFrontX, floor + 1.55, liftZ],
    };
}
export function liftAt(x: number, y: number, z: number): LiftFloor | null {
    const distance = liftFrontX * metresPerPlanUnit - x;
    if (distance < 0 || distance > 2.46 || Math.abs(z - liftZ * metresPerPlanUnit) > 2.25) return null;
    if (Math.abs(y - 1.65) < 0.4) return 'sculpture';
    return Math.abs(y - archiveRoom.floor - 1.65) < 0.4 ? 'archive' : null;
}
export const artistEasel = { x: 2.35, z: courtZ + 6.35 };
export const easelApproach: Pose = {
    position: [artistEasel.x + 0.32, 1.65, artistEasel.z + 1.38],
    target: [artistEasel.x, 1.14, artistEasel.z],
};
export const rooms = halls.map((hall, index) => {
    const start = (18 + index * 54) * degree;
    const end = start + 54 * degree;
    const angle = (start + end) / 2;
    const pose: Pose = {
        position: polar(innerRadius + 1.05, angle - 0.038, 1.65),
        target: polar(outerRadius, angle, 1.95),
    };
    return { ...hall, start, end, angle, pose };
});
const sculptureHall = rooms.find((r) => r.id === 'sculpture')!;
export const sculptureStands = sculptureHall.works.map((id, i) => {
    const angle = sculptureHall.angle + (i - 1) * 0.245;
    return { id, angle, position: polar(13.6, angle) };
});
export const oliveCourtView: Pose = { position: [0.85, 1.65, courtZ + 8.5], target: [-0.15, 2.3, courtZ - 0.5] };
export const poses = {
    ...(Object.fromEntries(rooms.map((r) => [r.id, r.pose])) as Record<HallId, Pose>),
    archive: {
        position: [liftFrontX - 0.92, archiveRoom.floor + 1.65, liftZ - 0.35],
        target: [-2.07, archiveRoom.floor + 1.78, archiveRoom.back + 0.15],
    },
    outside: { position: [0.25, 0.9, 23], target: [0, 2.45, 7.4] },
    entry: { position: [0, 1.65, 7.65], target: [0, 1.95, courtZ + 2] },
} satisfies Record<Place, Pose>;
export const tree = {
    x: (-1.55 * innerRadius) / 8,
    z: courtZ - (0.25 * innerRadius) / 8,
    radius: (1.49 * innerRadius) / 8,
};
export function arc(r: number, start: number, end: number, count: number) {
    return Array.from({ length: count + 1 }, (_, i) => polar(r, start + ((end - start) * i) / count));
}

// Flat outer bays keep each canvas flush with its backing wall.
export function outerBays(room: (typeof rooms)[number]) {
    return Array.from({ length: room.works.length + 1 }, (_, i) => {
        const a = room.start + ((room.end - room.start) * i) / room.works.length;
        const radius = outerRadius / Math.pow(Math.sin(a) ** 4 + Math.cos(a) ** 4, 0.25);
        return polar(radius, a);
    });
}
const baysByRoom = new Map(rooms.map((room) => [room.id, outerBays(room)]));
export const mounts = rooms.flatMap((room) => {
    const bays = outerBays(room);
    return room.works.map((id, i) => {
        const a = bays[i],
            b = bays[i + 1];

        const yaw = Math.atan2(b[2] - a[2], a[0] - b[0]);
        const position: Point = [
            (a[0] + b[0]) / 2 + 0.09 * Math.sin(yaw),
            artworkCenterHeight,
            (a[2] + b[2]) / 2 + 0.09 * Math.cos(yaw),
        ];
        return {
            id,
            room: room.id,
            position,
            yaw,
            maxWidth: Math.min(Math.hypot(b[0] - a[0], b[2] - a[2]) - 0.36, 3.2),
            maxHeight: 2.26,
        };
    });
});
export function roomAt(x: number, z: number, eyeY = 1.65): Place {
    x /= metresPerPlanUnit;
    z /= metresPerPlanUnit;
    if (eyeY > archiveRoom.floor) return 'archive';
    if (z > entranceGlassZ(Math.min(Math.abs(x), entranceBays.at(-1)!))) return 'outside';
    if (z >= foyerBackZ && Math.abs(x) < entranceBays.at(-1)!) return 'entry';
    const a = (Math.atan2(x, z - courtZ) + 2 * Math.PI) % (2 * Math.PI);
    if (Math.hypot(x, z - courtZ) >= innerRadius) {
        const room = rooms.find((r) => a >= r.start && a <= r.end);
        if (room) return room.id;
    }
    return 'entry';
}
export function floorAt(x: number, z: number, eyeY = 1.65): number | null {
    x /= metresPerPlanUnit;
    z /= metresPerPlanUnit;
    const margin = 0.28 / metresPerPlanUnit;
    if (x > liftFrontX - margin && x < archiveRoom.right + margin && Math.abs(z - liftZ) < liftHalfSpan + margin)
        return null;
    if (eyeY > archiveRoom.floor) {
        const r = archiveRoom;
        return x > r.left + 0.35 && x < r.right - 0.35 && z > r.back + 0.35 && z < r.front - 0.35 ? r.floor : null;
    }
    if (
        Math.abs(x - artistEasel.x) < 0.72 / metresPerPlanUnit &&
        Math.abs(z - artistEasel.z + 0.1) < 0.68 / metresPerPlanUnit
    )
        return null;
    const dz = z - courtZ,
        r = Math.hypot(x, dz),
        a = (Math.atan2(x, dz) + 2 * Math.PI) % (2 * Math.PI);
    if (z >= 7.35 && z <= walkEndZ) {
        const width = z < 8.75 ? entranceHalfDoor - margin : z < 17 ? 7.52 : 9.65;
        const dxBench = Math.abs(Math.abs(x) - benchX);
        if (
            dxBench < (0.35 + 0.28) / metresPerPlanUnit &&
            seatingBays.some(
                (bay) =>
                    Math.abs(z - bay) < 1.78 / metresPerPlanUnit ||
                    Math.abs(z - bay - bollardOffset) < 0.51 / metresPerPlanUnit,
            )
        )
            return null;
        const ax = Math.abs(x);
        if (
            Math.abs(ax - planterX) < planterHalfWidth + margin &&
            seatingBays.some((bay) => Math.abs(z - bay - 0.22) < planterHalfLength + margin)
        )
            return null;
        if (Math.abs(ax - 7.8) < 0.14 + margin && Math.abs(z - 18.1) < 0.14 + margin) return null;
        if (
            Math.abs(ax - avenueLightX) < 0.11 + margin &&
            avenueLightZ.some((lampZ) => Math.abs(z - lampZ) < 0.11 + margin)
        )
            return null;
        const rearWalk = z >= rearWalkStart + margin && ax <= 19.55 - margin;
        const sideWalk = z >= sideArcadeStart + margin && ax > 15.975 + margin && ax <= 19.525 - margin;
        if (rearWalk || sideWalk) {
            const rearColumn =
                Math.abs(z - backArcadeZ) < 0.355 + margin &&
                arcadeColumns.some((cx) => Math.abs(x - cx) < 0.295 + margin);
            const sideColumn =
                Math.abs(ax - 16.4) < 0.295 + margin &&
                [1, 2, 3].some((i) => Math.abs(z - backArcadeZ + 5.3 * i) < 0.325 + margin);
            return rearColumn || sideColumn ? null : -0.75;
        }
        const poolMargin = 0.4 / metresPerPlanUnit;
        if (Math.abs(z - poolZ) < poolDepth / 2 + poolMargin && Math.abs(x) < poolWidth / 2 + poolMargin) return null;
        if (Math.abs(x) <= width && Math.hypot(Math.abs(x) - 5.08, z - 8.16) > 0.97)
            return -0.75 * Math.max(0, Math.min(1, (z - 11) / 6));
    }
    if (Math.abs(x) < portalWidth / 2 - margin && z <= foyerBackZ + margin && dz > innerRadius / 2) return 0;
    const nearSettee =
        Math.abs(Math.abs(x) - 4.52) < 1.48 / metresPerPlanUnit && Math.abs(z - 4.69) < 0.61 / metresPerPlanUnit;
    if (
        z >= foyerBackZ + margin &&
        Math.abs(x) < entranceBays.at(-1)! - margin &&
        z <= entranceGlassZ(x) - margin &&
        !nearSettee
    )
        return 0;
    if (Math.hypot(x - tree.x, z - tree.z) < tree.radius + margin) return null;
    if (r < innerRadius - margin) return 0;
    const room = rooms.find((s) => a >= s.start && a <= s.end);
    if (!room) return null;
    const offset = a - room.angle;
    if (r < innerRadius + margin && Math.abs(offset) > doorAngle - margin / innerRadius) return null;
    if (r * Math.sin(Math.min(a - room.start, room.end - a)) < margin) return null;
    const bayWidth = (room.end - room.start) / room.works.length;
    const bay = Math.min(room.works.length - 1, Math.floor((a - room.start) / bayWidth));
    const bays = baysByRoom.get(room.id)!,
        left = bays[bay],
        right = bays[bay + 1];
    const dx = right[0] - left[0],
        dzWall = right[2] - left[2];
    const distance = ((x - left[0]) * dzWall - (z - left[2]) * dx) / Math.hypot(dx, dzWall);
    if (distance < margin) return null;
    const across = r * Math.sin(offset),
        along = r * Math.cos(offset);
    if (room.id === 'sculpture')
        return sculptureStands.some((s) => Math.hypot(x - s.position[0], z - s.position[2]) < 0.92 / metresPerPlanUnit)
            ? null
            : 0;
    if (Math.abs(across) < 1.42 / metresPerPlanUnit && Math.abs(along - 13.6) < 0.56 / metresPerPlanUnit) return null;
    return 0;
}
