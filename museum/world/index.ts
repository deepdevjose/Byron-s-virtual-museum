import { metresPerPlanUnit } from './scale';
import { signatureUrl } from '../branding';
import {
    BoxGeometry,
    CanvasTexture,
    ClampToEdgeWrapping,
    DoubleSide,
    Group,
    type BufferGeometry,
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
    type PerspectiveCamera,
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
import { airParticles } from './airParticles';
import { cinematicView } from './cinematicView';
import { buildHorizon } from './horizon';
import { createMeadow } from './meadow';
import { createGroundOcclusion } from './ambientOcclusion';
import { buildVegetation, loadVegetation } from './vegetation';
import { buildSculptureGarden, flowerSpray, loadPisal } from './sculptureGarden';
import { buildExterior, prepareExteriorFinishes } from './exterior';
import { buildEntranceDoors } from './entranceDoors';
import { buildAudioSpeakers } from './audioSpeakers';
import { buildDroneStation, loadFlightModels, type DroneStation } from './droneStation';
import { createWildlife } from './wildlife';
import { createGardenAnimals, type AnimalSound } from './gardenAnimals';
import { createVisitorObjects } from './visitorObjects';
import { buildPerimeter, perimeterAllows } from './perimeter';
import { dressOlive } from './olive';
import { sculptureStudies } from './sculptureStudies';
import { buildArtistRooms } from './artistRooms';
import { buildArtistEasel } from './artistEasel';
import { addSeatTargets } from './seats';
import { buildLift, type LiftModel } from './lift';
import { buildGroundFloor } from './groundFloor';
import { frameRim, paintingFinish, type CanvasFilm, type ExhibitBeam } from './painting';
import { galleryFinishes, roomText } from './galleryFinishes';
import { buildByronSignature } from './byronSignature';
import { observationMounts } from './observations';
import { courtInscription, museumLights } from './courtLighting';
import {
    floorAt,
    screenHalfDepth,
    mounts,
    sculptureStands,
    rooms,
    roomAt,
    polar,
    screenRadius,
    wallNormal,
    pictureSize,
    portraitMount,
    type PictureMount,
    type HallId,
    tree,
    courtZ,
    type Point,
} from './groundPlan';
export { floorAt, poses, roomAt } from './groundPlan';
import { contactShade, polishedFloor, type FloorQuality } from './polishedFloor';
import { planarReflections } from './planarReflections';
import { softGroundShadows } from './softShadows';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import transcoderScript from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import transcoderBinary from 'three/examples/jsm/libs/basis/basis_transcoder.wasm?url';

const hangings: (PictureMount & { room?: HallId; image?: string })[] = [...mounts, ...observationMounts, portraitMount];
const base = import.meta.env.BASE_URL + 'museum/world/';
function lettering(
    lines: { text: string; font: string; y: number; color?: string }[],
    width: number,
    height: number,
    align: CanvasTextAlign = 'left',
    accent?: string,
    columns = 1,
) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = Math.round((1024 * height) / width);
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('No se pudo crear la cartela.');
    ctx.fillStyle = '#302b25';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = accent ?? '#bd9b68';
    ctx.fillRect(0, 0, c.width, Math.max(3, c.height * (accent ? 0.07 : 0.018)));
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
        new PlaneGeometry(width / metresPerPlanUnit, height, columns),
        new MeshBasicMaterial({
            map: texture,
            toneMapped: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
        }),
    );
}

