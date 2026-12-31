import { metresPerPlanUnit } from './scale';
import {
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    CylinderGeometry,
    ExtrudeGeometry,
    PlaneGeometry,
    Quaternion,
    DoubleSide,
    Group,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    RepeatWrapping,
    Path,
    Shape,
    ShapeGeometry,
    TorusGeometry,
    Vector2,
    Vector3,
    Vector4,
    type Material,
    type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasMap, timber } from './exteriorMaterials';
import { architecturalWash } from './courtLighting';
import { exhibitCeiling, exhibitFloor, exhibitWall, galleryFinishes } from './galleryFinishes';
import { createChapterLights } from './chapterLights';
import type { GroundOcclusion } from './ambientOcclusion';
import type { ExhibitBeam } from './painting';
import { observationMounts } from './observations';
import { planterFinishes, planterLeaves } from './interiorPlanter';
import {
    arc,
    fixtureHeight,
    trackInset,
    courtHeight,
    courtZ,
    archiveBenches,
    galleryBenchSize,
    gardens,
    artistEasel,
    easelFeet,
    lanePoint,
    mounts,
    portraitMount,
    screenArc,
    screenAtX,
    screenRadius,
    signatureHalfWidth,
    signatureZ,
    screenHeight,
    screenHalfDepth,
    screenStart,
    screenEnd,
    tree,
    entranceBays,
    entranceGlassZ,
    foyerBackZ,
    foyerHeight,
    galleryHeight as height,
    liftX,
    liftFrontZ,
    liftHalfSpan,
    liftOpening,
    passageHeight,
    portalWidth,
    courtRadius,
    outerRadius,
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
// Avoid repeating the baked corner of the prototype gallery at every painting.
const displayTile = [0.525, 0.821, 0.784, 0.898];
const courtWall = [0.508, 0.638, 0.852, 0.705];
// Finish the corridor just below the continuous stone slab at the two entrances.
const galleryFloorY = -0.018;

// The original GLB combines the small gallery, rotunda and its furniture by material.
// Keep the oculus, planted seat and olive. Room geometry below
// reuses the actual gallery materials, secondary UVs and reflection probe.
function isolateCourt(model: Object3D) {
    const surfaces = new Map<string, MeshStandardMaterial>();
    model.updateWorldMatrix(true, true);
    const v = new Vector3();
    // The delivered shell has a 5.8 m ceiling. Lift the entire oculus assembly
    // as a unit, including its trim, while keeping the olive and seating in scale.
    const modelYScale = 1.25;
    const roofLift = courtHeight / modelYScale - 5.8;
    const planterOffset = new Vector3(tree.x * 8 / courtRadius + 1.55, 0, (tree.z - courtZ) * 8 / courtRadius + 0.25);
    model.traverse((obj) => {
        if (!(obj instanceof Mesh)) return;
        const name = obj.material.name;
        surfaces.set(name, obj.material);
        if (name === 'Corteccia') return;
        // Soil and foliage have separate meshes. Translate their origins once
        // instead of rebuilding the source's high-density foliage buffers.
        if (name === 'Terra' || name.startsWith('Foglia')) {
            obj.getWorldPosition(v).add(planterOffset);
            obj.position.copy(obj.parent!.worldToLocal(v));
            return;
        }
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
            // The stone rim is batched with the roof trim in the GLB. Move only
            // the planting and its seat from the original (-1.55, -0.25) centre.
            if (inCourt && v.y < 1) v.add(planterOffset);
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
    model.scale.set(courtRadius / 8, modelYScale, courtRadius / 8);
    model.position.z += courtZ;
    return surfaces;
}

export function buildGroundFloor(model: Object3D, shade: MeshBasicMaterial, ao: GroundOcclusion) {
    const materials = isolateCourt(model);
    const group = new Group();
    group.name = 'Planta baja';
    const wall = materials.get('Gesso')!,
        floor = materials.get('PavimentoSala')!,
        lid = materials.get('CieloSala')!;
    const stone = materials.get('Pietra')!;
    const floorFinishes = new Set<Material>([floor]);
    for (const mat of [wall, floor, lid, stone]) mat.side = DoubleSide;
    const bronze = materials.get('Bronzo')!,
        wood = materials.get('Legno')!,
        gold = materials.get('Ottone')!;
    const lens = new MeshBasicMaterial({ color: '#ffe4ab' });
    const parts = new Map<Material, BufferGeometry[]>();
    function add(mat: Material, g: BufferGeometry) {
        const bucket = parts.get(mat) ?? [];
        bucket.push(g.index ? g.toNonIndexed() : g);
        if (g.index) g.dispose();
        parts.set(mat, bucket);
    }
    // The archive benches sit above a different room. Keep their existing
    // contact planes separate from the ground-level visibility map.
    function contact([x, y, z]: Point, w: number, d: number, yaw = 0) {
        if (y < 1) {
            const spread = Math.min(w, d) / metresPerPlanUnit;
            ao.box(x, z, w * .61 / metresPerPlanUnit, d * .52 / metresPerPlanUnit, spread * .63, w > 1 ? .35 : .56, yaw);
            return;
        }
        add(shade, new PlaneGeometry(w / metresPerPlanUnit, d / metresPerPlanUnit)
            .rotateX(-Math.PI / 2).rotateY(yaw).translate(x, y + 0.007, z));
    }
    for (const [x, z] of easelFeet) {
        const scale = artistEasel.scale / metresPerPlanUnit;
        contact([artistEasel.x + x * scale, 0, artistEasel.z + z * scale], 0.24, 0.22);
    }
    contact([artistEasel.x, 0, artistEasel.z - 0.08], 1.9, 1.52);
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
    // Each pair of adjacent bays shares a radial cut through the moulding.
    // This keeps the upper and lower faces continuous even at tight corners.
    function molding(mat: Material, points: Point[], y: number, h: number, d: number) {
        const edge = (offset: number) => points.map(([x, , z]) => {
            const k = offset / Math.hypot(x, z - courtZ);
            return new Vector2(x + x * k, -z - (z - courtZ) * k);
        });
        const footprint = new Shape([...edge(d / 2), ...edge(-d / 2).reverse()]);
        add(mat, new ExtrudeGeometry(footprint, { depth: h, bevelEnabled: false })
            .rotateX(-Math.PI / 2).translate(0, y - h / 2, 0));
    }
    const lift = (p: Point, y: number): Point => [p[0], y, p[2]];
    function wallPanel(a: Point, b: Point, top: number, mat: Material, tile: number[], bottom = 0, u0 = 0, u1 = 1) {
        if (bottom <= 0) ao.wall(a, b);
        panel(mat, [lift(a, bottom), lift(b, bottom), lift(b, top), lift(a, top)], tile, u0, u1, bottom / top, 1);
    }
    function face(a: Point, b: Point, top: number, mat = wall, tile = sideWall, bottom = 0) {
        wallPanel(a, b, top, mat, tile, bottom);
        if (!bottom) segment(bronze, a, b, (0.13 + galleryFloorY) / 2, 0.13 - galleryFloorY, 0.065);
    }
    function parapet(start: number, end: number, bottom = 0) {
        const points = arc(courtRadius, start, end, Math.max(1, Math.ceil((end - start) * 18)));
        points.slice(1).forEach((b, i) => {
            const a = points[i];
            wallPanel(a, b, courtHeight, stone, courtWall, bottom, i / (points.length - 1), (i + 1) / (points.length - 1));
        });
        molding(bronze, points, courtHeight - 0.02, 0.08, 0.105);
        molding(gold, points, courtHeight - 0.34, 0.035, 0.11);
        if (bottom === height) molding(lens, points, height + 0.05, 0.035, 0.11);
        if (!bottom) molding(bronze, points, (0.13 + galleryFloorY) / 2, 0.13 - galleryFloorY, 0.065);
    }

    // A finished, two-sided screen stops well below the gallery soffit. Keep
    // the upper fascia so the step up to the original oculus remains enclosed.
    const first = rooms[0], last = rooms.at(-1)!;
    parapet(first.start, last.end, height);
    const courtFinish = architecturalWash(stone, 'court');
    // XY locates a beam on the floor plan. ZW stays zero until the real frame
    // dimensions are known. Feature bays share the same uniforms as their neighbours.
    const beams = new Map<Point, ExhibitBeam>();
    function beamAt(position: Point) {
        const beam = {
            frame: new Vector4(position[0] * metresPerPlanUnit, position[2] * metresPerPlanUnit, 0, 0),
            source: new Vector3(),
        };
        beams.set(position, beam);
        return beam;
    }
    const strip = new MeshStandardMaterial({ color: '#fff3e1', emissive: '#ffd19a', roughness: 0.62 });
    strip.userData.dayGlow = 0.35;
    strip.userData.nightGlow = 2.3;
    const screenFinishes = rooms.map((room) => {
        const targets = mounts.filter((m) => m.room === room.id).map((m) => beamAt(m.position));
        return {
            end: room.end, targets,
            material: exhibitWall(wall, galleryFinishes[room.id], courtWall, targets, 'inner'),
        };
    });
    const chapterLights = createChapterLights();
    screenFinishes.forEach((part, i) => chapterLights.bind(rooms[i].id, part.material));
    function screen(start: number, end: number) {
        const inside = screenArc(start, end, -screenHalfDepth);
        const outside = screenArc(start, end, screenHalfDepth);
        for (let i = 1; i < inside.length; i++) {
            const a = inside[i - 1], b = inside[i], c = outside[i], d = outside[i - 1];
            wallPanel(a, b, screenHeight, courtFinish, courtWall);
            // screenArc includes every boundary, so no facet straddles two chapters.
            const azimuth = Math.atan2(c[0] + d[0], c[2] + d[2] - 2 * courtZ);
            const angle = azimuth < 0 ? azimuth + 2 * Math.PI : azimuth;
            const finish = screenFinishes.find((part) => angle < part.end)!;
            wallPanel(c, d, screenHeight, finish.material, courtWall);
            panel(stone, [a, b, c, d].map(p => lift(p, screenHeight)), courtWall);
        }
        molding(strip, inside, screenHeight - 0.136, 0.021, 0.019);
        for (const points of [inside, outside]) {
            molding(gold, points, screenHeight - 0.07, 0.085, 0.025);
            molding(bronze, points, 0.78, 0.016, 0.017);
            molding(bronze, points, (0.13 + galleryFloorY) / 2, 0.13 - galleryFloorY, 0.065);
        }
        for (const i of [0, inside.length - 1]) face(inside[i], outside[i], screenHeight, stone, courtWall);
    }
    screen(screenStart, screenAtX(liftX + liftHalfSpan));
    screen(screenAtX(liftX - liftHalfSpan), screenEnd);

    // Terminate the shell only at the two sides of the original entrance.
    face(polar(courtRadius, first.start), first.bays[0], height);
    face(polar(courtRadius, last.end), last.bays.at(-1)!, height);
    // The lift now passes through the low screen. Wrap the shaft on the
    // court side so neither a wall nor its skirting crosses the landing.
    for (const side of [-1, 1]) {
        const x = side * signatureHalfWidth;
        const angle = screenAtX(x);
        const z = polar(screenRadius(angle) - screenHalfDepth, angle)[2];
        face([x, 0, signatureZ], [x, 0, z - 0.012], screenHeight, stone, courtWall);
        const edge = liftX + side * liftHalfSpan;
        const shaftAngle = screenAtX(edge);
        const joint = polar(screenRadius(shaftAngle) + screenHalfDepth, shaftAngle);
        // Bevel the return clear of the flat side of the shaft.
        face([edge + side * 0.014, 0, liftFrontZ + 0.014], joint, screenHeight, stone, courtWall);
        panel(stone, [[x, screenHeight, signatureZ], [edge, screenHeight, signatureZ],
            [edge, screenHeight, liftFrontZ + 0.12], [x, screenHeight, z]], courtWall);
    }
    const grain = timber(false);
    const cladding = new MeshStandardMaterial({
        map: grain, color: '#ac7950', roughness: 0.64, emissiveMap: grain, emissive: '#c2a38b',
    });
    cladding.userData.dayGlow = 0.02;
    cladding.userData.nightGlow = 0.32;
    box(bronze, [0, height / 2, signatureZ - 0.055], 2 * signatureHalfWidth, height, 0.11);
    for (let i = -18; i <= 18; i++)
        box(cladding, [i * 0.104, height / 2, signatureZ + 0.034], 0.068, height, 0.071);

    // Use a single, continuous slab out to the relocated wall. The original
    // disk's atlas contained the shadow of a different tree, room and sun.
    const apron = [
        ...screenArc(first.start, last.end),
        ...arc(courtRadius, last.end, Math.PI * 2 + first.start, 30),
    ];
    const slab = new ShapeGeometry(new Shape(apron.map(([x, , z]) => new Vector2(x, -z))));
    slab.rotateX(-Math.PI / 2);
    const vertices = slab.getAttribute('position'), uv = slab.getAttribute('uv');
    for (let i = 0; i < vertices.count; i++)
        uv.setXY(i, vertices.getX(i) * metresPerPlanUnit / 2.4, (vertices.getZ(i) - courtZ) * metresPerPlanUnit / 2.4);
    const pavement = new Mesh(slab, materials.get('Pavimento')!);
    ao.receive(slab, pavement.material);
    pavement.receiveShadow = true;
    group.add(pavement);
    const cloth = canvasMap(128, 128, (ctx) => {
        ctx.fillStyle = '#bfb5a6';
        ctx.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 128; i += 4) {
            ctx.fillStyle = 'rgba(60, 47, 38, .14)';
            ctx.fillRect(i, 0, 1, 128);
            ctx.fillStyle = 'rgba(242, 225, 206, .25)';
            ctx.fillRect(0, i, 128, 2);
        }
    });
    cloth.wrapS = cloth.wrapT = RepeatWrapping;
    cloth.repeat.set(6, 2);
    const trackOffset = trackInset / metresPerPlanUnit;
    // The archive overlooks the reverse of the gallery ceilings. Give the roof
    // its own weathered metal courses and a coping that follows the facade bays.
    const roofMap = canvasMap(256, 128, (ctx) => {
        for (let x = 0; x < 256; x += 64) {
            const fold = ctx.createLinearGradient(x, 0, x + 64, 0);
            fold.addColorStop(0, '#676762');
            fold.addColorStop(0.035, '#ccc5b8');
            fold.addColorStop(0.08, '#99988f');
            fold.addColorStop(1, '#a5a398');
            ctx.fillStyle = fold;
            ctx.fillRect(x, 0, 64, 128);
        }
    });
    roofMap.wrapS = roofMap.wrapT = RepeatWrapping;
    const roof = new MeshStandardMaterial({ map: roofMap, roughness: 0.8, side: DoubleSide });
    const coping = new MeshStandardMaterial({ color: '#aaa395', roughness: 0.77 });
    const roofHeight = height + 0.06;
    // The fixture and bracket are drawn in metres, then converted back to
    // plan coordinates. Both rows hang from the same physical rail.
    function spotlight(from: Point, target: Point, diffuser: Material) {
        const direction = new Vector3(
            (target[0] - from[0]) * metresPerPlanUnit,
            target[1] - from[1],
            (target[2] - from[2]) * metresPerPlanUnit,
        ).normalize();
        // Measure from the luminous disc at the open end, not the pivot.
        beams.get(target)?.source.set(from[0] * metresPerPlanUnit, from[1], from[2] * metresPerPlanUnit)
            .addScaledVector(direction, 0.211);
        const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), direction);
        const barrel = (material: Material, radius: number, depth: number, offset: number) => {
            add(material, new CylinderGeometry(radius, radius, depth, 16)
                .translate(0, -offset, 0).applyQuaternion(rotation)
                .scale(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit).translate(...from));
        };
        furniture(bronze, [from[0], height - 0.235, from[2]], 0.057, 0.23, 0.057);
        barrel(bronze, 0.119, 0.34, 0.04);
        barrel(diffuser, 0.098, 0.012, 0.211);
    }
    // A single cantilever above the signature lights the court portrait.
    const portraitHead: Point = [0, fixtureHeight, signatureZ + 1.33];
    furniture(bronze, [0, height - 0.085, signatureZ + 0.695], 0.092, 0.095, 1.29 * metresPerPlanUnit);
    beamAt(portraitMount.position);
    spotlight(portraitHead, portraitMount.position, lens);
    for (const room of rooms) {
        const finish = galleryFinishes[room.id];
        const aims = [room.pose.target, ...observationMounts.filter((m) => m.room === room.id).map((m) => m.position)];
        const targets = aims.map(beamAt);
        const displayWall = exhibitWall(wall, finish, displayTile, targets, 'outer');
        const featureWall = finish.feature && exhibitWall(wall, finish, displayTile, targets, 'feature');
        const soffitMaterial = exhibitCeiling(lid, finish, ceilingTile);
        const displayFloor = exhibitFloor(floor, finish, floorTile, [...targets, ...screenFinishes[room.number - 1].targets]);
        floorFinishes.add(displayFloor);
        const diffuser = new MeshStandardMaterial({ color: '#fff7ee', emissive: finish.key, roughness: 0.44 });
        diffuser.name = 'Luz de galería · ' + room.title;
        diffuser.userData.dayGlow = 1.8;
        diffuser.userData.nightGlow = 3.1;
        const rail = new MeshStandardMaterial({ color: finish.rail, roughness: 0.55, metalness: 0.22,
            emissive: finish.rail, emissiveIntensity: 0.17 });
        for (const surface of [displayWall, featureWall, displayFloor, soffitMaterial, diffuser, rail]) {
            if (surface) chapterLights.bind(room.id, surface, surface === diffuser ? 'lamp' : 'surface');
        }
        const { bays, angles, benchCenter, benchYaw } = room;
        const count = bays.length - 1;
        molding(coping, bays, height + 0.14, 0.28, 0.13);
        molding(bronze, bays, height + 0.29, 0.035, 0.155);
        if (room.id === 'gallery') {
            const outline = [
                ...arc(courtRadius - 0.04, room.start, room.end, count * 5),
                ...bays.slice().reverse(),
            ];
            const shape = new Shape(outline.map(([x, , z]) => new Vector2(x, -z)));
            shape.holes.push(new Path(liftOpening.map(([x, , z]) => new Vector2(x, -z))));
            const ceiling = new ShapeGeometry(shape);
            ceiling.rotateX(-Math.PI / 2).translate(0, height, 0);
            const pos = ceiling.getAttribute('position'), uv = ceiling.getAttribute('uv');
            const lightUv = [];
            for (let i = 0; i < pos.count; i++) {
                const x = pos.getX(i), z = pos.getZ(i);
                const u = (Math.PI + Math.atan2(-x, courtZ - z) - room.start) / (room.end - room.start);
                const v = Math.min(1, Math.max(0, (Math.hypot(x, z - courtZ) - courtRadius) / (outerRadius - courtRadius)));
                uv.setXY(i, x * metresPerPlanUnit / 2.4, z * metresPerPlanUnit / 2.4);
                lightUv.push(ceilingTile[0] + u * (ceilingTile[2] - ceilingTile[0]), 1 - ceilingTile[1] - v * (ceilingTile[3] - ceilingTile[1]));
            }
            ceiling.setAttribute('uv1', new BufferAttribute(new Float32Array(lightUv), 2));
            add(roof, ceiling.clone().translate(0, roofHeight - height, 0));
            add(soffitMaterial, ceiling);
        }
        for (let i = 0; i < count; i++) {
            const a = angles[i], b = angles[i + 1];
            const paving = screenArc(a, b, -0.02);
            const soffit = arc(courtRadius - 0.04, a, b, paving.length - 1);
            const interpolate = (f: number): Point => [
                bays[i][0] * (1 - f) + bays[i + 1][0] * f,
                0,
                bays[i][2] * (1 - f) + bays[i + 1][2] * f,
            ];
            for (let j = 0; j < paving.length - 1; j++) {
                const f = j / (paving.length - 1), g = (j + 1) / (paving.length - 1);
                const span = (edge: Point[], y: number) =>
                    [edge[j], edge[j + 1], interpolate(g), interpolate(f)].map(p => lift(p, y));
                const u0 = (i + f) / count, u1 = (i + g) / count;
                panel(displayFloor, span(paving, galleryFloorY), floorTile, u0, u1);
                if (room.id !== 'gallery') {
                    panel(soffitMaterial, span(soffit, height), ceilingTile, u0, u1);
                    panel(roof, span(soffit, roofHeight), ceilingTile, u0, u1);
                }
            }
            face(
                bays[i],
                bays[i + 1],
                height,
                featureWall && observationMounts.some((m) => m.room === room.id && m.bay === i && m.id === finish.feature?.artwork)
                    ? featureWall : displayWall,
                displayTile,
            );
            const leftWall = bays[i],
                rightWall = bays[i + 1];
            const dx = rightWall[0] - leftWall[0],
                dz = rightWall[2] - leftWall[2];
            const length = Math.hypot(dx, dz);
            // Each raised molding ends before the angle between wall bays.
            const edgePoint = (end: Point, inset: number): Point => [
                end[0] + (dx * inset + dz * 0.013) / length,
                0,
                end[2] + (dz * inset - dx * 0.013) / length,
            ];
            const trimA = edgePoint(leftWall, 0.014),
                trimB = edgePoint(rightWall, -0.014);
            segment(rail, trimA, trimB, 0.717, 0.029, 0.022);
            if (room.id === 'light') segment(diffuser, trimA, trimB, 4.07, 0.032, 0.021);
            if (room.id === 'music') {
                segment(rail, trimA, trimB, 3.64, 0.028, 0.022);
                segment(rail, trimA, trimB, 3.76, 0.019, 0.022);
            }
            const trackA = polar(Math.hypot(leftWall[0], leftWall[2] - courtZ) - trackOffset, a);
            const trackB = polar(Math.hypot(rightWall[0], rightWall[2] - courtZ) - trackOffset, b);
            segment(bronze, trackA, trackB, height - 0.085, 0.095, 0.065);
            const tx = trackB[0] - trackA[0], tz = trackB[2] - trackA[2];
            const onTrack = (fraction: number): Point =>
                [trackA[0] + tx * fraction, fixtureHeight, trackA[2] + tz * fraction];
            spotlight(onTrack(0.5), aims[i], diffuser);
            const spacing = 0.51 / (Math.hypot(tx, tz) * metresPerPlanUnit);
            for (const work of mounts) {
                if (work.angle < a || work.angle >= b) continue;
                let t = (work.angle - a) / (b - a);
                if (Math.abs(t - 0.5) < spacing) t = 0.5 + (t < 0.5 ? -spacing : spacing);
                spotlight(onTrack(t), work.position, diffuser);
            }
        }
        // Join the two edges of the inlay into one ribbon. Separate boxes
        // overlap at every bend and shimmer at shallow viewing angles.
        const line = screenArc(room.start, room.end).map(([x, , z]) => Math.atan2(x, z - courtZ));
        const ribbon = new PlaneGeometry(1, 1, line.length - 1, 1).rotateX(-Math.PI / 2);
        const ribbonPoints = ribbon.getAttribute('position');
        const inlayY = galleryFloorY + 0.005;
        function inlayEdge(angle: number, offset: number): Point {
            const [x, , z] = lanePoint(angle, 0, 0.45);
            return [x + Math.sin(angle) * offset, inlayY, z + Math.cos(angle) * offset];
        }
        line.forEach((angle, i) => {
            ribbonPoints.setXYZ(i, ...inlayEdge(angle, -0.017));
            ribbonPoints.setXYZ(line.length + i, ...inlayEdge(angle, 0.017));
        });
        add(gold, ribbon);
        if (room !== first) {
            const ends = [room.pier, room.bays[0]];
            segment(rail, ends[0], inlayEdge(room.start, -0.024), inlayY - 0.002, 0.004, 0.038);
            segment(rail, inlayEdge(room.start, 0.024), ends[1], inlayY - 0.002, 0.004, 0.038);
            // A pair of half-round piers marks each chapter without a door.
            for (const [i, end] of ends.entries()) {
                ao.disc(end[0], end[2], .17, .36, .49);
                const h = i ? height : screenHeight;
                add(rail, new CylinderGeometry(0.17, 0.17, h, 24).translate(end[0], h / 2, end[2]));
                add(gold, new CylinderGeometry(0.178, 0.178, 0.075, 24).translate(end[0], h - 0.07, end[2]));
            }
        }
        const stoneSeat = room.id === 'material';
        const support = stoneSeat ? rail : room.id === 'light' ? bronze : wood;
        const supportTop = stoneSeat ? 0.37 : 0.40;
        const seat = new MeshStandardMaterial({ map: stoneSeat ? stone.map : cloth, color: finish.seat,
            roughness: stoneSeat ? 0.78 : 0.96, emissive: finish.seat, emissiveIntensity: 0.20 });
        const pieces = room.id === 'music' ? 3 : 1;
        const top = stoneSeat ? supportTop : 0.43;
        function furnishBench(center: Point, yaw: number, floorOffset: number) {
            const atBench = (y: number, along = 0): Point => [
                center[0] + Math.cos(yaw) * along / metresPerPlanUnit, center[1] + y,
                center[2] - Math.sin(yaw) * along / metresPerPlanUnit,
            ];
            contact(atBench(floorOffset), 3.25, 1.24, yaw);
            for (const offset of [-0.84, 0.84]) {
                contact(atBench(floorOffset, offset), stoneSeat ? 0.58 : 0.46, 0.87, yaw);
                furniture(support, atBench((supportTop + floorOffset) / 2, offset),
                    stoneSeat ? 0.22 : 0.13, supportTop - floorOffset, 0.53, yaw);
            }
            if (!stoneSeat) furniture(support, atBench(0.413), galleryBenchSize.width, 0.034, 0.592, yaw);
            for (let i = 0; i < pieces; i++) {
                const p = atBench((top + galleryBenchSize.height) / 2, (i - (pieces - 1) / 2) * 2.28 / pieces);
                add(seat, new RoundedBoxGeometry(2.28 / pieces - 0.016, galleryBenchSize.height - top, 0.56, 2, stoneSeat ? 0.02 : 0.024)
                    .scale(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit).rotateY(yaw).translate(...p));
            }
        }
        furnishBench(benchCenter, benchYaw, galleryFloorY);
        // The archive and Mujeres share the same upholstered seat and timber supports.
        if (room.id === 'gallery') {
            for (const bench of archiveBenches) furnishBench(bench.center, bench.yaw, 0);
        }
    }
    const pedestal = new MeshStandardMaterial({ color: '#c9bdac', map: stone.map, roughness: 0.72 });
    for (const stand of sculptureStands) {
        const [x, , z] = stand.position;
        ao.box(x, z, 1.05 / metresPerPlanUnit, .98 / metresPerPlanUnit, .49, .62, stand.angle);
        furniture(wood, [x, 0.055, z], 1.05, 0.11, 0.98, stand.angle);
        furniture(pedestal, [x, 0.46, z], 1.13, 0.7, 1.04, stand.angle);
        furniture(bronze, [x, 0.83, z], 1.05, 0.04, 0.98, stand.angle);
    }
    // The south passage meets the existing glass entrance at the top of the steps.
    const half = portalWidth / 2,
        join = Math.asin(half / courtRadius),
        z0 = courtZ + courtRadius * Math.cos(join);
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
        passage.map((p) => lift(p, galleryFloorY)),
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
        face([x, 0, -1.15], [x, 0, 2.7], passageHeight, wall, sideWall, passageHeight - 0.9);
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
    const vestibuleGrain = timber(false);
    const vestibuleWood = new MeshStandardMaterial({
        map: vestibuleGrain, bumpMap: vestibuleGrain, bumpScale: 0.01, color: '#e6c4a1', roughness: 0.62,
    });
    const fabric = new MeshStandardMaterial({ map: cloth, bumpMap: cloth, bumpScale: 0.004, color: '#b8a792', roughness: 0.93 });
    function cushion(x: number, y: number, z: number, w: number, h: number, d: number) {
        add(fabric, new RoundedBoxGeometry(w / metresPerPlanUnit, h, d / metresPerPlanUnit, 2, 0.035).translate(x, y, z));
    }
    const jamb = entranceBays.at(-1)!;
    const sconceWall = architecturalWash(wall, 'foyer');
    const recessWall = architecturalWash(wall, 'planters');
    face([-half, 0, foyerBackZ], [half, 0, foyerBackZ], foyerHeight, wall, sideWall, passageHeight);
    for (const side of [-1, 1]) {
        face([side * half, 0, foyerBackZ], [side * jamb, 0, foyerBackZ], foyerHeight, sconceWall, endWall);
        face([side * jamb, 0, foyerBackZ], [side * jamb, 0, entranceGlassZ(jamb)], foyerHeight);
        const x = side * 4.52;
        contact([x, 0.001, 4.69], 3.12, 1.36);
        furniture(vestibuleWood, [x, 0.2, 4.69], 2.38, 0.21, 0.74);
        cushion(x, 0.69, 4.69 - 0.3 / metresPerPlanUnit, 2.38, 0.69, 0.18);
        for (const dx of [-0.6, 0.6])
            cushion(x + dx / metresPerPlanUnit, 0.44, 4.69 + 0.04 / metresPerPlanUnit, 1.185, 0.27, 0.62);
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
    const planted = planterFinishes();
    const planterStone = new MeshStandardMaterial({ map: stone.map, color: '#bda78d', roughness: 0.76, side: DoubleSide });
    const recessY = -0.075;
    const soilY = 0.443;
    for (const garden of gardens) {
        const side = Math.sign(garden[0][0]);
        // Close the recess beneath and behind the raised planting.
        panel(floor, [
            [side * (half - 0.04), recessY, z0],
            [side * jamb, recessY, z0],
            [side * jamb, recessY, foyerBackZ],
            [side * (half - 0.04), recessY, foyerBackZ],
        ], floorTile);
        panel(lid, garden.map((p) => lift(p, passageHeight)), ceilingTile);
        face(garden[1], garden[2], passageHeight, recessWall, sideWall, recessY);
        const cove = ([x, y, z]: Point): Point => [x - side * 0.07, y, z];
        segment(bronze, cove(garden[1]), cove(garden[2]), passageHeight - 0.89, 0.06, 0.135);
        segment(strip, cove(garden[1]), cove(garden[2]), passageHeight - 0.932, 0.022, 0.09);
        face(garden[3], garden[2], passageHeight, wall, sideWall, 0.46);
        face(garden[1], garden[0], passageHeight, wall, sideWall, 0.46);
        panel(planted.soil, garden.map((p) => lift(p, soilY)), floorTile);
        for (let j = 0; j < garden.length; j++) {
            const a = garden[j],
                b = garden[(j + 1) % garden.length];
            face(a, b, 0.452, planterStone, sideWall, recessY);
            const ax = b[0] - a[0], az = b[2] - a[2];
            const trim = 0.038 / Math.hypot(ax, az);
            segment(vestibuleWood, [a[0] + ax * trim, 0, a[2] + az * trim],
                [b[0] - ax * trim, 0, b[2] - az * trim], 0.461, 0.046, 0.074);
        }
        add(planted.leaves, planterLeaves(garden, soilY));
    }
    for (const material of [
        pavement.material, courtFinish, lens, strip, cladding, pedestal, lamp, sconceWall, recessWall,
        vestibuleWood, fabric, planterStone, planted.soil, planted.leaves,
    ]) chapterLights.bindCourt(material);
    // Gallery finishes call the original atlas materials' shader hooks. Isolate
    // the meshes used in the foyer and court so the two dimmers never stack.
    const sharedBases = new Set<Material>([wall, floor, lid, stone]);
    for (const [material, geometries] of parts) {
        const mesh = new Mesh(mergeGeometries(geometries), material);
        if (sharedBases.has(material)) {
            mesh.material = material.clone();
            mesh.material.onBeforeCompile = material.onBeforeCompile;
            mesh.material.customProgramCacheKey = material.customProgramCacheKey;
            chapterLights.bindCourt(mesh.material);
        }
        if (floorFinishes.has(material) && mesh.material instanceof MeshStandardMaterial) {
            ao.receive(mesh.geometry, mesh.material);
        }
        mesh.castShadow = material === pedestal || material === wood ||
            ['Gesso', 'Pietra', 'CieloSala'].includes(material.name);
        if (material === pedestal || material === roof || material === coping) mesh.receiveShadow = true;
        if (material === shade) mesh.renderOrder = 1;
        group.add(mesh);
        geometries.forEach((g) => g.dispose());
    }
    return { group, beams, chapterLights };
}
