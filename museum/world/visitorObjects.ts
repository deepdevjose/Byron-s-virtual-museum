import {
    CircleGeometry,
    CylinderGeometry,
    DoubleSide,
    Group,
    LatheGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    TorusGeometry,
    Vector2,
    Vector3,
    type BufferGeometry,
    type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { artistBio } from '../editorial/artistArchive';
import { canvasMap, seeded, timber } from './exteriorMaterials';
import { benchX, mosaicNearZ, seatingBays } from './gardenPlan';
import { floorAt } from './groundPlan';
import { metresPerPlanUnit as scale } from './scale';

type Kind = 'water' | 'tea' | 'book';
type Station = { kind: Kind; position: [number, number]; yaw: number };

const labels = {
    water: { title: 'Agua', hint: 'Beber agua' },
    tea: { title: 'Té', hint: 'Tomar té' },
    book: { title: 'Byron Gálvez', hint: 'Leer la biografía' },
} satisfies Record<Kind, { title: string; hint: string }>;

function stations(): Station[] {
    const random = seeded(19412009);
    const side = random() < 0.5 ? -1 : 1;
    const nearSide = side * (2.20 + random() * 0.44);
    const farSide = -side * (benchX - 1.29);
    const farZ = seatingBays[2 + Math.floor(random() * 4)] - 0.38;
    return [
        { kind: 'water', position: [nearSide, mosaicNearZ - 1.5], yaw: -side * 0.58 },
        { kind: 'tea', position: [farSide, farZ], yaw: side * 1.48 },
        { kind: 'water', position: [2.19, 6.27], yaw: -0.52 },
        { kind: 'tea', position: [4.35, -6.72], yaw: -0.88 },
        { kind: 'book', position: [-2.66, -6.02], yaw: 0.40 },
    ];
}

function part(parent: Group, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0) {
    const object = new Mesh(geometry, material);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
}

function porcelain() {
    const random = seeded(23391);
    const glaze = canvasMap(256, 256, (context) => {
        context.fillStyle = '#e4d6bb';
        context.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 3700; i++) {
            context.fillStyle = random() < 0.6 ? 'rgba(91,49,31,.10)' : 'rgba(255,251,220,.32)';
            context.fillRect(random() * 256, random() * 256, 0.5 + random() * 2, 0.5 + random() * 2);
        }
        context.fillStyle = '#697254';
        context.fillRect(0, 212, 256, 4);
        context.fillRect(0, 226, 256, 29);
    });
    return new MeshStandardMaterial({ map: glaze, bumpMap: glaze, bumpScale: 0.00015, roughness: 0.27 });
}

function ceramicTea(glaze: Material) {
    const cup = new Group();
    cup.name = 'Taza de té';
    const profile = [
        [0, 0.005], [0.047, 0.005], [0.053, 0.008], [0.059, 0.014], [0.063, 0.032],
        [0.069, 0.059], [0.071, 0.083], [0.070, 0.088], [0.066, 0.089], [0.063, 0.085],
        [0.061, 0.060], [0.056, 0.027], [0.049, 0.018], [0, 0.018],
    ];
    part(cup, new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 36), glaze);
    const handle = part(cup, new TorusGeometry(0.032, 0.008, 12, 28), glaze, 0.079, 0.052);
    handle.scale.set(0.88, 1, 0.68);
    const liquid = new MeshStandardMaterial({ color: '#975323', roughness: 0.24, metalness: 0.08 });
    part(cup, new CircleGeometry(0.063, 36), liquid, 0, 0.076).rotation.x = -Math.PI / 2;
    return cup;
}

function waterGlass() {
    const glass = new Group();
    glass.name = 'Vaso de agua';
    const profile = [
        [0, 0.005], [0.029, 0.005], [0.033, 0.008], [0.035, 0.014], [0.042, 0.119],
        [0.043, 0.128], [0.041, 0.131], [0.039, 0.128], [0.037, 0.113], [0.031, 0.02], [0, 0.018],
    ];
    const clear = new MeshStandardMaterial({ color: '#c4e2d8', transparent: true, opacity: 0.39, depthWrite: false, roughness: 0.11, metalness: 0.15, side: DoubleSide });
    const liquid = new MeshStandardMaterial({ color: '#a2cbd3', transparent: true, opacity: 0.58, depthWrite: false, roughness: 0.17, metalness: 0.10 });
    part(glass, new CylinderGeometry(0.0365, 0.032, 0.064, 32), liquid, 0, 0.050);
    part(glass, new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 36), clear);
    return glass;
}

