import { metresPerPlanUnit } from './scale';
import {
    BoxGeometry,
    Color,
    BufferAttribute,
    BufferGeometry,
    CylinderGeometry,
    CanvasTexture,
    PlaneGeometry,
    DoubleSide,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Shape,
    ShapeGeometry,
    TorusGeometry,
    Vector2,
    Vector3,
    type Material,
    type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
    arc,
    artworkCenterHeight,
    courtHeight,
    courtZ,
    gardens,
    doorAngle,
    entranceBays,
    entranceGlassZ,
    foyerBackZ,
    foyerHeight,
    galleryDoorHeight,
    galleryHeight as height,
    liftFrontX,
    liftHalfSpan,
    liftZ,
    passageHeight,
    portalWidth,
    innerRadius,
    outerRadius,
    outerBays,
    polar,
    rooms,
    sculptureStands,
    type Point,
} from './groundPlan';

// Atlas rectangles authored in Blender UVs, before the glTF V flip.
// Sample unoccupied stone. The dark footprint in the middle of the original
// atlas belongs to the prototype bench and would drift across curved bays.
const floorTile = [0.523, 0.02, 0.591, 0.351],
    ceilingTile = [0.515, 0.375, 0.815, 0.62];
const endWall = [0.509, 0.815, 0.8, 0.906],
    sideWall = [0.508, 0.635, 0.852, 0.709];
const courtWall = [0.508, 0.638, 0.852, 0.705];

// The original GLB combines the small gallery, rotunda and its furniture by material.
// Keep the baked court slab, oculus, planted seat and olive. Room geometry below
// reuses the actual gallery materials, secondary UVs and reflection probe.
function isolateCourt(model: Object3D) {
    const surfaces = new Map<string, MeshStandardMaterial>();
    model.updateWorldMatrix(true, true);
    const v = new Vector3();
    // The delivered shell has a 5.8 m ceiling. Lift the entire oculus assembly
    // as a unit, including its trim, while keeping the olive and seating in scale.
    const modelYScale = 1.25;
    const roofLift = courtHeight / modelYScale - 5.8;
    model.traverse((obj) => {
        if (!(obj instanceof Mesh)) return;
        const name = obj.material.name;
        surfaces.set(name, obj.material);
        if (name.startsWith('Foglia') || ['Corteccia', 'Pavimento', 'Terra'].includes(name)) return;
        const ceiling = name === 'Soffitto';
        if (!ceiling && !['Ferro', 'Intonaco', 'Ottone', 'Bronzo'].includes(name)) {
            obj.visible = false;
            return;
        }
        const g = obj.geometry as BufferGeometry,
            pos = g.getAttribute('position');
        const toLocal = new Matrix4().copy(obj.matrixWorld).invert();
        const positions = new Float32Array(pos.count * 3);
        const keep = Array.from({ length: pos.count }, (_, i) => {
            v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
            const inCourt = ceiling || Math.hypot(v.x, v.z) < 4.3;
            if (inCourt && v.y > 5.6) v.y += roofLift;
            v.applyMatrix4(toLocal).toArray(positions, i * 3);
            return inCourt;
        });
        // The source positions are normalized shorts. Float positions preserve the
        // new elevations independently of the GLB's original quantization bounds.
        g.setAttribute('position', new BufferAttribute(positions, 3));
        const indices = [],
            count = g.index?.count ?? pos.count;
        for (let i = 0; i < count; i += 3) {
            const a = g.index?.getX(i) ?? i,
                b = g.index?.getX(i + 1) ?? i + 1,
                c = g.index?.getX(i + 2) ?? i + 2;
            if (keep[a] && keep[b] && keep[c]) indices.push(a, b, c);
        }
        g.setIndex(indices);
        g.computeBoundingBox();
        g.computeBoundingSphere();
    });
    model.scale.set(innerRadius / 8, modelYScale, innerRadius / 8);
    model.position.z += courtZ;
    return surfaces;
}

