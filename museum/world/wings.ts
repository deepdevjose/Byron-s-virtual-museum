import {
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    Color,
    CylinderGeometry,
    DoubleSide,
    ExtrudeGeometry,
    Float32BufferAttribute,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Quaternion,
    Shape,
    Vector3,
    PlaneGeometry,
    SRGBColorSpace,
    type Material,
    type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = [number, number, number];
type Bounds = [number, number, number, number];
type Pose = { position: Point; target: Point };
export type WingRoomId = 'rhythm' | 'material' | 'sculpture' | 'light' | 'landscape' | 'legacy';
export type WingRoom = {
    id: WingRoomId;
    title: string;
    floor: 0 | 1;
    bounds: Bounds;
    door: [number, number];
};
export const upperFloorY = 4.5;
const eye = 1.65;
const wall = 0.2;
const clearance = 0.27;
const doorHalf = 1.55;
const northDoor = -13.3;
const southDoor = -10.3;
const spineZ = -11.8;

export const wingSpineBounds: Bounds = [4.42, 32.5, northDoor, southDoor];
export const wingStairBounds: Bounds = [6.5, 14.4, southDoor, -2.1];
export const wingRooms: WingRoom[] = [
    {
        id: 'rhythm',
        title: 'Figura y ritmo',
        floor: 0,
        bounds: [6.5, 18.5, -23.3, northDoor],
        door: [10.05, northDoor],
    },
    {
        id: 'material',
        title: 'Color y materia',
        floor: 0,
        bounds: [18.5, 32.5, -23.3, northDoor],
        door: [24.7, northDoor],
    },
    {
        id: 'sculpture',
        title: 'Escultura y espacio público',
        floor: 0,
        bounds: [14.4, 32.5, southDoor, -2.1],
        door: [22.8, southDoor],
    },
    {
        id: 'light',
        title: 'Luz y movimiento',
        floor: 1,
        bounds: [6.5, 18.5, -23.3, northDoor],
        door: [10.05, northDoor],
    },
    {
        id: 'landscape',
        title: 'Paisaje interior',
        floor: 1,
        bounds: [18.5, 32.5, -23.3, northDoor],
        door: [24.7, northDoor],
    },
    {
        id: 'legacy',
        title: 'Música y legado',
        floor: 1,
        bounds: [14.4, 32.5, southDoor, -2.1],
        door: [22.8, southDoor],
    },
];
export const wingPoses: Record<WingRoomId, Pose> = {
    rhythm: { position: [10.05, eye, -15.9], target: [13.9, 1.92, -23.15] },
    material: { position: [24.7, eye, -15.9], target: [28.4, 1.93, -23.15] },
    sculpture: { position: [22.8, eye, -8.3], target: [26.2, 1.85, -2.15] },
    light: { position: [10.05, upperFloorY + eye, -16.1], target: [14, upperFloorY + 1.92, -23.15] },
    landscape: { position: [24.7, upperFloorY + eye, -16], target: [27.5, upperFloorY + 1.9, -23.15] },
    legacy: { position: [22.8, upperFloorY + eye, -8.3], target: [26.2, upperFloorY + 1.91, -2.15] },
};
export const wingApproaches = Object.fromEntries(
    wingRooms.map((room) => [
        room.id,
        [
            [room.door[0], room.floor * upperFloorY + eye, spineZ],
            [room.door[0], room.floor * upperFloorY + eye, room.door[1]],
            wingPoses[room.id].position,
        ],
    ]),
) as Record<WingRoomId, Point[]>;
export const wingStairRoute: Point[] = [
    [8.5, eye, spineZ],
    [8.5, eye, southDoor],
    [8.5, 2.25 + eye, -4.7],
    [8.5, 2.25 + eye, -3.45],
    [11.8, 2.25 + eye, -3.45],
    [11.8, 2.25 + eye, -4.7],
    [11.8, upperFloorY + eye, southDoor],
    [11.8, upperFloorY + eye, spineZ],
];

type Side = 'north' | 'south' | 'west' | 'east';
type Hang = [string, Side, number];
const wallWorks: Record<WingRoomId, Hang[]> = {
    rhythm: [
        ['bailarina', 'north', 9],
        ['baile', 'north', 13],
        ['flautistas', 'north', 16.4],
        ['musicos-en-marcha', 'east', -20.5],
        ['vanidad', 'east', -16.6],
        ['mujer-veladora', 'west', -18.7],
    ],
    material: [
        ['naturaleza-muerta', 'north', 21.7],
        ['frutas', 'north', 27.3],
        ['copas', 'east', -19.4],
        ['galería-norte-2', 'west', -18.6],
    ],
    sculpture: [
        ['escultura-de-pie', 'south', 18.5],
        ['mosaico-homenaje-a-la-mujer', 'south', 25.6],
        ['escultura-sentada', 'east', -6.2],
    ],
    light: [
        ['vela', 'north', 9.3],
        ['luz', 'north', 14.5],
        ['vela-2', 'west', -18.5],
        ['paisaje-nocturno', 'east', -18.5],
    ],
    landscape: [
        ['rocas-y-cielo', 'north', 22.3],
        ['galería-norte-1', 'north', 28.4],
        ['galería-sur-1', 'east', -18],
    ],
    legacy: [
        ['violoncello', 'south', 18.25],
        ['musicos', 'south', 23.5],
        ['byron-galvez', 'south', 29],
        ['galería-sur-2', 'east', -6.15],
    ],
};
export const wingMounts = wingRooms.flatMap((room) =>
    wallWorks[room.id].map(([id, side, along]) => {
        const [x0, x1, z0, z1] = room.bounds;
        const h = upperFloorY * room.floor + 1.95;
        const inset = wall / 2 + 0.072;
        const position: Point =
            side === 'north'
                ? [along, h, z0 + inset]
                : side === 'south'
                  ? [along, h, z1 - inset]
                  : side === 'west'
                    ? [x0 + inset, h, along]
                    : [x1 - inset, h, along];
        const yaw = { north: 0, south: Math.PI, west: Math.PI / 2, east: -Math.PI / 2 }[side];
        return {
            id,
            room: room.id,
            position,
            yaw,
            maxWidth: id === 'mosaico-homenaje-a-la-mujer' ? 3.5 : 2.55,
            maxHeight: 2.16,
        };
    }),
);

type Fitting = { x: number; z: number; width: number; depth: number; kind: 'bench' | 'model' };
const fittings: Record<WingRoomId, Fitting[]> = {
    rhythm: [{ x: 14.3, z: -18.15, width: 2.65, depth: 0.66, kind: 'bench' }],
    material: [{ x: 28.35, z: -17.2, width: 2.75, depth: 0.66, kind: 'bench' }],
    sculpture: [
        { x: 17.97, z: -6.1, width: 2.65, depth: 1.44, kind: 'model' },
        { x: 28.6, z: -7.4, width: 2.5, depth: 0.66, kind: 'bench' },
    ],
    light: [{ x: 14.5, z: -17.8, width: 2.65, depth: 0.66, kind: 'bench' }],
    landscape: [{ x: 23, z: -19.5, width: 2.85, depth: 0.66, kind: 'bench' }],
    legacy: [{ x: 27.2, z: -6.6, width: 2.8, depth: 0.66, kind: 'bench' }],
};
const inside = (x: number, z: number, b: Bounds) => x >= b[0] && x <= b[1] && z >= b[2] && z <= b[3];
function stairSurface(x: number, z: number) {
    if (z >= -4.7 && z <= -2.48 && x >= 7.03 && x <= 13.07) return 2.25;
    if (z < southDoor || z > -4.7) return null;
    const ratio = (z - southDoor) / (-4.7 - southDoor);
    if (x >= 7.03 && x <= 9.57) return ratio * 2.25;
    if (x >= 10.53 && x <= 13.07) return (2 - ratio) * 2.25;
    return null;
}
export function wingFloorAt(x: number, z: number, previousFloorY: number): number | null {
    const stairs = stairSurface(x, z);
    if (stairs !== null && Math.abs(previousFloorY - stairs) < 0.42) return stairs;
    const level = previousFloorY >= upperFloorY / 2 ? 1 : 0;
    const y = level * upperFloorY;
    if (Math.abs(y - previousFloorY) > 0.42) return null;
    if (
        x >= (level ? 6.5 + clearance : wingSpineBounds[0]) &&
        x <= 32.5 - clearance &&
        z >= northDoor + clearance &&
        z <= southDoor - clearance
    )
        return y;
    const entryX = level ? 11.8 : 8.3;
    if (Math.abs(x - entryX) <= 1.25 && z >= southDoor - clearance - 0.01 && z <= southDoor) return y;
    for (const room of wingRooms) {
        if (room.floor !== level) continue;
        const [x0, x1, z0, z1] = room.bounds;
        if (Math.abs(x - room.door[0]) <= doorHalf - clearance && Math.abs(z - room.door[1]) <= clearance + 0.012)
            return y;
        if (!inside(x, z, [x0 + clearance, x1 - clearance, z0 + clearance, z1 - clearance])) continue;
        return fittings[room.id].some(
            (f) => Math.abs(x - f.x) < f.width / 2 + 0.21 && Math.abs(z - f.z) < f.depth / 2 + 0.21,
        )
            ? null
            : y;
    }
    return null;
}
export function wingRoomAt(x: number, z: number, floorY: number): WingRoomId | 'promenade' | 'stair' | null {
    if (inside(x, z, wingStairBounds) && stairSurface(x, z) !== null) return 'stair';
    const level = floorY >= upperFloorY / 2 ? 1 : 0;
    const room = wingRooms.find((r) => r.floor === level && inside(x, z, r.bounds));
    if (room) return room.id;
    return inside(x, z, wingSpineBounds) && (!level || x >= 6.5) ? 'promenade' : null;
}

type Surface = 'plaster' | 'floor' | 'stone' | 'timber' | 'bronze' | 'lamp';
type Finish = Record<Surface, Material>;
const palette: Record<WingRoomId, { wall: string; stone: string; floor: string; wood: string }> = {
    rhythm: { wall: '#d9c4a9', stone: '#ab8262', floor: '#b9a58c', wood: '#71513d' },
    material: { wall: '#dfceb8', stone: '#976b50', floor: '#c6b5a2', wood: '#85593b' },
    sculpture: { wall: '#d0bc9c', stone: '#8c7967', floor: '#b0a291', wood: '#694e3c' },
    light: { wall: '#bcb9a7', stone: '#858877', floor: '#b6b3a6', wood: '#625345' },
    landscape: { wall: '#c6d0c3', stone: '#83928a', floor: '#b1b6aa', wood: '#705845' },
    legacy: { wall: '#cec4b7', stone: '#918175', floor: '#b8a995', wood: '#63432f' },
};
function materials(stoneMap?: Texture, floorMap?: Texture): Finish {
    const pbr = (name: string, roughness: number, metalness = 0, map?: Texture) => {
        const m = new MeshStandardMaterial({ vertexColors: true, roughness, metalness, map: map ?? null });
        m.name = name;
        return m;
    };
    return {
        plaster: pbr('Enlucido de galería', 0.84),
        floor: pbr('Piedra de pavimento', 0.43, 0, floorMap),
        stone: pbr('Travertino de los vanos', 0.78, 0, stoneMap),
        timber: pbr('Listones de nogal', 0.59),
        bronze: pbr('Bronce patinado', 0.42, 0.38),
        lamp: new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide }),
    };
}
const origin = new Vector3(),
    scale = new Vector3(1, 1, 1),
    rotation = new Quaternion(),
    matrix = new Matrix4();
