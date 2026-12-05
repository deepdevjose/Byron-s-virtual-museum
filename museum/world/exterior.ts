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
    Material,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Quaternion,
    RepeatWrapping,
    Shape,
    SRGBColorSpace,
    Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = [number, number];
const up = new Vector3(0, 1, 0);

function seeded(seed: number) {
    return () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

function canvasMap(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    paint(ctx);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}

// Repeatable mineral grain, soft variation and tiny sediment pockets at meter scale.
function limestone() {
    const random = seeded(1941);
    const texture = canvasMap(256, 256, (ctx) => {
        const image = ctx.createImageData(256, 256);
        for (let y = 0; y < 256; y++) {
            for (let x = 0; x < 256; x++) {
                const i = (y * 256 + x) * 4;
                const grain = (random() - 0.5) * 11;
                const bed =
                    2.7 * Math.sin((y * Math.PI) / 32 + Math.sin((x * Math.PI) / 128)) +
                    1.8 * Math.sin(((x + y) * Math.PI) / 64);
                image.data[i] = 211 + grain + bed;
                image.data[i + 1] = 197 + grain + bed;
                image.data[i + 2] = 172 + grain + bed;
                image.data[i + 3] = 255;
            }
        }
        ctx.putImageData(image, 0, 0);
        for (let i = 0; i < 1600; i++) {
            ctx.fillStyle = i % 4 ? 'rgba(100,85,68,.12)' : 'rgba(255,247,221,.55)';
            ctx.fillRect(random() * 256, random() * 256, 0.6 + random() * 2, 0.4 + random());
        }
    });
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(0.63, 0.63);
    return texture;
}

function signage() {
    const map = canvasMap(1536, 384, (ctx) => {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '91px Georgia, "Times New Roman", serif';
        for (const [label, y] of [
            ['MUSEO VIRTUAL', 120],
            ['BYRON GÁLVEZ', 228],
        ] as const) {
            ctx.fillStyle = '#f1e5c5';
            ctx.fillText(label, 769, y + 3);
            ctx.fillStyle = '#443d31';
            ctx.fillText(label, 768, y);
        }
    });
    return new MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
    });
}

function reflectedGarden() {
    // Peripheral panes have a static reflection of the gardens across the forecourt.
    // The open central portal exposes the actual 3D atrium as visitors approach.
    const random = seeded(2009);
    const map = canvasMap(768, 384, (ctx) => {
        const sky = ctx.createLinearGradient(0, 0, 0, 384);
        sky.addColorStop(0, '#96b5bf');
        sky.addColorStop(0.48, '#aabbad');
        sky.addColorStop(0.65, '#617460');
        sky.addColorStop(1, '#615f4e');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, 768, 384);
        for (let i = 0; i < 550; i++) {
            const x = random() * 768;
            const base = 205 - 38 * Math.cos(x / 71) - 14 * Math.sin(x / 20);
            const y = base + random() * 120;
            ctx.fillStyle = i % 4 ? 'rgba(36,54,45,.20)' : 'rgba(94,104,70,.42)';
            ctx.beginPath();
            ctx.ellipse(x, y, 4 + random() * 19, 2 + random() * 11, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    });
    return new MeshBasicMaterial({ map, transparent: true, opacity: 0.62, depthWrite: false, side: DoubleSide });
}

function arc(rx: number, rz: number, start: number, end: number, segments = 50, cz = 0): Point[] {
    return Array.from({ length: segments + 1 }, (_, i) => {
        const a = start + ((end - start) * i) / segments;
        return [Math.sin(a) * rx, cz + Math.cos(a) * rz];
    });
}

function wedge(points: Point[], bottom: number, top: number) {
    const shape = new Shape();
    points.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
    shape.closePath();
    const geo = new ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2).translate(0, bottom, 0);
    return geo;
}

// Project stone grain in world meters, including on the changing facade bearings.
function architecturalUV(geo: BufferGeometry) {
    const pos = geo.getAttribute('position');
    const normal = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
            y = pos.getY(i),
            z = pos.getZ(i);
        const nx = normal.getX(i),
            nz = normal.getZ(i);
        if (Math.abs(normal.getY(i)) > 0.65) uv.setXY(i, x, z);
        else uv.setXY(i, x * nz - z * nx, y);
    }
    return geo;
}

class Masonry {
    private batches = new Map<Material, BufferGeometry[]>();