function printPage(title: string, caption: string, copy: string, page: number) {
    return canvasMap(768, 928, (context) => {
        const random = seeded(3100 + page);
        context.fillStyle = '#eae0c9';
        context.fillRect(0, 0, 768, 928);
        for (let i = 0; i < 6200; i++) {
            context.fillStyle = random() < 0.65 ? 'rgba(106,76,45,.09)' : 'rgba(255,255,233,.27)';
            context.fillRect(random() * 768, random() * 928, 0.8 + random() * 3, 0.8 + random());
        }
        const gutter = page === 1 ? 768 : 0;
        const shade = context.createLinearGradient(gutter, 0, gutter + (page === 1 ? -116 : 116), 0);
        shade.addColorStop(0, 'rgba(103,76,40,.27)');
        shade.addColorStop(1, 'rgba(103,76,40,0)');
        context.fillStyle = shade;
        context.fillRect(0, 0, 768, 928);
        context.fillStyle = '#44372c';
        context.font = 'bold 30px sans-serif';
        context.fillText(caption, 69, 137, 621);
        context.font = 'bold 67px Georgia, serif';
        context.fillText(title, 65, 234, 638);
        context.fillStyle = '#a68245';
        context.fillRect(69, 270, 620, 5);
        context.fillStyle = '#30271e';
        context.font = '45px Georgia, serif';
        let line = '', y = 362;
        for (const word of copy.split(' ')) {
            const candidate = `${line} ${word}`.trim();
            if (context.measureText(candidate).width > 625 && line) {
                context.fillText(line, 68, y);
                y += 60;
                line = word;
            } else line = candidate;
        }
        context.fillText(line, 68, y);
        context.fillStyle = '#a68245';
        context.fillRect(69, 838, 620, 2);
        context.fillStyle = '#44372c';
        context.font = '31px Georgia, serif';
        context.fillText(String(page), page === 1 ? 68 : 667, 883);
    });
}

function biography() {
    const book = new Group();
    book.name = 'Biografía de Byron Gálvez';
    const cover = new MeshStandardMaterial({ color: '#46544b', roughness: 0.87 });
    const leaves = new MeshStandardMaterial({ color: '#d1bc96', roughness: 0.94 });
    part(book, new RoundedBoxGeometry(0.557, 0.014, 0.342, 2, 0.004), cover, 0, 0.007);
    for (const side of [-1, 1]) {
        part(book, new RoundedBoxGeometry(0.259, 0.019, 0.319, 2, 0.003), leaves, side * 0.132, 0.022);
        const page = new PlaneGeometry(0.260, 0.319, 8, 1).rotateX(-Math.PI / 2);
        const vertices = page.getAttribute('position');
        for (let i = 0; i < vertices.count; i++) {
            const u = (vertices.getX(i) + 0.13) / 0.26;
            vertices.setY(i, Math.pow(side < 0 ? u : 1 - u, 5) * 0.015);
        }
        page.computeVertexNormals();
        const pageMaterial = new MeshStandardMaterial({
            map: side < 0
                ? printPage('Byron Gálvez', 'MIXQUIAHUALA, HIDALGO   1941–2009', artistBio, 1)
                : printPage('Arte público', 'OBRA Y LEGADO',
                    'La pintura, la escultura y el grabado comparten espacio en su obra. En la plaza del museo, El Pisal ofrece otra forma de encontrarse con su trabajo a través del color y la escala del mosaico.', 2),
            roughness: 0.95, emissive: '#928064', emissiveIntensity: 0.10,
        });
        part(book, page, pageMaterial, side * 0.131, 0.032);
    }
    const ribbon = new MeshStandardMaterial({ color: '#874f47', roughness: 0.96 });
    part(book, new RoundedBoxGeometry(0.011, 0.003, 0.082, 1, 0.001), ribbon, 0.002, 0.019, 0.18);
    return book;
}