export function buildGroundFloor(model: Object3D) {
    const materials = isolateCourt(model);
    const group = new Group();
    group.name = 'Planta baja';
    const wall = materials.get('Gesso')!,
        floor = materials.get('PavimentoSala')!,
        lid = materials.get('CieloSala')!;
    const stone = materials.get('Pietra')!;
    for (const mat of [wall, floor, lid, stone]) mat.side = DoubleSide;
    const bronze = materials.get('Bronzo')!,
        wood = materials.get('Legno')!,
        gold = materials.get('Ottone')!;
    const lens = new MeshBasicMaterial({ color: '#ffe4ab' });
    const mask = document.createElement('canvas');
    mask.width = 128;
    mask.height = 64;
    const brush = mask.getContext('2d')!;
    brush.scale(mask.width, mask.height);
    const gradient = brush.createRadialGradient(0.5, 0.5, 0.03, 0.5, 0.5, 0.5);
    gradient.addColorStop(0, 'rgba(40,26,12,.52)');
    gradient.addColorStop(0.65, 'rgba(40,26,12,.34)');
    gradient.addColorStop(1, 'rgba(40,26,12,0)');
    brush.fillStyle = gradient;
    brush.fillRect(0, 0, 1, 1);
    const shade = new MeshBasicMaterial({ map: new CanvasTexture(mask), transparent: true, depthWrite: false });
    const parts = new Map<Material, BufferGeometry[]>();
    function add(mat: Material, g: BufferGeometry) {
        const bucket = parts.get(mat) ?? [];
        bucket.push(g.index ? g.toNonIndexed() : g);
        if (g.index) g.dispose();
        parts.set(mat, bucket);
    }
    function box(mat: Material, p: Point, w: number, h: number, d: number, yaw = 0) {
        add(mat, new BoxGeometry(w, h, d).rotateY(yaw).translate(...p));
    }
    function furniture(mat: Material, p: Point, w: number, h: number, d: number, yaw = 0) {
        box(mat, p, w / metresPerPlanUnit, h, d / metresPerPlanUnit, yaw);
    }

    function panel(mat: Material, p: Point[], tile: number[], u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
        const g = new BufferGeometry(),
            uvs = [],
            light = [];
        const horizontal = Math.abs(p[0][1] - p[2][1]) < 0.001;
        const length = Math.hypot(p[0][0] - p[1][0], p[0][2] - p[1][2]);
        for (const [i, [u, v]] of [
            [u0, v0],
            [u1, v0],
            [u1, v1],
            [u0, v1],
        ].entries()) {
            uvs.push(
                ((horizontal ? p[i][0] : i === 1 || i === 2 ? length : 0) * metresPerPlanUnit) / 2.4,
                horizontal ? (p[i][2] * metresPerPlanUnit) / 2.4 : p[i][1] / 2.4,
            );
            light.push(tile[0] + u * (tile[2] - tile[0]), 1 - (tile[1] + v * (tile[3] - tile[1])));
        }
        g.setAttribute('position', new BufferAttribute(new Float32Array(p.flat()), 3));
        g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
        g.setAttribute('uv1', new BufferAttribute(new Float32Array(light), 2));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        g.computeVertexNormals();
        add(mat, g);
    }
    function segment(mat: Material, a: Point, b: Point, y: number, h: number, d: number) {
        const dx = b[0] - a[0],
            dz = b[2] - a[2];
        box(mat, [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2], Math.hypot(dx, dz), h, d, -Math.atan2(dz, dx));
    }
    const lift = (p: Point, y: number): Point => [p[0], y, p[2]];
    function face(a: Point, b: Point, top: number, mat = wall, tile = sideWall, bottom = 0, u0 = 0, u1 = 1) {
        panel(mat, [lift(a, bottom), lift(b, bottom), lift(b, top), lift(a, top)], tile, u0, u1, bottom / top, 1);
        if (!bottom) segment(bronze, a, b, 0.065, 0.13, 0.065);
    }
    function parapet(start: number, end: number, bottom = 0) {
        const points = arc(innerRadius, start, end, Math.max(1, Math.ceil((end - start) * 14)));
        points.slice(1).forEach((b, i) => {
            const a = points[i];
            face(a, b, courtHeight, stone, courtWall, bottom, i / (points.length - 1), (i + 1) / (points.length - 1));
            segment(gold, a, b, courtHeight - 0.34, 0.035, 0.11);
            if (!bottom) {
                for (const y of [1.1, 2.25]) segment(bronze, a, b, y, 0.009, 0.018);
            }
        });
    }
    // The original north doorway clips the baked disk at a chord. Close the
    // narrow crescent using the same planar lightmap coordinates as the slab.
    const rim = arc(innerRadius, Math.PI - Math.PI / 12, Math.PI + Math.PI / 12, 14);
    for (let i = 1; i < rim.length; i++) {
        const a = rim[i - 1],
            b = rim[i],
            edge = courtZ - innerRadius * 0.96;
        const points: Point[] = [[a[0], -0.002, edge], [b[0], -0.002, edge], lift(b, -0.002), lift(a, -0.002)];
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3));
        g.setAttribute(
            'uv',
            new BufferAttribute(new Float32Array(points.flatMap(([x, , z]) => [x / 2.4, (z - courtZ) / 2.4])), 2),
        );
        g.setAttribute(
            'uv1',
            new BufferAttribute(
                new Float32Array(
                    points.flatMap(([x, , z]) => [
                        0.255 + ((x * 8) / innerRadius) * 0.0297,
                        1 - (0.257 + (((z - courtZ) * 8) / innerRadius) * 0.0297),
                    ]),
                ),
                2,
            ),
        );
        g.setIndex([0, 1, 2, 0, 2, 3]);
        g.computeVertexNormals();
        add(materials.get('Pavimento')!, g);
    }
    const pigments = {
        material: '#c2a98d',
        gallery: '#ede0cb',
        light: '#c2c8c6',
        sculpture: '#d2c6b1',
        publicArt: '#c8ac9a',
        legacy: '#acb7a9',
    };
    const trackOffset = 1.65;
    const fixturePitch = -Math.atan2(trackOffset, height - 0.28 - artworkCenterHeight);
    for (const room of rooms) {
        const displayWall = wall.clone();
        displayWall.color.multiply(new Color(pigments[room.id]));
        displayWall.onBeforeCompile = wall.onBeforeCompile;
        displayWall.customProgramCacheKey = wall.customProgramCacheKey;
        const bays = outerBays(room);
        if (room.id === 'sculpture') {
            // Cut the shaft out of the ceiling at the straight partition (x = 0).
            // The notch opens onto the same shaft as the upper landing slab.
            const outline = [
                ...arc(innerRadius - 0.04, room.start, room.end, room.works.length * 4),
                ...bays.slice().reverse(),
                [0, 0, liftZ - liftHalfSpan],
                [liftFrontX, 0, liftZ - liftHalfSpan],
                [liftFrontX, 0, liftZ + liftHalfSpan],
                [0, 0, liftZ + liftHalfSpan],
            ];
            const ceiling = new ShapeGeometry(new Shape(outline.map(([x, , z]) => new Vector2(x, -z))));
            ceiling.rotateX(-Math.PI / 2).translate(0, height, 0);
            const pos = ceiling.getAttribute('position'), uv = ceiling.getAttribute('uv');
            const lightUv = [];
            for (let i = 0; i < pos.count; i++) {
                const x = pos.getX(i), z = pos.getZ(i);
                const u = Math.atan2(-x, courtZ - z) / (room.end - room.start);
                const v = Math.min(1, Math.max(0, (Math.hypot(x, z - courtZ) - innerRadius) / (outerRadius - innerRadius)));
                uv.setXY(i, x * metresPerPlanUnit / 2.4, z * metresPerPlanUnit / 2.4);
                lightUv.push(ceilingTile[0] + u * (ceilingTile[2] - ceilingTile[0]), 1 - ceilingTile[1] - v * (ceilingTile[3] - ceilingTile[1]));
            }
            ceiling.setAttribute('uv1', new BufferAttribute(new Float32Array(lightUv), 2));
            add(lid, ceiling);
        }
        for (let i = 0; i < room.works.length; i++) {
            const a = room.start + ((room.end - room.start) * i) / room.works.length;
            const b = room.start + ((room.end - room.start) * (i + 1)) / room.works.length;
            // Wrap a continuous floor and soffit around the circular court.
            const edge = arc(innerRadius - 0.04, a, b, 4);
            for (let j = 0; j < 4; j++) {
                const interpolate = (f: number): Point => [
                    bays[i][0] * (1 - f) + bays[i + 1][0] * f,
                    0,
                    bays[i][2] * (1 - f) + bays[i + 1][2] * f,
                ];
                const quad = [edge[j], edge[j + 1], interpolate((j + 1) / 4), interpolate(j / 4)];
                panel(floor, quad, floorTile, (i + j / 4) / room.works.length, (i + (j + 1) / 4) / room.works.length);
                if (room.id !== 'sculpture') panel(
                    lid,
                    quad.map((p) => lift(p, height)),
                    ceilingTile,
                    (i + j / 4) / room.works.length,
                    (i + (j + 1) / 4) / room.works.length,
                );
            }
            face(bays[i], bays[i + 1], height, displayWall, endWall);
            const angle = (a + b) / 2,
                lamp = polar(
                    (Math.hypot(bays[i][0], bays[i][2] - courtZ) +
                        Math.hypot(bays[i + 1][0], bays[i + 1][2] - courtZ)) /
                        2 -
                        trackOffset,
                    angle,
                    height - 0.28,
                );
            segment(
                bronze,
                polar(Math.hypot(bays[i][0], bays[i][2] - courtZ) - trackOffset, a),
                polar(Math.hypot(bays[i + 1][0], bays[i + 1][2] - courtZ) - trackOffset, b),
                height - 0.085,
                0.095,
                0.065,
            );
            const fixture = new CylinderGeometry(0.092, 0.11, 0.31, 12)
                .rotateX(fixturePitch)
                .rotateY(angle)
                .translate(...lamp);
            add(bronze, fixture);
            add(
                lens,
                new CylinderGeometry(0.092, 0.092, 0.012, 12)
                    .translate(0, -0.156, 0)
                    .rotateX(fixturePitch)
                    .rotateY(angle)
                    .translate(...lamp),
            );
        }
        face(polar(innerRadius, room.start), bays[0], height);
        if (room === rooms.at(-1)) face(polar(innerRadius, room.end), bays[bays.length - 1], height);
        const left = room.angle - doorAngle,
            right = room.angle + doorAngle;
        parapet(room.start, left);
        parapet(left, right, galleryDoorHeight);
        parapet(right, room.end);
        for (const a of [left, right])
            box(bronze, polar(innerRadius, a, galleryDoorHeight / 2), 0.09, galleryDoorHeight, 0.22, a);
        segment(gold, polar(innerRadius, left), polar(innerRadius, right), galleryDoorHeight, 0.065, 0.26);
        if (room.id === 'sculpture') {
            for (const stand of sculptureStands) {
                const [x, , z] = stand.position;
                furniture(wood, [x, 0.055, z], 1.05, 0.11, 0.98, stand.angle);
                const pedestal = new MeshStandardMaterial({ color: '#b5a58d', map: stone.map, roughness: 0.72 });
                furniture(pedestal, [x, 0.46, z], 1.13, 0.7, 1.04, stand.angle);
                furniture(bronze, [x, 0.83, z], 1.05, 0.04, 0.98, stand.angle);
            }
            continue;
        }
        add(
            shade,
            new PlaneGeometry(3.4 / metresPerPlanUnit, 1.34 / metresPerPlanUnit)
                .rotateX(-Math.PI / 2)
                .rotateY(room.angle)
                .translate(...polar(13.6, room.angle, 0.006)),
        );
        for (const offset of [-0.84, 0.84]) {
            const p = polar(13.6, room.angle, 0.21);
            p[0] += (Math.cos(room.angle) * offset) / metresPerPlanUnit;
            p[2] -= (Math.sin(room.angle) * offset) / metresPerPlanUnit;
            furniture(bronze, p, 0.14, 0.42, 0.52, room.angle);
        }
        for (let i = -2; i <= 2; i++)
            furniture(
                wood,
                polar(13.6 + (i * 0.121) / metresPerPlanUnit, room.angle, 0.45),
                2.32,
                0.086,
                0.114,
                room.angle,
            );
    }
    // The south passage meets the existing glass entrance at the top of the steps.
    const half = portalWidth / 2,
        join = Math.asin(half / innerRadius),
        z0 = courtZ + innerRadius * Math.cos(join);
    parapet(join, rooms[0].start);
    parapet(rooms.at(-1)!.end, 2 * Math.PI - join);
    parapet(-join, join, passageHeight);
    const passage: Point[] = [
        [-half, 0, z0],
        [half, 0, z0],
        [half, 0, foyerBackZ],
        [-half, 0, foyerBackZ],
    ];
    panel(
        floor,
        passage.map((p) => lift(p, -0.006)),
        floorTile,
    );
    panel(
        lid,
        passage.map((p) => lift(p, passageHeight)),
        ceilingTile,
    );
    for (const x of [-half, half]) {
        for (const [start, end] of [
            [z0, -1.15],
            [2.7, foyerBackZ],
        ]) {
            face([x, 0, start], [x, 0, end], passageHeight);
            segment(gold, [x, 0, start], [x, 0, end], passageHeight - 0.62, 0.045, 0.09);
        }
        face([x, 0, -1.15], [x, 0, 2.7], 0.64);
        face([x, 0, -1.15], [x, 0, 2.7], passageHeight, wall, sideWall, passageHeight - 0.9);
        segment(gold, [x, 0, -1.15], [x, 0, 2.7], 0.65, 0.04, 0.13);
    }
    // A double-height foyer fills the curved glass frontage beneath the portico.
    // Narrow panels follow the same chords as the curtain wall.
    for (let i = 1; i < entranceBays.length; i++) {
        const left = entranceBays[i - 1],
            right = entranceBays[i];
        const bay: Point[] = [
            [left, 0, foyerBackZ],
            [right, 0, foyerBackZ],
            [right, 0, entranceGlassZ(right)],
            [left, 0, entranceGlassZ(left)],
        ];
        const u0 = (i - 1) / (entranceBays.length - 1),
            u1 = i / (entranceBays.length - 1);
        panel(
            floor,
            bay.map((p) => lift(p, 0.001)),
            floorTile,
            u0,
            u1,
        );
        panel(
            lid,
            bay.map((p) => lift(p, foyerHeight)),
            ceilingTile,
            u0,
            u1,
        );
    }
    const lamp = new MeshStandardMaterial({ color: '#ffdfac', emissive: '#ffc77a', emissiveIntensity: 1.2 });
    lamp.userData.dayGlow = 1.2;
    lamp.userData.nightGlow = 3.2;
    const fabric = new MeshStandardMaterial({ color: '#a29479', roughness: 0.93 });
    const jamb = entranceBays.at(-1)!;
    face([-half, 0, foyerBackZ], [half, 0, foyerBackZ], foyerHeight, wall, sideWall, passageHeight);
    for (const side of [-1, 1]) {
        face([side * half, 0, foyerBackZ], [side * jamb, 0, foyerBackZ], foyerHeight, wall, endWall);
        face([side * jamb, 0, foyerBackZ], [side * jamb, 0, entranceGlassZ(jamb)], foyerHeight);
        const x = side * 4.52;
        furniture(wood, [x, 0.2, 4.69], 2.38, 0.21, 0.74);
        furniture(fabric, [x, 0.69, 4.69 - 0.3 / metresPerPlanUnit], 2.38, 0.69, 0.18);
        for (const dx of [-0.6, 0.6])
            furniture(fabric, [x + dx / metresPerPlanUnit, 0.44, 4.69 + 0.04 / metresPerPlanUnit], 1.185, 0.27, 0.62);
        for (const dx of [-1.12, 1.12]) furniture(bronze, [x + dx / metresPerPlanUnit, 0.08, 4.69], 0.09, 0.16, 0.62);
        box(lamp, [x, 2.68, foyerBackZ + 0.06], 0.075, 0.84, 0.09);
        box(bronze, [x, 2.68, foyerBackZ + 0.03], 0.16, 0.9, 0.07);
    }
    for (const [radius, y] of [
        [2.62, foyerHeight - 1.05],
        [1.95, foyerHeight - 1.27],
    ]) {
        for (const [material, dy, tube] of [
            [bronze, 0.045, 0.055],
            [lamp, 0, 0.032],
        ] as const) {
            add(
                material,
                new TorusGeometry(radius, tube, 8, 100)
                    .rotateX(Math.PI / 2)
                    .scale(1, 1, 0.62)
                    .translate(0, y + dy, 6.12),
            );
        }
        for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI * 2;
            box(
                bronze,
                [Math.cos(a) * radius, (y + foyerHeight) / 2, 6.12 + Math.sin(a) * radius * 0.62],
                0.018,
                foyerHeight - y,
                0.018,
            );
        }
    }
    const leaf = materials.get('Foglia2')!;
    for (const garden of gardens) {
        // Raised beds sit outside the walking surface, behind the stone sill.
        panel(
            materials.get('Terra')!,
            garden.map((p) => lift(p, 0.44)),
            floorTile,
        );
        for (let j = 0; j < garden.length; j++) {
            const a = garden[j],
                b = garden[(j + 1) % garden.length];
            segment(wood, a, b, 0.42, 0.15, 0.08);
        }
        const vertices: number[] = [];
        for (let i = 0; i < 48; i++) {
            const t = (i + 0.5) / 48,
                z = -1.1 + 3.72 * t;
            const x =
                garden[0][0] + (garden[2][0] - garden[0][0]) * (0.29 + 0.68 * t) * (0.13 + 0.72 * ((i * 0.618) % 1));
            for (let j = 0; j < 11; j++) {
                const a = j * 2.4 + i,
                    dx = 0.19 * Math.sin(a),
                    dz = 0.19 * Math.cos(a),
                    h = 0.19 + 0.23 * (((i + j) * 0.382) % 1);
                vertices.push(
                    x,
                    0.45,
                    z,
                    x + dx * 0.4 - dz * 0.14,
                    0.45 + h * 0.78,
                    z + dz * 0.4 + dx * 0.14,
                    x + dx,
                    0.45 + h,
                    z + dz,
                );
            }
        }
        const foliage = new BufferGeometry();
        foliage.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
        foliage.computeVertexNormals();
        add(leaf, foliage);
    }
    for (const [material, geometries] of parts) {
        group.add(new Mesh(mergeGeometries(geometries), material));
        geometries.forEach((g) => g.dispose());
    }
    return group;
}
