import {
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    CylinderGeometry,
    DoubleSide,
    ExtrudeGeometry,
    Float32BufferAttribute,
    Group,
    MathUtils,
    Material,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    MeshPhysicalMaterial,
    SpotLight,
    PlaneGeometry,
    Quaternion,
    RepeatWrapping,
    Shape,
    type Texture,
    Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { canvasMap, limestone, seeded, timber } from './exteriorMaterials';
import { gardenExtension, rearWalkStart, sideArcadeStart, walkEndZ } from './gardenPlan';
import { metresPerPlanUnit } from './scale';
import { meadowShader, type createMeadow } from './meadow';
import { detailNormals, heightNormals } from './surfaceNormals';
import type { PlanarReflections } from './planarReflections';
import { softGroundShadows } from './softShadows';
import type { GroundOcclusion } from './ambientOcclusion';
import { entranceBays, entranceGlassZ, entranceHalfDoor, foyerHeight, galleryHeight } from './groundPlan';

type Point = [number, number];
const up = new Vector3(0, 1, 0);
// Leave the first column and the return of the garden arcade clear.
const streetBedEndZ = 35.35 + gardenExtension;

function signage(signature: HTMLImageElement) {
    const map = canvasMap(1560, 300, (ctx) => {
        const width = 410,
            height = (width * signature.height) / signature.width;
        ctx.drawImage(signature, 60, (300 - height) / 2, width, height);
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = '#412e20';
        ctx.fillRect(0, 0, 1560, 300);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#584332';
        ctx.fillRect(523, 50, 4, 200);
        ctx.textBaseline = 'middle';
        ctx.font = '64px Georgia, serif';
        ctx.fillText('M U S E O   V I R T U A L', 595, 93);
        ctx.font = '100px Georgia, serif';
        ctx.fillText('BYRON GÁLVEZ', 588, 198);
    });
    return new MeshStandardMaterial({
        map,
        alphaTest: 0.24,
        roughness: 0.54,
        polygonOffset: true,
        polygonOffsetFactor: -2,
    });
}

function lamp(name: string, color: string, day: number, night: number) {
    const material = new MeshStandardMaterial({
        color: '#fff1cf',
        emissive: color,
        emissiveIntensity: day,
        roughness: 0.3,
    });
    material.name = name;
    material.userData.castShadow = false;
    material.userData.dayGlow = day;
    material.userData.nightGlow = night;
    return material;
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
        const x = pos.getX(i) * metresPerPlanUnit,
            y = pos.getY(i),
            z = pos.getZ(i) * metresPerPlanUnit;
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
            mesh.receiveShadow = !mat.transparent;
            mesh.castShadow = !mat.transparent && mat.userData.castShadow !== false;
            group.add(mesh);
            geometries.forEach((g) => g.dispose());
        }
        this.batches.clear();
    }
}

function mineral(name: string, color: string, map?: CanvasTexture) {
    const mat = new MeshStandardMaterial({ color, map: map ?? null, roughness: 0.84 });
    mat.name = name;
    return mat;
}

const pavingSize = 512, slabPixels = pavingSize / 4;
const slabOffset = (course: number) => (course % 2) * slabPixels / 2;

// Generate the reusable finishes while the world assets are downloading.
// Separate tasks leave the loading screen and avatar selector responsive.
export async function prepareExteriorFinishes(anisotropy: number) {
    const nextTask = () => new Promise<void>(resolve => setTimeout(resolve, 0));
    await nextTask();
    const stone = limestone();
    const stoneNormal = detailNormals(stone, 'Caliza de la fachada', 3.2, anisotropy);
    await nextTask();
    const wood = timber();
    const woodNormal = detailNormals(wood, 'Veta del roble', 1.65, anisotropy);
    await nextTask();
    // Recessed joints and rounded lips are independent of painted highlights.
    const random = seeded(4429);
    const bevel = Float32Array.from({ length: slabPixels }, (_, i) =>
        MathUtils.smoothstep(Math.min(i + .5, slabPixels - .5 - i), .6, 3.2));
    const heights = new Uint8Array(pavingSize * pavingSize);
    for (let y = 0; y < pavingSize; y++) {
        // Canvas colour starts at the top, DataTexture starts at the bottom.
        const offset = slabOffset(Math.floor((pavingSize - 1 - y) / slabPixels));
        for (let x = 0; x < pavingSize; x++) {
            const lip = Math.min(bevel[(x + slabPixels - offset) % slabPixels], bevel[y % slabPixels]);
            heights[y * pavingSize + x] = 8 + lip * (207 + random() * 36);
        }
    }
    const pavingNormal = heightNormals('Juntas de las losas', heights, pavingSize, pavingSize, .82, anisotropy);
    return { stone, stoneNormal, wood, woodNormal, pavingNormal };
}
type ExteriorFinishes = Awaited<ReturnType<typeof prepareExteriorFinishes>>;

