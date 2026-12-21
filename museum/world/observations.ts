import { artworkCenterHeight, rooms, wallNormal, type HallId, type PictureMount, type Point } from './groundPlan';
import { metresPerPlanUnit } from './scale';

// The first bay of each chapter carries the room text. Each subsequent
// bay holds a full, unaltered image from the artist's archive, without media.
const observations: Record<HallId, [archiveId: string, diagonal: number][]> = {
    music: [
        ['bg-047', 3.5],
        ['bg-030', 2.4],
        ['bg-053', 2.87],
        ['bg-074', 2.36],
        ['bg-078', 2.99],
        ['bg-073', 2.65],
    ],
    material: [
        ['bg-049', 2.77],
        ['bg-001', 2.55],
        ['bg-016', 2.94],
        ['bg-028', 2.19],
    ],
    gallery: [
        ['bg-009', 2.27],
        ['bg-035', 2.66],
        ['bg-033', 2.47],
        ['bg-043', 3.4],
        ['bg-051', 2.79],
        ['bg-063', 2.48],
        ['bg-065', 3.34],
    ],
    light: [
        ['bg-054', 3.12],
        ['bg-070', 2.84],
        ['bg-048', 3.48],
        ['bg-064', 2.34],
        ['bg-022', 2.69],
        ['bg-031', 2.38],
        ['bg-012', 2.99],
        ['bg-017', 3.55],
    ],
};

export const observationMounts = rooms.flatMap((room) =>
    observations[room.id].map(([id, diagonal], i) => {
        const bay = i + 1;
        const a = room.bays[bay],
            b = room.bays[bay + 1];
        const yaw = wallNormal(a, b);
        const position: Point = [
            (a[0] + b[0]) / 2 + 0.019 * Math.sin(yaw),
            artworkCenterHeight,
            (a[2] + b[2]) / 2 + 0.019 * Math.cos(yaw),
        ];
        return {
            id,
            room: room.id,
            bay,
            angle: (room.angles[bay] + room.angles[bay + 1]) / 2,
            position,
            yaw,
            diagonal,
            maxWidth: Math.hypot(a[0] - b[0], a[2] - b[2]) * metresPerPlanUnit - 1.1,
            maxHeight: 2.13,
            image: 'museum/obras/' + id + '.webp',
        } satisfies PictureMount & { room: HallId; bay: number; angle: number; image: string };
    }),
);
