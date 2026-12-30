import { metresPerPlanUnit } from './scale';
import {
    avenueLightX,
    avenueLightZ,
    mosaicCenterZ,
    flightStand,
    droneDock,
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
// The baked slab and skylight remain circular even where the screen follows the facade.
export const courtRadius = 10.4;
export const outerRadius = 16;
const degree = Math.PI / 180;
// The two open ends of one low screen connect the court and promenade.
export const screenStart = 43 * degree;
export const screenEnd = 2 * Math.PI - screenStart;
export const screenHeight = 4.1875 * 1.2;
export const screenHalfDepth = 0.08;
export const portalWidth = 5.6;
// Clear the front gallery bays, whose corner reaches z=3.956.
export const foyerBackZ = 4.12;
// Finished elevations in metres, independent of the horizontal plan scale.
export const foyerHeight = 10.8;
export const passageHeight = 6.4;
export const courtHeight = 10.4;
export const galleryHeight = 7.2;
export const trackInset = 3.3; // metres from the perimeter to the lighting rail
export const fixtureHeight = galleryHeight - 0.35;
export const artworkCenterHeight = 1.93;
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
const arrival: Pose = { position: [0, 0.9, mosaicCenterZ], target: [0, 2.45, 7.4] };
export const gardenViews = {
    pisal: arrival,
    drone: { position: [flightStand.x - 1.04, 0.9, flightStand.z + 0.34], target: [flightStand.x, 0.46, flightStand.z + 0.34] },
    fountain: { position: [-6.6, 0.9, backArcadeZ - 1.22], target: [0.4, 2.85, poolZ - 9] },
} satisfies Record<string, Pose>;
export function polar(r: number, angle: number, y = 0): Point {
    return [r * Math.sin(angle), y, courtZ + r * Math.cos(angle)];
}

export const gardens = [-1, 1].map((side) => {
    const shape = [
        [portalWidth / 2, -1.15],
        [3.4, -1.15],
        [4.7, 2.7],
        [portalWidth / 2, 2.7],
    ];
    return shape.map(([x, z]): Point => [side * x, 0, z]);
});

// Preserve every chord of the original shell, independently of the curatorial sequence.
const bayAngles = [18 * degree];
for (const [sector, count] of [5, 5, 6, 3, 4, 6].entries()) {
    for (let i = 1; i <= count; i++) bayAngles.push((18 + sector * 54 + (54 * i) / count) * degree);
}
const perimeter = bayAngles.map((a) => polar(outerRadius / (Math.sin(a) ** 4 + Math.cos(a) ** 4) ** 0.25, a));

// Intersect the sight line with the actual exterior chord, including the wider
// corners. The clear distance from the screen's outer face to that chord is
// half the former one, without scaling the skylight, planter or entrance.
export function facadeRadius(angle: number) {
    const a = angle < 0 ? angle + Math.PI * 2 : angle;
    const i = bayAngles.findIndex((end, j) => j > 0 && a <= end + 1e-9);
    const [x, , z] = perimeter[i - 1],
        [x1, , z1] = perimeter[i];
    const dx = x1 - x,
        dz = z1 - z;
    return (x * dz - (z - courtZ) * dx) / (Math.sin(a) * dz - Math.cos(a) * dx);
}
export function screenRadius(angle: number) {
    return (courtRadius + facadeRadius(angle) - screenHalfDepth) / 2;
}
export function lanePoint(angle: number, y = 0, fraction = 0.49): Point {
    const outside = facadeRadius(angle);
    const clear = (outside - courtRadius - screenHalfDepth) / 2;
    return polar(outside - clear * (1 - fraction), angle, y);
}
export function screenArc(start: number, end: number, offset = 0) {
    // Include every change of direction in the original wall.
    const corners = [start, ...bayAngles.filter((a) => a > start && a < end), end];
    const points = [polar(screenRadius(start) + offset, start)];
    for (let i = 1; i < corners.length; i++) {
        const a = corners[i - 1],
            b = corners[i];
        const steps = Math.ceil((b - a) / (2 * degree));
        for (let j = 1; j <= steps; j++) {
            const angle = a + ((b - a) * j) / steps;
            points.push(polar(screenRadius(angle) + offset, angle));
        }
    }
    return points;
}
export function wallNormal(a: Point, b: Point) {
    return Math.atan2(b[2] - a[2], a[0] - b[0]);
}
export function screenYaw(angle: number) {
    const d = 0.002;
    return wallNormal(polar(screenRadius(angle - d), angle - d), polar(screenRadius(angle + d), angle + d)) + Math.PI;
}

// Each hanging is [catalogue id, azimuth in degrees, image diagonal in metres].
// Leave clear sight lines at the benches, corner piers and lift doors. Bay counts
// describe the existing building and do not change when a work is moved.
const chapters = [
    {
        id: 'music',
        title: 'Música',
        bayCount: 7,
        bench: 65,
        panel: 51,
        hanging: [
            ['flautistas', 46.6, 2.74],
            ['violoncello', 53.3, 2.36],
            ['compositoras', 58.45, 2.89],
            ['musicos', 69, 2.49],
            ['musicos-en-marcha', 77.5, 3.12],
            ['bailarina', 88.2, 2.26],
        ],
    },
    {
        id: 'material',
        title: 'Abstracción',
        bayCount: 5,
        bench: 117,
        panel: 102,
        hanging: [
            ['baile', 101, 2.94],
            ['copas', 110.4, 2.42],
            ['frutas', 121.7, 2.65],
            ['naturaleza-muerta', 139.3, 3.36],
        ],
    },
    {
        id: 'gallery',
        title: 'Mujeres',
        bayCount: 8,
        bench: 162,
        panel: 153,
        hanging: [
            ['maquillaje', 149.2, 2.3],
            ['vanidad', 156.8, 2.59],
            ['mujeres', 169, 3.25],
            ['escultura-de-pie', 193.5, 2.29],
            ['escultura-sentada', 205.4, 1.87],
            ['mosaico-homenaje-a-la-mujer', 225, 4.63],
            ['mujer-veladora', 240.5, 2.81],
        ],
    },
    {
        id: 'light',
        title: 'Luces',
        bayCount: 9,
        bench: 277,
        panel: 256,
        hanging: [
            ['veladoras', 257, 3.01],
            ['vela', 267.7, 2.24],
            ['vela-2', 282.5, 2.54],
            ['luz', 292.4, 2.96],
            ['amanecer', 301.5, 2.84],
            ['rocas-y-cielo', 310.6, 3.49],
        ],
    },
] as const;
export type HallId = (typeof chapters)[number]['id'];
export type Place = HallId | 'outside' | 'entry' | 'sculpture' | 'archive';
export const archiveRoom = {
    start: 90 * degree,
    end: 270 * degree,
    outer: 15.55,
    floor: galleryHeight + 0.42,
    height: 4.8,
};
export const galleryBenchSize = { width: 2.32, depth: 0.6, height: 0.49 };
export const archiveWindow = {
    galleryStart: 156 * degree,
    galleryEnd: 216 * degree,
    sill: 0.68,
    head: 4.05,
};
// The inner edge recedes at the lift and tapers towards both lookouts.
export function archiveInnerRadius(angle: number) {
    return courtRadius + 0.62 + 1.75 * Math.sin(angle) ** 2;
}
export function archiveAngles(start: number, end: number) {
    const steps = Math.max(1, Math.round((end - start) / (2 * degree)));
    return Array.from({ length: steps + 1 }, (_, i) => start + (end - start) * i / steps);
}
const archiveArc = archiveAngles(archiveRoom.start, archiveRoom.end);
const archiveOutside = (a: number) => polar(archiveRoom.outer, a);
const archiveInside = (a: number) => polar(archiveInnerRadius(a), a);
export const archiveOutline = [...archiveArc.map(archiveOutside), ...archiveArc.map(archiveInside).reverse()];
export const archiveGlazing = [
    [archiveInside(archiveRoom.start), ...archiveAngles(archiveRoom.start, archiveWindow.galleryStart).map(archiveOutside)],
    [...archiveAngles(archiveWindow.galleryEnd, archiveRoom.end).map(archiveOutside), archiveInside(archiveRoom.end)],
];
export const archiveTrackInset = 2.65;
export const archivePhotoAngles = [166, 184, 202].map(a => a * degree);
export const archivePhotoPoints = archivePhotoAngles.map(a =>
    polar(archiveRoom.outer - 0.42 / metresPerPlanUnit, a, archiveRoom.floor + 1.78));
// Leave enough viewing distance for the entire print when the lift opens.
export const archivePhotoViews: Pose[] = archivePhotoPoints.map((target, i) => ({
    position: polar(archiveRoom.outer - 3.58 / metresPerPlanUnit, archivePhotoAngles[i], archiveRoom.floor + 1.65),
    target,
}));
export const archiveBenches = [112, 166, 202, 248].map(degrees => {
    const yaw = degrees * degree;
    return {
        center: polar(archiveInnerRadius(yaw) + 0.76, yaw, archiveRoom.floor),
        target: polar(archiveRoom.outer - 0.2, yaw, archiveRoom.floor + 1.78),
        yaw,
    };
});
function archiveLookout(angle: number): Pose {
    return {
        position: polar((archiveInnerRadius(angle) + archiveRoom.outer) / 2, angle, archiveRoom.floor + 1.65),
        target: [Math.sign(Math.sin(angle)) * 11, archiveRoom.floor + 0.2, 20],
    };
}
export const archiveWindowView = archiveLookout(266 * degree);
export const archiveEastView = archiveLookout(94 * degree);
// The doors face the paintings in the north arc. The shaft backs onto the court.
export type LiftFloor = 'gallery' | 'archive';
export const liftWidth = 3.24;
export const liftDepth = 2.68;
export const liftDoorWidth = 1.48;
export const liftDoorHeight = 2.28;
export const liftHalfSpan = liftWidth / (2 * metresPerPlanUnit);
export const liftX = -0.1 - liftHalfSpan;
// Set the landing flush with the back of the new screen. The shaft projects
// into the court behind the signature, leaving the entire promenade clear.
export const liftFrontZ = courtZ - screenRadius(Math.PI) - screenHalfDepth;
export const liftBackZ = liftFrontZ + liftDepth / metresPerPlanUnit;

// The upper landing grows out of the inner wall. The curve starts flat at
// each jamb, rounds the shaft, then narrows before flowing into the court.
export const archiveLift = {
    start: 168 * degree,
    end: 198 * degree,
    projection: 0.13,
    flatHalfWidth: 1.34,
    wallThickness: 0.2,
};
export const archiveLiftFaceZ = liftFrontZ - archiveLift.projection / metresPerPlanUnit;
function liftShoulder(side: -1 | 1) {
    const at = (out: number, back: number): Point => [
        liftX + side * out / metresPerPlanUnit, 0, archiveLiftFaceZ + back / metresPerPlanUnit,
    ];
    const points = [at(liftDoorWidth / 2, 0), at(archiveLift.flatHalfWidth, 0)];
    function curve(b: Point, c: Point, d: Point) {
        const a = points.at(-1)!;
        for (let i = 1; i <= 16; i++) {
            const t = i / 16, s = 1 - t;
            const axis = (k: 0 | 2) =>
                s ** 3 * a[k] + 3 * s * t * (s * b[k] + t * c[k]) + t ** 3 * d[k];
            points.push([axis(0), 0, axis(2)]);
        }
    }
    const angle = side > 0 ? archiveLift.start : archiveLift.end;
    const wall = (a: number) => polar(archiveInnerRadius(a) + archiveLift.wallThickness / metresPerPlanUnit, a);
    const join = wall(angle), next = wall(angle - side * 2 * degree);
    const dx = next[0] - join[0], dz = next[2] - join[2];
    const tangent = 1.85 / (metresPerPlanUnit * Math.hypot(dx, dz));
    curve(at(2.19, 0), at(2.74, 0.76), at(2.60, 1.55));
    curve(at(2.46, 2.34), at(2.32, 2.51), at(2.46, 3.08));
    // Lengthen the outgoing tangent so even the outermost floor inlay
    // can turn around the concave neck without folding over itself.
    curve(at(2.712, 4.106), [join[0] - dx * tangent, 0, join[2] - dz * tangent], join);
    return points;
}
// West to east across the door. The closing arc is only needed for the
// footprint, never across the opening through which the passenger steps.
export const archiveLiftProfile = [...liftShoulder(-1).reverse(), ...liftShoulder(1)];
export const archiveLiftFootprint = [
    ...archiveLiftProfile, ...archiveAngles(archiveLift.start, archiveLift.end).map(archiveInside),
];
function nearArchiveLift(x: number, z: number, clearance: number) {
    if (z < archiveLiftFaceZ - clearance || x < archiveLiftProfile[0][0] - clearance ||
        x > archiveLiftProfile.at(-1)![0] + clearance) return false;
    let inside = false;
    let a = archiveLiftFootprint.at(-1)!;
    for (const b of archiveLiftFootprint) {
        const dx = b[0] - a[0], dz = b[2] - a[2];
        if ((a[2] > z) !== (b[2] > z) && x < a[0] + (z - a[2]) * dx / dz) inside = !inside;
        const ax = x - a[0], az = z - a[2];
        const t = Math.max(0, Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz)));
        if ((ax - t * dx) ** 2 + (az - t * dz) ** 2 < clearance ** 2) return true;
        a = b;
    }
    return inside;
}
// The roof below and the upper floor share one cutout, with a recessed joint
// around the shaft and a lip under the landing sill.
export const liftOpening: Point[] = [
    [liftX - liftHalfSpan - 0.009, 0, liftFrontZ - 0.016],
    [liftX + liftHalfSpan + 0.009, 0, liftFrontZ - 0.016],
    [liftX + liftHalfSpan + 0.009, 0, liftBackZ + 0.008],
    [liftX - liftHalfSpan - 0.009, 0, liftBackZ + 0.008],
];
export const signatureZ = liftBackZ + 0.12;
export const signatureHalfWidth = 1.93;
export function screenAtX(x: number) {
    let angle = Math.PI;
    for (let i = 0; i < 5; i++) angle = Math.PI - Math.asin(x / screenRadius(angle));
    return angle;
}
export function liftLobbyPose(level: LiftFloor): Pose {
    const floor = level === 'archive' ? archiveRoom.floor : 0;
    return {
        position: [liftX - 0.26, floor + 1.65, liftFrontZ - 2.22 / metresPerPlanUnit],
        target: [liftX, floor + 1.55, liftFrontZ],
    };
}
export function liftAt(x: number, y: number, z: number): LiftFloor | null {
    const distance = liftFrontZ * metresPerPlanUnit - z;
    if (distance < 0 || distance > 2.46 || Math.abs(x - liftX * metresPerPlanUnit) > 2.25) return null;
    if (Math.abs(y - 1.65) < 0.4) return 'gallery';
    return Math.abs(y - archiveRoom.floor - 1.65) < 0.4 ? 'archive' : null;
}
export const artistEasel = { x: -1.26, z: courtZ + 7.1, scale: 1.22 };
export const easelFeet = [
    [-0.45, 0.23],
    [0.45, 0.23],
    [0, -0.56],
] as const;
export const easelApproach: Pose = {
    position: [artistEasel.x + 0.32, 1.65, artistEasel.z + 1.38],
    target: [artistEasel.x, 1.14 * artistEasel.scale, artistEasel.z],
};
export const tree = { x: -5.1, z: courtZ - 0.85, radius: (1.49 * courtRadius) / 8 };
export const sculptureStands = [
    { id: 'bailarina', position: [0.65, 0, courtZ + 1.05], angle: Math.PI + 0.22 },
    { id: 'escultura-de-pie', position: [2.85, 0, courtZ - 2.75], angle: Math.PI - 0.24 },
    { id: 'escultura-sentada', position: [5.1, 0, courtZ + 1.05], angle: Math.PI - 0.68 },
] satisfies { id: string; position: Point; angle: number }[];
export const oliveCourtView: Pose = { position: [0.25, 1.65, courtZ + 7.8], target: [-1.7, 2.3, courtZ - 0.5] };

