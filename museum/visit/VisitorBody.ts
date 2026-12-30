import {
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    CatmullRomCurve3,
    Color,
    CylinderGeometry,
    DoubleSide,
    Euler,
    Float32BufferAttribute,
    Group,
    MathUtils,
    Mesh,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    Quaternion,
    RepeatWrapping,
    SphereGeometry,
    TorusGeometry,
    TubeGeometry,
    Vector3,
    type Material,
    type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasMap, seeded } from '../world/exteriorMaterials';
import { Footfalls, runningBlend, walkSpeed } from './gait';
import { disposeCharacter, loadCharacter, visitorModels, type VisitorAvatar } from '../world/characterAssets';
import { ImportedVisitor } from './ImportedVisitor';

export type VisitorAction = 'press' | 'page' | 'drink' | 'read' | 'pet' | 'visor' | 'pilot';
type HeldProp = 'water' | 'tea' | 'book' | Group;
type Pose = { speed: number; footfall?: number; phase?: number; floor?: number; seated?: boolean };
type Band = [y: number, xRadius: number, zRadius: number, centerZ?: number];
type Build = { shoulder: number; hip: number; jacket: string; shirt: string; pants: string; skin: string; shoes: string };
type Joint = { upper: Group; lower: Group; end: Group; firstLength: number; secondLength: number };
type Arm = Joint & { fingers: Group[]; thumb: Group };
type Rig = {
    trunk: Group;
    head: Group;
    arms: [Arm, Arm];
    legs: [Joint, Joint];
    shape: Build;
    props: Record<'water' | 'tea' | 'book', Group>;
    dispose: () => void;
};

const looks = {
    woman: { shoulder: 0.179, hip: 0.105, jacket: '#b5a286', shirt: '#52605b', pants: '#3e4e54', skin: '#c18f72', shoes: '#533e31' },
    man: { shoulder: 0.208, hip: 0.099, jacket: '#6d7563', shirt: '#afa493', pants: '#303c4a', skin: '#b28166', shoes: '#584334' },
};
const down = new Vector3(0, -1, 0);
const petDirection = new Vector3(0, -0.38, -0.92);
const leftAndRight = [-1, 1] as const;
const tau = Math.PI * 2;
const eyeHeight = 1.65;
const timing = {
    press: { contact: 0.31, release: 0.43, duration: 0.79 },
    page: { contact: 0.40, release: 1.42, duration: 1.78 },
    drink: { contact: 0.37, release: 1.51, duration: 1.88 },
    read: { contact: 0.38, release: 3.88, duration: 4.26 },
    visor: { contact: 0.36, release: 1.16, duration: 1.21 },
    pilot: { contact: 0.36, release: 1.03, duration: 1.08 },
    pet: { contact: 0.36, release: 1.21, duration: 1.63 },
};

