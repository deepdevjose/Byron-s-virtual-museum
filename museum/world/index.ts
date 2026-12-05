import {
    BoxGeometry,
    CanvasTexture,
    ClampToEdgeWrapping,
    DoubleSide,
    Group,
    DirectionalLight,
    EquirectangularReflectionMapping,
    HalfFloatType,
    HemisphereLight,
    LinearFilter,
    LinearSRGBColorSpace,
    LoadingManager,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    TextureLoader,
    type Material,
    type Scene,
    type WebGLRenderer,
} from 'three';
import catalogue from '../../src/data/artworks.json';
import { buildExterior } from './exterior';
import { buildWings, wingFloorAt, wingMounts, wingPoses, wingRoomAt } from './wings';
import { polishedFloor, type FloorQuality } from './polishedFloor';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import transcoderScript from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import transcoderBinary from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';

type Point = [number, number, number];
type Pose = { position: Point; target: Point };
export const poses = {
    ...wingPoses,
    promenade: { position: [6, 1.65, -11.8], target: [20, 2.2, -11.8] },
    stair: { position: [9.9, 3.9, -3.35], target: [11.85, 4.5, -5.3] },
    upperPromenade: { position: [11.8, 6.15, -11.8], target: [22, 6.4, -11.8] },
    outside: { position: [0.8, 0.9, 27.8], target: [0, 2.5, 7.4] },
    entry: { position: [2.8, 1.65, 6.0], target: [-1.12, 2.72, -2.6] },
    threshold: { position: [0, 1.65, -7.25], target: [0, 1.83, -17.8] },
    gallery: { position: [2.52, 1.65, -9.3], target: [-1.32, 1.82, -16.38] },
} satisfies Record<string, Pose>;

export function roomAt(x: number, z: number, eyeY = 1.65) {
    const wing = wingRoomAt(x, z, eyeY - 1.65);
    if (wing === 'promenade' && eyeY > 4.8) return 'upperPromenade';
    if (wing) return wing;
    if (z > 8) return 'outside';
    if (Math.abs(x) < 1.9 && z >= -8.2 && z <= -7.0) return 'threshold';
    return z < -7.75 ? 'gallery' : 'entry';
}

function hitsBench(x: number, z: number, cx: number, cz: number, yaw: number, length: number) {
    const dx = x - cx,
        dz = z - cz;
    const u = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const v = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return Math.abs(u) < length / 2 + 0.2 && Math.abs(v) < 0.52;
}

export function canWalk(x: number, z: number) {
    const inside =
        (x * x + z * z <= 7.7 ** 2 && z >= -7.5) ||
        (Math.abs(x) <= 1.78 && z >= -8.25 && z <= -7.02) ||
        (Math.abs(x) <= 4.44 && z <= -8.03 && z >= -18.6);
    return (
        inside &&
        Math.hypot(x + 1.55, z + 0.25) > 1.72 &&
        !hitsBench(x, z, 0, -14.5, Math.PI / 2, 2.45) &&
        !hitsBench(x, z, -5.38, 2.9, -1.04, 2.5)
    );
}

// Return floor elevation so the same collision query supports steps and stacked rooms.
export function floorAt(x: number, z: number, previousFloor: number): number | null {
    const wing = wingFloorAt(x, z, previousFloor);
    if (wing !== null) return wing;
    if (previousFloor > 0.45) return null;
    if (z >= 7.35 && z <= 33.5) {
        const width = z < 8.75 ? 1.52 : z < 17 ? 7.52 : 8.85;
        const clearOfColumns = Math.hypot(Math.abs(x)-5.08, z-8.16) > .96;
        if (Math.abs(x) <= width && clearOfColumns) {
            return -0.75 * Math.max(0, Math.min(1, (z - 11) / 6));
        }
    }
    if (Math.abs(z + 11.8) <= 1.22 && x >= 4.36 && x <= 5.2) return 0;
    return canWalk(x, z) ? 0 : null;
}