const up = new Vector3(0, 1, 0);
class Section {
    private bins = new Map<Surface, BufferGeometry[]>();
    constructor(
        private finish: Finish,
        private room?: WingRoom,
    ) {}
    piece(g: BufferGeometry, kind: Surface, color: string, x: number, y: number, z: number, q?: Quaternion) {
        matrix.compose(origin.set(x, y, z), q ?? rotation.identity(), scale);
        g.applyMatrix4(matrix);
        if (g.index) {
            const flat = g.toNonIndexed();
            g.dispose();
            g = flat;
        }
        const pos = g.getAttribute('position'),
            uv = g.getAttribute('uv'),
            normals = g.getAttribute('normal');
        const rgb = new Color(color),
            values = new Float32Array(pos.count * 3);
        const r = this.room,
            base = (r?.floor ?? 0) * upperFloorY;
        for (let i = 0; i < pos.count; i++) {
            const px = pos.getX(i),
                py = pos.getY(i),
                pz = pos.getZ(i);
            const nx = Math.abs(normals.getX(i)),
                ny = Math.abs(normals.getY(i));
            if (uv) {
                if (ny > 0.7) uv.setXY(i, px * 0.4, pz * 0.4);
                else uv.setXY(i, (nx > 0.7 ? pz : px) * 0.4, py * 0.4);
            }
            let shade = 1;
            if (r && (kind === 'plaster' || kind === 'floor')) {
                const [a, b, c, d] = r.bounds,
                    local = py - base;
                if (kind === 'plaster') {
                    const nearEnd = Math.min(Math.max(px - a, b - px), Math.max(pz - c, d - pz));
                    shade = 0.81 + Math.min(Math.max(local, 0), 2.8) * 0.052 + 0.025 * Math.cos(nearEnd * 1.5);
                    for (const mount of wingMounts) {
                        if (mount.room !== r.id) continue;
                        const dx = px - mount.position[0],
                            dz = pz - mount.position[2];
                        const depth = dx * Math.sin(mount.yaw) + dz * Math.cos(mount.yaw);
                        if (Math.abs(depth) > 0.4) continue;
                        const side = dx * Math.cos(mount.yaw) - dz * Math.sin(mount.yaw);
                        const extent = 0.66 + (4.1 - local) * 0.24;
                        shade += 0.3 * Math.exp(-((side / extent) ** 2 + ((local - 2.45) / 1.55) ** 2));
                    }
                } else {
                    const edge = Math.min(px - a, b - px, pz - c, d - pz);
                    shade = 0.78 + Math.min(Math.max(edge, 0), 1.25) * 0.12;
                    for (const f of fittings[r.id]) {
                        const ex = Math.max(Math.abs(px - f.x) - f.width * 0.4, 0),
                            ez = Math.max(Math.abs(pz - f.z) - f.depth * 0.4, 0);
                        shade -= 0.2 * Math.exp(-(ex * ex + ez * ez) * 2.6);
                    }
                }
            }
            values[i * 3] = rgb.r * shade;
            values[i * 3 + 1] = rgb.g * shade;
            values[i * 3 + 2] = rgb.b * shade;
        }
        g.setAttribute('color', new Float32BufferAttribute(values, 3));
        const bucket = this.bins.get(kind) ?? [];
        bucket.push(g);
        this.bins.set(kind, bucket);
    }
    box(
        kind: Surface,
        color: string,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        detail = false,
    ) {
        const segments = (v: number) => (detail ? Math.max(1, Math.ceil(v / 0.68)) : 1);
        this.piece(new BoxGeometry(w, h, d, segments(w), segments(h), segments(d)), kind, color, x, y, z);
    }
    beam(kind: Surface, color: string, a: Point, b: Point, width: number, depth = width) {
        const delta = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const length = delta.length();
        if (length < 0.001) return;
        const q = new Quaternion().setFromUnitVectors(up, delta.normalize());
        this.piece(
            new BoxGeometry(width, length, depth),
            kind,
            color,
            (a[0] + b[0]) / 2,
            (a[1] + b[1]) / 2,
            (a[2] + b[2]) / 2,
            q,
        );
    }
    post(kind: Surface, color: string, x: number, y: number, z: number, r: number, h: number, sides = 16) {
        this.piece(new CylinderGeometry(r, r, h, sides), kind, color, x, y, z);
    }
    finishInto(parent: Group, name: string) {
        const group = new Group();
        group.name = name;
        for (const [key, parts] of this.bins) {
            const geometry = mergeGeometries(parts);
            parts.forEach((g) => g.dispose());
            geometry.computeBoundingSphere();
            const mesh = new Mesh(geometry, this.finish[key]);
            mesh.name = name + ' · ' + key;
            group.add(mesh);
        }
        parent.add(group);
    }
}
const dark = '#493c35',
    gold = '#a3875e',
    lamp = '#ffe8b8';