export function createVisitorObjects(targets: Mesh[], shade: MeshBasicMaterial) {
    const group = new Group();
    group.name = 'Objetos para descubrir';
    const grain = timber(false);
    const wood = new MeshStandardMaterial({ map: grain, bumpMap: grain, bumpScale: 0.007, color: '#b79774', roughness: 0.63 });
    const graphite = new MeshStandardMaterial({ color: '#383832', metalness: 0.45, roughness: 0.52 });
    const brass = new MeshStandardMaterial({ color: '#a68755', metalness: 0.56, roughness: 0.37 });
    const coaster = new MeshStandardMaterial({ color: '#665344', roughness: 0.92 });
    const hidden = new MeshBasicMaterial({ visible: false, side: DoubleSide });
    const glaze = porcelain();
    const cupMaterials = { water: waterGlass(), tea: ceramicTea(glaze) };
    const signWidth = 0.25, signHeight = 0.068;
    const labels3d = Object.fromEntries(Object.entries(labels).map(([kind, { title }]) => [kind, new MeshBasicMaterial({
        map: canvasMap(512, 140, (context) => {
            context.fillStyle = '#4f483a';
            context.fillRect(0, 0, 512, 140);
            context.strokeStyle = '#c6a56b';
            context.lineWidth = 4;
            context.strokeRect(10, 10, 492, 120);
            context.fillStyle = '#f1e3ca';
            context.font = '60px Georgia, serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(title, 256, 72, 455);
        }),
    })])) as Record<Kind, MeshBasicMaterial>;
    const placements: { x: number; y: number; z: number; clearance: number }[] = [];

    for (const { kind, position: [x, z], yaw } of stations()) {
        const y = floorAt(x * scale, z * scale);
        if (y === null) continue;
        const isBook = kind === 'book';
        const stand = new Group();
        stand.name = labels[kind].title;
        stand.position.set(x, y, z);
        stand.rotation.y = yaw;
        stand.scale.set(1 / scale, 1, 1 / scale);
        group.add(stand);
        placements.push({ x: x * scale, y, z: z * scale, clearance: isBook ? 0.63 : 0.55 });

        const topHeight = isBook ? 1.13 : 1.02;
        const width = isBook ? 0.68 : 0.48;
        const depth = isBook ? 0.43 : 0.40;
        if (y === 0) {
            const contact = part(stand, new PlaneGeometry(width + 0.44, depth + 0.36), shade, 0, 0.007);
            contact.rotation.x = -Math.PI / 2;
            contact.renderOrder = 1;
        }
        const foot = part(stand, new RoundedBoxGeometry(width - 0.05, 0.06, depth - 0.035, 2, 0.018), graphite, 0, 0.031);
        foot.castShadow = true;
        part(stand, new RoundedBoxGeometry(0.125, topHeight - 0.066, 0.11, 2, 0.016), wood, 0, topHeight * 0.5 + 0.025).castShadow = true;
        part(stand, new RoundedBoxGeometry(0.15, 0.05, 0.135, 2, 0.012), brass, 0, 0.086);

        const trays = new Group();
        trays.position.y = topHeight;
        trays.rotation.x = isBook ? 0.51 : 0;
        stand.add(trays);
        const top = part(trays, new RoundedBoxGeometry(width, 0.052, depth, 2, 0.011), wood);
        top.castShadow = top.receiveShadow = true;
        if (isBook) part(trays, new RoundedBoxGeometry(0.62, 0.028, 0.024, 1, 0.003), brass, 0, 0.039, 0.188);
        else {
            const saucer = kind === 'tea' ? glaze : coaster;
            part(trays, new CylinderGeometry(0.106, 0.090, 0.012, 32), saucer, 0, 0.031);
        }
        const handProp = isBook ? biography() : cupMaterials[kind].clone(true);
        handProp.position.y = isBook ? 0.031 : 0.037;
        if (kind === 'tea') handProp.rotation.y = -0.25;
        trays.add(handProp);

        const sign = part(stand, new PlaneGeometry(signWidth, signHeight), labels3d[kind], 0,
            topHeight - (isBook ? 0.175 : 0.064), depth * 0.46);
        sign.rotation.x = -0.30;

        // A slightly generous volume accommodates the transparent glass, its label and small aiming corrections.
        const target = part(trays, new RoundedBoxGeometry(isBook ? 0.56 : 0.25, isBook ? 0.12 : 0.21,
            isBook ? 0.35 : 0.25, 1, 0.016), hidden, 0, isBook ? 0.088 : 0.110);
        const actionData = {
            action: `visitor-${kind}`, label: labels[kind].hint, reach: 2.05, handProp,
        };
        Object.assign(target.userData, actionData, { contact: new Vector3(0, -0.036, 0.045) });
        Object.assign(sign.userData, actionData, { contactObject: target });
        targets.push(target, sign);
    }
    return {
        group,
        allows(x: number, z: number, eyeY = 1.65) {
            return placements.every((station) => Math.abs(eyeY - station.y - 1.65) > 1.1 ||
                (x - station.x) ** 2 + (z - station.z) ** 2 > station.clearance ** 2);
        },
    };
}
