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
    MathUtils,
    Material,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    MeshPhysicalMaterial,
    SpotLight,
    PlaneGeometry,
    Quaternion,
    RepeatWrapping,
    Shape,
    ShaderMaterial,
    Vector3,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { bark, canvasMap, limestone, seeded, timber } from './exteriorMaterials';
import { gardenExtension, rearWalkStart, sideArcadeStart, walkEndZ } from './gardenPlan';
import { metresPerPlanUnit } from './scale';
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

function curvedEntrance(bank: Masonry, group: Group, stone: CanvasTexture, signature: HTMLImageElement) {
    const warm = mineral('Caliza cortada', '#faf4e8', stone);
    warm.bumpMap = stone;
    warm.bumpScale = 0.014;
    const light = mineral('Canto de cantera', '#fff4db', stone);
    const ash = mineral('Tambor de travertino', '#f6ebdc', stone);
    ash.bumpMap = stone;
    ash.bumpScale = 0.012;
    const oak = mineral('Lamas de roble del porche', '#f9ead6', timber());
    oak.roughness = 0.55;
    oak.bumpMap = oak.map;
    oak.bumpScale = 0.004;
    light.bumpMap = stone;
    light.bumpScale = 0.008;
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
    group.add(gardenReflection(glazing));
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
        textureWidth: 288,
        textureHeight: 180,
        multisample: 0,
        clipBias: 0.001,
        shader: {
            name: 'Reflejo de los jardines en el acceso',
            uniforms: {
                tDiffuse: { value: null },
                color: { value: null },
                textureMatrix: { value: null },
                amount: { value: 0 },
            },
            vertexShader: `uniform mat4 textureMatrix; varying vec4 projected; varying vec3 point, facing;
                void main() {
                    projected = textureMatrix * vec4(position, 1.);
                    point = (modelMatrix * vec4(position, 1.)).xyz;
                    facing = mat3(modelMatrix) * normal;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
                }`,
            fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec4 projected; varying vec3 point, facing;
                void main() {
                    if (amount <= 0.) discard;
                    vec2 uv = projected.xy / projected.w;
                    vec3 n = normalize(facing);
                    uv.x -= n.x * .17;
                    vec2 edge = min(uv, 1. - uv);
                    float coverage = smoothstep(0., .03, min(edge.x, edge.y));
                    float grazing = 1. - clamp(dot(n,normalize(cameraPosition-point)), 0., 1.);
                    gl_FragColor = vec4(texture2D(tDiffuse, clamp(uv,.001,.999)).rgb, amount * coverage * (.08+.68*pow(grazing,3.)));
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        },
    });
    mirror.position.z = entranceGlassZ(0) + 0.003;
    const mat = mirror.material as ShaderMaterial;
    mat.transparent = true;
    mat.depthWrite = false;
    mirror.renderOrder = 1;
    const capture = mirror.onBeforeRender.bind(mirror);
    let last = -Infinity;
    mirror.onBeforeRender = (...args) => {
        const [renderer, , camera] = args;
        if (renderer.getRenderTarget()) return;
        const visible =
            renderer.shadowMap.enabled &&
            camera.position.z > mirror.position.z * metresPerPlanUnit &&
            renderer.extensions.has('EXT_color_buffer_float');
        mat.uniforms.amount.value = visible ? 1 : 0;
        if (!visible || performance.now() - last < 320) return;
        last = performance.now();
        capture(...args);
    };
    mat.addEventListener('dispose', () => mirror.getRenderTarget().dispose());
    return mirror;
}

