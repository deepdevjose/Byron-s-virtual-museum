import {
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    CircleGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
    ExtrudeGeometry,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    Object3D,
    Path,
    PlaneGeometry,
    Quaternion,
    RepeatWrapping,
    Shape,
    SRGBColorSpace,
    Texture,
    TextureLoader,
    Vector3,
    type Material,
    type ShaderMaterial,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import catalogue from '../../src/data/artworks.json';
import { gardenExtension, mosaicNearZ, mosaicFarZ, mosaicWidth, mosaicDepth, poolZ, poolWidth, poolDepth } from './gardenPlan';

const pavingY = -0.75;
const waterY = -0.62;
const mosaicCenterZ = (mosaicNearZ + mosaicFarZ) / 2;
const backArcadeZ = poolZ + 12.7;
const plantedBedStart = mosaicFarZ + 0.3;
const plantedBedEnd = backArcadeZ - 2.5;
const up = new Vector3(0, 1, 0);

function generator(seed: number) {
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function surface(color: string, roughness: number, map?: Texture, metalness = 0) {
    return new MeshStandardMaterial({ color, roughness, map: map ?? null, metalness });
}

// Repeated architectural details share one draw per geometry/material pair.
class GardenInstances {
    private batches = new Map<Material, Map<BufferGeometry, { transforms: Matrix4[]; colors: Color[] }>>();
    private stamp = new Object3D();
    readonly box = new BoxGeometry(1, 1, 1);
    readonly branch = new CylinderGeometry(0.72, 1, 1, 8);
    readonly spray = new CylinderGeometry(0.28, 1, 1, 7);
    readonly card = new PlaneGeometry(1, 1);

    add(
        geometry: BufferGeometry,
        material: Material,
        position: Vector3,
        scale: Vector3,
        rotation: Quaternion,
        color?: Color,
    ) {
        this.stamp.position.copy(position);
        this.stamp.scale.copy(scale);
        this.stamp.quaternion.copy(rotation);
        this.stamp.updateMatrix();
        const variants = this.batches.get(material) ?? new Map();
        const batch = variants.get(geometry) ?? { transforms: [], colors: [] };
        batch.transforms.push(this.stamp.matrix.clone());
        if (color) batch.colors.push(color);
        variants.set(geometry, batch);
        this.batches.set(material, variants);
    }
    slab(material: Material, x: number, y: number, z: number, width: number, height: number, depth: number) {
        this.add(this.box, material, new Vector3(x, y, z), new Vector3(width, height, depth), new Quaternion());
    }
    stem(material: Material, start: Vector3, end: Vector3, radius: number, geometry = this.branch) {
        const direction = new Vector3().subVectors(end, start);
        const length = direction.length();
        this.add(
            geometry,
            material,
            start.clone().lerp(end, 0.5),
            new Vector3(radius, length, radius),
            new Quaternion().setFromUnitVectors(up, direction.normalize()),
        );
    }
    finish(group: Group) {
        for (const [material, variants] of this.batches) {
            for (const [geometry, batch] of variants) {
                const mesh = new InstancedMesh(geometry, material, batch.transforms.length);
                batch.transforms.forEach((transform, i) => mesh.setMatrixAt(i, transform));
                batch.colors.forEach((color, i) => mesh.setColorAt(i, color));
                mesh.computeBoundingSphere();
                mesh.receiveShadow = true;
                mesh.castShadow = !material.userData.nightGlow && geometry !== this.spray;
                group.add(mesh);
            }
        }
    }
}

async function mosaic(anisotropy: number) {
    const record = catalogue.find((work) => work.id === 'mosaico-homenaje-a-la-mujer')!;
    const loader = new TextureLoader();
    const base = import.meta.env.BASE_URL;
    const image = await loader
        .loadAsync(base + 'museum/world/' + record.id + '.webp')
        .catch(() => loader.loadAsync(base + record.image.slice(2)));
    // Fit either delivered image into the stone surround at its native aspect.
    const aspect = image.image.naturalWidth / image.image.naturalHeight;
    const width = Math.min(mosaicWidth, mosaicDepth / aspect);
    const depth = width * aspect;
    image.colorSpace = SRGBColorSpace;
    image.anisotropy = Math.min(8, anisotropy);
    // Viewed from the vestibule, the mural runs clockwise along the garden path.
    image.center.set(0.5, 0.5);
    image.rotation = -Math.PI / 2;
    const material = surface('#ffffff', 0.52, image);
    // The artwork covers the full field once. Ground-space joints keep the small
    // tesserae square as the longer axis recedes from the vestibule.
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `
            #include <map_fragment>
            vec2 pavingUv = vec2(vMapUv.y, 1.0 - vMapUv.x);
            vec2 tiles = pavingUv * vec2(${Math.round(width / 0.065)}., ${Math.round(depth / 0.065)}.);
            tiles.x += .5 * mod(floor(tiles.y), 2.);
            vec2 fw = max(fwidth(tiles), vec2(.015));
            vec2 edge = min(fract(tiles), 1.-fract(tiles));
            vec2 seam = 1.-smoothstep(vec2(.021)-fw*.45, vec2(.021)+fw*.45, edge);
            float resolved = 1.-smoothstep(.2, .85, max(fw.x,fw.y));
            float grit = fract(sin(dot(floor(tiles), vec2(17.321, 53.753)))*21453.28);
            diffuseColor.rgb *= 1.+(grit-.5)*.12*resolved;
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.36,.30,.23), max(seam.x,seam.y)*.52*resolved);
        `,
        );
    };
    const art = new Mesh(new PlaneGeometry(width, depth), material);
    art.rotation.set(-Math.PI / 2, 0, Math.PI);
    art.position.set(0, pavingY + 0.012, mosaicCenterZ);
    art.name = record.title;
    art.receiveShadow = true;
    return art;
}