function curvedEntrance(bank: Masonry, group: Group, finish: ExteriorFinishes, signature: HTMLImageElement,
    ao: GroundOcclusion, reflections: PlanarReflections) {
    const { stone, stoneNormal, wood, woodNormal } = finish;
    const warm = mineral('Caliza cortada', '#faf4e8', stone);
    const light = mineral('Canto de cantera', '#fff4db', stone);
    const ash = mineral('Tambor de travertino', '#f6ebdc', stone);
    warm.normalMap = ash.normalMap = light.normalMap = stoneNormal;
    ash.normalScale.setScalar(.86);
    light.normalScale.setScalar(.62);
    const oak = mineral('Lamas de roble del porche', '#f9ead6', wood);
    oak.roughness = 0.55;
    oak.normalMap = woodNormal;
    const downlight = lamp('Focos empotrados', '#ffd9a1', 0.85, 4);
    const dark = mineral('Juntas rehundidas', '#aaa191', stone);
    // The narrow joints sit against the masonry. Their shadows alias on the wall at a distance.
    dark.userData.castShadow = false;
    const bronze = mineral('Carpintería bronce', '#514d40');
    bronze.roughness = 0.48;
    bronze.metalness = 0.38;
    const radius = 1.38;
    const ring = (rx: number, rz: number, ix: number, iz: number) => [
        ...arc(rx, rz, -radius, radius),
        ...arc(ix, iz, radius, -radius),
    ];
    bank.add(oak, wedge(ring(10.85, 11.43, 8.08, 5.85), foyerHeight + 0.01, foyerHeight + 0.09));
    bank.add(warm, wedge(ring(10.84, 11.42, 8.09, 5.86), foyerHeight + 0.075, foyerHeight + 0.76));
    bank.add(light, wedge(ring(10.88, 11.46, 8.05, 5.82), foyerHeight + 0.74, foyerHeight + 0.79));
    for (let i = -10; i <= 10; i++) {
        const a = i * 0.125;
        const point = (rx: number, rz: number, y: number) => new Vector3(rx * Math.sin(a), y, rz * Math.cos(a));
        bank.bar(
            dark,
            point(10.83, 11.42, foyerHeight + 0.06),
            point(10.83, 11.42, foyerHeight + 0.75),
            0.014,
            0.014,
            5,
        );
        bank.bar(dark, point(10.8, 11.39, foyerHeight + 0.009), point(8.1, 5.9, foyerHeight + 0.009), 0.012, 0.012, 5);
    }
    for (let i = -5; i <= 5; i++) {
        const a = i * 0.225,
            x = 9.5 * Math.sin(a),
            z = 10.24 * Math.cos(a);
        bank.bar(
            bronze,
            new Vector3(x, foyerHeight - 0.013, z),
            new Vector3(x, foyerHeight + 0.011, z),
            0.11,
            0.11,
            20,
        );
        bank.bar(
            downlight,
            new Vector3(x, foyerHeight - 0.018, z),
            new Vector3(x, foyerHeight - 0.012, z),
            0.072,
            0.072,
            20,
        );
    }
    // Continuous structural columns, circular formwork lips and recessed footings.
    for (const [x, z, r] of [
        [-5.08, 8.16, 0.69],
        [5.08, 8.16, 0.69],
        [-8.02, 4.82, 0.46],
        [8.02, 4.82, 0.46],
    ]) {
        bank.bar(ash, new Vector3(x, -0.78, z), new Vector3(x, foyerHeight + 0.06, z), r, r, 32);
        ao.disc(x, z, r, 1.12, .57);
        for (let y = 1.74; y < foyerHeight - 0.1; y += 1.81) {
            bank.bar(dark, new Vector3(x, y - 0.007, z), new Vector3(x, y + 0.007, z), r + 0.005, r + 0.005, 32);
        }
    }
    // Slightly faceted, full-height screen with a clear opening for the sliding doors.
    const glass = new MeshPhysicalMaterial({
        name: 'Vidrio de bajo contenido en hierro',
        color: '#adc0ba',
        roughness: 0.09,
        metalness: 0,
        ior: 1.52,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        transparent: true,
        opacity: 0.085,
        depthWrite: false,
        side: DoubleSide,
    });
    glass.forceSinglePass = true;
    const uplight = lamp('Bañadores de las columnas', '#ffd18c', 0.55, 3);
    for (const x of [-5.08, 5.08]) {
        bank.bar(bronze, new Vector3(x, 0.006, 9.19), new Vector3(x, 0.025, 9.19), 0.14, 0.14, 16);
        bank.bar(uplight, new Vector3(x, 0.026, 9.19), new Vector3(x, 0.031, 9.19), 0.105, 0.105, 16);
        const wash = new SpotLight('#ffcf98', 6, foyerHeight + 1, 0.54, 0.84, 2);
        wash.position.set(x, 0.07, 9.19);
        wash.target.position.set(x, foyerHeight / 2, 8.05);
        wash.userData.dayGlow = 6;
        wash.userData.nightGlow = 52;
        group.add(wash, wash.target);
    }
    const panes: BufferGeometry[] = [];
    const doorHead = 2.78;
    const upperGlass = foyerHeight - 0.04 - doorHead;
    const rows = Math.ceil(upperGlass / 2.8);
    const transoms = Array.from({ length: rows + 1 }, (_, row) => doorHead + (row * upperGlass) / rows);
    for (let i = 0; i < entranceBays.length - 1; i++) {
        const a = entranceBays[i],
            b = entranceBays[i + 1],
            za = entranceGlassZ(a),
            zb = entranceGlassZ(b);
        const angle = -Math.atan2(zb - za, b - a);
        const width = Math.hypot(b - a, zb - za);
        const door = a >= -entranceHalfDoor && b <= entranceHalfDoor;
        const bottom = door ? doorHead - 0.01 : 0.05;
        const top = foyerHeight;
        const pane = new PlaneGeometry(width, top - bottom);
        pane.rotateY(angle).translate((a + b) / 2, (top + bottom) / 2, (za + zb) / 2);
        panes.push(pane.clone().translate(0, 0, -entranceGlassZ(0)));
        bank.add(glass, pane, false);
        for (const y of door ? transoms : [0.08, ...transoms]) {
            bank.box(bronze, (a + b) / 2, y, (za + zb) / 2 + 0.035, width, 0.075, 0.13, angle);
        }
    }
    const glazing = mergeGeometries(panes)!;
    panes.forEach((p) => p.dispose());
    group.add(reflections.register('glass', gardenReflection(glazing)));
    for (const x of entranceBays) {
        const bottom = x === 0 ? doorHead : -0.04;
        bank.box(
            bronze,
            x,
            (foyerHeight + 0.06 + bottom) / 2,
            entranceGlassZ(x) + 0.04,
            0.09,
            foyerHeight + 0.06 - bottom,
            0.14,
        );
    }
    // Twin lateral volumes follow the same radius vocabulary as the atrium.
    const wingZ = (x: number) => 6.5 + 1.45 * Math.sin((x - 6.3) * 0.24);
    const wingInnerEdge = entranceBays.at(-1)! + 0.008;
    const wingOuterEdge = 21.66;
    const pavingLevel = -0.75;
    const wingBase = pavingLevel - 0.05;
    const wingTop = galleryHeight + 0.535;
    const wingHeight = wingTop - wingBase;
    // Built-in wash lights along the planter face. A second UV set keeps their
    // footprint on the stone independent of the metre-scaled limestone grain.
    const wall = warm.clone();
    wall.name = 'Cantera iluminada de las alas';
    wall.emissiveMap = canvasMap(384, 128, (ctx) => {
        const pixels = ctx.createImageData(384, 128);
        for (let y = 0; y < 128; y++) {
            const height = wingTop - (y / 127) * wingHeight;
            const spread = 0.22 + Math.max(0, height + 0.45) * 0.46;
            for (let x = 0; x < 384; x++) {
                const offset = wingInnerEdge + (x / 383) * (wingOuterEdge - wingInnerEdge);
                let light = 0;
                for (const spot of [8.7, 12.1, 15.7, 19.5]) light += Math.exp(-1.4 * ((offset - spot) / spread) ** 2);
                const v = Math.round(255 * Math.min(1, light / (1 + 0.33 * Math.max(0, height)) ** 1.9));
                const pixel = (y * 384 + x) * 4;
                pixels.data[pixel] = v;
                pixels.data[pixel + 1] = v;
                pixels.data[pixel + 2] = v;
                pixels.data[pixel + 3] = 255;
            }
        }
        ctx.putImageData(pixels, 0, 0);
    });
    wall.emissiveMap.channel = 1;
    wall.emissive.set('#ffbc75');
    wall.emissiveIntensity = wall.userData.dayGlow = 0.13;
    wall.userData.nightGlow = 2.2;
    for (const sign of [-1, 1]) {
        const wing: Point[] = [];
        for (let i = 0; i <= 17; i++) {
            const x = MathUtils.lerp(wingInnerEdge, wingOuterEdge, i / 17);
            wing.push([sign * x, wingZ(x)]);
        }
        // The inhabited galleries extend behind this frontage. Preserve the
        // overhanging roof and the outer returns, leaving the interior hollow.
        const front = (offset: number) => wing.map(([x, z]): Point => [x, z + offset]);
        const footprint = (offset: number): Point[] => [
            ...front(offset),
            [sign * 21.65, -1.6],
            [sign * 8.15, -1.6],
            ...arc(8.15, 8.15, Math.PI / 2, Math.asin(wingInnerEdge / 8.15), 16).map(([x, z]): Point => [sign * x, z]),
        ];
        const face = wedge([...front(0), ...front(-0.48).reverse()], wingBase, wingTop);
        const positions = face.getAttribute('position');
        const uv1 = new Float32Array(positions.count * 2);
        for (let i = 0; i < positions.count; i++) {
            uv1[i * 2] = (Math.abs(positions.getX(i)) - wingInnerEdge) / (wingOuterEdge - wingInnerEdge);
            uv1[i * 2 + 1] = (positions.getY(i) - wingBase) / wingHeight;
        }
        face.setAttribute('uv1', new Float32BufferAttribute(uv1, 2));
        bank.add(wall, face);
        bank.add(
            warm,
            wedge(
                [
                    [sign * 21.65, -1.6],
                    [sign * 21.65, wingZ(21.65) - 0.24],
                    [sign * 21.17, wingZ(21.17) - 0.24],
                    [sign * 21.17, -1.6],
                ],
                wingBase,
                wingTop,
            ),
        );
        bank.add(dark, wedge(footprint(0.11), wingTop - 0.05, wingTop + 0.03));
        bank.add(light, wedge(footprint(0.38), wingTop + 0.03, wingTop + 0.32));
        // Staggered ashlar joints follow the curved masonry and shift with each course.
        const courseCount = Math.round((wingTop - pavingLevel) / 1.065);
        const courseHeight = (wingTop - pavingLevel) / courseCount;
        for (let course = 0; course < courseCount; course++) {
            const y = pavingLevel + course * courseHeight;
            for (let i = 0; i < wing.length - 1; i++) {
                const [x0, z0] = wing[i],
                    [x1, z1] = wing[i + 1];
                bank.box(
                    dark,
                    (x0 + x1) / 2,
                    y + courseHeight - 0.005,
                    (z0 + z1) / 2 + 0.012,
                    Math.hypot(x1 - x0, z1 - z0),
                    0.012,
                    0.025,
                    -Math.atan2(z1 - z0, x1 - x0),
                );
                if (i % 3 === course % 3)
                    bank.box(dark, x0, y + courseHeight / 2, z0 + 0.012, 0.014, courseHeight - 0.018, 0.022);
            }
        }
    }
    // Bent text carrier follows the wall face, so grazing views never expose a floating plaque.
    const width = 12.48 / metresPerPlanUnit,
        height = 2.4,
        center = 11.72;
    const plate = new PlaneGeometry(width, height, 48, 1);
    const pos = plate.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
        const x = center + pos.getX(i);
        pos.setXYZ(i, x, 3.15 + pos.getY(i), wingZ(x) + 0.052);
    }
    const lettering = new Mesh(plate, signage(signature));
    lettering.name = 'Letras en la cantera';
    group.add(lettering);
}