let nextBay = 0;
export const rooms = chapters.map((chapter, index) => {
    const first = nextBay;
    nextBay += chapter.bayCount;
    const angles = bayAngles.slice(first, nextBay + 1);
    const bays = perimeter.slice(first, nextBay + 1);
    const start = angles[0],
        end = angles.at(-1)!;
    const angle = chapter.bench * degree;
    const panelAngle = chapter.panel * degree;
    // Read the wall lettering head-on from five metres, including in portrait.
    const normal = wallNormal(bays[0], bays[1]);
    const x = (bays[0][0] + bays[1][0]) / 2,
        z = (bays[0][2] + bays[1][2]) / 2;
    const distance = 5 / metresPerPlanUnit;
    const pose: Pose = {
        position: [x + distance * Math.sin(normal), 1.65, z + distance * Math.cos(normal)],
        target: [x, 1.9, z],
    };
    return {
        ...chapter,
        works: chapter.hanging.map(([id]) => id),
        number: index + 1,
        start,
        end,
        angle,
        panelAngle,
        benchCenter: polar(screenRadius(angle) + screenHalfDepth + 0.44, angle),
        benchYaw: screenYaw(angle),
        angles,
        bays,
        pose,
        pier: polar(screenRadius(start) + screenHalfDepth, start),
    };
});
export const poses = {
    ...(Object.fromEntries(rooms.map((r) => [r.id, r.pose])) as Record<HallId, Pose>),
    sculpture: { position: [1.78, 1.65, courtZ + 4.45], target: [2.54, 1.56, courtZ - 0.65] },
    archive: archivePhotoViews[1],
    outside: arrival,
    entry: { position: [0, 1.65, 7.65], target: [0, 1.95, courtZ + 2] },
} satisfies Record<Place, Pose>;
export function arc(r: number, start: number, end: number, count: number) {
    return Array.from({ length: count + 1 }, (_, i) => polar(r, start + ((end - start) * i) / count));
}