    add(mat: Material, geo: BufferGeometry, worldUV = true) {
        if (worldUV) architecturalUV(geo);
        const expanded = geo.index ? geo.toNonIndexed() : geo;
        if (expanded !== geo) geo.dispose();
        const batch = this.batches.get(mat) ?? [];
        batch.push(expanded);
        this.batches.set(mat, batch);
    }

    box(mat: Material, x: number, y: number, z: number, width: number, height: number, depth: number, yaw = 0) {
        this.add(mat, new BoxGeometry(width, height, depth).rotateY(yaw).translate(x, y, z));
    }

    bar(mat: Material, a: Vector3, b: Vector3, r0: number, r1 = r0, sides = 8) {
        const direction = b.clone().sub(a);
        const geo = new CylinderGeometry(r1, r0, direction.length(), sides, 1);
        geo.applyMatrix4(
            new Matrix4().compose(
                a.clone().lerp(b, 0.5),
                new Quaternion().setFromUnitVectors(up, direction.normalize()),
                new Vector3(1, 1, 1),
            ),
        );
        this.add(mat, geo);
    }

    finish(group: Group) {
        for (const [mat, geometries] of this.batches) {
            const merged = mergeGeometries(geometries)!;
            const mesh = new Mesh(merged, mat);
            mesh.name = mat.name;
            group.add(mesh);
            geometries.forEach((g) => g.dispose());
        }
        this.batches.clear();
    }
}

function mineral(name: string, color: string, map?: CanvasTexture) {
    const mat = new MeshStandardMaterial({ color, map, roughness: 0.84 });
    mat.name = name;
    return mat;
}