function addArchitectureLabels(root: Group, targets: Mesh[], lights: ReturnType<typeof buildGroundFloor>['chapterLights']) {
    // The court signs follow the plaster, even across the broader corners.
    function courtSign(mesh: Mesh<PlaneGeometry>, angle: number) {
        const pos = mesh.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
            const a = angle - pos.getX(i) / screenRadius(angle);
            pos.setXYZ(i, ...polar(screenRadius(a) - screenHalfDepth - 0.022, a, 2.03 + pos.getY(i)));
        }
        mesh.geometry.computeVertexNormals();
    }
    function onBay(mesh: Mesh, a: Point, b: Point) {
        mesh.position.set((a[0] + b[0]) / 2, 1.9, (a[2] + b[2]) / 2);
        mesh.rotation.y = wallNormal(a, b);
        mesh.translateZ(0.015);
    }
    function register(mesh: Mesh, action: string, name = action) {
        mesh.name = name;
        mesh.userData.action = action;
        root.add(mesh);
        targets.push(mesh);
    }
    for (const room of rooms) {
        const { number, id, title, panelAngle } = room;
        const plate = lettering(
            [
                { text: '0' + number, font: '52px sans-serif', y: 86, color: '#ead2ab' },
                { text: title, font: '110px Georgia, serif', y: 210 },
            ],
            3.64,
            0.96,
            'center',
            galleryFinishes[id].wall,
            24,
        );
        courtSign(plate, panelAngle);
        lights.bindCourt(plate.material);
        register(plate, 'room-' + id);
        const text = new Mesh(new PlaneGeometry(2.95 / metresPerPlanUnit, 1.405), roomText(id, title, number));
        lights.bind(id, text.material, 'picture');
        onBay(text, room.bays[0], room.bays[1]);
        register(text, 'room-' + id, 'chapter-' + id);
    }
}

function hangWork(mount: PictureMount & { room?: HallId }, texture: Texture<HTMLImageElement>, envMap: Texture | null,
    beam: ExhibitBeam | undefined, night: { value: number }) {
    const { width, height } = pictureSize(mount, texture.image.width, texture.image.height);
    const group = new Group();
    group.name = mount.id;
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    group.position.fromArray(mount.position);
    group.rotation.y = mount.yaw;
    const portrait = mount === portraitMount;
    // Thin dark edges for the paintings. The portrait gets a wider aluminium
    // moulding and an ivory mount, under the brushed metal signature.
    const mat = portrait ? 0.18 : 0;
    const border = portrait ? 0.115 : 0.092;
    const backing = new Mesh(
        new BoxGeometry(width + mat + border, height + mat + border, 0.072),
        new MeshStandardMaterial({ color: '#2d2925', roughness: 0.5 }),
    );
    const finish = paintingFinish(mount, beam, texture, envMap, width, height, night);
    const rim = new Mesh(frameRim(width + mat, height + mat, border), finish.rim);
    rim.position.z = 0.034;
    group.add(backing, rim);
    if (portrait) {
        const paper = new Mesh(
            new PlaneGeometry(width + mat, height + mat),
            new MeshBasicMaterial({ color: '#ede6d7', toneMapped: false }),
        );
        paper.position.z = 0.053;
        group.add(paper);
    }
    const canvas = new Mesh(new PlaneGeometry(width, height), finish.canvas);
    canvas.position.z = 0.055;
    group.add(canvas);
    return { group, canvas, frame: backing.geometry.parameters, film: finish.film };
}