type Placement = { id: string; title: string; position: Point; yaw: number; width: number; height: number };
const radial = (angle: number, height: number, radius = 7.83): Point => [
    Math.sin(angle) * radius,
    height,
    Math.cos(angle) * radius,
];
const placements: Placement[] = [
    {
        id: 'amanecer',
        title: 'Amanecer',
        position: radial(-1.79, 2.02),
        yaw: Math.PI - 1.79,
        width: 2.55,
        height: (2.55 * 1105) / 1500,
    },
    {
        id: 'maquillaje',
        title: 'Maquillaje',
        position: radial(2.02, 1.97),
        yaw: Math.PI + 2.02,
        width: 1.56,
        height: (1.56 * 1000) / 783,
    },
    {
        id: 'veladoras',
        title: 'Velitas',
        position: [0, 1.98, -18.89],
        yaw: 0,
        width: 2.65,
        height: (2.65 * 1391) / 1600,
    },
    {
        id: 'mujeres',
        title: 'Mujeres',
        position: [-4.62, 1.92, -14.25],
        yaw: Math.PI / 2,
        width: 2.38,
        height: (2.38 * 769) / 1000,
    },
    {
        id: 'compositoras',
        title: 'Compositoras',
        position: [4.62, 1.94, -15.45],
        yaw: -Math.PI / 2,
        width: 2.65,
        height: 2.65 * 0.588,
    },
];
export const artworkStops: Record<string, Pose> = Object.fromEntries(
    [...placements, ...wingMounts].map((p) => [
        p.id,
        {
            position: [
                p.position[0] + 3 * Math.sin(p.yaw),
                p.position[1] > 4.5 ? 6.15 : 1.65,
                p.position[2] + 3 * Math.cos(p.yaw),
            ] as Point,
            target: p.position,
        },
    ]),
);

const base = import.meta.env.BASE_URL + 'museum/world/';
function lettering(
    lines: { text: string; font: string; y: number; color?: string }[],
    width: number,
    height: number,
    align: CanvasTextAlign = 'left',
) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = Math.round((1024 * height) / width);
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('No se pudo crear la cartela.');
    ctx.textAlign = align;
    for (const { text, font, y, color } of lines) {
        ctx.fillStyle = color || '#493d2c';
        ctx.font = font;
        ctx.fillText(text, align === 'center' ? 512 : 15, y);
    }
    const texture = new CanvasTexture(c);
    texture.colorSpace = SRGBColorSpace;
    return new Mesh(
        new PlaneGeometry(width, height),
        new MeshBasicMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
            toneMapped: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
        }),
    );
}

function addArchitectureLabels(root: Group) {
    const a = 2.67;
    const name = lettering(
        [
            { text: 'MUSEO VIRTUAL', font: '500 35px sans-serif', y: 65 },
            { text: 'Byron', font: '143px Georgia, serif', y: 237 },
            { text: 'Gálvez', font: '143px Georgia, serif', y: 383 },
            { text: 'Luz, cuerpo y memoria', font: 'italic 42px Georgia, serif', y: 482 },
        ],
        2.96,
        1.65,
    );
    name.position.fromArray(radial(a, 2.15, 7.78));
    name.rotation.y = a + Math.PI;
    root.add(name);
    const entrance = lettering(
        [{ text: 'LA FIGURA HUMANA', font: '500 70px sans-serif', y: 91 }],
        2.42,
        0.31,
        'center',
    );
    entrance.position.set(0, 4.04, -7.65);
    root.add(entrance);
}

function hangWork(p: Placement, texture: Texture) {
    const group = new Group();
    group.name = p.id;
    group.position.fromArray(p.position);
    group.rotation.y = p.yaw;
    const backing = new Mesh(
        new BoxGeometry(p.width + 0.11, p.height + 0.11, 0.065),
        new MeshStandardMaterial({ color: '#30261d', roughness: 0.48 }),
    );
    const rim = new Mesh(
        new BoxGeometry(p.width + 0.055, p.height + 0.055, 0.035),
        new MeshStandardMaterial({ color: '#ac8b57', metalness: 0.42, roughness: 0.43 }),
    );
    rim.position.z = 0.038;
    texture.colorSpace = SRGBColorSpace;
    const canvas = new Mesh(
        new PlaneGeometry(p.width, p.height),
        new MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    canvas.position.z = 0.06;
    canvas.userData.artworkId = p.id;
    const label = lettering(
        [
            { text: p.title, font: '64px Georgia, serif', y: 90 },
            { text: 'Byron Gálvez', font: '42px sans-serif', y: 158 },
        ],
        0.86,
        0.18,
    );
    label.position.set(p.width * 0.5 - 0.43, -p.height * 0.5 - 0.18, 0.066);
    group.add(backing, rim, canvas, label);
    return { group, target: canvas };
}

// A sky panorama only visible through the glazing. The vertical gradient follows
// viewing elevation, with light haze near the horizon and a clear crown.
function makeSky() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#8cbedf');
    grad.addColorStop(0.3, '#bddbed');
    grad.addColorStop(0.51, '#e7ecdf');
    grad.addColorStop(1, '#a09479');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
    const sun = ctx.createRadialGradient(155, 24, 0, 155, 24, 53);
    sun.addColorStop(0, 'rgba(255,250,219,.97)');
    sun.addColorStop(0.06, 'rgba(255,247,217,.72)');
    sun.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 256, 128);
    const sky = new CanvasTexture(c);
    sky.colorSpace = SRGBColorSpace;
    sky.mapping = EquirectangularReflectionMapping;
    return sky;
}