// One low-resolution capture serves all the bowed facade panes. Their separate
// normals shift the reflection across each mullion; the doorway stays open.
function gardenReflection(glazing: BufferGeometry) {
    const mirror = new Reflector(glazing, {
        multisample: 0,
        clipBias: 0.001,
        shader: {
            name: 'Reflejo de los jardines en el acceso',
            uniforms: {
                tDiffuse: { value: null },
                color: { value: null },
                textureMatrix: { value: null },
                strength: { value: 0 },
            },
            vertexShader: `uniform mat4 textureMatrix; varying vec4 projected; varying vec3 point, facing;
                void main() {
                    projected = textureMatrix * vec4(position, 1.);
                    point = (modelMatrix * vec4(position, 1.)).xyz;
                    facing = mat3(modelMatrix) * normal;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
                }`,
            fragmentShader: `uniform sampler2D tDiffuse; uniform float strength; varying vec4 projected; varying vec3 point, facing;
                void main() {
                    if (strength <= 0. || projected.w <= 0.) discard;
                    vec2 uv = projected.xy / projected.w;
                    vec3 n = normalize(facing);
                    uv.x -= n.x * .17;
                    vec2 edge = min(uv, 1. - uv);
                    float coverage = smoothstep(0., .03, min(edge.x, edge.y));
                    float grazing = 1. - clamp(dot(n,normalize(cameraPosition-point)), 0., 1.);
                    gl_FragColor = vec4(texture2D(tDiffuse, clamp(uv,.001,.999)).rgb, strength * coverage * (.095+.72*pow(grazing,3.5)));
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        },
    });
    mirror.position.z = entranceGlassZ(0) + 0.003;
    mirror.name = 'Reflejo planar del acceso';
    mirror.renderOrder = 1;
    return mirror;
}

function forecourt(bank: Masonry, finish: ExteriorFinishes, weather: Texture, meadow: ReturnType<typeof createMeadow>) {
    const { stone, stoneNormal, pavingNormal } = finish;
    const fill = mineral('Terreno ajardinado', '#777258', stone);
    const terrain = new MeshStandardMaterial({ roughness: 1 });
    terrain.name = 'Pradera del jardín';
    terrain.userData.castShadow = false;
    terrain.normalMap = fill.normalMap = meadow.normalMap;
    fill.normalScale.setScalar(.78);
    fill.onBeforeCompile = terrain.onBeforeCompile = shader => {
        shader.uniforms.weather = { value: weather };
        shader.uniforms.growthMap = { value: meadow.map };
        shader.vertexShader = 'varying vec2 meadowPoint;\n' + shader.vertexShader.replace(
            '#include <begin_vertex>', '#include <begin_vertex>\n meadowPoint = (modelMatrix * vec4(position,1.)).xz;',
        );
        shader.fragmentShader = 'varying vec2 meadowPoint;\n' + meadowShader + shader.fragmentShader.replace(
            '#include <map_fragment>', `
                #include <map_fragment>
                float meadowGrain;
                vec2 meadowSlope;
                vec3 meadowColor = meadow(meadowPoint, texture2D(weather,meadowPoint * .0043).r,
                    texture2D(weather,meadowPoint * .00046 + vec2(.3,.1)).r, normalMap, meadowGrain, meadowSlope);
                #ifdef USE_MAP
                    diffuseColor.rgb = mix(diffuseColor.rgb, meadowColor, .62);
                #else
                    diffuseColor.rgb = meadowColor;
                #endif
            `,
        ).replace('#include <normal_fragment_maps>', `
            normal = normalize(tbn * vec3(meadowSlope * normalScale, 1.));
        `);
    };
    const edge = mineral('Cantos de escalinata', '#efe4d1', stone);
    edge.normalMap = stoneNormal;
    const treadLight = lamp('Líneas de luz bajo huella', '#ffcf83', 0.36, 2.7);
    const brass = mineral('Bisel de las balizas', '#5e4933');
    const deep = mineral('Lecho de juntas', '#716a58', stone);
    const pave = mineral('Losas de caliza', '#f9f2e9', stone);
    pave.roughness = 0.46;
    const random = seeded(1509);
    // The paving pattern remains in world coordinates across the ramp and landings.
    const pavers = canvasMap(pavingSize, pavingSize, (ctx) => {
        ctx.fillStyle = '#928b78';
        ctx.fillRect(0, 0, pavingSize, pavingSize);
        for (let j = 0; j < 4; j++)
            for (let i = -1; i < 4; i++) {
                const x = i * slabPixels + slabOffset(j),
                    y = j * slabPixels;
                const tone = Math.round(random() * 14);
                ctx.fillStyle = `rgb(${210 + tone},${200 + tone},${181 + tone})`;
                ctx.fillRect(x + 1.1, y + 1.1, slabPixels - 1.9, slabPixels - 1.9);
                ctx.fillStyle = 'rgba(255,250,219,.52)';
                ctx.fillRect(x + 1.1, y + 1.1, slabPixels - 1.9, 1.1);
            }
        for (let i = 0; i < 26000; i++) {
            ctx.fillStyle = i % 3 ? 'rgba(97,86,64,.072)' : 'rgba(255,251,232,.23)';
            ctx.fillRect(random() * pavingSize, random() * pavingSize, 1 + random() * 2, 1);
        }
    });
    pavers.wrapS = pavers.wrapT = RepeatWrapping;
    pavers.repeat.set(1 / 5.6, 1 / 3.3);
    pave.map = pavers;
    pave.normalMap = pavingNormal;
    pave.normalMap.repeat.copy(pavers.repeat);
    pave.onBeforeCompile = (shader) => {
        shader.fragmentShader = softGroundShadows(shader.fragmentShader);
        shader.uniforms.limestoneMap = { value: stone };
        shader.uniforms.limestoneRepeat = { value: stone.repeat.clone().divide(pavers.repeat) };
        shader.fragmentShader = 'uniform sampler2D limestoneMap;\nuniform vec2 limestoneRepeat;\n' + shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            vec3 limestone = texture2D(limestoneMap, vMapUv * limestoneRepeat).rgb;
            diffuseColor.rgb *= mix(vec3(1.), limestone / vec3(.74,.65,.53), .72);`,
        ).replace('#include <aomap_fragment>', `
            #include <aomap_fragment>
            float jointHeight = texture2D(normalMap, vNormalMapUv).a;
            reflectedLight.indirectDiffuse *= mix(.71, 1., smoothstep(.04, .77, jointHeight));
        `);
    };
    const pavingStart = 17,
        pavingEnd = rearWalkStart;
    bank.box(terrain, 0, -0.93, 10 + gardenExtension / 2, 180, 0.3, 160 + gardenExtension);
    bank.box(pave, 0, -0.812, (pavingStart + pavingEnd) / 2, 19.6, 0.124, pavingEnd - pavingStart);
    const rearEnd = walkEndZ + 0.2;
    bank.box(pave, 0, -0.812, (rearWalkStart + rearEnd) / 2, 39.1, 0.124, rearEnd - rearWalkStart);
    for (const side of [-1, 1]) {
        bank.box(
            pave,
            side * 17.75,
            -0.812,
            (sideArcadeStart + rearWalkStart) / 2,
            3.55,
            0.124,
            rearWalkStart - sideArcadeStart,
        );
    }
    for (const side of [-1, 1]) bank.box(pave, side * 12.4, -0.812, 19.5, 5.2, 0.124, 5);
    // End the exterior paving on the same chords as the foyer. A rectangular
    // landing continued under the indoor finish with only 1 mm of clearance.
    bank.add(pave, wedge([
        [-7.85, 6.445],
        ...entranceBays.map((x): Point => [x, entranceGlassZ(x)]),
        [7.85, 6.445], [7.85, 11], [-7.85, 11],
    ], -0.17, 0));
    // Reversed PlaneGeometry UVs would make the running bond appear to slide on the incline.
    const ramp = new PlaneGeometry(4.5, Math.hypot(6, 0.75));
    ramp.rotateX(-Math.PI / 2 + Math.atan2(0.75, 6)).translate(0, -0.375, 14);
    bank.add(pave, ramp);
    for (const side of [-1, 1]) {
        const railX = side * 2.245;
        const rampY = (z: number) => -0.125 * (z - 11);
        const rail = (z: number, offset: number) => new Vector3(railX, rampY(z) + offset, z);
        bank.bar(brass, rail(11, 0.88), rail(17, 0.88), 0.033, 0.033, 12);
        for (const z of [11, 13, 15, 17]) {
            bank.bar(brass, rail(z, 0.008), rail(z, 0.875), 0.021, 0.021);
            bank.bar(brass, rail(z, 0.001), rail(z, 0.016), 0.061, 0.061, 12);
        }
        for (let i = 0; i < 6; i++) {
            const height = (6 - i) * 0.125;
            const z = 11.5 + i;
            bank.box(deep, side * 5.05, -0.75 + (height - 0.048) / 2, z, 5.6, height - 0.048, 0.994);
            bank.box(pave, side * 5.05, -0.75 + height - 0.024, z + 0.014, 5.6, 0.048, 1.028);
            bank.box(treadLight, side * 5.05, -0.75 + height - 0.057, z + 0.501, 5.18, 0.013, 0.012);
        }
        for (const z of [12.12, 15.1]) {
            bank.box(brass, side * 7.82, -0.39, z, 0.06, 0.2, 0.15);
            bank.box(treadLight, side * 7.783, -0.39, z, 0.014, 0.124, 0.085);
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
            [side * 19.6, streetBedEndZ - 0.3],
            [side * 10.0, streetBedEndZ],
        ];
        bank.add(edge, wedge(streetBed, -0.76, -0.49));
        const lawn = streetBed.map(([x, z]): Point => [
            side * 14.5 + (x - side * 14.5) * 0.965,
            z + ((18.8 + streetBedEndZ) / 2 - z) * 0.015,
        ]);
        bank.add(fill, wedge(lawn, -0.5, -0.477));
    }
    return [terrain, fill, pave];
}

/** South approach, from the plaza at z=30 to the open portal at z=8 (meters). */
export function buildExterior(signature: HTMLImageElement, weather: Texture, meadow: ReturnType<typeof createMeadow>,
    finish: ExteriorFinishes, ao: GroundOcclusion, reflections: PlanarReflections): Group {
    const group = new Group();
    group.name = 'Plaza y fachada sur';
    const bank = new Masonry();
    curvedEntrance(bank, group, finish, signature, ao, reflections);
    const ground = forecourt(bank, finish, weather, meadow);
    bank.finish(group);
    for (const mesh of group.children) {
        if (mesh instanceof Mesh && ground.includes(mesh.material)) ao.receive(mesh.geometry, mesh.material);
    }
    return group;
}