function textile(size: number, denim = false) {
    const random = seeded(denim ? 7493 : 6832);
    const yarn = Array.from({ length: size }, () => 0.72 + random() * 0.18);
    const map = canvasMap(size, size, (ctx) => {
        const image = ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const fibre = Math.sin(x * Math.PI * 0.5) * Math.cos(y * Math.PI * 0.5);
            const wale = denim && (x + y) % 7 < 3 ? -16 : 2;
            const value = 145 + 65 * yarn[x] * yarn[y] + 29 * fibre + (random() - 0.5) * 24 + wale;
            const i = (y * size + x) * 4;
            image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
            image.data[i + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
    });
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(1.2, 1.65);
    map.anisotropy = 4;
    return map;
}

function bands(bands: Band[], from = 0, to = tau, detail = 32, folds = 0.04) {
    const points: number[] = [], uv: number[] = [], index: number[] = [];
    const height = bands[0][0] - bands[bands.length - 1][0];
    for (let i = 0; i < bands.length; i++) {
        const [y, x, z, centerZ = 0] = bands[i];
        for (let j = 0; j <= detail; j++) {
            const a = from + (to - from) * j / detail;
            const form = 1 + folds * (0.55 * Math.sin(a * 7 + y * 41) + 0.45 * Math.sin(a * 3 - y * 49));
            points.push(Math.sin(a) * x * form, y, centerZ + Math.cos(a) * z * form);
            uv.push(j / detail, (y - bands[bands.length - 1][0]) / height);
            const at = i * (detail + 1) + j;
            if (i && j) index.push(at - detail - 2, at - 1, at - detail - 1, at - detail - 1, at - 1, at);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
}

function buildRig(avatar: VisitorAvatar): Rig {
    const shape: Build = avatar.startsWith('woman') ? looks.woman : looks.man;
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    const maps = [textile(512), textile(512, true)];
    const texture = (color: string, fabric: CanvasTexture, roughness: number) => new MeshStandardMaterial({
        color, map: fabric, bumpMap: fabric, bumpScale: 0.0014, roughness, side: DoubleSide,
    });
    const coat = texture(shape.jacket, maps[0], 0.87);
    const shirt = texture(shape.shirt, maps[0], 0.93);
    const pants = texture(shape.pants, maps[1], 0.93);
    const piping = new MeshStandardMaterial({ color: new Color(shape.jacket).multiplyScalar(0.56), roughness: 0.88 });
    const seam = new MeshStandardMaterial({ color: new Color(shape.pants).multiplyScalar(0.75), roughness: 0.94 });
    const button = new MeshStandardMaterial({ color: '#6c5543', roughness: 0.52 });
    const skin = new MeshPhysicalMaterial({ color: shape.skin, roughness: 0.66, sheen: 0.25, sheenColor: new Color('#c88776') });
    const nail = new MeshPhysicalMaterial({ color: new Color(shape.skin).lerp(new Color('#ecc1af'), 0.45), roughness: 0.44 });
    const leather = new MeshStandardMaterial({ color: shape.shoes, map: maps[0], bumpMap: maps[0], bumpScale: 0.0006, roughness: 0.63 });
    const sole = new MeshStandardMaterial({ color: '#342f29', roughness: 0.92 });
    const metal = new MeshStandardMaterial({ color: '#c0a980', metalness: 0.55, roughness: 0.38 });
    const unit = new SphereGeometry(1, 20, 12);
    function mesh(root: Group, geometry: BufferGeometry, material: Material) {
        geometries.add(geometry);
        materials.add(material);
        const result = new Mesh(geometry, material);
        result.castShadow = true;
        result.receiveShadow = true;
        root.add(result);
        return result;
    }
    function oval(root: Group, material: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
        const result = mesh(root, unit, material);
        result.position.set(x, y, z);
        result.scale.set(sx, sy, sz);
        return result;
    }
    function stitch(root: Group, material: Material, coords: number[][], thickness = 0.0013) {
        const curve = new CatmullRomCurve3(coords.map(([x, y, z]) => new Vector3(x, y, z)));
        return mesh(root, new TubeGeometry(curve, 10, thickness, 4), material);
    }

    const trunk = new Group();
    const chestBands: Band[] = [
        [1.485, 0.083, 0.057, 0.101],
        [1.443, shape.shoulder * 0.92, 0.083, 0.103],
        [1.397, shape.shoulder, 0.104, 0.099],
        [1.330, shape.shoulder * 0.90, 0.116, 0.108],
        [1.275, shape.shoulder * 0.85, avatar === 'woman' ? 0.128 : 0.116, 0.104],
        [1.200, shape.shoulder * 0.80, 0.108, 0.116],
        [1.127, shape.shoulder * 0.74, 0.105, 0.114],
        [1.059, shape.shoulder * 0.79, 0.108, 0.105],
        [0.991, shape.shoulder * 0.87, 0.112, 0.102],
        [0.976, shape.shoulder * 0.86, 0.113, 0.102],
    ];
    // Complete the fallback silhouette for the drone while the selected GLB loads.
    const head = new Group();
    head.position.set(0, 1.626, 0.099);
    head.visible = false;
    trunk.add(head);
    oval(head, skin, 0, -0.13, 0, 0.052, 0.086, 0.055);
    oval(head, skin, 0, 0, 0, 0.084, 0.119, 0.101);
    oval(head, skin, 0, -0.013, -0.098, 0.014, 0.021, 0.014);
    oval(head, seam, 0, 0.062, 0.018, 0.091, 0.068, 0.103);
    for (const side of leftAndRight) {
        oval(head, skin, side * 0.082, 0, 0.002, 0.012, 0.022, 0.011);
        oval(head, sole, side * 0.033, 0.009, -0.094, 0.008, 0.0045, 0.004);
    }
    oval(trunk, shirt, 0, 1.429, 0.103, 0.081, 0.038, 0.056);
    mesh(trunk, bands(chestBands.map(([y, x, z, c]) => [y - 0.012, x * 0.93, z * 0.92, c])), shirt);
    const edge = 0.36;
    mesh(trunk, bands(chestBands, Math.PI + edge, 3 * Math.PI - edge, 46, 0.026), coat);
    for (const side of leftAndRight) {
        const opening = chestBands.map(([y, x, z, c = 0]) => [side * Math.sin(edge) * x, y, c - Math.cos(edge) * z]);
        stitch(trunk, piping, opening, 0.0022);
        const lapel: Band[] = [
            [1.462, 0.075, 0.065, 0.098],
            [1.408, 0.119, 0.104, 0.101],
            [1.356, 0.131, 0.121, 0.098],
            [1.302, 0.073, 0.133, 0.102],
            [1.270, 0.061, 0.132, 0.099],
        ];
        mesh(trunk, bands(lapel, side < 0 ? Math.PI + 0.25 : Math.PI - 0.64,
            side < 0 ? Math.PI + 0.64 : Math.PI - 0.25, 7, 0.02), coat);
        stitch(trunk, piping, [
            [side * 0.076, 1.121, -0.004], [side * 0.098, 1.111, -0.003],
            [side * 0.118, 1.099, 0.022],
        ]);
    }
    for (const y of [1.20, 1.117, 1.033]) {
        oval(trunk, button, 0.061, y, -0.002, 0.0105, 0.0105, 0.0035);
        oval(trunk, metal, 0.061, y - 0.001, -0.005, 0.0027, 0.0012, 0.0011);
    }
    mesh(trunk, bands([
        [1.025, shape.hip * 1.15, 0.097, 0.116], [0.993, shape.hip * 1.33, 0.110, 0.112],
        [0.950, shape.hip * 1.50, 0.117, 0.105], [0.902, shape.hip * 1.52, 0.113, 0.099],
        [0.856, shape.hip * 1.46, 0.103, 0.083], [0.819, shape.hip * 1.27, 0.072, 0.080],
    ]), pants);
    const thighLength = 0.426, calfLength = 0.429;
    const legs = leftAndRight.map((side) => {
        const upper = new Group(), lower = new Group(), end = new Group();
        const thighWidth = shape.hip * 0.69;
        mesh(upper, bands([
            [0.040, thighWidth * 0.88, 0.072],
            [0, thighWidth, 0.084], [-0.087, thighWidth * 1.08, 0.081, 0.003],
            [-0.18, thighWidth * 0.94, 0.072, 0.005], [-0.29, thighWidth * 0.81, 0.064, 0.001],
            [-0.371, thighWidth * 0.76, 0.063, -0.005], [-0.45, thighWidth * 0.75, 0.056, -0.004],
        ], 0, tau, 25, 0.04), pants);
        mesh(lower, bands([
            [0.034, thighWidth * 0.77, 0.054, 0.001], [-0.029, thighWidth * 0.78, 0.062],
            [-0.105, thighWidth * 0.79, 0.063, 0.008], [-0.215, thighWidth * 0.66, 0.056, 0.006],
            [-0.328, thighWidth * 0.55, 0.046, 0.002], [-0.413, thighWidth * 0.57, 0.046, -0.003],
        ], 0, tau, 25, 0.054), pants);
        stitch(upper, seam, [
            [side * thighWidth, -0.018, 0.012], [side * thighWidth * 1.09, -0.113, 0.014],
            [side * thighWidth * 0.88, -0.244, 0.013], [side * thighWidth * 0.76, -0.402, -0.008],
        ]);
        stitch(lower, seam, [
            [side * thighWidth * 0.78, 0.010, 0.010], [side * thighWidth * 0.80, -0.094, 0.011],
            [side * thighWidth * 0.65, -0.229, 0.006], [side * thighWidth * 0.56, -0.406, -0.005],
        ]);
        oval(end, sole, 0, -0.062, -0.044, 0.058, 0.019, 0.129);
        oval(end, leather, 0, -0.041, -0.049, 0.056, 0.035, 0.122);
        oval(end, leather, 0, -0.018, -0.005, 0.048, 0.044, 0.072);
        for (let i = 0; i < 4; i++) {
            const z = -0.022 - i * 0.015, y = 0.020 - i * 0.005;
            stitch(end, piping, [[-0.013, y, z - 0.005], [0, y + 0.002, z], [0.014, y, z + 0.006]], 0.0016);
        }
        return { upper, lower, end, firstLength: thighLength, secondLength: calfLength };
    }) as [Joint, Joint];

    const arms = leftAndRight.map((side) => {
        const upper = new Group(), lower = new Group(), end = new Group();
        const width = avatar === 'woman' ? 0.052 : 0.063;
        mesh(upper, bands([
            [0.054, width * 0.53, width * 0.61], [0.025, width * 0.93, width],
            [-0.034, width * 1.10, width * 1.12], [-0.103, width, width * 1.03],
            [-0.192, width * 0.81, width * 0.86], [-0.302, width * 0.75, width * 0.72],
        ]), coat);
        mesh(lower, bands([
            [0.028, width * 0.75, width * 0.71], [-0.038, width * 0.81, width * 0.79],
            [-0.122, width * 0.70, width * 0.72], [-0.199, width * 0.63, width * 0.62],
            [-0.241, width * 0.62, width * 0.61],
        ]), coat);
        mesh(lower, bands([
            [-0.227, width * 0.65, width * 0.64], [-0.249, width * 0.66, width * 0.64],
            [-0.253, width * 0.61, width * 0.59],
        ], 0, tau, 26, 0.02), piping);
        oval(lower, button, side * width * 0.66, -0.231, 0.004, 0.004, 0.007, 0.007);
        oval(end, skin, 0, 0.005, 0, 0.025, 0.026, 0.022);
        oval(end, skin, 0.001, -0.037, 0.001, 0.038, 0.043, 0.021);
        const fingers = [-0.025, -0.008, 0.010, 0.027].map((x, i) => {
            const finger = new Group();
            finger.position.set(side * x, -0.060 - (i === 3 ? -0.003 : 0.003), 0.002);
            end.add(finger);
            const length = [0.054, 0.065, 0.061, 0.049][i];
            const joint = oval(finger, skin, 0, -length * 0.43, -0.002, 0.0094, length * 0.48, 0.0105);
            joint.rotation.x = 0.12;
            oval(finger, skin, 0, -length * 0.76, -0.006, 0.008, length * 0.29, 0.0088);
            const tip = oval(finger, nail, 0, -length * 0.84, 0.0007, 0.0062, 0.0095, 0.0032);
            tip.rotation.x = 0.16;
            return finger;
        });
        const thumb = new Group();
        thumb.position.set(side * -0.029, -0.027, -0.010);
        thumb.rotation.z = side * -0.61;
        end.add(thumb);
        oval(thumb, skin, 0, -0.023, -0.004, 0.012, 0.032, 0.012);
        oval(thumb, nail, 0, -0.043, 0.004, 0.007, 0.012, 0.003);
        if (side < 0) {
            mesh(end, new TorusGeometry(0.026, 0.0027, 8, 28).rotateX(Math.PI / 2), metal).position.y = 0.013;
            oval(end, metal, -0.020, 0.014, 0.015, 0.012, 0.009, 0.008);
        }
        return { upper, lower, end, firstLength: 0.286, secondLength: 0.264, fingers, thumb };
    }) as [Arm, Arm];

    const ceramic = new MeshStandardMaterial({ color: '#d4c6ab', roughness: 0.28 });
    const glass = new MeshPhysicalMaterial({ color: '#c7e4e1', transparent: true, opacity: 0.56, roughness: 0.22, metalness: 0.13, side: DoubleSide });
    const water = new MeshStandardMaterial({ color: '#8ebabe', roughness: 0.16, transparent: true, opacity: 0.66 });
    const tea = new MeshStandardMaterial({ color: '#8b5630', roughness: 0.24 });
    const bookCover = new MeshStandardMaterial({ color: '#415752', roughness: 0.78, map: maps[0] });
    const bookPage = new MeshStandardMaterial({ color: '#e6d8bc', roughness: 0.91 });
    const textColor = new MeshStandardMaterial({ color: '#575048', roughness: 0.96 });
    function cup(container: Material, drink: Material, handle: boolean) {
        const group = new Group();
        const size = handle ? 0.048 : 0.040, top = handle ? 0.088 : 0.112;
        mesh(group, new CylinderGeometry(size, size * 0.78, top, 26, 1, true), container).position.y = top / 2;
        mesh(group, new CylinderGeometry(size * 0.89, size * 0.75, top * 0.72, 26), drink).position.y = top * 0.36;
        mesh(group, new TorusGeometry(size, 0.0028, 8, 28).rotateX(Math.PI / 2), container).position.y = top;
        if (handle) mesh(group, new TorusGeometry(0.024, 0.0055, 8, 21), container).position.set(size - 0.002, top * 0.55, 0);
        return group;
    }
    const book = new Group();
    mesh(book, new BoxGeometry(0.38, 0.015, 0.245), bookCover);
    for (const side of leftAndRight) {
        const pages = new Group();
        book.add(pages);
        pages.rotation.z = side * 0.08;
        mesh(pages, new BoxGeometry(0.181, 0.014, 0.224), bookPage).position.set(side * 0.095, 0.013, 0);
        for (let row = 0; row < 11; row++) {
            const width = row === 1 ? 0.074 : 0.112 + 0.032 * Math.sin(row * 2);
            if (row !== 2) mesh(pages, new BoxGeometry(width, 0.00015, row === 1 ? 0.002 : 0.0009), textColor)
                .position.set(side * 0.092, 0.0203, -0.077 + row * 0.014);
        }
    }
    const props = { water: cup(glass, water, false), tea: cup(ceramic, tea, true), book };
    // Clothes and details sharing the same joint and material render as one mesh.
    function mergeDetails(root: Group) {
        const batches = new Map<Material, Mesh<BufferGeometry, Material>[]>();
        for (const child of root.children) {
            if (child instanceof Group) mergeDetails(child);
            else if (child instanceof Mesh && !Array.isArray(child.material)) {
                const meshes = batches.get(child.material) ?? [];
                meshes.push(child);
                batches.set(child.material, meshes);
            }
        }
        for (const [material, meshes] of batches) {
            if (meshes.length < 2) continue;
            const parts = meshes.map((piece) => {
                piece.updateMatrix();
                return piece.geometry.clone().applyMatrix4(piece.matrix);
            });
            const merged = mergeGeometries(parts);
            for (const part of parts) part.dispose();
            if (merged) {
                root.remove(...meshes);
                mesh(root, merged, material);
            }
        }
    }
    mergeDetails(trunk);
    for (const joint of [...arms, ...legs]) for (const part of [joint.upper, joint.lower, joint.end]) mergeDetails(part);
    mergeDetails(book);

    return {
        trunk, head, arms, legs, shape,
        props,
        dispose() {
            for (const geometry of geometries) geometry.dispose();
            for (const material of materials) material.dispose();
            for (const map of maps) map.dispose();
        },
    };
}

export class VisitorBody {
    readonly group = new Group();
    private readonly held = new Group();
    private readonly euler = new Euler(0, 0, 0, 'YXZ');
    private readonly scratch = {
        a: new Vector3(), b: new Vector3(), target: new Vector3(), pole: new Vector3(),
        reach: new Vector3(), direction: new Vector3(), elbow: new Vector3(), wrist: new Vector3(),
        neutral: new Vector3(), blend: new Vector3(), rotation: new Quaternion(),
    };
    private readonly gait = new Footfalls();
    private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    private rig: Rig;
    private id: VisitorAvatar;
    private imported?: ImportedVisitor;
    private pending?: ImportedVisitor;
    private request = 0;
    private blendSpeed = 0;
    private lastFloor: number | undefined;
    private idle = 0;
    private action: {
        id: VisitorAction; t: number; target?: Vector3; effect?: () => void; contacted: boolean; attached?: Group;
    } | null = null;
    private pilot?: {
        visor: Group; remote: Group; pose: NonNullable<VisitorBody['action']>;
        aircraft: Vector3; yaw: number;
    };

    constructor(private camera: PerspectiveCamera, avatar: VisitorAvatar = 'woman') {
        this.id = avatar;
        this.rig = buildRig(avatar);
        this.group.name = 'Cuerpo del visitante';
        this.attachRig();
        this.update(0);
        this.loadAvatar();
    }

    private attachRig() {
        const { trunk, arms, legs } = this.rig;
        this.group.add(trunk, this.held);
        for (const joint of [...arms, ...legs]) this.group.add(joint.upper, joint.lower, joint.end);
    }

    get busy() { return this.action !== null; }

    setAvatar(id: VisitorAvatar) {
        if (this.busy || id === this.id) return;
        this.rig.dispose();
        this.imported?.dispose();
        this.pending?.dispose();
        this.imported = this.pending = undefined;
        this.group.clear();
        this.id = id;
        this.rig = buildRig(id);
        this.attachRig();
        this.update(0);
        this.loadAvatar();
    }

    private loadAvatar() {
        const request = ++this.request;
        void loadCharacter(visitorModels[this.id].url).then((asset) => {
            if (request !== this.request) { disposeCharacter(asset.scene); return; }
            try {
                this.pending = new ImportedVisitor(asset);
            } catch {
                disposeCharacter(asset.scene);
            }
        }).catch(() => { /* The first-person rig stays available while offline. */ });
    }

    setVisible(visible: boolean) { this.group.visible = visible; }

    startPiloting(remote: Group, visor: Group, aircraft: Vector3) {
        // Share the station's meshes and textures. Only the transforms belong to the pilot.
        this.stopPiloting();
        this.pilot = {
            remote: remote.clone(), visor: visor.clone(),
            aircraft, yaw: this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ').y,
            pose: { id: 'pilot', t: timing.pilot.release, contacted: true },
        };
        const gear = this.pilot;
        gear.remote.visible = true;
        gear.remote.position.set(0, 1.222, -0.404);
        gear.remote.rotation.set(0.18, 0, 0);
        gear.visor.position.set(0, 0, 0);
        gear.visor.rotation.set(0, 0, 0);
        this.group.add(gear.remote);
        if (this.imported) this.imported.setPilot(gear.visor);
        else {
            this.rig.head.visible = true;
            this.rig.head.add(gear.visor);
            gear.visor.position.set(0, -0.024, -0.115);
            gear.visor.rotation.y = Math.PI;
        }
        this.blendSpeed = 0;
        this.setVisible(true);
        this.update(0);
    }

    wearVisor(worn: boolean) {
        if (this.pilot) this.pilot.visor.visible = worn;
    }

    stopPiloting() {
        if (!this.pilot) return;
        this.pilot.visor.removeFromParent();
        this.pilot.remote.removeFromParent();
        this.imported?.setPilot(null);
        this.rig.head.visible = false;
        this.pilot = undefined;
    }

    play(id: VisitorAction, target?: Vector3, effect?: () => void, prop?: HeldProp) {
        if (this.action) return false;
        const group = prop instanceof Group ? prop : this.rig.props[prop ?? (id === 'read' ? 'book' : 'water')];
        const attached = id === 'drink' || id === 'read' || id === 'visor' || id === 'pilot' ? group.clone() : undefined;
        if (attached) {
            attached.position.set(0, 0, 0);
            attached.rotation.set(0, 0, 0);
            attached.scale.set(1, 1, 1);
            this.held.add(attached);
            this.held.visible = false;
        }
        this.action = { id, t: 0, target: target?.clone(), effect, contacted: false, attached };
        return true;
    }

    update(dt: number, pose?: Pose) {
        if (!this.action && this.pending) {
            this.imported = this.pending;
            this.pending = undefined;
            this.group.add(this.imported.model);
            this.rig.trunk.visible = false;
            if (this.pilot) {
                this.pilot.visor.position.set(0, 0, 0);
                this.pilot.visor.rotation.set(0, 0, 0);
                this.imported.setPilot(this.pilot.visor);
            }
            for (const joint of [...this.rig.arms, ...this.rig.legs]) {
                joint.upper.visible = joint.lower.visible = joint.end.visible = false;
            }
        }
        const elapsed = MathUtils.clamp(dt, 0, 0.10), reduced = this.reducedMotion.matches;
        const action = this.action;
        if (action) {
            action.t += elapsed;
            const dates = timing[action.id];
            if (!action.contacted && action.t >= dates.contact) {
                action.contacted = true;
                action.effect?.();
            }
            if (action.t >= dates.duration) {
                this.held.clear();
                this.action = null;
            }
        }
        this.easedFloor(elapsed, pose?.floor ?? this.camera.position.y - (pose?.seated ? 1.19 : eyeHeight));
        this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
        this.group.position.set(this.camera.position.x, this.lastFloor!, this.camera.position.z);
        this.group.rotation.y = this.euler.y;
        if (this.pilot) {
            // Turn towards the aircraft at a walking pace. Keep the previous
            // bearing directly overhead, where a tiny move would flip the pose.
            const { aircraft, yaw } = this.pilot;
            const x = this.group.position.x - aircraft.x, z = this.group.position.z - aircraft.z;
            if (x * x + z * z > 1) {
                const angle = Math.atan2(x, z) - yaw;
                const delta = Math.atan2(Math.sin(angle), Math.cos(angle));
                this.pilot.yaw += MathUtils.clamp(delta, -elapsed * 1.8, elapsed * 1.8);
            }
            this.group.rotation.y = this.pilot.yaw;
        }
        const speed = action ? 0 : pose?.speed ?? 0;
        this.blendSpeed = MathUtils.damp(this.blendSpeed, speed, 12, elapsed);
        this.idle += elapsed;
        if (pose?.phase === undefined) this.gait.advance(speed * elapsed, speed);
        const step = pose?.phase ?? this.gait.phase;
        const phase = step * Math.PI;
        const moving = reduced ? 0 : MathUtils.smoothstep(this.blendSpeed, 0.06, walkSpeed);
        const run = runningBlend(this.blendSpeed);
        const current = this.action ?? this.pilot?.pose;
        const dates = current ? timing[current.id] : undefined;
        const planted = current && dates
            ? MathUtils.smootherstep(current.t, 0, dates.contact) * (1 - MathUtils.smootherstep(current.t, dates.release, dates.duration))
            : 0;
        const crouch = current?.id === 'pet' ? planted * 0.26 : 0;
        const loweredEye = MathUtils.clamp(eyeHeight - (this.camera.position.y - this.lastFloor!) - 0.07, 0, 0.50);
        const sit = pose?.seated ? 0.43 : 0;
        const trunk = this.rig.trunk;
        const sway = moving * (0.008 + 0.007 * run) * Math.sin(phase);
        const torsoDrop = Math.max(crouch, sit, loweredEye) + 0.026 * moving * run;
        const forwardLean = Math.max(crouch, loweredEye - sit) * 0.25 + moving * 0.015 * run;
        trunk.position.set(sway, -torsoDrop, -forwardLean);
        trunk.rotation.z = -sway * 1.02;
        for (let i = 0; i < 2; i++) {
            this.poseLeg(i, phase, moving, run, torsoDrop, sit);
            this.poseArm(i, phase, moving, run, torsoDrop, forwardLean, sway, current, planted);
        }
        this.imported?.update(elapsed, step, reduced ? 0 : this.blendSpeed,
            Math.max(crouch, sit, loweredEye), this.rig.arms, this.rig.legs, planted,
            current?.id === 'read' || current?.id === 'visor' || current?.id === 'pilot');
        if (this.imported && current?.attached && this.held.visible) {
            const wrist = this.group.worldToLocal(this.imported.handPosition(this.scratch.a));
            this.held.position.add(wrist.sub(this.rig.arms[1].end.position));
        }
    }

    private easedFloor(dt: number, floor: number) {
        if (this.lastFloor === undefined || Math.abs(this.lastFloor - floor) > 0.36) this.lastFloor = floor;
        else this.lastFloor = MathUtils.damp(this.lastFloor, floor, 19, dt);
    }

    private poseLeg(i: number, phase: number, moving: number, run: number, drop: number, seated: number) {
        const { a, target, pole } = this.scratch;
        const side = leftAndRight[i];
        const rig = this.rig;
        const legPhase = phase + (i + 1) * Math.PI;
        const swing = Math.cos(legPhase);
        const heelLift = Math.max(0, -Math.sin(legPhase)) ** 1.4;
        a.set(side * rig.shape.hip * 0.71, 0.885 - drop, 0.102);
        target.set(side * rig.shape.hip * 0.92, 0.081 + heelLift * moving * (0.087 + 0.100 * run),
            -0.081 - swing * moving * (0.170 + 0.122 * run) - seated * 0.79);
        pole.set(side * 0.08, 0.05, -1);
        const leg = rig.legs[i];
        this.solve(leg, a, target, pole);
        leg.end.rotation.set(-heelLift * moving * (0.28 + 0.40 * run), side * -0.09, 0);
    }

    private poseArm(i: number, phase: number, moving: number, run: number, drop: number, forwardLean: number,
        sway: number, action: VisitorBody['action'], amount: number) {
        const { a, b, target, pole, neutral, blend, rotation } = this.scratch;
        const arm = this.rig.arms[i];
        const side = leftAndRight[i];
        const swing = -side * Math.cos(phase);
        a.set(side * this.rig.shape.shoulder + sway, 1.386 - drop, 0.118 - forwardLean);
        neutral.set(
            a.x + side * (0.052 + moving * 0.021),
            0.875 - drop + moving * (0.021 + 0.115 * run) + Math.sin(this.idle * 2.1 + i) * 0.002,
            0.105 - moving * (0.093 * run + swing * (0.119 + 0.135 * run)),
        );
        target.copy(neutral);
        b.copy(down);
        const supporting = (action?.id === 'read' || action?.id === 'visor' || action?.id === 'pilot') && i === 0;
        const active = action && (i === 1 || supporting);
        if (active && action) {
            this.actionPose(action, a, target, b, supporting);
            blend.copy(target);
            target.lerpVectors(neutral, blend, amount);
            b.lerp(down, 1 - amount).normalize();
        }
        pole.set(side * 0.43, -0.55, 0.78);
        this.solve(arm, a, target, pole);
        rotation.setFromUnitVectors(down, b);
        arm.end.quaternion.copy(rotation);
        arm.end.rotateY(side * 0.19 * (1 - amount));
        const point = active && action?.id === 'press';
        const gripping = active && (action?.attached || action?.id === 'page' || action?.id === 'pilot');
        for (let j = 0; j < arm.fingers.length; j++) {
            const finger = arm.fingers[j];
            const curl = point && j === 0 ? 0.03 : gripping ? 0.75 : point ? 0.85 : 0.12;
            finger.rotation.x = -(0.16 + moving * 0.13 + (j % 3) * 0.04) * (1 - amount) - curl * amount;
            finger.rotation.z = side * (j - 1.5) * 0.028;
        }
        arm.thumb.rotation.x = gripping || point ? -0.39 * amount : 0;
        if (i === 1 && action?.attached) this.moveProp(action, arm.end.position, b);
    }

    private actionPose(action: NonNullable<VisitorBody['action']>, shoulder: Vector3, wrist: Vector3, direction: Vector3, supporting: boolean) {
        const { target, t, id } = action;
        const dates = timing[id];
        const phase = MathUtils.smootherstep(t, dates.contact, dates.release);
        const aim = this.scratch.reach;
        if (target) this.group.worldToLocal(aim.copy(target));
        else aim.set(id === 'pet' ? 0.16 : 0.12, id === 'pet' ? 0.59 : 1.24, -0.60);
        if (id === 'visor' || id === 'pilot') {
            const lift = MathUtils.smootherstep(t, dates.contact, dates.release);
            aim.lerp(this.scratch.blend.set(0, id === 'visor' ? 1.63 : 1.26, id === 'visor' ? -0.13 : -0.41), lift);
            aim.x += (supporting ? -1 : 1) * (this.pilot ? 0.082 : 0.106);
            direction.set(supporting ? 0.45 : -0.45, 0.26, -0.85).normalize();
            wrist.copy(aim).addScaledVector(direction, -0.063);
            return;
        }
        if (id === 'drink' || id === 'read') {
            // Reach for the object, then bring it into the visitor's view.
            const lift = MathUtils.smootherstep(t, dates.contact, dates.contact + 0.45);
            const lower = MathUtils.smootherstep(t, dates.release - 0.30, dates.release);
            const inspect = id === 'drink' ? Math.sin(lift * (1 - lower) * Math.PI * 0.5) : lift * (1 - lower);
            aim.lerp(this.scratch.blend.set(
                id === 'drink' ? 0.145 : 0.158, id === 'drink' ? 1.43 : 1.30, id === 'drink' ? -0.265 : -0.44,
            ), inspect);
            if (supporting) {
                aim.x -= 0.34;
                aim.y -= 0.018;
            }
            direction.set(supporting ? 0.25 : -0.28, id === 'read' ? 0.20 : 0.50, -0.90).normalize();
            wrist.copy(aim).addScaledVector(direction, -0.062);
            return;
        }
        if (id === 'page') {
            aim.x -= 0.28 * phase;
            aim.y += 0.075 * Math.sin(phase * Math.PI);
            aim.z += 0.10 * Math.sin(phase * Math.PI);
        }
        if (id === 'pet') {
            const strokes = phase * tau * 2;
            aim.x += Math.sin(strokes) * 0.025;
            aim.y += Math.sin(strokes + Math.PI / 2) * 0.012;
            aim.z += Math.sin(strokes) * 0.070;
        }
        direction.subVectors(aim, shoulder).normalize();
        if (id === 'pet') direction.lerp(petDirection, 0.66).normalize();
        wrist.copy(aim).addScaledVector(direction, id === 'press' ? -0.119 : -0.09);
    }

    private moveProp(action: NonNullable<VisitorBody['action']>, wrist: Vector3, direction: Vector3) {
        const dates = timing[action.id];
        this.held.visible = action.t >= dates.contact && action.t <= dates.release + 0.06;
        if (!this.held.visible) return;
        const lift = MathUtils.smootherstep(action.t, dates.contact, dates.contact + 0.48);
        const lower = MathUtils.smootherstep(action.t, dates.release - 0.30, dates.release);
        const tilt = lift * (1 - lower);
        this.held.position.copy(wrist).addScaledVector(direction, 0.064);
        if (action.id === 'visor' || action.id === 'pilot') {
            this.held.position.x -= 0.106;
            this.held.position.y -= 0.033;
            this.held.rotation.set(0, action.id === 'visor' ? Math.PI * lift : 0, 0);
        } else if (action.id === 'read') {
            this.held.position.x -= 0.152;
            this.held.position.y -= 0.016;
            this.held.rotation.set(0.30 + tilt * 0.64, 0.045, 0.03);
        } else {
            this.held.position.x -= 0.020;
            this.held.position.y -= 0.072;
            this.held.rotation.set(tilt * 0.83, -0.15, tilt * -0.07);
        }
    }

    private solve(joint: Joint, root: Vector3, target: Vector3, pole: Vector3) {
        const { direction, elbow, wrist } = this.scratch;
        direction.subVectors(target, root);
        const distance = MathUtils.clamp(direction.length(), 0.035, joint.firstLength + joint.secondLength - 0.003);
        direction.normalize();
        const along = (joint.firstLength ** 2 - joint.secondLength ** 2 + distance ** 2) / (2 * distance);
        pole.addScaledVector(direction, -pole.dot(direction)).normalize();
        elbow.copy(root).addScaledVector(direction, along)
            .addScaledVector(pole, Math.sqrt(Math.max(0, joint.firstLength ** 2 - along ** 2)));
        wrist.copy(root).addScaledVector(direction, distance);
        joint.upper.position.copy(root);
        joint.upper.quaternion.setFromUnitVectors(down, pole.subVectors(elbow, root).normalize());
        joint.lower.position.copy(elbow);
        joint.lower.quaternion.setFromUnitVectors(down, pole.subVectors(wrist, elbow).normalize());
        joint.end.position.copy(wrist);
    }

    dispose() {
        this.request++;
        this.stopPiloting();
        this.imported?.dispose();
        this.pending?.dispose();
        this.held.clear();
        this.action = null;
        this.group.removeFromParent();
        this.group.clear();
        this.rig.dispose();
    }
}