function galleryDoor(section: Section, r: WingRoom, h: number, color: string) {
    const [dx, dz] = r.door,
        [x0, x1] = r.bounds,
        isNorth = dz === northDoor;
    const thick = 0.19,
        y0 = r.floor * upperFloorY,
        spring = 2.48,
        rise = 0.72;
    const centerZ = dz + (isNorth ? -1 : 1) * 0.02;
    for (const [a, b] of [
        [x0, dx - doorHalf],
        [dx + doorHalf, x1],
    ]) {
        section.box('plaster', color, (a + b) / 2, y0 + h / 2, centerZ, b - a, h, thick, true);
        section.box('stone', '#a89b85', (a + b) / 2, y0 + 0.12, centerZ, b - a, 0.24, thick + 0.05);
    }
    const opening = new Shape();
    opening.moveTo(-doorHalf, spring);
    for (let i = 0; i <= 24; i++) {
        const theta = Math.PI - (i * Math.PI) / 24;
        opening.lineTo(Math.cos(theta) * doorHalf, spring + rise * Math.sin(theta));
    }
    opening.lineTo(doorHalf, h);
    opening.lineTo(-doorHalf, h);
    opening.closePath();
    section.piece(
        new ExtrudeGeometry(opening, { depth: thick, bevelEnabled: false }),
        'plaster',
        color,
        dx,
        y0,
        centerZ - thick / 2,
    );
    // A tapered stone archivolt follows the opening on both faces of the reveal.
    const arch = new Shape();
    for (let i = 0; i <= 24; i++) {
        const t = Math.PI - (i * Math.PI) / 24,
            x = Math.cos(t) * doorHalf,
            y = spring + Math.sin(t) * rise;
        if (i === 0) arch.moveTo(x, y);
        else arch.lineTo(x, y);
    }
    for (let i = 24; i >= 0; i--) {
        const t = Math.PI - (i * Math.PI) / 24;
        arch.lineTo(Math.cos(t) * (doorHalf + 0.15), spring + Math.sin(t) * (rise + 0.17));
    }
    arch.closePath();
    section.piece(
        new ExtrudeGeometry(arch, { depth: 0.34, bevelEnabled: false }),
        'stone',
        '#b8a083',
        dx,
        y0,
        centerZ - 0.17,
    );
    for (const dir of [-1, 1]) {
        section.box('stone', '#b8a083', dx + dir * (doorHalf + 0.075), y0 + spring / 2, centerZ, 0.15, spring, 0.34);
        section.box('bronze', gold, dx + dir * (doorHalf + 0.075), y0 + spring - 0.055, centerZ, 0.2, 0.06, 0.37);
    }
}