function sculpture(sandstone: MeshStandardMaterial) {
    // A folded, tapering limestone ribbon encloses an off-centre aperture.
    // The silhouette is an original architectural ornament for this courtyard.
    const shape = new Shape();
    shape.moveTo(-0.72, 0);
    shape.bezierCurveTo(-2.18, 0.72, -1.94, 2.74, -0.6, 3.28);
    shape.bezierCurveTo(0.26, 3.68, 0.45, 3.87, 0.38, 4.6);
    shape.lineTo(1.24, 4.76);
    shape.bezierCurveTo(1.04, 3.3, 1.68, 2.94, 1.72, 2.04);
    shape.bezierCurveTo(1.83, 1.05, 1.26, 0.38, 0.67, 0);
    shape.closePath();
    const eye = new Path();
    eye.absellipse(0.04, 2.15, 0.58, 0.7, 0, Math.PI * 2, true);
    shape.holes.push(eye);
    const geometry = new ExtrudeGeometry(shape, {
        depth: 0.68,
        bevelEnabled: true,
        bevelThickness: 0.105,
        bevelSize: 0.115,
        bevelSegments: 4,
        curveSegments: 28,
    });
    geometry.translate(0, 0, -0.34);
    const position = geometry.getAttribute('position'),
        normal = geometry.getAttribute('normal');
    const wash = new Float32Array(position.count);
    const n = new Vector3(),
        lamp = new Vector3(-1.75, -0.45, -2.35),
        towardLamp = new Vector3();
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
            y = position.getY(i);
        const z = position.getZ(i) + x * (0.22 * y - 0.42) + 0.07 * x * x;
        position.setZ(i, z);
        // Shear both faces into a gradual twist and carry their bevel normals with them.
        n.fromBufferAttribute(normal, i);
        n.set(n.x - n.z * (0.22 * y - 0.42 + 0.14 * x), n.y - n.z * 0.22 * x, n.z).normalize();
        normal.setXYZ(i, n.x, n.y, n.z);
        towardLamp.set(lamp.x - x, lamp.y - y, lamp.z - z);
        const attenuation = 7 / (2 + towardLamp.lengthSq());
        wash[i] = Math.max(0, n.dot(towardLamp.normalize())) * attenuation;
    }
    geometry.setAttribute('uplight', new Float32BufferAttribute(wash, 1));
    const marble = sandstone.clone();
    marble.roughness = 0.52;
    marble.emissive.set('#ffd5a3');
    marble.userData.dayGlow = 0.015;
    marble.userData.nightGlow = 1.75;
    marble.onBeforeCompile = (shader) => {
        shader.vertexShader =
            'attribute float uplight; varying float gardenWash;\n' +
            shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gardenWash = uplight;');
        shader.fragmentShader =
            'varying float gardenWash;\n' +
            shader.fragmentShader.replace(
                '#include <emissivemap_fragment>',
                '#include <emissivemap_fragment>\n totalEmissiveRadiance *= gardenWash;',
            );
    };
    const mesh = new Mesh(geometry, marble);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = 'Escultura del jardín';
    mesh.position.set(0, 0.17, poolZ + 2.45);
    mesh.rotation.y = -0.22;
    return mesh;
}