export type MuseumWorld = {
    updateView: (x: number, z: number, eyeY: number) => void;
    targets: Object3D[];
    setQuality: (quality: FloorQuality) => void;
    dispose: () => void;
};
export async function buildWorld(
    scene: Scene,
    renderer: WebGLRenderer,
    onProgress: (fraction: number) => void = () => {},
): Promise<MuseumWorld> {
    const root = new Group(),
        targets: Object3D[] = [];
    const originals = scene.background;
    const manager = new LoadingManager();
    manager.setURLModifier((url) =>
        url.endsWith('basis_transcoder.js')
            ? transcoderScript
            : url.endsWith('basis_transcoder.wasm')
              ? transcoderBinary
              : url,
    );
    const ktx = new KTX2Loader(manager).setWorkerLimit(2).detectSupport(renderer);
    const fallback = new TextureLoader();
    const textures = new Set<Texture>();
    const remember = <T extends Texture>(t: T) => {
        textures.add(t);
        return t;
    };
    const primitives = new Set<Material>();
    const hdrTargets =
        renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const reflection = polishedFloor(root, hdrTargets);
    let disposed = false;
    const dispose = () => {
        disposed = true;
        reflection.dispose();
        scene.remove(root);
        scene.background = originals;
        root.traverse((object) => {
            if (!(object instanceof Mesh)) return;
            if ('isInstancedMesh' in object && 'dispose' in object && typeof object.dispose === 'function')
                object.dispose();
            object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const m of materials) {
                primitives.add(m);
                for (const v of Object.values(m)) if (v instanceof Texture) textures.add(v);
            }
        });
        primitives.forEach((m) => m.dispose());
        textures.forEach((t) => t.dispose());
        root.clear();
        ktx.dispose();
    };
    const loadSurface = async (name: string) => {
        let texture;
        try {
            texture = await ktx.loadAsync(base + name + '.ktx2');
        } catch {
            texture = await fallback.loadAsync(base + name + '.webp');
        }
        texture.wrapS = texture.wrapT = RepeatWrapping;
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        return remember(texture);
    };
    let completed = 0;
    const count = <T>(v: T): T => {
        onProgress(++completed / 11);
        return v;
    };
    const hdr = new EXRLoader().setDataType(HalfFloatType);
    try {
        const jobs = [
            new GLTFLoader()
                .setMeshoptDecoder(MeshoptDecoder)
                .loadAsync(base + 'court.glb')
                .then((asset) => {
                    root.add(asset.scene);
                    return count(asset.scene);
                }),
            hdr
                .loadAsync(base + 'court.exr')
                .then(remember)
                .then(count),
            hdr
                .loadAsync(base + 'atrium-probe.exr')
                .then(remember)
                .then(count),
            hdr
                .loadAsync(base + 'gallery-probe.exr')
                .then(remember)
                .then(count),
            loadSurface('travertine').then(count),
            loadSurface('stone-floor').then(count),
            ...placements.map((p) =>
                fallback
                    .loadAsync(base + p.id + '.webp')
                    .then(remember)
                    .then(count),
            ),
        ] as const;
        const result = await Promise.allSettled(jobs);
        for (const item of result) if (item.status === 'rejected') throw item.reason;
        const [model, atlas, atriumProbe, galleryProbe, stone, floor, ...paintings] = await Promise.all(jobs);
        atlas.colorSpace = LinearSRGBColorSpace;
        atlas.channel = 1;
        atlas.flipY = false;
        atlas.wrapS = atlas.wrapT = ClampToEdgeWrapping;
        atlas.minFilter = atlas.magFilter = LinearFilter;
        for (const probe of [atriumProbe, galleryProbe]) {
            probe.mapping = EquirectangularReflectionMapping;
            probe.colorSpace = LinearSRGBColorSpace;
        }
        let bakedSurfaces = 0;
        model.traverse((obj) => {
            if (!(obj instanceof Mesh) || !(obj.material instanceof MeshStandardMaterial)) return;
            const mat = obj.material;
            const inGallery = ['Gesso', 'PavimentoSala', 'CieloSala'].includes(mat.name);
            mat.envMap = hdrTargets ? (inGallery ? galleryProbe : atriumProbe) : null;
            mat.envMapIntensity = 0.85;
            if (obj.geometry.hasAttribute('uv1')) {
                bakedSurfaces++;
                const isFloor = mat.name.startsWith('Pavimento');
                mat.lightMap = atlas;
                mat.lightMapIntensity = 4.9;
                mat.map = isFloor ? floor : stone;
                mat.bumpMap = mat.map;
                mat.bumpScale = isFloor ? 0.001 : 0.00025;
                mat.roughness = isFloor ? 0.25 : 0.78;
                // Keep the baked diffuse contribution and add specular reflections
                // from the corresponding room probe. A live sun lights foliage
                // and metal without applying a second diffuse sun to the shell.
                mat.onBeforeCompile = (shader) => {
                    shader.uniforms.grainStrength = { value: isFloor ? 0.52 : 0.22 };
                    shader.fragmentShader =
                        'uniform float grainStrength;\n' +
                        shader.fragmentShader.replace(
                            '#include <map_fragment>',
                            'diffuseColor.rgb *= mix(vec3(0.88), texture2D(map, vMapUv).rgb, grainStrength);',
                        );
                    shader.fragmentShader = shader.fragmentShader.replace(
                        '#include <lights_fragment_end>',
                        `
                        irradiance = lightMapIrradiance;
                        iblIrradiance = vec3(0.);
                        reflectedLight.directDiffuse = vec3(0.);
                        #include <lights_fragment_end>
                    `,
                    );
                };
            }
            if (mat.name.startsWith('Foglia')) {
                mat.side = DoubleSide;
                mat.roughness = 0.58;
                mat.color.multiplyScalar(1.25);
            }
            if (mat.name === 'Intonaco') mat.map = stone;
            mat.needsUpdate = true;
        });
        if (bakedSurfaces !== 6) throw new Error('El atlas de iluminación no corresponde a la arquitectura.');
        for (const [i, p] of placements.entries()) {
            const work = hangWork(p, paintings[i]);
            root.add(work.group);
            targets.push(work.target);
        }
        const exterior = buildExterior();
        const wings = buildWings(stone, floor);
        root.add(exterior, wings);
        // Request the neighbouring wing when it first comes into reach. Keep the
        // courtyard's opening load independent of the size of the full catalogue.
        const pending = new Set<string>();
        const retryAfter = new Map<string, number>();
        const records = new Map(catalogue.map((item) => [item.id, item]));
        async function loadMount(mount: (typeof wingMounts)[number]) {
            const record = records.get(mount.id)!;
            pending.add(mount.id);
            try {
                const texture = await fallback
                    .loadAsync(base + mount.id + '.webp')
                    .catch(() => fallback.loadAsync(import.meta.env.BASE_URL + record.image.slice(2)));
                if (disposed) {
                    texture.dispose();
                    return;
                }
                remember(texture);
                const aspect = texture.image.width / texture.image.height;
                const width = Math.min(mount.maxWidth, mount.maxHeight * aspect);
                const work = hangWork({ ...mount, title: record.title, width, height: width / aspect }, texture);
                wings.add(work.group);
                targets.push(work.target);
            } catch {
                retryAfter.set(mount.id, performance.now() + 15000);
                pending.delete(mount.id);
            }
        }
        function updateView(x: number, z: number, eyeY: number) {
            exterior.visible = z > -7 || eyeY > 3;
            wings.visible = x > 4 || z < -7 || z > 8;
            if (x < 4 && (z > -7 || x < 1)) return;
            for (const mount of wingMounts) {
                if (pending.has(mount.id) || Math.abs(mount.position[1] - eyeY) > 3) continue;
                if (Math.hypot(x - mount.position[0], z - mount.position[2]) > 20) continue;
                if ((retryAfter.get(mount.id) ?? 0) <= performance.now()) void loadMount(mount);
            }
        }
        addArchitectureLabels(root);
        const key = new DirectionalLight('#fff0ca', 2.3);
        key.position.set(-5, 12, 5);
        root.add(key, new HemisphereLight('#d3e9f8', '#b7a485', 0.83));
        const sky = makeSky();
        remember(sky);
        scene.background = sky;
        scene.add(root);
        return { targets, updateView, setQuality: reflection.setQuality, dispose };
    } catch (error) {
        dispose();
        throw error;
    }
}