function addBench(s: Section, f: Fitting, y: number, wood: string) {
    const { x, z, width: w, depth: d } = f;
    for (const offset of [-w * 0.31, w * 0.31]) {
        s.box('bronze', dark, x + offset, y + 0.17, z, 0.1, 0.34, d * 0.65);
        s.box('bronze', dark, x + offset, y + 0.035, z, 0.25, 0.07, d * 0.8);
    }
    s.box('bronze', dark, x, y + 0.31, z, w - 0.25, 0.1, 0.16);
    for (let i = 0; i < 5; i++) s.box('timber', wood, x, y + 0.425, z - d / 2 + (d * (i + 0.5)) / 5, w, 0.14, d * 0.18);
}
function addModelTable(s: Section, f: Fitting, y: number) {
    const { x, z, width: w, depth: d } = f;
    s.box('stone', '#85735f', x, y + 0.37, z, w - 0.22, 0.74, d - 0.22);
    s.box('timber', '#69462e', x, y + 0.78, z, w, 0.1, d);
    s.box('stone', '#c9ad82', x, y + 0.85, z, w - 0.13, 0.04, d - 0.13);
    // Small architectural study of the connected court, original hall and two-storey wing.
    s.post('stone', '#e1cba5', x - 0.67, y + 1.02, z + 0.14, 0.39, 0.32, 40);
    s.post('stone', '#efe1c6', x - 0.67, y + 1.19, z + 0.14, 0.42, 0.05, 40);
    s.post('bronze', '#715f4e', x - 0.67, y + 1.23, z + 0.14, 0.18, 0.04, 28);
    s.box('stone', '#dfceb0', x - 0.19, y + 0.99, z + 0.02, 0.7, 0.23, 0.36);
    s.box('stone', '#cfb592', x + 0.49, y + 1.08, z - 0.09, 0.84, 0.41, 0.76);
    s.box('stone', '#eddbc0', x + 0.49, y + 1.3, z - 0.09, 0.9, 0.04, 0.81);
    for (let i = 0; i < 3; i++) s.box('bronze', '#a58d6e', x + 0.17 + i * 0.3, y + 1.345, z - 0.1, 0.04, 0.06, 0.76);
}