function water(group: Group, batch: GardenInstances, stone: Material, basalt: Material, glow: Material) {
    const width = poolWidth,
        depth = poolDepth;
    batch.slab(basalt, 0, pavingY + 0.04, poolZ, width, 0.14, depth);
    for (const side of [-1, 1]) {
        batch.slab(stone, (side * width) / 2, pavingY + 0.13, poolZ, 0.2, 0.28, depth + 0.18);
        batch.slab(stone, 0, pavingY + 0.13, poolZ + (side * depth) / 2, width, 0.28, 0.2);
    }
    const waterbed = new Mesh(new PlaneGeometry(width - 0.2, depth - 0.2), surface('#386963', 0.19, undefined, 0.1));
    waterbed.rotation.x = -Math.PI / 2;
    waterbed.position.set(0, waterY - 0.012, poolZ);
    waterbed.receiveShadow = true;
    group.add(waterbed);
    // A small clipped reflection records the sky, planting and sculpture in their
    // actual positions. Ripple normals distort it without a second full-size pass.
    const mirror = new Reflector(new PlaneGeometry(width - 0.2, depth - 0.2), {
        textureWidth: 320,
        textureHeight: 144,
        multisample: 0,
        clipBias: 0.0015,
        shader: {
            name: 'Lámina de agua del jardín',
            uniforms: {
                textureMatrix: { value: null },
                tDiffuse: { value: null },
                color: { value: null },
                clock: { value: 0 },
                strength: { value: 0 },
            },
            vertexShader: `uniform mat4 textureMatrix; varying vec4 projected; varying vec3 world;
                void main(){projected=textureMatrix*vec4(position,1.);world=(modelMatrix*vec4(position,1.)).xyz;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader: `uniform sampler2D tDiffuse;uniform float clock;uniform float strength;
                varying vec4 projected; varying vec3 world;
                void main(){vec2 p=world.xz;vec2 uv=projected.xy/projected.w;
                float a=sin(3.*p.x+6.*p.y-clock*1.8)+.52*sin(12.*p.y+.8*p.x+clock);
                float b=sin(4.*p.x-8.*p.y+clock*1.2);
                vec3 reflection=texture2D(tDiffuse,clamp(uv+.0018*vec2(b,a),.002,.998)).rgb;
                float viewAngle=normalize(cameraPosition-world).y;
                gl_FragColor=vec4(reflection,strength*(.17+.66*pow(1.-clamp(viewAngle,0.,1.),3.)));
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                }`,
        },
    });
    mirror.name = 'Reflejo del jardín';
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.set(0, waterY, poolZ);
    const material = mirror.material as ShaderMaterial;
    material.transparent = true;
    material.depthWrite = false;
    const uniforms = material.uniforms;
    const capture = mirror.onBeforeRender.bind(mirror);
    let last = -Infinity;
    mirror.onBeforeRender = (...args) => {
        const [renderer, , camera] = args;
        if (renderer.getRenderTarget()) return;
        if (!renderer.shadowMap.enabled || !renderer.extensions.has('EXT_color_buffer_float')) {
            uniforms.strength.value = 0;
            return;
        }
        if (camera.position.z < 1) return;
        const t = performance.now() / 1000;
        uniforms.clock.value = t % 1200;
        if (t - last < 0.23) return;
        last = t;
        capture(...args);
        uniforms.strength.value = 1;
    };
    // The world owns material disposal; release the auxiliary target with it.
    material.addEventListener('dispose', () => mirror.getRenderTarget().dispose());
    group.add(mirror);

    const foam = surface('#b1d0cb', 0.18),
        crest = surface('#e1eee0', 0.34);
    const ringGeometry = new CircleGeometry(1, 48);
    const splash = surface('#83b4a8', 0.2);
    for (const x of [-4.45, -3.15, 3.15, 4.45]) {
        const z = poolZ - 1.05 + (Math.abs(x) > 4 ? 0.38 : 0);
        const size = Math.abs(x) > 4 ? 0.64 : 0.92;
        batch.slab(glow, x, waterY + 0.01, z, 0.26, 0.03, 0.26);
        for (let i = 0; i < 7; i++) {
            const a = i * 2.4,
                radius = i === 0 ? 0 : 0.09;
            const bottom = new Vector3(x + radius * Math.cos(a), waterY + 0.014, z + radius * Math.sin(a));
            const top = bottom
                .clone()
                .add(
                    new Vector3(
                        radius * Math.cos(a),
                        size * (i === 0 ? 1 : 0.62 + 0.16 * Math.sin(a)),
                        radius * Math.sin(a),
                    ),
                );
            batch.stem(i % 2 ? foam : crest, bottom, top, i === 0 ? 0.038 : 0.019, batch.spray);
        }
        const ripple = new Mesh(ringGeometry, splash);
        ripple.rotation.x = -Math.PI / 2;
        ripple.scale.set(0.42, 0.32, 1);
        ripple.position.set(x, waterY + 0.008, z);
        group.add(ripple);
    }
}

// Small sprays of leaflets are painted in a branching pattern; the gaps remain
// transparent. All jacarandas share this single cutout texture and its mip chain.
function flowerSpray() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 224;
    const ctx = canvas.getContext('2d')!,
        random = generator(30591);
    for (let i = 0; i < 16; i++) {
        const x = 46 + random() * 151,
            y = 43 + random() * 114;
        const angle = -1.65 + random() * 2.68;
        const reach = 24 + random() * 27;
        ctx.strokeStyle = '#685f4e';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(126, 142);
        ctx.quadraticCurveTo(x, y + 10, x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
        ctx.stroke();
        for (let j = 0; j < 39; j++) {
            const t = random(),
                dx = (random() - 0.5) * 33,
                dy = (random() - 0.5) * 21;
            const px = x + Math.cos(angle) * reach * t + dx,
                py = y + Math.sin(angle) * reach * t + dy;
            const floral = i % 4 !== 0 && random() > 0.17;
            ctx.fillStyle = floral
                ? ['#9572ad', '#997cb2', '#b598c4', '#745d8c', '#baa7cb'][j % 5]
                : ['#596541', '#778951', '#475c3a'][j % 3];
            ctx.beginPath();
            ctx.ellipse(px, py, floral ? 2.8 : 4.3, floral ? 2.6 : 1.6, angle + random(), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return new MeshStandardMaterial({ map, alphaTest: 0.34, side: DoubleSide, roughness: 0.93 });
}

function jacarandas(batch: GardenInstances, bark: Material) {
    const random = generator(50808),
        blossom = flowerSpray();
    for (const [cx, cz, h, s] of [
        [-12.7, mosaicNearZ + 11.8, 6.4, 3.7],
        [13.5, mosaicNearZ + 14.5, 6.65, 4.0],
        [-12.4, mosaicCenterZ + 8.5, 6.2, 3.8],
        [12.6, mosaicCenterZ + 9.5, 6.55, 3.65],
        [-11.9, poolZ + 6.3, 6.1, 3.6],
        [12.6, poolZ + 7.6, 6.8, 3.9],
        [-22, poolZ + 0.8, 6.2, 3.7],
        [21.5, poolZ + 2.8, 6.7, 3.9],
    ]) {
        const root = new Vector3(cx, Math.abs(cx) > 16 ? pavingY : -0.5, cz);
        const crotch = root.clone().add(new Vector3(random() - 0.5, h * 0.39, random() - 0.5));
        batch.stem(bark, root, crotch, h * 0.039);
        const phase = random() * 6.28;
        for (let i = 0; i < 8; i++) {
            const angle = i * 2.4 + phase;
            const joint = crotch
                .clone()
                .add(new Vector3(Math.sin(angle) * s * 0.5, h * (0.19 + 0.09 * random()), Math.cos(angle) * s * 0.5));
            batch.stem(bark, crotch, joint, h * 0.02);
            for (let j = 0; j < 3; j++) {
                const az = angle + (j - 1) * 0.52,
                    dx = Math.sin(az),
                    dz = Math.cos(az);
                const tip = joint.clone().add(new Vector3(dx * s * 0.57, h * (0.11 + 0.17 * random()), dz * s * 0.57));
                batch.stem(bark, joint, tip, h * 0.009);
                for (let k = 0; k < 12; k++) {
                    const p = tip
                        .clone()
                        .add(
                            new Vector3(
                                (random() - 0.5) * s * 0.83,
                                (random() - 0.5) * h * 0.18,
                                (random() - 0.5) * s * 0.83,
                            ),
                        );
                    const q = new Quaternion()
                        .setFromAxisAngle(up, random() * Math.PI * 2)
                        .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.3 - random() * 1.05));
                    const w = s * (0.4 + 0.24 * random());
                    batch.add(
                        batch.card,
                        blossom,
                        p,
                        new Vector3(w, 0.88 * w, 1),
                        q,
                        new Color().setScalar(0.58 + random() * 0.46),
                    );
                }
            }
        }
    }
}

// At the perimeter the crowns are only a few pixels high. One cutout per
// tree preserves the serrated skyline without duplicating the foreground groves.
function distantOaks(group: Group, positions: number[], segments: number) {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    const random = generator(3294);
    ctx.lineCap = 'round';
    for (let j = 0; j < 14; j++) {
        const x = 23 + 146 * random(),
            y = 30 + 48 * random();
        ctx.lineWidth = 1.8 + random() * 2.5;
        ctx.strokeStyle = '#625c49';
        ctx.beginPath();
        ctx.moveTo(96, 159);
        ctx.quadraticCurveTo(94, 105, x, y);
        ctx.stroke();
    }
    const lobes = [
        [52, 75, 32],
        [130, 77, 39],
        [151, 65, 28],
        [96, 57, 36],
        [27, 65, 21],
        [60, 50, 35],
        [104, 39, 33],
        [138, 48, 28],
    ];
    for (const [cx, cy, size] of lobes) {
        for (let i = 0; i < 400; i++) {
            const a = random() * 2 * Math.PI,
                r = Math.sqrt(random()) * size;
            const dx = Math.cos(a) * r,
                dy = Math.sin(a) * r;
            const light = 0.64 - (dy / size) * 0.16 - (dx / size) * 0.11 + random() * 0.28;
            ctx.fillStyle = `rgb(${Math.round(104 * light)}, ${Math.round(119 * light)}, ${Math.round(83 * light)})`;
            ctx.beginPath();
            ctx.arc(cx + dx, cy + dy * 0.84, 1 + random() * 3.7, 0, 2 * Math.PI);
            ctx.fill();
        }
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    const material = new MeshStandardMaterial({ map, alphaTest: 0.31, roughness: 1 });
    const count = 224;
    const oaks = new InstancedMesh(new PlaneGeometry(1, 1), material, count);
    const stamp = new Object3D();
    for (let i = 0; i < count; i++) {
        const ring = 1 + (i % 2);
        const a = ((Math.floor(i / 2) + random() * 0.76 + ring * 0.33) / (count / 2)) * Math.PI * 2;
        const offset = (ring * (segments + 1) + (Math.floor((a / (2 * Math.PI)) * segments) % segments)) * 3;
        const w = 3.1 + random() * 4.3,
            h = w * (0.54 + 0.32 * random());
        stamp.position.set(positions[offset], positions[offset + 1] + h * 0.46 - 0.25, positions[offset + 2]);
        stamp.rotation.set(0, a + Math.PI, 0);
        stamp.scale.set(w, h, 1);
        stamp.updateMatrix();
        oaks.setMatrixAt(i, stamp.matrix);
        const tint = 0.73 + 0.38 * random();
        oaks.setColorAt(i, new Color(tint * 0.92, tint, tint));
    }
    oaks.name = 'Encinares de las lomas';
    group.add(oaks);
}

function landscape(group: Group) {
    // Foothills wrap the whole plaza. Angular ridges join exactly at the seam.
    const pos: number[] = [],
        color: number[] = [],
        index: number[] = [];
    const palette = [new Color('#54603c'), new Color('#66764d'), new Color('#7a825c'), new Color('#8c998a')];
    const segments = 224,
        rings = [49, 59, 74, 88];
    for (let j = 0; j < rings.length; j++) {
        for (let i = 0; i <= segments; i++) {
            const a = ((i % segments) / segments) * Math.PI * 2;
            const rolling =
                Math.sin(a * 6 + 0.3) * 1.45 +
                Math.cos(a * 9 - j * 0.23) * 0.82 +
                Math.sin(a * 23 + j) * 0.43 +
                Math.sin(a * 61) * 0.16;
            const r = rings[j] + 2.4 * Math.sin(a * 3 + j * 0.61);
            const y = j === 0 ? -1.25 : 1.4 + j * 1.28 + rolling + 0.85 * Math.cos(a * 4 + j * 1.7);
            const towardGarden = Math.max(0, Math.cos(a));
            pos.push(r * Math.sin(a), y, 8 + r * Math.cos(a) + gardenExtension * towardGarden ** 2);
            const c = palette[j]
                .clone()
                .multiplyScalar(0.9 + 0.075 * Math.sin(a * 33 + j) + 0.08 * Math.sin(a * 15 - j));
            color.push(c.r, c.g, c.b);
            if (i < segments && j < rings.length - 1) {
                const n = j * (segments + 1) + i,
                    next = n + segments + 1;
                index.push(n, next, n + 1, n + 1, next, next + 1);
            }
        }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(color, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const land = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 1 }));
    land.name = 'Lomas del horizonte';
    group.add(land);
    distantOaks(group, pos, segments);
}

// Layered hedges, flower spikes and agave rosettes form low, walkable-edge planting.
// Vertex-coloured foliage batches spatial variation without per-plant materials.
function borders(group: Group) {
    const p: number[] = [],
        colors: number[] = [],
        random = generator(8402);
    function triangle(a: Vector3, b: Vector3, c: Vector3, tone: Color, light: number) {
        p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        for (const multiplier of [0.61, 0.9, light])
            colors.push(tone.r * multiplier, tone.g * multiplier, tone.b * multiplier);
    }
    for (const side of [-1, 1]) {
        const firstBedZ = mosaicNearZ + 4.2;
        const length = plantedBedEnd - firstBedZ;
        for (let i = 0; i < Math.ceil(length * 4.5); i++) {
            const z = firstBedZ + random() * length,
                x = side * (10.6 + random() * 3.4);
            const y = z < plantedBedStart ? -0.477 : -0.50;
            const agave = i % 8 === 0;
            const tone = new Color(agave ? '#788c6b' : i % 3 ? '#707b42' : '#465939');
            const size = (agave ? 1.05 : 0.57) * (0.68 + random() * 0.6);
            for (let j = 0; j < (agave ? 23 : 18); j++) {
                const a = j * 2.4 + random() * 0.33,
                    reach = size * (0.4 + random() * 0.56),
                    h = size * (0.55 + random() * 0.63);
                const dx = Math.sin(a),
                    dz = Math.cos(a),
                    w = size * (agave ? 0.097 : 0.022);
                const base = new Vector3(x, y, z),
                    middle = base.clone().add(new Vector3(dx * reach * 0.44, h * 0.64, dz * reach * 0.44));
                const end = base.clone().add(new Vector3(dx * reach, h, dz * reach));
                const left = middle.clone().add(new Vector3(dz * w, -h * 0.08, -dx * w)),
                    right = middle.clone().add(new Vector3(-dz * w, -h * 0.08, dx * w));
                triangle(base, left, middle, tone, 0.98);
                triangle(base, middle, right, tone, 0.84);
                triangle(left, end, middle, tone, 1.16);
                triangle(middle, end, right, tone, 1.04);
                if (!agave && i % 3 === 0 && j % 3 === 0) {
                    const purple = new Color(i % 2 ? '#9163a8' : '#bb8053');
                    for (let k = 0; k < 5; k++) {
                        const py = end.y + k * 0.03,
                            sz = 0.045 * (1 - k * 0.13);
                        triangle(
                            new Vector3(end.x - sz, py, end.z),
                            new Vector3(end.x + sz, py, end.z),
                            new Vector3(end.x, py + 0.064, end.z + 0.034),
                            purple,
                            1.12,
                        );
                    }
                }
            }
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(p, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    group.add(new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide })));
}

export async function buildSculptureGarden(travertine?: Texture, maxAnisotropy = 4): Promise<Group> {
    const group = new Group();
    group.name = 'Jardín de esculturas';
    group.add(await mosaic(maxAnisotropy));
    const batch = new GardenInstances();
    const stoneMap = travertine?.clone();
    if (stoneMap) {
        stoneMap.wrapS = stoneMap.wrapT = RepeatWrapping;
        stoneMap.repeat.set(2, 1);
        stoneMap.needsUpdate = true;
    }
    const sandstone = surface('#e0cab0', 0.72, stoneMap),
        cap = surface('#e6d6ba', 0.63, stoneMap);
    const soil = surface('#574633', 1);
    const basalt = surface('#403b34', 0.8),
        bark = surface('#665240', 0.98);
    const glow = new MeshStandardMaterial({
        color: '#eadcba',
        emissive: '#ffd097',
        emissiveIntensity: 0.05,
        roughness: 0.45,
    });
    glow.userData.nightGlow = 3.4;
    // The flush stone surround sits above the landing. Its inner edge meets the tesserae.
    const trim = 0.18;
    for (const side of [-1, 1]) {
        batch.slab(cap, side * (mosaicWidth + trim) / 2, pavingY + 0.002, mosaicCenterZ, trim, 0.025, mosaicDepth + 2 * trim);
        batch.slab(cap, 0, pavingY + 0.002, mosaicCenterZ + side * (mosaicDepth + trim) / 2, mosaicWidth, 0.025, trim);
        const bedLength = plantedBedEnd - plantedBedStart;
        const bedCenter = plantedBedStart + bedLength / 2;
        batch.slab(sandstone, side * 12.9, -0.63, bedCenter, 6.0, 0.26, bedLength);
        batch.slab(soil, side * 12.9, -0.504, bedCenter, 5.70, 0.014, bedLength - 0.3);
        for (let z = mosaicNearZ + 5; z <= plantedBedEnd; z += 6.6) {
            const x = side * 9.36;
            batch.slab(cap, x, -0.26, z, 0.73, 0.15, 2.6);
            for (const end of [-1, 1]) batch.slab(sandstone, x, -0.52, z + end * 0.85, 0.52, 0.43, 0.36);
        }
        // The covered walks turn at the rear to form a courtyard around the pool.
        for (let bay = 0; bay < 4; bay++) {
            const z = backArcadeZ - 5.3 * bay;
            batch.slab(sandstone, side * 16.4, 1.33, z, 0.65, 4.16, 0.65);
            batch.slab(glow, side * 16.08, -0.27, z, 0.045, 0.2, 0.13);
        }
        batch.slab(sandstone, side * 16.4, 3.64, backArcadeZ - 7.95, 0.96, 0.63, 17.4);
        batch.slab(cap, side * 16.4, 3.99, backArcadeZ - 7.95, 1.18, 0.1, 17.56);
        batch.slab(cap, side * 17.75, -0.695, backArcadeZ - 7.95, 3.55, 0.11, 16.6);
    }
    for (const x of [-16.4, -11.7, -7.0, -2.34, 2.34, 7.0, 11.7, 16.4]) {
        batch.slab(sandstone, x, 1.35, backArcadeZ, 0.65, 4.2, 0.71);
        batch.slab(glow, x, -0.21, backArcadeZ - 0.38, 0.15, 0.18, 0.04);
    }
    batch.slab(sandstone, 0, 3.64, backArcadeZ, 33.6, 0.64, 0.98);
    batch.slab(cap, 0, 4.0, backArcadeZ, 33.9, 0.09, 1.18);
    batch.slab(sandstone, 0, -0.24, poolZ + 2.44, 4.4, 0.98, 1.94);
    batch.slab(cap, 0, 0.18, poolZ + 2.44, 4.54, 0.17, 2.04);
    group.add(sculpture(sandstone));
    water(group, batch, cap, basalt, glow);
    jacarandas(batch, bark);
    borders(group);
    landscape(group);
    batch.finish(group);
    return group;
}