function forecourt(bank: Masonry, stone: CanvasTexture) {
    const fill = mineral('Terreno ajardinado', '#777258', stone);
    const terrain = fill.clone();
    terrain.userData.castShadow = false;
    const edge = mineral('Cantos de escalinata', '#efe4d1', stone);
    const treadLight = lamp('Líneas de luz bajo huella', '#ffcf83', 0.36, 2.7);
    const brass = mineral('Bisel de las balizas', '#5e4933');
    const deep = mineral('Lecho de juntas', '#716a58', stone);
    const pave = mineral('Losas de caliza', '#f9f2e9', stone);
    pave.roughness = 0.46;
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
    pave.bumpMap = stone;
    pave.bumpScale = 0.013;
    pave.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            vec3 limestone = texture2D(bumpMap, vBumpMapUv).rgb;
            diffuseColor.rgb *= mix(vec3(1.), limestone / vec3(.74,.65,.53), .72);`,
        );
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
}

function bayLeaves() {
    const random = seeded(741);
    const map = canvasMap(256, 256, (ctx) => {
        // An ash spray with paired leaflets, visible midribs and an irregular edge.
        const leaflet = (x: number, y: number, length: number, width: number, angle: number) => {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            const c = random();
            const light = ctx.createLinearGradient(0, -width / 2, 0, width / 2);
            light.addColorStop(0, c > 0.6 ? '#a3ae60' : '#83974e');
            light.addColorStop(0.48, c > 0.5 ? '#778e43' : '#5c793d');
            light.addColorStop(0.51, c > 0.5 ? '#66803c' : '#426538');
            light.addColorStop(1, c > 0.65 ? '#6d8142' : '#3d5b34');
            ctx.fillStyle = light;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(length * 0.44, -width, length, 0);
            ctx.quadraticCurveTo(length * 0.52, width * 0.8, 0, 0);
            ctx.fill();
            ctx.strokeStyle = 'rgba(207,205,133,.52)';
            ctx.lineWidth = 0.67;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(length * 0.9, -0.2);
            ctx.stroke();
            ctx.restore();
        };
        ctx.strokeStyle = '#6e7045';
        ctx.lineWidth = 2.7;
        ctx.beginPath();
        ctx.moveTo(26, 226);
        ctx.quadraticCurveTo(112, 135, 206, 30);
        ctx.stroke();
        for (let i = 0; i < 7; i++) {
            const t = i / 7,
                x = 37 + 156 * t,
                y = 210 - 162 * t;
            for (const side of [-1, 1]) {
                const angle = -0.9 + side * (0.72 + random() * 0.19),
                    length = 78 - 37 * t;
                const dx = Math.cos(angle),
                    dy = Math.sin(angle);
                ctx.strokeStyle = '#747b4a';
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x + dx * length, y + dy * length);
                ctx.stroke();
                for (let j = 1; j < 4; j++)
                    for (const pair of [-1, 1]) {
                        const u = j * 0.23;
                        leaflet(
                            x + dx * length * u,
                            y + dy * length * u,
                            16 + random() * 13,
                            5 + random() * 4,
                            angle + pair * (0.53 + random() * 0.35),
                        );
                    }
                leaflet(x + dx * length * 0.86, y + dy * length * 0.86, 20, 6, angle);
            }
        }
    });
    const mat = new MeshStandardMaterial({
        map,
        vertexColors: true,
        side: DoubleSide,
        alphaTest: 0.39,
        roughness: 0.81,
    });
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

function grove(group: Group, earth: MeshStandardMaterial, leaves: MeshStandardMaterial) {
    const bank = new Masonry();
    const random = seeded(24194);
    const source = new Vector3(),
        toLamp = new Vector3(),
        normal = new Vector3();
    const housing = mineral('Aro del proyector de jardín', '#5a4733'),
        lens = lamp('Proyector de jardín', '#ffbd78', 0.12, 3.2);
    // Static uplighting is evaluated at the real fixture position once per vertex.
    // The daylight controller dims it alongside the lanterns.
    function lightTree(geometry: BufferGeometry) {
        const positions = geometry.getAttribute('position'),
            normals = geometry.getAttribute('normal');
        const power = new Float32Array(positions.count);
        for (let i = 0; i < power.length; i++) {
            toLamp.set(
                (source.x - positions.getX(i)) * metresPerPlanUnit,
                source.y - positions.getY(i),
                (source.z - positions.getZ(i)) * metresPerPlanUnit,
            );
            normal
                .set(normals.getX(i) / metresPerPlanUnit, normals.getY(i), normals.getZ(i) / metresPerPlanUnit)
                .normalize();
            const falloff = 20 / (4 + toLamp.lengthSq());
            power[i] = falloff * (0.18 + 0.82 * Math.max(0, normal.dot(toLamp.normalize())));
        }
        geometry.setAttribute('gardenUplight', new Float32BufferAttribute(power, 1));
        return geometry;
    }
    for (const material of [earth, leaves]) {
        material.emissive.set('#ffbf7a');
        material.userData.dayGlow = 0;
        material.userData.nightGlow = material === leaves ? 3.4 : 2.6;
        material.onBeforeCompile = (shader) => {
            shader.vertexShader =
                'attribute float gardenUplight; varying float wash;\n' +
                shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n wash=gardenUplight;');
            shader.fragmentShader =
                'varying float wash;\n' +
                shader.fragmentShader.replace(
                    '#include <emissivemap_fragment>',
                    '#include <emissivemap_fragment>\n totalEmissiveRadiance*=diffuseColor.rgb*wash;',
                );
        };
    }
    function limb(a: Vector3, mid: Vector3, b: Vector3, r0: number, r1: number) {
        const rings = 5,
            sides = r0 > 0.17 ? 12 : 7;
        const positions: number[] = [],
            uv: number[] = [],
            indices: number[] = [];
        const length = a.distanceTo(mid) + mid.distanceTo(b),
            ref = new Vector3(0, 0, 1);
        for (let j = 0; j <= rings; j++) {
            const t = j / rings,
                mt = 1 - t;
            const center = a
                .clone()
                .multiplyScalar(mt * mt)
                .addScaledVector(mid, 2 * t * mt)
                .addScaledVector(b, t * t);
            const direction = mid.clone().sub(a).multiplyScalar(mt).addScaledVector(b.clone().sub(mid), t).normalize();
            const u = direction.clone().cross(ref).normalize(),
                v = direction.clone().cross(u);
            const radius = r0 * mt + r1 * t;
            for (let k = 0; k <= sides; k++) {
                const theta = (k * 2 * Math.PI) / sides,
                    ridged = radius * (1 + 0.055 * Math.sin(theta * 3 + t * 0.8) + 0.04 * Math.cos(theta * 5));
                const point = center
                    .clone()
                    .addScaledVector(u, ridged * Math.cos(theta))
                    .addScaledVector(v, ridged * Math.sin(theta));
                positions.push(point.x, point.y, point.z);
                uv.push((k / sides) * Math.max(1, r0 * 6), length * t * 0.58);
                if (k < sides && j < rings) {
                    const i = j * (sides + 1) + k;
                    indices.push(i, i + 1, i + sides + 1, i + 1, i + sides + 2, i + sides + 1);
                }
            }
        }
        const g = new BufferGeometry();
        g.setAttribute('position', new Float32BufferAttribute(positions, 3));
        g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
        g.setIndex(indices);
        g.computeVertexNormals();
        bank.add(earth, lightTree(g), false);
    }
    const trunk = (x: number, y: number, z: number, height: number, spread: number) => {
        height *= 1.38;
        const origin = new Vector3(x, y, z);
        source.set(x - Math.sign(x) * 0.95, y + 0.035, z + 0.5);
        bank.box(housing, source.x, source.y, source.z, 0.14, 0.06, 0.11);
        bank.box(lens, source.x, source.y + 0.033, source.z, 0.1, 0.012, 0.075);
        const crotch = origin
            .clone()
            .add(new Vector3((random() - 0.5) * 1.2, height * (0.31 + 0.09 * random()), (random() - 0.5) * 0.8));
        const bend = origin
            .clone()
            .lerp(crotch, 0.51)
            .add(new Vector3(0.42, 0, -0.15));
        limb(origin, bend, crotch, height * 0.049, height * 0.03);
        const phase = random() * Math.PI * 2;
        for (let branch = 0; branch < 8; branch++) {
            const azimuth = phase + branch * 2.4 + random() * 0.34;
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
            limb(
                source,
                source
                    .clone()
                    .lerp(joint, 0.5)
                    .add(new Vector3(-0.25, 0.28, 0.12)),
                joint,
                height * 0.026,
                height * 0.012,
            );
            for (let fork = 0; fork < 4; fork++) {
                const a = azimuth + (fork - 1.5) * 0.47;
                const crown = joint
                    .clone()
                    .add(
                        new Vector3(
                            Math.cos(a) * reach * (0.44 + random() * 0.32),
                            height * (0.13 + random() * 0.27),
                            Math.sin(a) * reach * (0.44 + random() * 0.32),
                        ),
                    );
                limb(
                    joint,
                    joint
                        .clone()
                        .lerp(crown, 0.54)
                        .add(new Vector3(0.25, -0.31, -0.1)),
                    crown,
                    height * 0.013,
                    height * 0.002,
                );
                for (let b = 0; b < 15; b++) {
                    const dx = (random() - 0.5) * spread * 0.85,
                        dz = (random() - 0.5) * spread * 0.85;
                    const dy = (random() - 0.5) * height * 0.15;
                    const p = crown.clone().add(new Vector3(dx, dy, dz));
                    const tone = 0.6 + (0.55 * (crown.y - y + dy)) / height - 0.05 * dx + 0.16 * random();
                    bank.add(
                        leaves,
                        lightTree(
                            leafCard(
                                p,
                                spread * (0.31 + 0.21 * random()),
                                random() * Math.PI * 2,
                                -0.51 - random() * 0.62,
                                tone,
                            ),
                        ),
                        false,
                    );
                }
            }
        }
        bank.finish(group);
    };
    trunk(-10.2, -0.24, 16, 7.7, 4.6);
    trunk(11.8, -0.47, 21.8, 8.7, 5.3);
    trunk(-11.5, -0.48, 25.9, 8.8, 5.7);
    trunk(16.1, -0.24, 10.7, 5.6, 3.0);
    trunk(-18.3, -0.25, 9.1, 5.2, 2.9);
    // Distant crowns terminate sightlines past both wings without enclosing the court.
    trunk(-23, -0.75, 1.7, 6.8, 4.3);
    trunk(24, -0.75, 1.8, 7.0, 4.2);
}

function plantedBorders(bank: Masonry) {
    const random = seeded(180144);
    const foliage = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.86 });
    foliage.name = 'Agaves, salvias y herbáceas';
    const positions: number[] = [],
        colors: number[] = [];
    type Vertex = [number, number, number];
    const tri = (a: Vertex, b: Vertex, c: Vertex, tint: Color, shade: number) => {
        positions.push(...a, ...b, ...c);
        for (let i = 0; i < 3; i++) colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
    };
    // A folded leaf has two reflecting planes, a raised spine and a bent tip.
    function blade(
        x: number,
        y: number,
        z: number,
        a: number,
        reach: number,
        height: number,
        width: number,
        tint: Color,
        arching: boolean,
    ) {
        const dx = Math.cos(a),
            dz = Math.sin(a);
        const row = (t: number) => {
            const along = reach * (0.11 + t * t);
            const h = height * (arching ? Math.sin(t * 1.97) : t * (1.19 - 0.19 * t));
            const w = width * (t === 1 ? 0.015 : (0.52 + 0.48 * Math.sin(Math.PI * t)) * (1 - t * 0.62));
            const cx = x + dx * along,
                cz = z + dz * along;
            return [
                [cx - dz * w, y + h, cz + dx * w],
                [cx, y + h + w * 0.46, cz],
                [cx + dz * w, y + h, cz - dx * w],
            ] as Vertex[];
        };
        let bottom = row(0);
        const segments = arching ? 2 : 3;
        for (let j = 1; j <= segments; j++) {
            const top = row(j / segments),
                light = 0.68 + (0.32 * j) / segments;
            if (arching) {
                tri(bottom[0], bottom[2], top[0], tint, light);
                tri(bottom[2], top[2], top[0], tint, light);
                bottom = top;
                continue;
            }
            tri(bottom[0], bottom[1], top[0], tint, light);
            tri(bottom[1], top[1], top[0], tint, light);
            tri(bottom[1], bottom[2], top[1], tint, light * 0.84);
            tri(bottom[2], top[2], top[1], tint, light * 0.84);
            bottom = top;
        }
    }
    const green = new Color('#708347');
    function bloom(x: number, y: number, z: number, h: number, r: number, color: Color) {
        tri([x - 0.009, y, z], [x + 0.009, y, z], [x + 0.012, y + h, z + 0.012], green, 0.9);
        for (let level = 0; level < 3; level++) {
            const tierY = y + h * 0.57 + h * 0.15 * level,
                radius = r * (1 - level * 0.17);
            const bottom: Vertex = [x, tierY - 0.014, z],
                top: Vertex = [x + 0.009, tierY + h * 0.1, z];
            for (let k = 0; k < 4; k++) {
                const a = (k * Math.PI) / 2 + level * 0.53,
                    b = a + Math.PI / 2;
                const p0: Vertex = [x + Math.cos(a) * radius, tierY, z + Math.sin(a) * radius];
                const p1: Vertex = [x + Math.cos(b) * radius, tierY, z + Math.sin(b) * radius];
                tri(bottom, p0, p1, color, 0.73);
                tri(p0, top, p1, color, 0.9 + 0.18 * (k % 2));
            }
        }
    }
    const agaveColors = ['#467764', '#688f79', '#8aa284', '#66907b'].map((c) => new Color(c));
    const grasses = ['#667c42', '#7c914b', '#9a9d54', '#8a9b59'].map((c) => new Color(c));
    const violet = ['#9271bc', '#b395cf', '#a16dbc', '#765baa'].map((c) => new Color(c));
    const rose = ['#bd588b', '#a9548b', '#d76f97'].map((c) => new Color(c));
    for (const side of [-1, 1]) {
        for (const street of [false, true]) {
            const y = street ? -0.47 : -0.2;
            const plantingLength = streetBedEndZ - 21.9;
            const clumps = street ? Math.ceil(plantingLength * 5.4) : 155;
            for (let i = 0; i < clumps; i++) {
                const x = side * (street ? 10.42 + random() * 6.5 : 8.6 + random() * 11.6);
                const z = street ? 21 + ((i + random()) * plantingLength) / clumps : 9.14 + random() * 6.27;
                const h = 0.21 + random() * 0.49;
                const flowering = Math.sin(x * 1.4 + z * 0.56) + Math.cos(z * 1.29) > 0.05;
                for (let j = 0; j < 9; j++) {
                    blade(
                        x,
                        y,
                        z,
                        random() * 6.28,
                        h * (0.28 + random() * 0.55),
                        h * (0.57 + random() * 0.62),
                        h * 0.036,
                        grasses[j % 4],
                        true,
                    );
                }
                if (flowering) {
                    const palette = Math.sin(z * 0.55 + x * 0.36) > 0.55 ? rose : violet;
                    for (let j = 0; j < 7; j++) {
                        const a = random() * Math.PI * 2,
                            r = random() * 0.22;
                        bloom(
                            x + Math.cos(a) * r,
                            y,
                            z + Math.sin(a) * r,
                            (h + 0.22) * (0.8 + random() * 0.39),
                            0.042 + random() * 0.023,
                            palette[j % palette.length],
                        );
                    }
                }
            }
            const rosettes = street ? Math.ceil(plantingLength / 1.7) : 15;
            for (let i = 0; i < rosettes; i++) {
                const x = side * (street ? 10.8 + random() * 5 : 8.8 + random() * 11.4);
                const z = street ? 21.3 + ((i + random()) * (plantingLength - 0.6)) / rosettes : 9.45 + random() * 5.8;
                const scale = 0.64 + random() * 0.62,
                    phase = random() * 6.28;
                for (let j = 0; j < 20; j++) {
                    const lift = (j + 0.5) / 20,
                        a = phase + j * 2.39996;
                    blade(
                        x,
                        y,
                        z,
                        a,
                        0.73 * scale * (1 - 0.76 * lift),
                        scale * (0.41 + 0.79 * lift),
                        scale * (0.08 + 0.06 * (1 - lift)),
                        agaveColors[j % 4],
                        false,
                    );
                }
            }
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    bank.add(foliage, geometry, false);
}

function columnContactShadows(group: Group) {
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
export function buildExterior(signature: HTMLImageElement): Group {
    const group = new Group();
    group.name = 'Plaza y fachada sur';
    const bank = new Masonry();
    const stone = limestone();
    curvedEntrance(bank, group, stone, signature);
    forecourt(bank, stone);
    plantedBorders(bank);
    bank.finish(group);
    const trunks = mineral('Corteza de fresnos', '#e1d9cc', bark());
    trunks.bumpMap = trunks.map;
    trunks.bumpScale = 0.032;
    grove(group, trunks, bayLeaves());
    columnContactShadows(group);
    return group;
}