const roomHeight = 4.24;

// Each gallery uses a half-wall on its own side of a shared partition. The two
// finished faces can take different pigments without sharing coplanar surfaces.
function roomEnclosure(section: Section, room: WingRoom) {
    const [x0, x1, z0, z1] = room.bounds;
    const x = (x0 + x1) / 2,
        z = (z0 + z1) / 2,
        w = x1 - x0,
        d = z1 - z0;
    const y = room.floor * upperFloorY,
        colors = palette[room.id];
    const back = room.door[1] === northDoor ? z0 : z1;
    const facing = back === z0 ? 1 : -1;
    section.box('floor', colors.floor, x, y - 0.12, z, w, 0.24, d, true);
    section.box('plaster', colors.wall, x, y + roomHeight / 2, back + facing * 0.05, w, roomHeight, 0.1, true);
    section.box('stone', colors.stone, x, y + 0.09, back + facing * 0.07, w, 0.18, 0.14);
    for (const side of [-1, 1]) {
        const edge = side < 0 ? x0 : x1;
        section.box('plaster', colors.wall, edge - side * 0.05, y + roomHeight / 2, z, 0.1, roomHeight, d, true);
        section.box('stone', colors.stone, edge - side * 0.07, y + 0.09, z, 0.14, 0.18, d);
        section.box('bronze', gold, edge - side * 0.075, y + 0.19, z, 0.14, 0.016, d);
    }
    galleryDoor(section, room, roomHeight, colors.wall);
    // Flush bronze expansion joints and a mineral perimeter band trace the wall bases.
    for (let along = x0 + 1.65; along < x1 - 0.4; along += 1.65)
        section.box('stone', colors.stone, along, y + 0.002, z, 0.012, 0.004, d - 0.35);
    for (let along = z0 + 1.65; along < z1 - 0.4; along += 1.65)
        section.box('stone', colors.stone, x, y + 0.002, along, w - 0.35, 0.004, 0.012);
    for (const side of [-1, 1]) {
        section.box('bronze', gold, x + side * (w / 2 - 0.34), y + 0.003, z, 0.018, 0.006, d - 0.67);
        section.box('bronze', gold, x, y + 0.003, z + side * (d / 2 - 0.34), w - 0.67, 0.006, 0.018);
    }
}
function lightTracks(section: Section, room: WingRoom) {
    const y = room.floor * upperFloorY;
    const [x0, x1, z0, z1] = room.bounds,
        back = room.door[1] === northDoor ? z0 + 1.1 : z1 - 1.1;
    section.box('bronze', dark, (x0 + x1) / 2, y + 3.65, back, x1 - x0 - 2.1, 0.05, 0.055);
    for (const x of [x0 + 1.1, x1 - 1.1])
        section.box('bronze', dark, x, y + 3.65, (z0 + z1) / 2, 0.055, 0.05, z1 - z0 - 2.15);
    for (const mount of wingMounts.filter((m) => m.room === room.id)) {
        const [x, , z] = mount.position;
        const nx = Math.sin(mount.yaw),
            nz = Math.cos(mount.yaw);
        const source: Point = [x + nx * 0.94, y + 3.53, z + nz * 0.94];
        const lens: Point = [x + nx * 0.78, y + 3.35, z + nz * 0.78];
        section.post('bronze', dark, source[0], y + 3.59, source[2], 0.033, 0.11);
        section.beam('bronze', '#403b35', source, lens, 0.17, 0.19);
        section.beam('lamp', lamp, lens, [x + nx * 0.772, y + 3.34, z + nz * 0.772], 0.115, 0.135);
    }
}
function ceiling(section: Section, room: WingRoom) {
    const [x0, x1, z0, z1] = room.bounds,
        x = (x0 + x1) / 2,
        z = (z0 + z1) / 2,
        w = x1 - x0,
        d = z1 - z0;
    const top = room.floor * upperFloorY + roomHeight,
        c = palette[room.id];
    // Upper galleries receive glazed monitors above actual cutouts in the roof slab.
    if (room.floor === 1) {
        const sw = w * (room.id === 'landscape' ? 0.55 : 0.38),
            sd = d * 0.42;
        const side = (w - sw) / 2,
            end = (d - sd) / 2;
        for (const sign of [-1, 1]) {
            section.box('stone', '#b7b3a6', x + (sign * (sw + side)) / 2, top + 0.11, z, side, 0.22, d);
            section.box('stone', '#b7b3a6', x, top + 0.11, z + (sign * (sd + end)) / 2, sw, 0.22, end);
            section.box('stone', c.stone, x + sign * (sw / 2 + 0.055), top + 0.25, z, 0.11, 0.56, sd + 0.22);
            section.box('stone', c.stone, x, top + 0.25, z + sign * (sd / 2 + 0.055), sw, 0.56, 0.11);
        }
        section.box('lamp', room.id === 'light' ? '#e6f0e1' : '#f4eee0', x, top + 0.46, z, sw, 0.06, sd);
        const panes = Math.ceil(sw / 1.2);
        for (let i = 0; i <= panes; i++)
            section.box('bronze', '#655f50', x - sw / 2 + (i * sw) / panes, top + 0.4, z, 0.065, 0.12, sd + 0.11);
        section.box('bronze', '#655f50', x, top + 0.39, z, sw, 0.14, 0.065);
    } else {
        section.box('plaster', '#cfc7b8', x, top + 0.09, z, w, 0.18, d);
    }

    // Rhythm and music repeat timber ribs; sculpture uses deep coffered bays;
    // the colour gallery wraps a dropped ceiling raft in a continuous cove.
    if (room.id === 'rhythm' || room.id === 'legacy') {
        const count = room.id === 'legacy' ? 15 : 9;
        for (let i = 0; i < count; i++) {
            const bx = x0 + ((i + 0.5) * w) / count;
            if (room.floor && Math.abs(bx - x) < w * 0.2) continue;
            section.box('timber', c.wood, bx, top - 0.105, z, 0.09, 0.21, d - 0.32);
        }
    } else if (room.id === 'sculpture') {
        for (let i = 1; i <= 5; i++)
            section.box('stone', '#b2a28a', x0 + (i * w) / 6, top - 0.115, z, 0.23, 0.23, d - 0.2);
        for (let i = 1; i <= 2; i++)
            section.box('stone', '#b2a28a', x, top - 0.105, z0 + (i * d) / 3, w - 0.2, 0.21, 0.21);
    } else if (room.id === 'material') {
        section.box('stone', '#aa8f77', x, top - 0.16, z, w - 2.3, 0.26, d - 2.3);
        for (const dir of [-1, 1]) {
            section.box('lamp', '#ffe6b8', x + dir * (w / 2 - 1.12), top - 0.17, z, 0.06, 0.045, d - 2.18);
            section.box('lamp', '#ffe6b8', x, top - 0.17, z + dir * (d / 2 - 1.12), w - 2.18, 0.045, 0.06);
        }
    }
    for (const dir of [-1, 1]) {
        section.box('stone', c.stone, x + dir * (w / 2 - 0.17), top - 0.13, z, 0.27, 0.26, d - 0.2);
        section.box('stone', c.stone, x, top - 0.13, z + dir * (d / 2 - 0.17), w - 0.2, 0.26, 0.27);
    }
}
function plaque(root: Group, room: WingRoom) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#574333';
    ctx.fillRect(0, 0, 640, 128);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fbf0ce';
    ctx.font = '45px Georgia, serif';
    ctx.fillText(room.title, 320, 64, 585);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const label = new Mesh(new PlaneGeometry(2.58, 0.5), new MeshBasicMaterial({ map: texture, toneMapped: false }));
    const isNorth = room.door[1] === northDoor;
    label.position.set(room.door[0], room.floor * upperFloorY + 3.66, room.door[1] + (isNorth ? 0.135 : -0.135));
    label.rotation.y = isNorth ? 0 : Math.PI;
    label.name = room.title;
    root.add(label);
}
function promenade(section: Section, floor: 0 | 1) {
    const x0 = floor ? 6.5 : 4.57,
        x1 = 32.5,
        z = spineZ,
        y = floor * upperFloorY;
    const x = (x0 + x1) / 2,
        w = x1 - x0;
    section.box('floor', '#b6a78e', x, y - 0.11, z, w, 0.22, 3);
    section.box('stone', '#c5b7a1', x, y + 4.36, z, w, 0.24, 3);
    for (const dz of [-1.05, 1.05]) {
        section.box('bronze', gold, x, y + 0.004, z + dz, w, 0.008, 0.027);
        section.box('bronze', dark, x, y + 4.19, z + dz, w, 0.085, 0.07);
        section.box('lamp', '#ffeac7', x, y + 4.135, z + dz, w - 0.4, 0.023, 0.025);
    }
    for (let bx = x0 + 0.5; bx < x1; bx += 2) {
        section.box('stone', '#9e907b', bx, y + 0.002, z, 0.012, 0.004, 2.95);
        section.box('timber', '#8d7054', bx, y + 4.16, z, 0.14, 0.16, 3);
    }
    section.box('stone', '#cabaa3', x1 - 0.08, y + 2.15, z, 0.16, 4.3, 3);
    if (floor) section.box('stone', '#c3b197', x0 + 0.08, y + 2.15, z, 0.16, 4.3, 3);
    else {
        // Short enclosed bridge protects the complete threshold between buildings.
        for (const sz of [northDoor, southDoor])
            section.box('stone', '#c8b79d', (6.5 + x0) / 2, y + 1.98, sz, 6.5 - x0, 3.96, 0.17);
        section.box('stone', '#c8b79d', (6.5 + x0) / 2, y + 4.09, z, 6.5 - x0, 0.28, 3);
    }
}
function stairHall(section: Section) {
    const [x0, x1, z0, z1] = wingStairBounds,
        w = x1 - x0,
        d = z1 - z0;
    const cx = (x0 + x1) / 2,
        cz = (z0 + z1) / 2;
    section.box('floor', '#b6a78e', cx, -0.11, cz, w, 0.22, d);
    section.box('stone', '#beb09c', cx, 8.91, cz, w, 0.24, d);
    for (const x of [x0, x1]) section.box('plaster', '#cfc2ab', x, 4.4, cz, 0.16, 8.8, d);
    section.box('stone', '#ab9c84', cx, 1.79, z1, w, 3.58, 0.16);
    section.box('stone', '#a79984', cx, 8.23, z1, w, 1.2, 0.16);
    // Full-height glazing lights the turn between the two runs.
    for (let i = 0; i <= 7; i++) {
        const x = x0 + 0.12 + (i * (w - 0.24)) / 7;
        section.box('bronze', '#6f6253', x, 5.6, z1, 0.075, 4.04, 0.14);
        if (i < 7)
            section.box('lamp', '#cbdfde', x + (w - 0.24) / 14, 5.6, z1 + 0.03, (w - 0.24) / 7 - 0.07, 4.02, 0.035);
    }
    section.box('bronze', '#6f6253', cx, 5.63, z1, w, 0.09, 0.2);
    for (const [level, opening] of [
        [0, 8.3],
        [1, 11.8],
    ]) {
        for (const [a, b] of [
            [x0, opening - 1.51],
            [opening + 1.51, x1],
        ]) {
            section.box('stone', '#b9a890', (a + b) / 2, level * upperFloorY + 2.12, z0, b - a, 4.24, 0.16);
        }
        section.box('stone', '#b9a890', opening, level * upperFloorY + 3.77, z0, 3.02, 0.94, 0.16);
    }
    const turnZ = -4.7,
        run = turnZ - z0,
        flightW = 3.05,
        count = 14,
        depth = run / count;
    const landingWidth = 13.35 - 6.75;
    section.box('stone', '#b9a990', 10.05, 2.14, (turnZ + z1) / 2, landingWidth, 0.22, z1 - turnZ);
    for (const [x, topFirst] of [
        [8.3, false],
        [11.8, true],
    ] as const) {
        const h0 = topFirst ? 4.5 : 0,
            h1 = 2.25;
        // A structural waist runs below the individual treads, leaving the stairwell open.
        section.beam('stone', '#b6a68e', [x, h0 - 0.25, z0], [x, h1 - 0.25, turnZ], flightW, 0.31);
        for (let i = 0; i < count; i++) {
            const z = z0 + (i + 0.5) * depth,
                h = h0 + ((h1 - h0) * (i + 0.5)) / count;
            section.box('stone', '#c7b89e', x, h - 0.105, z, flightW, 0.21, depth + 0.003);
            section.box(
                'bronze',
                '#a08056',
                x,
                h + 0.001,
                z + (topFirst ? 1 : -1) * depth * 0.405,
                flightW - 0.11,
                0.005,
                0.021,
            );
        }
        for (const side of [-1, 1]) {
            const px = x + side * (flightW / 2 - 0.07);
            section.beam('bronze', '#755b43', [px, h0 + 0.91, z0], [px, h1 + 0.91, turnZ], 0.06);
            section.beam('bronze', '#9d8769', [px, h0 + 0.47, z0], [px, h1 + 0.47, turnZ], 0.024);
            for (let i = 0; i <= 7; i++) {
                const t = i / 7,
                    base = h0 + (h1 - h0) * t;
                section.post('bronze', '#816c53', px, base + 0.43, z0 + run * t, 0.023, 0.9, 8);
            }
        }
    }
    for (const x of [6.85, 13.26]) {
        section.beam('bronze', '#755b43', [x, 3.16, turnZ], [x, 3.16, z1 - 0.2], 0.06);
        section.post('bronze', '#816c53', x, 2.69, z1 - 0.2, 0.024, 0.9, 8);
    }
}
export function buildWings(stoneMap?: Texture, floorMap?: Texture): Group {
    const root = new Group();
    root.name = 'Alas de exposición';
    const finish = materials(stoneMap, floorMap);
    for (const room of wingRooms) {
        const section = new Section(finish, room);
        roomEnclosure(section, room);
        ceiling(section, room);
        lightTracks(section, room);
        for (const fitting of fittings[room.id]) {
            const base = room.floor * upperFloorY;
            if (fitting.kind === 'bench') addBench(section, fitting, base, palette[room.id].wood);
            else addModelTable(section, fitting, base);
        }
        section.finishInto(root, room.title);
        plaque(root, room);
    }
    for (const floor of [0, 1] as const) {
        const section = new Section(finish);
        promenade(section, floor);
        section.finishInto(root, floor ? 'Galería superior' : 'Galería de enlace');
    }
    const stairs = new Section(finish);
    stairHall(stairs);
    stairs.finishInto(root, 'Escalera de doble tramo');
    return root;
}