function curvedEntrance(bank: Masonry, group: Group, stone: CanvasTexture) {
    const warm = mineral('Caliza cortada', '#e7dfcc', stone);
    const light = mineral('Canto de cantera', '#fff4db', stone);
    const ash = mineral('Sombra bajo marquesina', '#bcaf94', stone);
    const dark = mineral('Juntas rehundidas', '#706c5d', stone);
    const bronze = mineral('Carpintería bronce', '#514d40');
    bronze.roughness = 0.48;
    bronze.metalness = 0.38;
    const radius = 1.38;
    const ring = (rx: number, rz: number, ix: number, iz: number) => [
        ...arc(rx, rz, -radius, radius),
        ...arc(ix, iz, radius, -radius),
    ];
    bank.add(ash, wedge(ring(10.85, 11.43, 8.08, 5.85), 6.07, 6.14));
    bank.add(warm, wedge(ring(10.85, 11.43, 8.08, 5.85), 6.14, 6.82));
    bank.add(light, wedge(ring(10.88, 11.46, 8.05, 5.82), 6.8, 6.85));
    for (let i = -10; i <= 10; i++) {
        const a = i * 0.125;
        const point = (rx: number, rz: number, y: number) => new Vector3(rx * Math.sin(a), y, rz * Math.cos(a));
        bank.bar(dark, point(10.83, 11.42, 6.12), point(10.83, 11.42, 6.81), 0.014, 0.014, 5);
        bank.bar(dark, point(10.8, 11.39, 6.069), point(8.1, 5.9, 6.069), 0.012, 0.012, 5);
    }
    // Continuous structural columns, circular formwork lips and recessed footings.
    for (const [x, z, r] of [
        [-5.08, 8.16, 0.69],
        [5.08, 8.16, 0.69],
        [-8.02, 4.82, 0.46],
        [8.02, 4.82, 0.46],
    ]) {
        bank.bar(ash, new Vector3(x, -0.78, z), new Vector3(x, 6.12, z), r, r, 32);
        for (const y of [1.74, 3.55, 5.36]) {
            bank.bar(dark, new Vector3(x, y - 0.007, z), new Vector3(x, y + 0.007, z), r + 0.005, r + 0.005, 32);
        }
    }
    // Slightly faceted, full-height screen with a permanent double doorway.
    const glass = reflectedGarden();
    const windowZ = (x: number) => 8.58 - 0.055 * x * x;
    const bays = [-6.45, -5.21, -4.02, -2.88, -1.75, 0, 1.75, 2.88, 4.02, 5.21, 6.45];
    for (let i = 0; i < bays.length - 1; i++) {
        const a = bays[i],
            b = bays[i + 1],
            za = windowZ(a),
            zb = windowZ(b);
        const angle = -Math.atan2(zb - za, b - a);
        const width = Math.hypot(b - a, zb - za);
        const door = a >= -1.75 && b <= 1.75;
        const bottom = door ? 2.77 : 0.05;
        const top = 6.06;
        const pane = new PlaneGeometry(width, top - bottom);
        const uv = pane.getAttribute('uv');
        for (let j = 0; j < uv.count; j++) {
            uv.setXY(j, (a + uv.getX(j) * (b - a) + 6.45) / 12.9, (bottom + uv.getY(j) * (top - bottom)) / top);
        }
        pane.rotateY(angle).translate((a + b) / 2, (top + bottom) / 2, (za + zb) / 2);
        bank.add(glass, pane, false);
        for (const y of door ? [2.78, 4.55, 6.02] : [0.08, 2.78, 4.55, 6.02]) {
            bank.box(bronze, (a + b) / 2, y, (za + zb) / 2 + 0.035, width, 0.075, 0.13, angle);
        }
    }
    for (const x of bays) {
        const bottom = x === 0 ? 2.78 : -0.04;
        bank.box(bronze, x, (6.12 + bottom) / 2, windowZ(x) + 0.04, 0.09, 6.12 - bottom, 0.14);
    }
    // Twin lateral volumes follow the same radius vocabulary as the atrium.
    const wingZ = (x: number) => 6.5 + 1.45 * Math.sin((x - 6.3) * 0.24);
    for (const sign of [-1, 1]) {
        const wing: Point[] = [];
        for (let i = 0; i <= 17; i++) {
            const x = 5.85 + i * 0.93;
            wing.push([sign * x, wingZ(x)]);
        }
        const footprint = (offset: number): Point[] => [
            ...wing.map(([x, z]): Point => [x, z + offset]),
            [sign * 21.65, -1.6],
            [sign * 8.15, -1.6],
            ...arc(8.15, 8.15, Math.PI / 2, Math.asin(5.85 / 8.15), 16)
                .map(([x, z]): Point => [sign * x, z]),
        ];
        bank.add(warm, wedge(footprint(0), -0.8, 4.57));
        bank.add(dark, wedge(footprint(0.11), 4.52, 4.6));
        bank.add(light, wedge(footprint(0.38), 4.6, 4.89));
        for (let i = 1; i < wing.length - 1; i += 2) {
            const [x, z] = wing[i];
            bank.bar(ash, new Vector3(x, -0.76, z + 0.012), new Vector3(x, 4.51, z + 0.012), 0.012, 0.012, 5);
            for (const y of [1.12, 2.87, 4.03]) {
                bank.bar(
                    ash,
                    new Vector3(x + 0.12, y, z + 0.016),
                    new Vector3(x + 0.12, y, z + 0.032),
                    0.025,
                    0.025,
                    7,
                );
            }
        }
    }
    // Bent text carrier follows the wall face, so grazing views never expose a floating plaque.
    const width = 7.9,
        height = 2.1,
        center = 11.72;
    const plate = new PlaneGeometry(width, height, 48, 1);
    const pos = plate.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
        const x = center + pos.getX(i);
        pos.setXYZ(i, x, 2.55 + pos.getY(i), wingZ(x) + 0.052);
    }
    const lettering = new Mesh(plate, signage());
    lettering.name = 'Letras en la cantera';
    group.add(lettering);
}