export type PictureMount = {
    id: string;
    position: Point;
    yaw: number;
    diagonal: number;
    maxWidth: number;
    maxHeight: number;
};

export function pictureSize(mount: PictureMount, width: number, height: number) {
    const scale = Math.min(
        mount.diagonal / Math.hypot(width, height),
        mount.maxWidth / width,
        mount.maxHeight / height,
    );
    return { width: width * scale, height: height * scale };
}

export const portraitMount = {
    id: 'byron-galvez',
    position: [0, 1.79, signatureZ + 0.09],
    yaw: 0,
    diagonal: 2.7,
    maxWidth: 2.1,
    maxHeight: 2.19,
} satisfies PictureMount;
export const portraitPose: Pose = {
    position: [0, 1.65, signatureZ + 3.56],
    target: [0, 2.6, portraitMount.position[2]],
};

// Place each flat frame on the tangent to the corridor side of the low wall.
// Both the front and the viewing point face the lane, away from the court.
export const mounts = rooms.flatMap((room) =>
    room.hanging.map(([id, degrees, diagonal]) => {
        const angle = degrees * degree;
        const yaw = screenYaw(angle);
        const position = polar(screenRadius(angle) + screenHalfDepth, angle, artworkCenterHeight);
        position[0] += 0.019 * Math.sin(yaw);
        position[2] += 0.019 * Math.cos(yaw);
        return { id, room: room.id, angle, position, yaw, diagonal, maxWidth: 4.5, maxHeight: 2.14 };
    }),
);
export function roomAt(x: number, z: number, eyeY = 1.65): Place {
    x /= metresPerPlanUnit;
    z /= metresPerPlanUnit;
    if (eyeY > archiveRoom.floor) return 'archive';
    if (z > entranceGlassZ(Math.min(Math.abs(x), entranceBays.at(-1)!))) return 'outside';
    if (z >= foyerBackZ && Math.abs(x) < entranceBays.at(-1)!) return 'entry';
    const a = (Math.atan2(x, z - courtZ) + 2 * Math.PI) % (2 * Math.PI);
    const room = rooms.find((r) => a >= r.start && a <= r.end);
    if (room && Math.hypot(x, z - courtZ) >= screenRadius(a)) return room.id;
    if (Math.hypot(x - 2.85, z - courtZ) < 5.05 && x > -0.65) return 'sculpture';
    return 'entry';
}
export function floorAt(x: number, z: number, eyeY = 1.65): number | null {
    x /= metresPerPlanUnit;
    z /= metresPerPlanUnit;
    const margin = 0.28 / metresPerPlanUnit;
    if (eyeY > archiveRoom.floor) {
        const radius = Math.hypot(x, z - courtZ);
        const angle = Math.PI + Math.atan2(-x, courtZ - z);
        if (z > courtZ - 0.26 || radius > archiveRoom.outer - 0.28 || radius < archiveInnerRadius(angle) + 0.28)
            return null;
        if (nearArchiveLift(x, z, margin + 0.05 / metresPerPlanUnit)) return null;
        for (const { center, yaw } of archiveBenches) {
            const dx = x - center[0], dz = z - center[2];
            if (
                Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < galleryBenchSize.width / (2 * metresPerPlanUnit) + margin &&
                Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < galleryBenchSize.depth / (2 * metresPerPlanUnit) + margin
            ) return null;
        }
        return archiveRoom.floor;
    }
    if (
        Math.abs(x - artistEasel.x) < (0.49 * artistEasel.scale + 0.28) / metresPerPlanUnit &&
        Math.abs(z - artistEasel.z + 0.073) < (0.4 * artistEasel.scale + 0.28) / metresPerPlanUnit
    )
        return null;
    const dz = z - courtZ,
        r = Math.hypot(x, dz),
        a = (Math.atan2(x, dz) + 2 * Math.PI) % (2 * Math.PI);
    if (z >= 7.35 && z <= walkEndZ) {
        if (Math.abs(x - flightStand.x) < 0.22 + margin && Math.abs(z - flightStand.z) < 0.37 + margin) return null;
        if (Math.abs(x - droneDock.x) < 0.43 + margin && Math.abs(z - droneDock.z) < 0.41 + margin) return null;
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
    if (Math.abs(x) < portalWidth / 2 - margin && z <= foyerBackZ + margin && dz > courtRadius / 2) return 0;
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
    if (sculptureStands.some((s) => Math.hypot(x - s.position[0], z - s.position[2]) < 1.04 / metresPerPlanUnit))
        return null;
    if (Math.abs(x) < signatureHalfWidth + margin && z < signatureZ + margin && z > liftFrontZ - margin) return null;
    const clearance = screenHalfDepth + margin;
    if (r < courtRadius - clearance) return 0;
    const room = rooms.find((s) => a >= s.start && a <= s.end);
    if (!room) return null;
    const wall = screenRadius(a);
    if (Math.abs(r - wall) < clearance + 0.012 && a > screenStart - margin / wall && a < screenEnd + margin / wall)
        return null;
    // Only the two end returns are solid. The joins between chapters are walkable.
    if (r * Math.sin(Math.min(a - rooms[0].start, rooms.at(-1)!.end - a)) < margin) return null;
    // Allow for the rounded piers on both edges of each chapter boundary.
    for (let i = 1; i < rooms.length; i++) {
        const divider = rooms[i];
        const outer = divider.bays[0];
        if (
            Math.hypot(x - outer[0], z - outer[2]) < 0.18 + margin ||
            Math.hypot(x - divider.pier[0], z - divider.pier[2]) < 0.18 + margin
        )
            return null;
    }
    const bay = room.angles.findIndex((angle, i) => i > 0 && a <= angle) - 1;
    const left = room.bays[bay],
        right = room.bays[bay + 1];
    const dx = right[0] - left[0],
        dzWall = right[2] - left[2];
    const distance = ((x - left[0]) * dzWall - (z - left[2]) * dx) / Math.hypot(dx, dzWall);
    if (distance < margin + 0.12) return null;
    const bx = x - room.benchCenter[0],
        bz = z - room.benchCenter[2];
    const cos = Math.cos(room.benchYaw),
        sin = Math.sin(room.benchYaw);
    if (
        Math.abs(bx * cos - bz * sin) < 1.45 / metresPerPlanUnit &&
        Math.abs(bx * sin + bz * cos) < 0.59 / metresPerPlanUnit
    )
        return null;
    return 0;
}
