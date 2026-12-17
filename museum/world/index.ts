import { metresPerPlanUnit } from './scale';
import { signatureUrl } from '../branding';
import {
    BoxGeometry,
    CanvasTexture,
    ClampToEdgeWrapping,
    DoubleSide,
    Group,
    Light,
    ImageLoader,
    PCFShadowMap,
    Points,
    EquirectangularReflectionMapping,
    HalfFloatType,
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
import { createDaylight, type TimeMode } from './daylight';
import { buildSculptureGarden } from './sculptureGarden';
import { buildExterior } from './exterior';
import { dressOlive } from './olive';
import { sculptureStudies } from './sculptureStudies';
import { buildArtistRooms } from './artistRooms';
import { buildArtistEasel } from './artistEasel';
import { addSeatTargets } from './seats';
import { buildLift, type LiftModel } from './lift';
import { buildGroundFloor } from './groundFloor';
import { doorAngle, galleryDoorHeight, mounts, sculptureStands, rooms, polar, innerRadius, type Point } from './groundPlan';
export { floorAt, poses, roomAt } from './groundPlan';
import { polishedFloor, type FloorQuality } from './polishedFloor';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import transcoderScript from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import transcoderBinary from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';

type Placement = { id: string; title: string; position: Point; yaw: number; width: number; height: number };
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
    ctx.fillStyle = '#302b25';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#bd9b68';
    ctx.fillRect(0, 0, c.width, Math.max(3, c.height * 0.018));
    ctx.textAlign = align;
    for (const { text, font, y, color } of lines) {
        ctx.fillStyle = color || '#fff7e7';
        ctx.font = font;
        let size = Number(font.match(/(\d+)px/)?.[1]);
        while (ctx.measureText(text).width > 940 && size > 20) ctx.font = font.replace(/\d+px/, --size + 'px');
        ctx.fillText(text, align === 'center' ? 512 : 42, y);
    }
    const texture = new CanvasTexture(c);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return new Mesh(
        new PlaneGeometry(width / metresPerPlanUnit, height),
        new MeshBasicMaterial({
            map: texture,
            toneMapped: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
        }),
    );
}

function addArchitectureLabels(root: Group, targets: Mesh[]) {
    const inscription = lettering(
        [
            { text: 'MUSEO VIRTUAL', font: '500 44px sans-serif', y: 83, color: '#ead2ab' },
            { text: 'Byron Gálvez', font: '142px Georgia, serif', y: 237 },
            { text: '1941 — 2009', font: '53px Georgia, serif', y: 324 },
        ],
        3.9,
        1.44,
        'center',
    );
    inscription.position.fromArray(polar(innerRadius - 0.06, Math.PI, 2.05));
    inscription.userData.action = 'court';
    root.add(inscription);
    targets.push(inscription);
    for (const [i, room] of rooms.entries()) {
        const sign = lettering(
            [{ text: room.title, font: 'bold 95px Georgia, serif', y: 104 }],
            4.35,
            0.61,
            'center',
        );
        sign.position.fromArray(polar(innerRadius - 0.065, room.angle, galleryDoorHeight + 0.36));
        sign.rotation.y = room.angle + Math.PI;
        const angle = room.angle - doorAngle - 0.074;
        const plaque = lettering([
            { text: 'SALA ' + ['I', 'II', 'III', 'IV', 'V', 'VI'][i], font: 'bold 54px sans-serif', y: 99, color: '#ead2ab' },
            { text: room.title, font: '102px Georgia, serif', y: 223 },
            { text: 'Obras de la sala', font: '46px sans-serif', y: 308 },
        ], 1.75, 0.61);
        plaque.position.fromArray(polar(innerRadius - 0.055, angle, 1.58));
        plaque.rotation.y = angle + Math.PI;
        sign.userData.action = plaque.userData.action = 'room-' + room.id;
        root.add(sign, plaque);
        targets.push(sign, plaque);
    }
}

function hangWork(p: Placement, texture: Texture) {
    const group = new Group();
    group.name = p.id;
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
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
            { text: p.title, font: 'bold 120px Georgia, serif', y: 147 },
            { text: 'Byron Gálvez', font: '72px sans-serif', y: 243, color: '#ead2ab' },
        ],
        1.03,
        0.29,
    );
    label.scale.x = metresPerPlanUnit;
    label.position.set(p.width * 0.5 - 0.515, -p.height * 0.5 - 0.235, 0.066);
    label.userData.artworkId = p.id;
    group.add(backing, rim, canvas, label);
    return { group, targets: [canvas, label] };
}