function forecourt(bank: Masonry, stone: CanvasTexture) {
    const fill = mineral('Terreno ajardinado', '#777258', stone);
    const edge = mineral('Cantos de escalinata', '#d9c8ac', stone);
    const deep = mineral('Lecho de juntas', '#716a58', stone);
    const pave = mineral('Losas de caliza', '#efdfc3', stone);
    const random = seeded(1509);
    // The paving pattern remains in world coordinates across the ramp and landings.
    const pavers = canvasMap(512, 512, (ctx) => {
        ctx.fillStyle = '#928b78';
        ctx.fillRect(0, 0, 512, 512);
        for (let j = 0; j < 4; j++)
            for (let i = -1; i < 4; i++) {
                const x = i * 128 + (j % 2) * 64,
                    y = j * 128;
                const tone = Math.round(random() * 14);
                ctx.fillStyle = `rgb(${210 + tone},${200 + tone},${181 + tone})`;
                ctx.fillRect(x + 1.1, y + 1.1, 126.1, 126.1);
                ctx.fillStyle = 'rgba(255,250,219,.52)';
                ctx.fillRect(x + 1.1, y + 1.1, 126.1, 1.1);
            }
        for (let i = 0; i < 26000; i++) {
            ctx.fillStyle = i % 3 ? 'rgba(97,86,64,.072)' : 'rgba(255,251,232,.23)';
            ctx.fillRect(random() * 512, random() * 512, 1 + random() * 2, 1);
        }
    });
    pavers.wrapS = pavers.wrapT = RepeatWrapping;
    pavers.repeat.set(1 / 5.6, 1 / 3.3);
    pave.map = pavers;
    bank.box(fill, 0, -0.91, 10, 180, 0.3, 160);
    bank.box(pave, 0, -0.812, 32, 19.6, 0.124, 32);
    bank.box(pave, 0, -0.812, 19, 30, 0.12, 5.8);
    bank.box(pave, 0, -0.086, 8.74, 15.7, 0.17, 4.59);
    // Reversed PlaneGeometry UVs would make the running bond appear to slide on the incline.
    const ramp = new PlaneGeometry(4.5, Math.hypot(6, 0.75));
    ramp.rotateX(-Math.PI / 2 + Math.atan2(0.75, 6)).translate(0, -0.375, 14);
    bank.add(pave, ramp);
    for (const side of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
            const height = (6 - i) * 0.125;
            const z = 11.5 + i;
            bank.box(deep, side * 5.05, -0.75 + height / 2, z, 5.6, height, 1.01);
            bank.box(pave, side * 5.05, -0.75 + height - 0.025, z + 0.014, 5.6, 0.05, 1.042);
        }
        // Raised beds and continuous stone curbs flank the procession.
        const bed: Point[] = [
            [side * 7.85, 7.2],
            [side * 22, 4.65],
            [side * 23.1, 14.3],
            [side * 16.9, 17.0],
            [side * 10.6, 16.8],
            [side * 7.85, 15.5],
        ];
        const inner = bed.map(([x, z]): Point => [side * 14.5 + (x - side * 14.5) * 0.968, 11.3 + (z - 11.3) * 0.957]);
        bank.add(edge, wedge(bed, -0.76, -0.23));
        bank.add(fill, wedge(inner, -0.235, -0.204));
        const streetBed: Point[] = [
            [side * 9.8, 20.5],
            [side * 11.8, 18.8],
            [side * 18.4, 19.4],
            [side * 19.6, 37.2],
            [side * 10.0, 37.5],
        ];
        bank.add(edge, wedge(streetBed, -0.76, -0.49));
        const lawn = streetBed.map(([x, z]): Point => [
            side * 14.5 + (x - side * 14.5) * 0.965,
            28.2 + (z - 28.2) * 0.985,
        ]);
        bank.add(fill, wedge(lawn, -0.5, -0.477));
    }
}