export type MuseumWorld = {
    render: (camera: PerspectiveCamera, elapsed?: number, sharp?: boolean) => void;
    drone: DroneStation;
    lift: LiftModel;
    easel: ReturnType<typeof buildArtistEasel>;
    updateView: (x: number, z: number, eyeY: number, elapsed?: number, musicPulse?: number, aerial?: { x: number; y: number; z: number }) => void;
    setTimeMode: (mode: TimeMode) => void;
    targets: Object3D[];
    pictureTextures: ReadonlyMap<string, Texture<HTMLImageElement>>;
    filmSurfaces: ReadonlyMap<string, CanvasFilm>;
    surfaceAt: typeof floorAt;
    readonly doorOpening: number;
    readonly nightAmount: number;
    pet: ReturnType<typeof createGardenAnimals>['pet'];
    setQuality: (quality: FloorQuality) => void;
    dispose: () => void;
};
export async function buildWorld(
    scene: Scene,
    renderer: WebGLRenderer,
    onProgress: (fraction: number) => void = () => {},
    onAnimalSound: AnimalSound = () => {},
): Promise<MuseumWorld> {
    const root = new Group(),
        targets: Mesh[] = [];
    let artistRooms: ReturnType<typeof buildArtistRooms> | undefined;
    let artistEasel: ReturnType<typeof buildArtistEasel> | undefined;
    let gardenAnimals: ReturnType<typeof createGardenAnimals> | undefined;
    let daylight: ReturnType<typeof createDaylight> | undefined;
    let effects: ReturnType<typeof cinematicView> | undefined;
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
    const geometries = new Set<BufferGeometry>();
    const hdrTargets =
        renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const reflection = planarReflections(hdrTargets);
    let disposed = false;
    const dispose = () => {
        disposed = true;
        artistRooms?.dispose();
        artistEasel?.dispose();
        gardenAnimals?.dispose();
        effects?.dispose();
        scene.remove(root);
        daylight?.dispose();
        root.traverse((object) => {
            if (!(object instanceof Mesh || object instanceof Points)) return;
            if ('isInstancedMesh' in object && 'dispose' in object && typeof object.dispose === 'function')
                object.dispose();
            geometries.add(object.geometry);
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const m of materials) {
                primitives.add(m);
                for (const v of Object.values(m)) if (v instanceof Texture) textures.add(v);
            }
        });
        geometries.forEach((g) => g.dispose());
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
        onProgress(++completed / jobs.length);
        return v;
    };
    const hdr = new EXRLoader().setDataType(HalfFloatType);
    const anisotropy = renderer.capabilities.getMaxAnisotropy();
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
        loadPisal(anisotropy).then((fragment) => {
            root.add(fragment);
            return count(fragment);
        }),
        flowerSpray(anisotropy).then((material) => {
            primitives.add(material);
            remember(material.map!);
            return count(material);
        }),
        buildAudioSpeakers().then((speakers) => {
            root.add(speakers);
            return count(speakers);
        }),
        loadFlightModels().then((models) => {
            root.add(...models);
            return count(models);
        }),
        loadVegetation(anisotropy).then((models) => {
            for (const plant of models.values()) root.add(plant);
            return count(models);
        }),
        prepareExteriorFinishes(anisotropy).then((finishes) => {
            for (const texture of Object.values(finishes)) remember(texture);
            return count(finishes);
        }),
        new HDRLoader().setDataType(HalfFloatType)
            .loadAsync(base + 'kloofendal_48d_partly_cloudy_puresky_2k.hdr')
            .then(remember)
            .catch(() => null) // The analytic sky can run without the panorama.
            .then(count),
    ] as const;
    try {
        const result = await Promise.allSettled(jobs);
        for (const item of result) if (item.status === 'rejected') throw item.reason;
        const [
            model, atlas, atriumProbe, galleryProbe, stone, floor, signature, pisal, blossom, ,
            flightModels, plantModels, exteriorFinishes, panorama,
        ] = await Promise.all(jobs);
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
        const electricLight = { value: 0 };
        const sky = createDaylight(scene, panorama, hdrTargets);
        daylight = sky;
        model.traverse((obj) => {
            if (!(obj instanceof Mesh) || !(obj.material instanceof MeshStandardMaterial)) return;
            const mat = obj.material;
            if (['Ferro', 'Soffitto', 'Corteccia'].includes(mat.name)) obj.castShadow = true;

            const inGallery = ['Gesso', 'PavimentoSala', 'CieloSala'].includes(mat.name);
            mat.envMap = hdrTargets ? (inGallery ? galleryProbe : atriumProbe) : null;
            mat.envMapIntensity = 0.85;
            if (obj.geometry.hasAttribute('uv1')) {
                baked.add(mat);
                const isFloor = mat.name.startsWith('Pavimento');
                const court = mat.name === 'Pavimento';
                // The original atlas and probe include fixed silhouettes and sun patches
                // from the prototype. Only the walls, soffits and galleries still use them.
                mat.lightMap = court ? null : atlas;
                if (court) mat.envMap = null;
                mat.lightMapIntensity = 4.9;
                mat.map = isFloor ? floor : stone;
                mat.bumpMap = mat.map;
                mat.bumpScale = isFloor ? 0.001 : 0.00025;
                mat.roughness = court ? 0.49 : isFloor ? 0.32 : 0.78;
                mat.customProgramCacheKey = () => (court ? 'court-shadow' : 'baked-stone');
                mat.onBeforeCompile = (shader) => {
                    if (court) {
                        shader.fragmentShader = softGroundShadows(shader.fragmentShader);
                        shader.uniforms.planter = { value: [tree.x, tree.z - courtZ, tree.radius] };
                        shader.fragmentShader = 'uniform vec3 planter;\n' + shader.fragmentShader;
                    }
                    shader.uniforms.grainStrength = { value: isFloor ? 0.52 : 0.22 };
                    shader.uniforms.electricLight = electricLight;
                    shader.uniforms.skyReturn = { value: sky.skylight };
                    shader.fragmentShader =
                        'uniform float grainStrength; uniform float electricLight; uniform vec3 skyReturn;\n' +
                        shader.fragmentShader.replace(
                            '#include <map_fragment>',
                            'diffuseColor.rgb *= mix(vec3(0.88), texture2D(map, vMapUv).rgb, grainStrength);',
                        );
                    shader.fragmentShader = shader.fragmentShader.replace(
                        '#include <lights_fragment_end>',
                        `
                        ${
                            court
                                ? `
                        // Follow the current skylight shadow. Contact at the stone rim
                        // remains visible when direct light fades, even in light mode.
                        vec2 ground = vMapUv * ${(2.4 / metresPerPlanUnit).toFixed(2)};
                        float underRim = smoothstep(planter.z - .06, planter.z + .36, distance(ground, planter.xy));
                        // Broad diffuse light under the oculus, warmer reflected stone
                        // towards the perimeter. The shadow map carries the direct sun.
                        float aperture = 1.0 / (1.0 + .027 * dot(ground, ground));
                        float perimeter = smoothstep(8.0, 14.0, length(ground));
                        vec3 stoneBounce = vec3(.58, .50, .40) * (1.0 - .34 * electricLight);
                        irradiance = stoneBounce + skyReturn * (.48 + .68 * aperture);
                        irradiance += vec3(1., .68, .39) * perimeter * (.08 + .38 * electricLight);
                        irradiance *= mix(.41, 1.0, underRim);
                        #ifdef USE_SHADOWMAP
                            reflectedLight.directDiffuse *= .91;
                        #else
                            reflectedLight.directDiffuse *= electricLight;
                            reflectedLight.directSpecular *= electricLight;
                        #endif
                        `
                                : `
                        irradiance = lightMapIrradiance;
                        iblIrradiance = vec3(0.);
                        reflectedLight.directDiffuse *= electricLight;
                        reflectedLight.directSpecular *= electricLight;
                        `
                        }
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
        // Leave the loading UI a turn between heavy geometry builders.
        const entrance = buildEntranceDoors();
        const ao = createGroundOcclusion();
        remember(ao.map);
        const meadow = createMeadow(sky.atmosphere.weather.value, anisotropy);
        remember(meadow.map);
        remember(meadow.normalMap);
        const exterior = buildExterior(signature, sky.atmosphere.weather.value, meadow, exteriorFinishes, ao, reflection);
        root.add(exterior, entrance.group, buildPerimeter(stone));
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const shade = contactShade();
        const drone = buildDroneStation(flightModels, stone, shade, targets);
        root.add(drone.group);
        const { group: interior, beams, chapterLights } = buildGroundFloor(model, shade, ao);
        const view = cinematicView(renderer, scene, sky, beams, chapterLights, hdrTargets);
        effects = view;
        const dust = airParticles();
        root.add(dust.particles);
        const courtDetails = new Group();
        courtDetails.add(dressOlive(model), sculptureStudies(hdrTargets ? galleryProbe : null, targets));
        model.traverseVisible((object) => {
            if (object instanceof Mesh && ['Soffitto', 'Ferro', 'Intonaco', 'Terra'].includes(object.material.name))
                chapterLights.bindCourt(object.material);
        });
        root.add(interior, courtDetails);
        for (const stand of sculptureStands) {
            const card = lettering(
                [{ text: 'Estudio a partir de una fotografía', font: '57px Georgia, serif', y: 92, color: '#ead2ab' }],
                0.93,
                0.13,
                'center',
            );
            card.rotation.y = stand.angle + Math.PI;
            card.position.fromArray(stand.position);
            card.position.y = 0.63;
            card.translateZ(0.53 / metresPerPlanUnit);
            card.userData.artworkId = stand.id;
            targets.push(card);
            courtDetails.add(card);
        }
        artistRooms = buildArtistRooms(stone, floor, targets, sky.skylight, electricLight);
        const easel = buildArtistEasel(targets, signature);
        artistEasel = easel;
        const lift = buildLift(stone, hdrTargets ? galleryProbe : null, targets);
        courtDetails.add(easel.group);
        root.add(artistRooms.group, lift.group);
        addSeatTargets(root, targets);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const horizon = buildHorizon(sky.atmosphere, meadow);
        const vegetation = buildVegetation(renderer, plantModels, sky.atmosphere, horizon, ao);
        const garden = buildSculptureGarden(stone, blossom, ao, reflection);
        sky.bindExterior(exterior, entrance.group, garden);
        root.add(garden.add(pisal), horizon.group, vegetation.group, reflection.register('floor', polishedFloor()));
        for (const mesh of interior.children) {
            if (mesh instanceof Mesh && mesh.material.lightMap === atlas) baked.add(mesh.material);
            if (mesh instanceof Mesh && ['Pietra', 'Gesso'].includes(mesh.material.name)) targets.push(mesh);
        }
        // Keep decoding and GPU uploads spread out when entering the court or
        // jumping between rooms. Prioritise the closest unmounted picture.
        const pending = new Set<string>();
        let loading = 0;
        const retryAfter = new Map<string, number>();
        const records = new Map(catalogue.map((item) => [item.id, item]));
        const pictureTextures = new Map<string, Texture<HTMLImageElement>>();
        const filmSurfaces = new Map<string, CanvasFilm>();
        // Decode neighbouring works off the render path. Space out GPU uploads
        // so facing a new wall cannot trigger a whole row of mipmap builds.
        let nextUpload = Promise.resolve();
        function uploadWhenIdle(texture: Texture) {
            const upload = nextUpload.then(() => new Promise<void>(resolve => {
                if (disposed) return resolve();
                const send = () => {
                    try {
                        if (!disposed) renderer.initTexture(texture);
                    } catch {
                        // Pre-upload is optional. The next visible draw can
                        // initialise this texture without blocking the queue.
                    }
                    resolve();
                };
                setTimeout(() => {
                    if (disposed) return resolve();
                    if (typeof window.requestIdleCallback === 'function')
                        window.requestIdleCallback(send, { timeout: 300 });
                    else send();
                }, 45);
            }));
            nextUpload = upload;
            return upload;
        }
        async function loadMount(mount: (typeof hangings)[number]) {
            pending.add(mount.id);
            loading++;
            try {
                const texture =
                    mount.image
                        ? await fallback.loadAsync(import.meta.env.BASE_URL + mount.image)
                        : await fallback
                              .loadAsync(base + mount.id + '.webp')
                              .catch(() =>
                                  fallback.loadAsync(import.meta.env.BASE_URL + records.get(mount.id)!.image.slice(2)),
                              );
                if (disposed) {
                    texture.dispose();
                    return;
                }
                remember(texture);
                texture.colorSpace = SRGBColorSpace;
                texture.anisotropy = Math.min(4, anisotropy);
                if (!entranceIds.has(mount.id)) {
                    await texture.image.decode?.().catch(() => {});
                    await uploadWhenIdle(texture);
                    if (disposed) return;
                }
                const beam = beams.get(mount.position);
                const work = hangWork(mount, texture, hdrTargets ? galleryProbe : null, beam, electricLight);
                beam?.frame.setZ(work.frame.width / 2).setW(work.frame.height / 2);
                if (mount.room) {
                    for (const part of work.group.children) {
                        if (part instanceof Mesh) chapterLights.bind(mount.room, part.material, 'picture');
                    }
                } else chapterLights.bindCourtObject(work.group);
                interior.add(work.group);
                reflection.invalidate();
                work.canvas.userData.artworkId = mount.id;
                if (records.get(mount.id)?.video) {
                    work.canvas.userData.film = true;
                    filmSurfaces.set(mount.id, work.film);
                    if (mount.room) chapterLights.registerFilm(mount.room, work.film.blend);
                }
                targets.push(work.canvas);
                pictureTextures.set(mount.id, texture);
            } catch {
                retryAfter.set(mount.id, performance.now() + 15000);
                pending.delete(mount.id);
            } finally {
                loading--;
            }
        }
        // These works face the entrances. Hang them before the first frame, even on a cold reload.
        const entryWorks = [portraitMount, ...[rooms[0], rooms[rooms.length - 1]].flatMap(room => {
            const paintings = mounts.filter(mount => mount.room === room.id);
            const stills = observationMounts.filter(mount => mount.room === room.id);
            return room.id === 'music' ? [paintings[0], stills[0]] : [paintings.at(-1)!, stills.at(-1)!];
        })];
        const entranceIds = new Set(entryWorks.map(work => work.id));
        await Promise.all([easel.prepare(), ...entryWorks.map(loadMount)]);
        const inscription = courtInscription();
        const wildlife = createWildlife();
        const objects = createVisitorObjects(targets, shade);
        const ground = (x: number, z: number) => (perimeterAllows(x, z) && objects.allows(x, z) ? floorAt(x, z) : null);
        const animals = createGardenAnimals((x, z) => {
            if (z < 34.5) return null;
            const y = ground(x, z);
            if (
                y === null ||
                ground(x - 0.18, z) === null ||
                ground(x + 0.18, z) === null ||
                ground(x, z - 0.18) === null ||
                ground(x, z + 0.18) === null
            )
                return null;
            return y;
        }, onAnimalSound);
        gardenAnimals = animals;
        targets.push(...animals.targets);
        const courtLights = museumLights();
        courtDetails.add(courtLights.group, inscription.mesh, buildByronSignature(signature, targets, hdrTargets ? atriumProbe : null));
        chapterLights.bindCourtObject(courtDetails);
        root.add(wildlife.group, animals.group, objects.group);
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
        let previousCourt = -1;
        let wildlifeTime = 0;
        function updateLighting(elapsed: number) {
            sky.update(elapsed);
            const night = sky.nightAmount;
            dust.update(elapsed, night);
            wildlifeTime += Math.min(elapsed, 0.12);
            wildlife.update(wildlifeTime, night);
            const nightChanged = Math.abs(night - previousNight) >= 0.001;
            // Room transitions also run in fixed day and night modes.
            if (nightChanged || Math.abs(chapterLights.courtLevel - previousCourt) >= 0.001) {
                previousCourt = chapterLights.courtLevel;
                courtLights.update(night, previousCourt);
                reflection.invalidate();
            }
            if (!nightChanged) return;
            previousNight = night;
            electricLight.value = night * 0.82;
            inscription.update(night);
            for (const light of accentLights) {
                const day = light.userData.dayGlow ?? 0;
                light.intensity = day + (light.userData.nightGlow - day) * night;
                light.visible = light.intensity > 0;
            }
            for (const material of emitters) {
                const day = material.userData.dayGlow ?? 0.12;
                material.emissiveIntensity = day + (material.userData.nightGlow - day) * night;
            }
            for (const material of baked) {
                // The galleries have their own track lighting. Most of the court's
                // baked irradiance is daylight coming through the oculus.
                const gallery = ['Gesso', 'PavimentoSala', 'CieloSala'].includes(material.name);
                material.lightMapIntensity = 4.9 * (1 - night * (gallery ? 0.17 : 0.55));
                material.envMapIntensity = 0.85 * (1 - night * (gallery ? 0.27 : 0.84));
            }
        }
        function setTimeMode(mode: TimeMode) {
            sky.setMode(mode);
            reflection.changeTime();
            previousNight = -1;
            updateLighting(0);
        }
        function updateView(x: number, z: number, eyeY: number, elapsed = 0, musicPulse = 0, aerial?: { x: number; y: number; z: number }) {
            const place = roomAt(x, z, eyeY);
            const inGallery = place in galleryFinishes;
            chapterLights.update(place, elapsed, musicPulse);
            // The continuous rear screen completely masks the polished court
            // from this part of the gallery, including during a 180-degree turn.
            reflection.beginFrame(!inGallery || z >= courtZ * metresPerPlanUnit || Boolean(aerial));
            entrance.update(x, z, eyeY, elapsed);
            // Detail and shadows follow the lens while the visitor stays at the stand.
            sky.focusShadows(aerial?.x ?? x, aerial?.z ?? z);
            vegetation.update(aerial?.x ?? x, aerial?.y ?? eyeY, aerial?.z ?? z);
            updateLighting(elapsed);
            animals.update(elapsed, x, z, eyeY);
            artistRooms?.update(x, z, eyeY);
            easel.update(elapsed);

            if (loading >= 2 || pending.size === hangings.length || eyeY > 5) return;
            let nearest: (typeof hangings)[number] | undefined;
            let distance = Infinity;
            const now = performance.now();
            // In the corridor, a long sightline can reveal spotlit paintings
            // around the next bend. Keep the smaller budget in the plaza and court.
            const range = inGallery ? 19.5 : 13.5;
            for (const mount of hangings) {
                if (pending.has(mount.id) || (retryAfter.get(mount.id) ?? 0) > now) continue;
                const dx = x / metresPerPlanUnit - mount.position[0];
                const dz = z / metresPerPlanUnit - mount.position[2];
                const d = dx * dx + dz * dz;
                // Retry entrance prints even from the plaza after a transient image failure.
                if ((!entranceIds.has(mount.id) && d > range * range) || d >= distance) continue;
                nearest = mount;
                distance = d;
            }
            if (nearest) void loadMount(nearest);
        }
        addArchitectureLabels(root, targets, chapterLights);
        function setQuality(quality: FloorQuality) {
            view.setQuality(quality);
            dust.setQuality(quality);
            horizon.setQuality(quality);
            vegetation.setQuality(quality);
            sky.setShadows(
                Math.min(quality === 'high' ? 2048 : 1536, renderer.capabilities.maxTextureSize),
                quality === 'high',
            );
            renderer.shadowMap.type = PCFShadowMap;
            renderer.shadowMap.enabled = quality !== 'light';
            renderer.shadowMap.needsUpdate = true;
            reflection.setQuality(quality);
        }
        root.scale.set(metresPerPlanUnit, 1, metresPerPlanUnit);
        scene.add(root);
        updateLighting(0);
        const surfaceAt: typeof floorAt = (x, z, eyeY = 1.65) =>
            perimeterAllows(x, z) && entrance.allows(x, z, eyeY) && objects.allows(x, z, eyeY)
                ? floorAt(x, z, eyeY)
                : null;
        return {
            render: view.render,
            targets,
            drone,
            lift,
            easel,
            updateView,
            setTimeMode,
            setQuality,
            surfaceAt,
            pictureTextures,
            filmSurfaces,
            dispose,
            pet: animals.pet,
            get doorOpening() {
                return entrance.opening;
            },
            get nightAmount() {
                return sky.nightAmount;
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
}