export type MuseumWorld = {
    lift: LiftModel;
    easel: ReturnType<typeof buildArtistEasel>;
    updateView: (x: number, z: number, eyeY: number, elapsed?: number) => void;
    setTimeMode: (mode: TimeMode) => void;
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
        targets: Mesh[] = [];
    let artistRooms: ReturnType<typeof buildArtistRooms> | undefined;
    let artistEasel: ReturnType<typeof buildArtistEasel> | undefined;
    let daylight: ReturnType<typeof createDaylight> | undefined;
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
        artistRooms?.dispose();
        artistEasel?.dispose();
        reflection.dispose();
        scene.remove(root);
        daylight?.dispose();
        root.traverse((object) => {
            if (!(object instanceof Mesh || object instanceof Points)) return;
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
        onProgress(++completed / 7);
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
            new ImageLoader().loadAsync(signatureUrl).then(count),
        ] as const;
        const result = await Promise.allSettled(jobs);
        for (const item of result) if (item.status === 'rejected') throw item.reason;
        const [model, atlas, atriumProbe, galleryProbe, stone, floor, signature] = await Promise.all(jobs);
        atlas.colorSpace = LinearSRGBColorSpace;
        atlas.channel = 1;
        atlas.flipY = false;
        atlas.wrapS = atlas.wrapT = ClampToEdgeWrapping;
        atlas.minFilter = atlas.magFilter = LinearFilter;
        for (const probe of [atriumProbe, galleryProbe]) {
            probe.mapping = EquirectangularReflectionMapping;
            probe.colorSpace = LinearSRGBColorSpace;
        }
        const baked = new Set<MeshStandardMaterial>();
        const courtSun = { value: 1 };
        model.traverse((obj) => {
            if (!(obj instanceof Mesh) || !(obj.material instanceof MeshStandardMaterial)) return;
            const mat = obj.material;
            if (['Ferro', 'Soffitto', 'Corteccia'].includes(mat.name)) obj.castShadow = true;
            if (mat.name === 'Pavimento') obj.receiveShadow = true;
            const inGallery = ['Gesso', 'PavimentoSala', 'CieloSala'].includes(mat.name);
            mat.envMap = hdrTargets ? (inGallery ? galleryProbe : atriumProbe) : null;
            mat.envMapIntensity = 0.85;
            if (obj.geometry.hasAttribute('uv1')) {
                baked.add(mat);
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
                mat.customProgramCacheKey = () => (mat.name === 'Pavimento' ? 'court-shadow' : 'baked-stone');
                mat.onBeforeCompile = (shader) => {
                    if (mat.name === 'Pavimento') {
                        shader.uniforms.courtSun = courtSun;
                        shader.fragmentShader =
                            'uniform float courtSun;\n' +
                            shader.fragmentShader
                                .replace(
                                    '#include <shadowmap_pars_fragment>',
                                    '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>',
                                )
                                .replace(
                                    '#include <aomap_fragment>',
                                    '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= mix(1.,getShadowMask(),.38*courtSun);',
                                );
                    }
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
        if (baked.size !== 6) throw new Error('El atlas de iluminación no corresponde a la arquitectura.');
        const exterior = buildExterior(signature);
        const interior = buildGroundFloor(model);
        root.add(dressOlive(model));
        root.add(exterior, interior, sculptureStudies(hdrTargets ? galleryProbe : null, targets));
        for (const stand of sculptureStands) {
            const card = lettering(
                [
                    { text: catalogue.find((w) => w.id === stand.id)!.title, font: 'bold 100px Georgia', y: 121 },
                    { text: 'Estudio a partir de una fotografía', font: '53px sans-serif', y: 208, color: '#ead2ab' },
                ],
                1.03,
                0.25,
                'center',
            );
            card.rotation.y = stand.angle + Math.PI;
            card.position.fromArray(stand.position);
            card.position.y = 0.56;
            card.translateZ(0.53 / metresPerPlanUnit);
            card.userData.artworkId = stand.id;
            targets.push(card);
            root.add(card);
        }
        artistRooms = buildArtistRooms(stone, floor, targets);
        const easel = buildArtistEasel(targets, signature);
        artistEasel = easel;
        const lift = buildLift(stone, hdrTargets ? galleryProbe : null, targets);
        root.add(artistRooms.group, lift.group, easel.group);
        addSeatTargets(root, targets);
        const garden = await buildSculptureGarden(stone, renderer.capabilities.getMaxAnisotropy());
        await easel.ready;
        root.add(garden);
        for (const mesh of interior.children) {
            if (mesh instanceof Mesh && mesh.material.name === 'Gesso') baked.add(mesh.material);
            if (mesh instanceof Mesh && ['Pietra', 'Gesso'].includes(mesh.material.name)) targets.push(mesh);
        }
        const pending = new Set<string>();
        const retryAfter = new Map<string, number>();
        const records = new Map(catalogue.map((item) => [item.id, item]));
        async function loadMount(mount: (typeof mounts)[number]) {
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
                interior.add(work.group);
                targets.push(...work.targets);
            } catch {
                retryAfter.set(mount.id, performance.now() + 15000);
                pending.delete(mount.id);
            }
        }
        const sky = createDaylight(scene);
        daylight = sky;
        const accentLights: Light[] = [];
        const emitters = new Set<MeshStandardMaterial>();
        root.traverse((object) => {
            if (object instanceof Light && typeof object.userData.nightGlow === 'number') accentLights.push(object);
            if (!(object instanceof Mesh)) return;
            for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
                if (material instanceof MeshStandardMaterial && typeof material.userData.nightGlow === 'number')
                    emitters.add(material);
            }
        });
        let previousNight = -1;
        function updateLighting(elapsed: number) {
            sky.update(elapsed);
            const night = sky.nightAmount;
            if (Math.abs(night - previousNight) < 0.001) return;
            previousNight = night;
            courtSun.value = 1 - night;
            for (const light of accentLights) {
                const day = light.userData.dayGlow ?? 0;
                light.intensity = day + (light.userData.nightGlow - day) * night;
            }
            for (const material of emitters) {
                const day = material.userData.dayGlow ?? 0.12;
                material.emissiveIntensity = day + (material.userData.nightGlow - day) * night;
            }
            for (const material of baked) {
                // The galleries have their own track lighting. Most of the court's
                // baked irradiance is daylight coming through the oculus.
                const gallery = ['Gesso', 'PavimentoSala', 'CieloSala'].includes(material.name);
                material.lightMapIntensity = 4.9 * (1 - night * (gallery ? 0.2 : 0.86));
                material.envMapIntensity = 0.85 * (1 - night * (gallery ? 0.27 : 0.84));
            }
            reflection.invalidate();
        }
        function setTimeMode(mode: TimeMode) {
            sky.setMode(mode);
            previousNight = -1;
            updateLighting(0);
        }
        function updateView(x: number, z: number, eyeY: number, elapsed = 0) {
            sky.focusShadows(x, z);
            updateLighting(elapsed);
            artistRooms?.update(eyeY);
            easel.update(elapsed);

            for (const mount of mounts) {
                if (pending.has(mount.id) || Math.abs(mount.position[1] - eyeY) > 3) continue;
                if (
                    Math.hypot(x / metresPerPlanUnit - mount.position[0], z / metresPerPlanUnit - mount.position[2]) >
                    20
                )
                    continue;
                if ((retryAfter.get(mount.id) ?? 0) <= performance.now()) void loadMount(mount);
            }
        }
        addArchitectureLabels(root, targets);
        function setQuality(quality: FloorQuality) {
            sky.setShadowResolution(Math.min(quality === 'high' ? 2048 : 1024, renderer.capabilities.maxTextureSize));
            renderer.shadowMap.type = PCFShadowMap;
            renderer.shadowMap.enabled = quality !== 'light';
            renderer.shadowMap.needsUpdate = true;
            reflection.setQuality(quality);
        }
        root.scale.set(metresPerPlanUnit, 1, metresPerPlanUnit);
        scene.add(root);
        updateLighting(0);
        return { targets, lift, easel, updateView, setTimeMode, setQuality, dispose };
    } catch (error) {
        dispose();
        throw error;
    }
}