function bayLeaves() {
    const random = seeded(741);
    const map = canvasMap(128, 128, (ctx) => {
        const palette = ['#5d753d', '#718449', '#84954e', '#94a952', '#acb85b', '#bac975', '#71803c'];
        // One branchlet bears individually legible leaves, including the light catching tips.
        for (let row = 0; row < 7; row++) {
            const x = 15 + row * 14,
                y = 102 - row * 9;
            ctx.strokeStyle = '#636541';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(x - 10, y + 5);
            ctx.lineTo(x + 9, y - 7);
            ctx.stroke();
            for (let k = 0; k < 7; k++) {
                const xx = x + (random() - 0.5) * 27,
                    yy = y - 12 + random() * 25;
                const angle = -1.1 + random() * 1.7 + (k % 2) * 1.2;
                ctx.fillStyle = palette[Math.floor(random() * palette.length)];
                ctx.beginPath();
                ctx.ellipse(xx, yy, 4.5 + random() * 5, 1.7 + random() * 2, angle, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    });
    const mat = new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide, alphaTest: 0.45 });
    mat.name = 'Follaje de los fresnos';
    return mat;
}

function leafCard(center: Vector3, width: number, angle: number, pitch: number, tone: number) {
    const card = new PlaneGeometry(width, width * 0.86);
    card.rotateX(pitch)
        .rotateZ(angle * 0.16)
        .rotateY(angle)
        .translate(center.x, center.y, center.z);
    const color = new Float32Array(12);
    for (let i = 0; i < 4; i++) {
        const t = tone * (i < 2 ? 1.1 : 0.86);
        color.set([t * 0.98, t, t * 0.91], i * 3);
    }
    card.setAttribute('color', new Float32BufferAttribute(color, 3));
    return card;
}

function grove(bank: Masonry, earth: MeshStandardMaterial, leaves: MeshBasicMaterial) {
    const random = seeded(24194);
    const trunk = (x: number, y: number, z: number, height: number, spread: number) => {
        const origin = new Vector3(x, y, z);
        const crotch = origin.clone().add(new Vector3(-0.12, height * 0.38, 0.23));
        const bend = origin
            .clone()
            .lerp(crotch, 0.56)
            .add(new Vector3(0.1, 0, -0.11));
        bank.bar(earth, origin, bend, height * 0.041, height * 0.033, 12);
        bank.bar(earth, bend, crotch, height * 0.033, height * 0.025, 10);
        const phase = random() * Math.PI * 2;
        for (let limb = 0; limb < 8; limb++) {
            const azimuth = phase + limb * 2.4 + random() * 0.34;
            const reach = spread * (0.53 + random() * 0.38);
            const joint = crotch
                .clone()
                .add(
                    new Vector3(
                        Math.cos(azimuth) * reach * 0.55,
                        height * (0.14 + random() * 0.16),
                        Math.sin(azimuth) * reach * 0.55,
                    ),
                );
            const source = origin.clone().lerp(crotch, 0.86 + random() * 0.16);
            bank.bar(earth, source, joint, height * 0.022, height * 0.01, 9);
            for (let fork = 0; fork < 4; fork++) {
                const a = azimuth + (fork - 1.5) * 0.47;
                const crown = joint
                    .clone()
                    .add(
                        new Vector3(
                            Math.cos(a) * reach * (0.44 + random() * 0.32),
                            height * (0.23 + random() * 0.12),
                            Math.sin(a) * reach * (0.44 + random() * 0.32),
                        ),
                    );
                bank.bar(earth, joint, crown, height * 0.011, height * 0.0025, 7);
                for (let b = 0; b < 15; b++) {
                    const dx = (random() - 0.5) * spread * 0.85,
                        dz = (random() - 0.5) * spread * 0.85;
                    const dy = (random() - 0.5) * height * 0.15;
                    const p = crown.clone().add(new Vector3(dx, dy, dz));
                    const tone = 0.8 + (0.18 * (crown.y - y)) / height - 0.07 * dx + 0.11 * random();
                    bank.add(
                        leaves,
                        leafCard(
                            p,
                            spread * (0.31 + 0.21 * random()),
                            random() * Math.PI * 2,
                            -0.51 - random() * 0.62,
                            tone,
                        ),
                        false,
                    );
                }
            }
        }
    };
    trunk(-10.2, -0.24, 16, 7.7, 4.6);
    trunk(11.2, -0.47, 21.6, 8.1, 4.9);
    trunk(-11.5, -0.48, 25.9, 8.8, 5.7);
    trunk(16.1, -0.24, 10.7, 5.6, 3.0);
    trunk(-18.3, -0.25, 9.1, 5.2, 2.9);
    // Distant crowns terminate sightlines past both wings without enclosing the court.
    trunk(-23, -0.75, 1.7, 6.8, 4.3);
    trunk(24, -0.75, 1.8, 7.0, 4.2);
}

function plantedBorders(bank: Masonry) {
    const random = seeded(180144);
    const mat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
    mat.name = 'Gramíneas y salvias';
    const positions: number[] = [],
        normals: number[] = [],
        uv: number[] = [],
        colors: number[] = [];
    const palette = ['#57623a', '#758043', '#8f984c', '#9da253', '#657440'];
    for (const side of [-1, 1]) {
        for (let i = 0; i < 520; i++) {
            const foreground = i % 3 === 0;
            const z = foreground ? 21 + random() * 15.7 : 9 + random() * 6.68;
            const x = side * (foreground ? 10.45 + random() * 6.48 : 8.4 + random() * 10.75);
            const y = foreground ? -0.475 : -0.201;
            const size = 0.24 + random() * 0.51;
            const color = new Color(palette[Math.floor(random() * palette.length)]);
            const blossom = i % 19 === 0;
            for (let j = 0; j < 15; j++) {
                const a = random() * Math.PI * 2,
                    dx = Math.cos(a),
                    dz = Math.sin(a);
                const r = random() * 0.28;
                const footX = x + r * dx,
                    footZ = z + r * dz;
                const w = size * (0.024 + random() * 0.031),
                    reach = size * (0.25 + random() * 0.65);
                const tipY = y + size * (0.5 + random() * 0.62);
                positions.push(
                    footX - dz * w,
                    y,
                    footZ + dx * w,
                    footX + dz * w,
                    y,
                    footZ - dx * w,
                    footX + dx * reach,
                    tipY,
                    footZ + dz * reach,
                );
                normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
                uv.push(0, 0, 1, 0, 0.5, 1);
                for (const lit of [0.5, 0.75, 1.18]) colors.push(color.r * lit, color.g * lit, color.b * lit);
                if (blossom && j % 2 === 0) {
                    const tx = footX + dx * reach,
                        tz = footZ + dz * reach;
                    positions.push(
                        tx - 0.013,
                        tipY - 0.045,
                        tz,
                        tx + 0.013,
                        tipY - 0.045,
                        tz,
                        tx,
                        tipY + 0.055,
                        tz + 0.012,
                    );
                    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
                    uv.push(0, 0, 1, 0, 0.5, 1);
                    for (let v = 0; v < 3; v++) colors.push(0.36, 0.29, 0.34);
                }
            }
        }
    }
    const grasses = new BufferGeometry();
    grasses.setAttribute('position', new Float32BufferAttribute(positions, 3));
    grasses.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    grasses.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    grasses.setAttribute('color', new Float32BufferAttribute(colors, 3));
    bank.add(mat, grasses, false);
}

function canopyShadows(group: Group) {
    const random = seeded(4211);
    const shadow = canvasMap(256, 256, (ctx) => {
        const g = ctx.createRadialGradient(126, 134, 8, 128, 128, 124);
        g.addColorStop(0, 'rgba(27,36,37,.43)');
        g.addColorStop(0.54, 'rgba(27,37,38,.30)');
        g.addColorStop(1, 'rgba(27,37,38,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 950; i++) {
            const a = random() * Math.PI * 2,
                r = Math.sqrt(random()) * 104;
            const x = 128 + Math.cos(a) * r,
                y = 128 + Math.sin(a) * r * 0.83;
            ctx.fillStyle = i % 4 ? 'rgba(37,43,39,.12)' : 'rgba(53,60,48,.06)';
            ctx.beginPath();
            ctx.ellipse(x, y, 2 + random() * 8, 1 + random() * 3, -0.64, 0, Math.PI * 2);
            ctx.fill();
        }
    });
    const mat = new MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, toneMapped: false });
    mat.name = 'Sombras del arbolado';
    for (const [x, z, w, d, angle] of [
        [-6.8, 24.6, 12, 9, -0.45],
        [7.0, 21.7, 8.8, 6.7, -0.38],
        [-8.4, 31.7, 11.5, 6.3, -0.35],
        [2.8, 35.3, 14, 6.9, -0.4],
    ]) {
        const mesh = new Mesh(new PlaneGeometry(w, d), mat);
        mesh.geometry
            .rotateX(-Math.PI / 2)
            .rotateY(angle)
            .translate(x, -0.744, z);
        group.add(mesh);
    }
    const matAO = new MeshBasicMaterial({
        map: canvasMap(64, 64, (ctx) => {
            const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
            g.addColorStop(0, 'rgba(47,41,31,.58)');
            g.addColorStop(0.45, 'rgba(50,44,33,.35)');
            g.addColorStop(1, 'rgba(47,41,31,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, 64, 64);
        }),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
    });
    matAO.name = 'Oclusión de los soportes';
    for (const x of [-5.08, 5.08]) {
        const mesh = new Mesh(new PlaneGeometry(3.6, 3.1), matAO);
        mesh.geometry.rotateX(-Math.PI / 2).translate(x, 0.007, 8.16);
        group.add(mesh);
    }
}

/** South approach, from the plaza at z=30 to the open portal at z=8 (meters). */
export function buildExterior(): Group {
    const group = new Group();
    group.name = 'Plaza y fachada sur';
    const bank = new Masonry();
    const stone = limestone();
    curvedEntrance(bank, group, stone);
    forecourt(bank, stone);
    grove(bank, mineral('Corteza de fresnos', '#867560', stone), bayLeaves());
    plantedBorders(bank);
    bank.finish(group);
    canopyShadows(group);
    return group;
}
