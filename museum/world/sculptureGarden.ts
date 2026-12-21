import { metresPerPlanUnit } from './scale';
import {
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    AdditiveBlending,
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
    PointLight,
    Points,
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
    ShaderMaterial,
    Vector2,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { bark as barkTexture } from './exteriorMaterials';
import catalogue from '../../src/data/artworks.json';
import {
    mosaicCenterZ,
    avenueLightX,
    avenueLightZ,
    planterX,
    planterHalfWidth,
    planterHalfLength,
    backArcadeZ,
    arcadeColumns,
    benchX,
    seatingBays,
    bollardOffset,
    sculptureX,
    gardenExtension,
    mosaicNearZ,
    mosaicFarZ,
    mosaicWidth,
    mosaicDepth,
    poolZ,
    poolWidth,
    poolDepth,
} from './gardenPlan';

const pavingY = -0.75;
const waterY = -0.62;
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
    private toPlan = new Matrix4().makeScale(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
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
        dimensionsInMetres = false,
    ) {
        this.stamp.position.copy(position);
        this.stamp.scale.copy(scale);
        this.stamp.quaternion.copy(rotation);
        this.stamp.updateMatrix();
        if (dimensionsInMetres) this.stamp.matrix.premultiply(this.toPlan).setPosition(position);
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
                mesh.castShadow =
                    material.userData.castShadow !== false && !material.transparent && geometry !== this.spray;
                group.add(mesh);
            }
        }
        this.batches.clear();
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
    image.flipY = false;
    const material = surface('#ffffff', 0.52, image);
    // The artwork covers the full field once. Ground-space joints keep the small
    // tesserae square as the longer axis recedes from the vestibule.
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `
            #include <map_fragment>
            vec2 pavingUv = vec2(vMapUv.y, 1.0 - vMapUv.x);
            vec2 tiles = pavingUv * vec2(${Math.round((width * metresPerPlanUnit) / 0.05)}., ${Math.round((depth * metresPerPlanUnit) / 0.05)}.);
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
    const art = new Mesh(new PlaneGeometry(depth, width).rotateX(-Math.PI / 2), material);
    art.rotation.y = Math.PI / 2;
    art.position.set(0, pavingY + 0.012, mosaicCenterZ);
    art.name = record.title;
    art.receiveShadow = true;
    return art;
}

// Repeated sprays form a continuous planted foreground at pedestrian eye level.
function salvias() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d')!,
        random = generator(2201);
    ctx.lineCap = 'round';
    for (let i = 0; i < 110; i++) {
        const x = 118 + (random() - 0.5) * 115,
            tip = 18 + 220 * random();
        const top = 18 + random() * 139,
            height = 255 - top;
        const green = ['#52683d', '#718345', '#88994d', '#456647', '#92a35e'][i % 5];
        ctx.beginPath();
        ctx.strokeStyle = green;
        ctx.lineWidth = 1.5;
        ctx.moveTo(x, 256);
        ctx.quadraticCurveTo(x * 0.65 + tip * 0.35, 172, tip, top);
        ctx.stroke();
        for (let j = 0; j < 9; j++) {
            const t = 0.12 + 0.63 * random(),
                px = x + (tip - x) * t,
                py = 255 - t * height;
            ctx.fillStyle = green;
            ctx.beginPath();
            ctx.ellipse(px, py, 5 + 7 * random(), 2.2 + 1.5 * random(), j % 2 ? -0.72 : 0.72, 0, Math.PI * 2);
            ctx.fill();
        }
        if (i % 3) continue;
        for (let j = 0; j < 16; j++) {
            const t = j / 16,
                r = 3.1 * (1 - t * 0.63);
            ctx.fillStyle = ['#79528e', '#b787be', '#ba9cde', '#955888', '#d5b7df'][Math.floor(random() * 5)];
            ctx.beginPath();
            ctx.ellipse(tip + Math.sin(j * 2.2) * 2.6, top + 21 - j * 1.8, r * 1.28, r, -0.45, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return new MeshStandardMaterial({ map, alphaTest: 0.34, roughness: 0.87, side: DoubleSide });
}

function seatingAndLanterns(batch: GardenInstances, stone: Material, soil: Material, bronze: Material, glow: Material) {
    // A laser-cut bronze sleeve encloses a recessed amber diffuser. The stepped
    // slots go through the metal, so the lantern reads as an object in daylight.
    const mask = document.createElement('canvas');
    mask.width = mask.height = 256;
    const ctx = mask.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 256, 256);
    ctx.translate(128, 128);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillRect(12, -105, 38, 19);
        ctx.fillRect(12, -86, 17, 38);
        ctx.fillRect(12, -65, 54, 17);
        ctx.fillRect(49, -48, 17, 31);
        ctx.fillRect(80, -105, 18, 69);
        ctx.fillRect(11, -30, 20, 18);
    }
    const fret = new CanvasTexture(mask);
    fret.colorSpace = SRGBColorSpace;
    const screen = new MeshStandardMaterial({
        color: '#815f40',
        metalness: 0.55,
        roughness: 0.48,
        map: fret,
        alphaTest: 0.45,
        side: DoubleSide,
    });
    const spillCanvas = document.createElement('canvas');
    spillCanvas.width = spillCanvas.height = 128;
    const brush = spillCanvas.getContext('2d')!;
    const g = brush.createRadialGradient(64, 64, 1, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,235,194,.78)');
    g.addColorStop(0.29, 'rgba(255,209,146,.48)');
    g.addColorStop(0.72, 'rgba(235,154,64,.12)');
    g.addColorStop(1, 'rgba(200,122,45,0)');
    brush.fillStyle = g;
    brush.fillRect(0, 0, 128, 128);
    const map = new CanvasTexture(spillCanvas);
    map.colorSpace = SRGBColorSpace;
    const spill = new MeshStandardMaterial({
        color: 0,
        map,
        emissive: '#ffbd79',
        emissiveMap: map,
        emissiveIntensity: 0,
        roughness: 1,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
    });
    spill.userData.dayGlow = 0;
    spill.userData.nightGlow = 1.25;
    const horizontal = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
    const poolOfLight = (x: number, z: number, w: number, d: number) =>
        batch.add(batch.card, spill, new Vector3(x, pavingY + 0.007, z), new Vector3(w, d, 1), horizontal);
    function bollard(x: number, z: number) {
        batch.slab(stone, x, pavingY + 0.3, z, 0.28, 0.6, 0.28);
        batch.slab(bronze, x, pavingY + 0.59, z, 0.26, 0.035, 0.26);
        batch.slab(glow, x, pavingY + 0.81, z, 0.202, 0.42, 0.202);
        batch.slab(screen, x, pavingY + 0.81, z, 0.237, 0.43, 0.237);
        batch.slab(bronze, x, pavingY + 1.041, z, 0.263, 0.05, 0.263);
        poolOfLight(x, z, 2.6, 2.6);
    }
    const flowers = salvias(),
        random = generator(19412);
    for (const side of [-1, 1]) {
        const x = side * benchX;
        for (const z of seatingBays) {
            batch.slab(stone, x, pavingY + 0.46, z, 0.35, 0.15, 1.51);
            for (const end of [-1, 1]) batch.slab(stone, x, pavingY + 0.2, z + end * 0.56, 0.27, 0.39, 0.15);
            batch.slab(glow, x - side * 0.12, pavingY + 0.375, z, 0.035, 0.019, 1.07);
            poolOfLight(x - side * 0.26, z, 1.35, 2.38);
            bollard(x, z + bollardOffset);
            const bedX = side * planterX;
            batch.slab(stone, bedX, pavingY + 0.225, z + 0.22, 2 * planterHalfWidth, 0.45, 2 * planterHalfLength);
            batch.slab(soil, bedX, pavingY + 0.452, z + 0.22, 1.29, 0.018, 4.25);
            for (let i = 0; i < 68; i++) {
                const px = bedX + (random() - 0.5) * 1.18;
                const pz = z + 0.22 + (random() - 0.5) * 4.0;
                const height = 0.52 + random() * 0.53,
                    yaw = random() * Math.PI;
                const p = new Vector3(px, pavingY + 0.46 + height * 0.49, pz);
                const tint = 0.75 + random() * 0.27;
                const color = new Color(tint, tint * 0.98, tint);
                for (const angle of [yaw, yaw + Math.PI / 2]) {
                    batch.add(
                        batch.card,
                        flowers,
                        p,
                        new Vector3(0.33 + height * 0.27, height, 1),
                        new Quaternion().setFromAxisAngle(up, angle),
                        color,
                    );
                }
            }
        }
        bollard(side * 7.8, 18.1);
    }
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
    // Raking lights on opposite sides of the plinth reveal the fold from either approach.
    const uplights = [new Vector3(-1.75, -0.45, -2.35), new Vector3(1.45, -0.25, 2.65)];
    const n = new Vector3(),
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
        for (const lamp of uplights) {
            towardLamp.set(lamp.x - x, lamp.y - y, lamp.z - z);
            const attenuation = 7 / (2 + towardLamp.lengthSq());
            wash[i] += Math.max(0, n.dot(towardLamp.normalize())) * attenuation;
        }
    }
    geometry.setAttribute('uplight', new Float32BufferAttribute(wash, 1));
    const marble = sandstone.clone();
    marble.roughness = 0.52;
    marble.emissive.set('#ffd5a3');
    marble.userData.dayGlow = 0.015;
    marble.userData.nightGlow = 2.1;
    marble.onBeforeCompile = (shader) => {
        shader.vertexShader =
            'attribute float uplight; varying float gardenWash;\n' +
            shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gardenWash = uplight;');
        shader.fragmentShader =
            'varying float gardenWash;\n' +
            shader.fragmentShader.replace(
                '#include <emissivemap_fragment>',
                '#include <emissivemap_fragment>\n totalEmissiveRadiance *= gardenWash * diffuseColor.rgb;',
            );
    };
    const mesh = new Mesh(geometry, marble);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = 'Escultura del jardín';
    const monumentScale = 1.9;
    mesh.scale.set(monumentScale / metresPerPlanUnit, monumentScale, monumentScale / metresPerPlanUnit);
    mesh.position.set(sculptureX, 0.25, poolZ + 1.85);
    mesh.rotation.y = -0.22;
    return mesh;
}

function water(group: Group, batch: GardenInstances, stone: Material, basalt: Material, glow: Material) {
    const width = poolWidth,
        depth = poolDepth;
    batch.slab(basalt, 0, pavingY + 0.04, poolZ, width, 0.14, depth);
    for (const side of [-1, 1]) {
        batch.slab(stone, (side * width) / 2, pavingY + 0.13, poolZ, 0.2, 0.28, depth - 0.2);
        batch.slab(stone, 0, pavingY + 0.13, poolZ + (side * depth) / 2, width + 0.2, 0.28, 0.2);
    }
    const nozzles = [-4.45, -2.4, 0.15, 3.5].map(
        (x, i) => new Vector2(x * metresPerPlanUnit, (poolZ - 1.25 + (i % 2) * 0.37) * metresPerPlanUnit),
    );
    const clock = { value: 0 };
    const ripples = `
        uniform float clock;
        uniform vec2 nozzles[4];
        vec2 waveSlope(vec2 p) {
            vec2 slope = vec2(.022*cos(dot(p,vec2(1.7,.74))+clock*.9),
                              .032*sin(dot(p,vec2(.57,2.85))-clock*1.4));
            for (int i=0;i<4;i++) {
                vec2 delta=p-nozzles[i];
                float r=length(delta);
                float resolved = 1.-smoothstep(.04,.29,fwidth(r));
                slope += delta/max(.04,r)*(.18*exp(-r*1.12)*cos(14.*r-clock*5.2)*resolved);
            }
            return slope;
        }`;
    const basin = surface('#497378', 0.24, undefined, 0.08);
    basin.onBeforeCompile = (shader) => {
        shader.uniforms.clock = clock;
        shader.uniforms.nozzles = { value: nozzles };
        shader.vertexShader =
            'varying vec3 poolPoint;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\n poolPoint=(modelMatrix*vec4(transformed,1.)).xyz;',
            );
        shader.fragmentShader =
            'varying vec3 poolPoint;\n' +
            ripples +
            '\n' +
            shader.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    `#include <color_fragment>
                vec2 p = poolPoint.xz;
                vec2 slope = waveSlope(p);
                vec2 joint = abs(fract((p+.20*slope)/.57+.5)-.5);
                vec2 grout = smoothstep(vec2(.008),vec2(.008)+fwidth(p)/.57,joint);
                diffuseColor.rgb *= .82+.18*min(grout.x,grout.y);
                float caustic=sin(dot(p,vec2(.94,2.4))+clock*.86)+sin(dot(p,vec2(2.12,-1.7))-clock*.59);
                diffuseColor.rgb *= .90+.14*exp(-4.*abs(caustic));`,
                )
                .replace(
                    '#include <normal_fragment_maps>',
                    `#include <normal_fragment_maps>
                normal=normalize(normal+mat3(viewMatrix)*vec3(-slope.x,0.,-slope.y));`,
                );
    };
    const waterbed = new Mesh(new PlaneGeometry(width - 0.2, depth - 0.2), basin);
    waterbed.rotation.x = -Math.PI / 2;
    waterbed.position.set(0, waterY - 0.012, poolZ);
    waterbed.receiveShadow = true;
    waterbed.onBeforeRender = () => {
        clock.value = performance.now() / 1000;
    };
    group.add(waterbed);
    // A small clipped reflection records the sky, planting and sculpture in their
    // actual positions. Ripple normals distort it without a second full-size pass.
    const mirror = new Reflector(new PlaneGeometry(width - 0.2, depth - 0.2), {
        textureWidth: 512,
        textureHeight: 256,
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
                nozzles: { value: nozzles },
            },
            vertexShader: `uniform mat4 textureMatrix; varying vec4 projected; varying vec3 world;
                void main(){projected=textureMatrix*vec4(position,1.);world=(modelMatrix*vec4(position,1.)).xyz;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader:
                ripples +
                `uniform sampler2D tDiffuse; uniform float strength;
                varying vec4 projected; varying vec3 world;
                void main(){if(strength<=0.) discard;
                vec2 uv=projected.xy/projected.w;
                vec2 slope=waveSlope(world.xz);
                float viewAngle=clamp(normalize(cameraPosition-world).y,0.,1.);
                vec3 reflection=texture2D(tDiffuse,clamp(uv+.052*slope,.002,.998)).rgb;
                gl_FragColor=vec4(reflection,strength*(.23+.72*pow(1.-viewAngle,3.)));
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
    uniforms.clock = clock;
    const capture = mirror.onBeforeRender.bind(mirror);
    let lastCapture = -Infinity;
    mirror.onBeforeRender = (...args) => {
        const [renderer, , camera] = args;
        if (renderer.getRenderTarget()) return;
        if (
            !renderer.shadowMap.enabled ||
            !renderer.extensions.has('EXT_color_buffer_float') ||
            Math.abs(camera.position.z - poolZ * metresPerPlanUnit) > 40
        ) {
            uniforms.strength.value = 0;
            lastCapture = -Infinity;
            return;
        }
        const now = performance.now();
        if (now - lastCapture < 120) return;
        capture(...args);
        lastCapture = now;
        uniforms.strength.value = 1;
    };
    // The world owns material disposal; release the auxiliary target with it.
    material.addEventListener('dispose', () => mirror.getRenderTarget().dispose());
    group.add(mirror);

    const jet = new MeshStandardMaterial({
        color: '#c2dbd8',
        emissive: '#789a9c',
        emissiveIntensity: 0.24,
        roughness: 0.15,
        transparent: true,
        opacity: 0.63,
        depthWrite: false,
    });
    const origins: number[] = [],
        drops: number[] = [];
    const random = generator(2881);
    nozzles.forEach((nozzle, i) => {
        const x = nozzle.x / metresPerPlanUnit,
            z = nozzle.y / metresPerPlanUnit;
        const height = i % 2 ? 1.42 : 1.06;
        const start = new Vector3(x, waterY, z);
        batch.slab(glow, x, waterY - 0.005, z, 0.082, 0.025, 0.082);
        batch.stem(jet, start, start.clone().add(new Vector3(0.008, height * 0.9, 0.014)), 0.035, batch.spray);
        for (let j = 0; j < 250; j++) {
            const angle = random() * Math.PI * 2;
            const radius = 0.025 + 0.24 * random() ** 2;
            origins.push(x, waterY + 0.015, z);
            drops.push(radius * Math.cos(angle), radius * Math.sin(angle), height * (0.47 + 0.62 * random()), random());
        }
    });
    const spray = new BufferGeometry();
    spray.setAttribute('position', new Float32BufferAttribute(origins, 3));
    spray.setAttribute('drop', new Float32BufferAttribute(drops, 4));
    const droplets = new Points(
        spray,
        new ShaderMaterial({
            uniforms: { clock, pixelScale: { value: 1 } },
            transparent: true,
            depthWrite: false,
            vertexShader: `attribute vec4 drop; uniform float clock, pixelScale; varying float life;
            void main(){life=fract(clock*(1.1/sqrt(drop.z))+drop.w);
            vec3 p=position+vec3(drop.x*life,4.*life*(1.-life)*drop.z,drop.y*life);
            vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
            gl_PointSize=clamp(pixelScale*(.008+.007*drop.w)/max(.1,-mv.z),1.,4.);}`,
            fragmentShader: `varying float life; void main(){vec2 d=gl_PointCoord-.5;
            float alpha=(1.-smoothstep(.22,.5,length(d)))*smoothstep(0.,.18,life);
            gl_FragColor=vec4(.73,.86,.86,.47*alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`,
        }),
    );
    droplets.name = 'Surtidores del espejo de agua';
    droplets.onBeforeRender = (renderer, _scene, camera) => {
        droplets.material.uniforms.pixelScale.value = renderer.domElement.height * camera.projectionMatrix.elements[5];
    };
    group.add(droplets);
}

function paintedBlossoms() {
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
                ? ['#9270b1', '#af82cf', '#d2afd9', '#87709f', '#c9ade4'][j % 5]
                : ['#596541', '#778951', '#475c3a'][j % 3];
            ctx.beginPath();
            ctx.ellipse(px, py, floral ? 2.8 : 4.3, floral ? 2.6 : 1.6, angle + random(), 0, Math.PI * 2);
            ctx.fill();
        }
    }
    return new CanvasTexture(canvas);
}

export async function flowerSpray(anisotropy: number) {
    const map = await new TextureLoader()
        .loadAsync(import.meta.env.BASE_URL + 'museum/world/flor-de-jacaranda.webp')
        .catch(paintedBlossoms);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = Math.min(4, anisotropy);
    const material = new MeshStandardMaterial({
        map,
        alphaTest: 0.34,
        side: DoubleSide,
        roughness: 0.91,
        emissiveMap: map,
        emissive: '#b6a3b5',
        emissiveIntensity: 0.19,
    });
    material.userData.dayGlow = 0.19;
    material.userData.nightGlow = 0.035;
    return material;
}

function jacarandas(group: Group, batch: GardenInstances, bark: Material, blossom: Material) {
    const random = generator(50808);
    for (const [cx, cz, height, s] of [
        [9.1, 14.1, 6.7, 4.3],
        [-11.6, mosaicNearZ + 1.4, 7.1, 4.2],
        [11.3, mosaicNearZ + 7.1, 6.8, 4.0],
        [-11.5, mosaicNearZ + 12.3, 7.2, 4.5],
        [12.6, mosaicNearZ + 18.8, 7.7, 4.6],
        [-12.4, mosaicCenterZ + 8.5, 6.2, 3.8],
        [12.6, mosaicCenterZ + 9.5, 6.55, 3.65],
        [-10.9, mosaicFarZ - 0.6, 7.2, 4.2],
        [11.8, mosaicFarZ + 0.1, 7.6, 4.6],
        [-11.9, poolZ + 6.3, 6.1, 3.6],
        [12.6, poolZ + 7.6, 6.8, 3.9],
        [-22, poolZ + 0.8, 6.2, 3.7],
        [21.5, poolZ + 2.8, 6.7, 3.9],
    ]) {
        const h = height * 1.62;
        const root = new Vector3(cx, Math.abs(cx) > 16 ? pavingY : -0.5, cz);
        const crotch = root.clone().add(new Vector3(random() - 0.5, h * 0.39, random() - 0.5));
        batch.stem(bark, root, crotch, height * 0.039);
        const phase = random() * 6.28;
        for (let i = 0; i < 8; i++) {
            const angle = i * 2.4 + phase;
            const joint = crotch
                .clone()
                .add(new Vector3(Math.sin(angle) * s * 0.5, h * (0.19 + 0.09 * random()), Math.cos(angle) * s * 0.5));
            batch.stem(bark, crotch, joint, height * 0.024);
            for (let j = 0; j < 3; j++) {
                const az = angle + (j - 1) * 0.52,
                    dx = Math.sin(az),
                    dz = Math.cos(az);
                const leader = j === 1 && i % 2 === 0;
                const reach = s * (leader ? 0.24 : 0.46 + 0.18 * random());
                const tip = joint
                    .clone()
                    .add(new Vector3(dx * reach, h * (leader ? 0.35 : 0.1 + 0.17 * random()), dz * reach));
                batch.stem(bark, joint, tip, h * 0.009);
                for (let k = 0; k < 24; k++) {
                    const p = joint
                        .clone()
                        .lerp(tip, 0.35 + 0.85 * random())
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
                    const w = s * (0.31 + 0.24 * random());
                    batch.add(
                        batch.card,
                        blossom,
                        p,
                        new Vector3(w, w, 1),
                        q,
                        new Color().setScalar(0.69 + random() * 0.36),
                        true,
                    );
                }
            }
        }
        // Each tree can be culled on its own in the camera and shadow passes.
        batch.finish(group);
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
    const material = new MeshStandardMaterial({ map, alphaTest: 0.31, roughness: 1, side: DoubleSide });
    const count = 720;
    const gardenTrees = 112;
    const oaks = new InstancedMesh(new PlaneGeometry(1, 1), material, count + 2 * gardenTrees);
    const stamp = new Object3D();
    const upSlope = new Vector3();
    for (let i = 0; i < count; i++) {
        const ring = i % 3;
        const a = ((Math.floor(i / 3) + random() + ring * 0.33) / (count / 3)) * Math.PI * 2;
        const sector = Math.floor((a / (2 * Math.PI)) * segments) % segments;
        const offset = (ring * (segments + 1) + sector) * 3;
        const next = offset + (segments + 1) * 3;
        const across = random();
        const w = 2.3 + random() * 3.9,
            h = w * (0.6 + 0.4 * random());
        // Root each tree on the slope, from the foot of the hill to its skyline.
        stamp.position.fromArray(positions, offset).lerp(upSlope.fromArray(positions, next), across);
        stamp.position.y += h * 1.45 * 0.46;
        stamp.rotation.set(0, a + Math.PI, 0);
        stamp.scale.set(w, h * 1.45, 1);
        stamp.updateMatrix();
        oaks.setMatrixAt(i, stamp.matrix);
        const tint = 0.65 + 0.36 * random() + ring * 0.07;
        oaks.setColorAt(i, new Color(tint * (0.9 + random() * 0.24), tint, tint * (0.83 + ring * 0.075)));
    }
    // Woodland immediately beyond the cloister gives the arcade a backdrop and
    // keeps parallax between the cultivated beds, the tree line and the hills.
    for (let i = 0; i < gardenTrees; i++) {
        const side = i % 2 ? 1 : -1;
        const rear = i >= 72;
        const x = rear ? (random() - 0.5) * 61 : side * (21.1 + 9 * random());
        const z = rear ? backArcadeZ + 4 + 11 * random() : 10 + ((i + random()) / 72) * (backArcadeZ - 7);
        const h = 5.8 + random() * 6.9,
            w = h * (0.34 + 0.23 * random());
        stamp.position.set(x, pavingY + h / 2, z);
        stamp.scale.set(w, h, 1);
        const yaw = Math.atan2(-x, mosaicCenterZ - z);
        const color = new Color().setScalar(0.67 + random() * 0.34);
        color.r *= 0.92 + 0.17 * random();
        for (let j = 0; j < 2; j++) {
            stamp.rotation.set(0, yaw + (j ? 0.65 : -0.55), 0);
            stamp.updateMatrix();
            oaks.setMatrixAt(count + 2 * i + j, stamp.matrix);
            oaks.setColorAt(count + 2 * i + j, color);
        }
    }
    oaks.name = 'Encinares de las lomas';
    group.add(oaks);
}

function landscape(group: Group) {
    // Foothills wrap the whole plaza. Angular ridges join exactly at the seam.
    const pos: number[] = [],
        color: number[] = [],
        uv: number[] = [],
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
            const x = r * Math.sin(a),
                z = 8 + r * Math.cos(a) + gardenExtension * towardGarden ** 2;
            pos.push(x, y * 1.45, z);
            uv.push(x / 18, z / 18);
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
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const terrain = document.createElement('canvas');
    terrain.width = terrain.height = 256;
    const ctx = terrain.getContext('2d')!;
    const random = generator(7842);
    ctx.fillStyle = '#dbcdab';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5800; i++) {
        const x = random() * 256,
            y = random() * 256;
        const radius = i < 1000 ? 3 + 6 * random() : 0.45 + 2.1 * random();
        ctx.fillStyle = i % 3 ? 'rgba(70,84,57,0.21)' : 'rgba(245,229,194,0.36)';
        // Wrap the scrub patches on all four sides of the repeating ground texture.
        for (const dx of [0, x < 128 ? 256 : -256]) {
            for (const dy of [0, y < 128 ? 256 : -256]) {
                ctx.beginPath();
                ctx.ellipse(x + dx, y + dy, radius * 1.42, radius, 0.3, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
    const groundMap = new CanvasTexture(terrain);
    groundMap.colorSpace = SRGBColorSpace;
    groundMap.wrapS = groundMap.wrapT = RepeatWrapping;
    const land = new Mesh(
        g,
        new MeshStandardMaterial({ map: groundMap, vertexColors: true, side: DoubleSide, roughness: 1 }),
    );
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
            const y = z < plantedBedStart ? -0.477 : -0.5;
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

export async function loadPisal(maxAnisotropy: number) {
    try {
        const { scene: fragment } = await new GLTFLoader().loadAsync(
            import.meta.env.BASE_URL + 'museum/world/el-pisal-fragment.glb',
        );
        fragment.name = 'El Pisal';
        fragment.rotation.y = Math.PI / 2;
        fragment.scale.set(mosaicDepth / 10, 1, mosaicDepth / 10);
        fragment.position.set(0, pavingY + 0.004, mosaicCenterZ);
        fragment.traverse((object) => {
            if (object instanceof Mesh) {
                object.receiveShadow = true;
                const material = object.material as MeshStandardMaterial;
                if (!material.map) return;
                const anisotropy = Math.min(8, maxAnisotropy);
                material.map.anisotropy = anisotropy;
                // UV0 covers the painting exactly once. UV1 is calibrated in metres
                // so every square of ceramic stays square at every plaza size.
                const period = material.userData.repeatMetres;
                for (const map of new Set([material.normalMap, material.roughnessMap, material.aoMap])) {
                    if (!map || !period) continue;
                    map.repeat.set(
                        (mosaicDepth * metresPerPlanUnit) / period,
                        (mosaicWidth * metresPerPlanUnit) / period,
                    );
                    map.anisotropy = anisotropy;
                }
                material.emissive.set('#ffdbab');
                material.userData.dayGlow = 0;
                material.userData.nightGlow = 0.63;
                material.onBeforeCompile = (shader) => {
                    shader.fragmentShader = shader.fragmentShader
                        .replace(
                            '#include <map_fragment>',
                            `#include <map_fragment>
                            // Each glaze picks up the picture at the centre of its tessera.
                            vec2 tiles = vRoughnessMapUv * 12.;
                            vec2 grid = tiles + vec2(.38*mod(floor(tiles.y), 2.), 0.);
                            vec2 cell = .5-fract(grid);
                            vec2 pictureOffset = cell * vec2(${0.05 / (mosaicDepth * metresPerPlanUnit)}, ${0.05 / (mosaicWidth * metresPerPlanUnit)});
                            float resolved = 1.-smoothstep(.18,.86,max(fwidth(tiles.x),fwidth(tiles.y)));
                            vec3 glaze = textureGrad(map, vMapUv+pictureOffset, dFdx(vMapUv), dFdy(vMapUv)).rgb;
                            diffuseColor.rgb=mix(diffuseColor.rgb,glaze,.78*resolved);`,
                        )
                        .replace(
                            '#include <roughnessmap_fragment>',
                            `#include <roughnessmap_fragment>
                            float mortar = smoothstep(.56, .83, roughnessFactor);
                            diffuseColor.rgb *= 1.+(roughnessFactor-.40)*.27*resolved;
                            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.32,.27,.21), mortar * .67);`,
                        )
                        .replace(
                            '#include <emissivemap_fragment>',
                            `#include <emissivemap_fragment>
                            // Soft indirect spill from the two repeating rows of amber lanterns.
                            float across = min(vMapUv.y,1.-vMapUv.y)*${mosaicWidth * metresPerPlanUnit}+${(benchX - mosaicWidth / 2) * metresPerPlanUnit};
                            float along = (1.-vMapUv.x)*${mosaicDepth * metresPerPlanUnit};
                            float bay = mod(along-${(seatingBays[0] - mosaicNearZ + bollardOffset) * metresPerPlanUnit}+4.85,9.7)-4.85;
                            totalEmissiveRadiance *= diffuseColor.rgb * (3.8/(10.+across*across+bay*bay)+.10);`,
                        );
                };
            }
        });
        return fragment;
    } catch {
        return mosaic(maxAnisotropy);
    }
}

export function buildSculptureGarden(travertine: Texture, blossom: MeshStandardMaterial): Group {
    const group = new Group();
    group.name = 'Jardín de esculturas';
    const batch = new GardenInstances();
    const stoneMap = travertine.clone();
    stoneMap.wrapS = stoneMap.wrapT = RepeatWrapping;
    stoneMap.repeat.set(2, 1);
    stoneMap.needsUpdate = true;
    const sandstone = surface('#e0cab0', 0.72, stoneMap),
        cap = surface('#e6d6ba', 0.63, stoneMap);
    const soil = surface('#574633', 1);
    const basalt = surface('#403b34', 0.8),
        bark = surface('#af9880', 0.93, barkTexture());
    const glow = new MeshStandardMaterial({
        color: '#eadcba',
        emissive: '#ffd097',
        emissiveIntensity: 0.05,
        roughness: 0.45,
    });
    glow.userData.castShadow = false;
    glow.userData.nightGlow = 3.4;
    // The flush stone surround sits above the landing. Its inner edge meets the tesserae.
    const trim = 0.18;
    for (const side of [-1, 1]) {
        batch.slab(
            cap,
            (side * (mosaicWidth + trim)) / 2,
            pavingY + 0.002,
            mosaicCenterZ,
            trim,
            0.025,
            mosaicDepth + 2 * trim,
        );
        batch.slab(
            cap,
            0,
            pavingY + 0.002,
            mosaicCenterZ + (side * (mosaicDepth + trim)) / 2,
            mosaicWidth,
            0.025,
            trim,
        );
        for (const z of avenueLightZ) {
            const x = side * avenueLightX;
            batch.slab(basalt, x, pavingY + 0.12, z, 0.22, 0.24, 0.22);
            batch.slab(basalt, x, pavingY + 1.95, z, 0.065, 3.7, 0.065);
            batch.slab(glow, x, pavingY + 3.89, z, 0.23, 0.24, 0.23);
            batch.slab(basalt, x, pavingY + 4.05, z, 0.3, 0.09, 0.3);
            const lamp = new PointLight(0xffdbab, 0, 30, 2);
            lamp.position.set(x - side * 0.22, pavingY + 3.74, z);
            lamp.userData.nightGlow = 148;
            group.add(lamp);
        }
        const bedLength = plantedBedEnd - plantedBedStart;
        const bedCenter = plantedBedStart + bedLength / 2;
        batch.slab(sandstone, side * 12.9, -0.63, bedCenter, 6.0, 0.26, bedLength);
        batch.slab(soil, side * 12.9, -0.504, bedCenter, 5.7, 0.014, bedLength - 0.3);
        // The covered walks turn at the rear to form a courtyard around the pool.
        // The rear colonnade already contains both corner pillars.
        for (let bay = 1; bay < 4; bay++) {
            const z = backArcadeZ - 5.3 * bay;
            batch.slab(sandstone, side * 16.4, 2.0, z, 0.59, 5.5, 0.65);
            batch.slab(glow, side * 16.08, -0.27, z, 0.045, 0.2, 0.13);
        }
        // Butt the side beams and their caps against the rear run.
        batch.slab(sandstone, side * 16.4, 4.99, backArcadeZ - 8.57, 0.96, 0.63, 16.16);
        batch.slab(cap, side * 16.4, 5.34, backArcadeZ - 8.66, 1.18, 0.1, 16.14);
    }
    for (const x of arcadeColumns) {
        batch.slab(sandstone, x, 2.0, backArcadeZ, 0.59, 5.5, 0.71);
        batch.slab(glow, x, -0.21, backArcadeZ - 0.38, 0.15, 0.18, 0.04);
    }
    batch.slab(sandstone, 0, 4.99, backArcadeZ, 33.76, 0.64, 0.98);
    batch.slab(cap, 0, 5.34, backArcadeZ, 33.98, 0.09, 1.18);
    batch.slab(sandstone, sculptureX, -0.24, poolZ + 1.85, 4.1, 0.98, 1.85);
    batch.slab(cap, sculptureX, 0.18, poolZ + 1.85, 4.18, 0.17, 1.93);
    batch.slab(glow, sculptureX, 0.055, poolZ + 1.85, 4.12, 0.034, 1.88);
    seatingAndLanterns(batch, cap, soil, basalt, glow);
    group.add(sculpture(sandstone));
    water(group, batch, cap, basalt, glow);
    batch.finish(group);
    jacarandas(group, batch, bark, blossom);
    borders(group);
    landscape(group);
    return group;
}
