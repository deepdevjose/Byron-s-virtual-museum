import {
    AnimationMixer,
    AnimationUtils,
    AnimationClip,
    Bone,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LoopOnce,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    Skeleton,
    SkinnedMesh,
    SphereGeometry,
    Uint16BufferAttribute,
    Vector3,
    type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { animalModels, disposeCharacter, loadCharacter } from './characterAssets';
import { GardenBehavior, type GardenSurface, type VisitorSignal } from './animalBehavior';
import { canvasMap, seeded } from './exteriorMaterials';
import { mosaicCenterZ, poolZ } from './gardenPlan';
import { poses } from './groundPlan';
import { metresPerPlanUnit } from './scale';

type Species = 'cat' | 'dog';
type Region = 'body' | 'head' | 'leg' | 'tail';
type ColorAt = (x: number, y: number, z: number) => Color;
type Profile = readonly [z: number, centerY: number, halfWidth: number, halfHeight: number];
type Point = readonly [number, number, number];
export type AnimalVoice = 'purr' | 'bark';
export type AnimalSound = (voice: AnimalVoice, x: number, y: number, z: number) => void;

const tau = Math.PI * 2;
const actors = [
    { id: 'pet-cat-1', species: 'cat', shy: false, x: -2.00, z: 19.15, heading: 0.15, speed: 0.60, size: 1.03,
        coat: ['#c99157', '#edceb0', '#845139'], eye: '#b8a75f' },
    { id: 'pet-dog-1', species: 'dog', shy: false, x: 3.65, z: 20.05, heading: 2.45, speed: 0.76, size: 1.00,
        coat: ['#936845', '#dbc7a6', '#5e4840'], eye: '#715638' },
    { id: 'pet-cat-2', species: 'cat', shy: true, x: 6.12, z: mosaicCenterZ + 4.4, heading: 0.5, speed: 0.57, size: 0.99,
        coat: ['#77797a', '#d1d0c8', '#424449'], eye: '#acb582' },
    { id: 'pet-dog-2', species: 'dog', shy: false, x: -7.93, z: poolZ - 0.8, heading: 3.4, speed: 0.74, size: 1.05,
        coat: ['#94714e', '#e1cfb1', '#514b49'], eye: '#8c6a44' },
] as const;

const forms = {
    cat: {
        torso: [
            [-0.31, .248, .006, .013], [-.25, .248, .071, .073], [-.16, .254, .09, .086],
            [-.035, .261, .085, .067], [.095, .257, .087, .073], [.181, .272, .080, .086],
            [.232, .296, .06, .06], [.26, .312, .018, .022],
        ],
        head: [.0, .351, .222], headSize: [.088, .094, .103],
        hind: -.206, fore: .151, shin: .111, thigh: .116, hips: .244, width: .055,
        tail: [-.267, .269, .295], tailWidth: .0255, pawHeight: .026,
    },
    dog: {
        torso: [
            [-.44, .409, .012, .016], [-.372, .402, .099, .113], [-.264, .402, .128, .130],
            [-.088, .416, .125, .10], [.104, .417, .142, .15], [.222, .435, .133, .18],
            [.295, .490, .100, .14], [.343, .521, .074, .09], [.371, .530, .021, .03],
        ],
        head: [.0, .562, .322], headSize: [.123, .119, .157],
        hind: -.294, fore: .195, shin: .182, thigh: .201, hips: .399, width: .083,
        tail: [-.39, .459, .315], tailWidth: .037, pawHeight: .038,
    },
} as const;

function coatTexture() {
    const random = seeded(4095);
    return canvasMap(320, 320, (ctx) => {
        ctx.fillStyle = '#efeeeb';
        ctx.fillRect(0, 0, 320, 320);
        ctx.lineWidth = 0.72;
        for (let i = 0; i < 15400; i++) {
            const x = random() * 320, y = random() * 320;
            const length = 1.3 + random() ** 2 * 8.4;
            ctx.strokeStyle = random() < 0.48 ? 'rgba(252,248,239,.30)' : 'rgba(82,75,65,.13)';
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x + .4, y + length * .62, x + length * .23, y + length);
            ctx.stroke();
        }
    });
}

// A closed elliptical loft follows the shoulder, ribcage, flank and haunch in profile.
function loft(sections: readonly Profile[], sides = 24) {
    const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
    const intervals = (sections.length - 1) * 3;
    const rows = intervals + 3;
    for (let row = 0; row < rows; row++) {
        const u = MathUtils.clamp((row - 1) / 3, 0, sections.length - 1);
        const index = Math.floor(u), t = u - index;
        const [a, b, c, d] = [-1, 0, 1, 2].map((delta) => sections[MathUtils.clamp(index + delta, 0, sections.length - 1)]);
        const [z, y, width, height] = b.map((p, i) => {
            if (i === 0) return MathUtils.lerp(p, c[i], t);
            return .5 * ((2 * p) + (c[i] - a[i]) * t + (2 * a[i] - 5 * p + 4 * c[i] - d[i]) * t ** 2
                + (3 * p - a[i] - 3 * c[i] + d[i]) * t ** 3);
        });
        const cap = row === 0 || row === rows - 1;
        const end = row === 0 ? -.003 : row === rows - 1 ? .003 : 0;
        for (let i = 0; i <= sides; i++) {
            const angle = i * tau / sides;
            positions.push(cap ? 0 : width * Math.cos(angle), y + (cap ? 0 : height * Math.sin(angle)), z + end);
            uvs.push(i / sides, row / (rows - 1));
            if (!row || !i) continue;
            const a = row * (sides + 1) + i, b = a - sides - 1;
            indices.push(a - 1, b - 1, b, a - 1, b, a);
        }
    }
    const mesh = new BufferGeometry();
    mesh.setAttribute('position', new Float32BufferAttribute(positions, 3));
    mesh.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    const normal = mesh.getAttribute('normal');
    const average = new Vector3();
    for (let row = 1; row < rows - 1; row++) {
        const first = row * (sides + 1), last = first + sides;
        average.set(normal.getX(first) + normal.getX(last), normal.getY(first) + normal.getY(last),
            normal.getZ(first) + normal.getZ(last)).normalize();
        normal.setXYZ(first, average.x, average.y, average.z);
        normal.setXYZ(last, average.x, average.y, average.z);
    }
    return mesh;
}

function spawnNear(config: (typeof actors)[number], surface: GardenSurface, occupied: readonly Vector3[]) {
    const scale = metresPerPlanUnit;
    const [viewerX, , viewerZ] = poses.outside.position;
    for (let i = 0; i < 36; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const x = side * (Math.abs(config.x) * scale + (Math.random() - 0.5) * 6);
        const z = config.z * scale + (Math.random() - 0.5) * 10;
        const y = surface(x, z);
        if (y !== null && Math.hypot(x - viewerX * scale, z - viewerZ * scale) > 3 &&
            occupied.every((other) => Math.hypot(x - other.x, z - other.z) > 3.4)) return new Vector3(x, y + 0.013, z);
    }
    const x = config.x * scale, z = config.z * scale;
    return new Vector3(x, (surface(x, z) ?? -.75) + 0.013, z);
}

function createAnimal(config: (typeof actors)[number], fur: Material, gloss: Material, invisible: Material, shadowMat: Material,
    surface: GardenSurface, spawn: Vector3, sound: AnimalSound) {
    const cat = config.species === 'cat', form = forms[config.species];
    const base = new Color(config.coat[0]), pale = new Color(config.coat[1]), dark = new Color(config.coat[2]);
    const iris = new Color(config.eye), pupil = new Color('#24211f'), nose = new Color(cat ? '#81534b' : '#312823');
    const innerEar = new Color(cat ? '#9e716b' : '#755b52');
    const light = new Color('#f1ebe5');
    const shade = new Color();
    const group = new Group();
    group.name = config.id;
    const body = new Group();
    body.scale.setScalar(config.size);
    group.add(body);

    const rig = new Bone(), bones = [rig];
    const pelt: BufferGeometry[] = [], details: BufferGeometry[] = [];
    const sphere = new SphereGeometry(1, 14, 10);
    function bone(parent: Bone, x: number, y: number, z: number) {
        const joint = new Bone();
        joint.position.set(x, y, z);
        bones.push(joint);
        parent.add(joint);
        return joint;
    }
    function pigment(region: Region): ColorAt {
        return (x, y, z) => {
            const local = region === 'head';
            const underside = local
                ? MathUtils.smoothstep(-y, .012, .082) * .72
                : region === 'leg' ? MathUtils.smoothstep(-y, form.shin * .55, form.shin * 1.06) * .8
                    : MathUtils.smoothstep(form.hips - y, -.002, .110) * .70;
            const uneven = Math.sin(37 * z + 19 * x - 25 * y) * Math.sin(18 * x + 32 * y);
            const tabby = MathUtils.smoothstep(Math.cos((region === 'tail' ? 90 : region === 'leg' ? 57 : 47) * z + 27 * y + 2.2 * Math.sin(23 * x + 9 * y)), .30, .88);
            const saddle = MathUtils.smoothstep(y + .028 * Math.sin(x * 42), form.hips, form.hips + .13);
            const markings = cat ? tabby * .68 * (1 - underside) : (region === 'body' ? saddle * .65 : .11 + uneven * .05);
            return shade.copy(base).lerp(dark, markings).lerp(pale, underside).multiplyScalar(.96 + uneven * .06);
        };
    }
    function finishPart(geometry: BufferGeometry, joint: Bone, color: Color | ColorAt, shiny: boolean, tailChain?: Bone[]) {
        const position = geometry.getAttribute('position');
        const index = bones.indexOf(joint);
        const colorValues = new Float32Array(position.count * 3);
        const skinIndex = new Uint16Array(position.count * 4);
        const skinWeight = new Float32Array(position.count * 4);
        const marker = new Vector3();
        for (let i = 0; i < position.count; i++) {
            marker.fromBufferAttribute(position, i);
            const c = typeof color === 'function' ? color(marker.x, marker.y, marker.z) : color;
            c.toArray(colorValues, i * 3);
            const blend = tailChain ? MathUtils.clamp(-marker.z / (form.tail[2] / tailChain.length), 0, tailChain.length - 1) : 0;
            const segment = Math.floor(blend);
            skinIndex[i * 4] = index + segment;
            skinWeight[i * 4] = 1 - (blend - segment);
            if (tailChain && segment < tailChain.length - 1) {
                skinIndex[i * 4 + 1] = index + segment + 1;
                skinWeight[i * 4 + 1] = blend - segment;
            }
        }
        geometry.setAttribute('color', new Float32BufferAttribute(colorValues, 3));
        geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4));
        geometry.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight, 4));
        marker.set(0, 0, 0);
        for (let ancestor: Object3D | null = joint; ancestor instanceof Bone; ancestor = ancestor.parent)
            marker.add(ancestor.position);
        geometry.translate(marker.x, marker.y, marker.z);
        (shiny ? details : pelt).push(geometry);
    }
    function oval(joint: Bone, center: Point, radii: Point, color: Color | ColorAt, tilt = 0, turn = 0, shiny = false) {
        const geometry = sphere.clone().scale(...radii).rotateZ(tilt).rotateY(turn).translate(...center);
        finishPart(geometry, joint, color, shiny);
    }
    finishPart(loft(form.torso), rig, pigment('body'), false);

    const [headX, headY, headZ] = form.head;
    const head = bone(rig, headX, headY, headZ);
    oval(head, [0, 0, .016], form.headSize, pigment('head'));
    if (cat) {
        oval(head, [0, -.037, .076], [.047, .035, .049], pale);
        for (const side of [-1, 1]) oval(head, [side * .023, -.017, .093], [.031, .025, .045], pale);
        oval(head, [0, .001, .134], [.014, .009, .009], nose, 0, 0, true);
    } else {
        oval(head, [0, -.054, .132], [.076, .041, .092], pale);
        oval(head, [0, -.028, .150], [.075, .056, .084], pigment('head'));
        oval(head, [0, -.024, .225], [.045, .027, .023], nose, 0, 0, true);
    }
    const ears: Bone[] = [];
    for (const side of [-1, 1]) {
        const e = bone(head, side * (cat ? .057 : .098), cat ? .060 : .070, cat ? -.003 : -.033);
        ears.push(e);
        if (cat) {
            const ear = loft([
                [-.013, -.006, .029, .018], [.017, .002, .036, .022], [.043, .007, .028, .017],
                [.067, .010, .016, .013], [.091, .014, .005, .005], [.098, .017, .002, .002],
            ], 18).rotateX(-Math.PI / 2).rotateZ(-side * .19);
            finishPart(ear, e, base, false);
            const inset = loft([
                [.013, -.020, .025, .003], [.034, -.012, .024, .008], [.057, -.001, .014, .010], [.083, .010, .002, .005],
            ], 14).rotateX(-Math.PI / 2).rotateZ(-side * .19);
            finishPart(inset, e, innerEar, false);
        } else {
            const ear = loft([
                [-.014, -.008, .014, .018], [.014, -.006, .038, .024], [.062, -.031, .043, .024],
                [.104, -.035, .037, .020], [.145, -.015, .025, .012], [.161, -.006, .005, .005],
            ], 18).rotateX(Math.PI / 2).rotateZ(side * .19);
            finishPart(ear, e, dark, false);
        }
        const face = cat ? .086 : .137;
        const eyeX = side * (cat ? .054 : .071);
        const eyeY = cat ? .031 : .027;
        const yaw = side * .40;
        oval(head, [eyeX, eyeY, face], [cat ? .019 : .020, cat ? .013 : .015, .006], pupil, side * .15, yaw, true);
        oval(head, [eyeX + side * .002, eyeY, face + .004], [cat ? .014 : .014, cat ? .010 : .012, .005], iris, side * .15, yaw, true);
        oval(head, [eyeX + side * .004, eyeY, face + .008], [cat ? .0036 : .008, .008, .0029], pupil, 0, yaw, true);
        oval(head, [eyeX + side * .003, eyeY + .004, face + .011], [.0020, .0028, .0018], light, 0, yaw, true);
        if (cat) {
            for (let w = 0; w < 3; w++) {
                const tipY = -.018 - w * .014;
                oval(head, [side * .071, tipY, .115 -.003 * w], [.046, .00075, .0008], pale, side * (.12 - w * .14), side * .12, true);
            }
        }
    }

    const tailBones: Bone[] = [];
    const [tailZ, tailY, tailLength] = form.tail;
    const pieces = 5;
    for (let i = 0; i < pieces; i++) {
        const joint = i === 0 ? bone(rig, 0, tailY, tailZ) : bone(tailBones[i - 1], 0, 0, -tailLength / pieces);
        tailBones.push(joint);
    }
    const tail = loft(Array.from({ length: 12 }, (_, i): Profile => {
        const t = i / 11;
        const width = form.tailWidth * (i === 0 ? .1 : MathUtils.lerp(.36, 1, t));
        return [MathUtils.lerp(-tailLength, .013, t), 0, width, width];
    }), 14);
    finishPart(tail, tailBones[0], (_x, y, z) => shade.copy(base).lerp(dark, cat
        ? MathUtils.smoothstep(Math.cos(z * 98 + 4 * y), -.2, .73) * .64
        : MathUtils.smoothstep(-z, tailLength * .42, tailLength) * .6), false, tailBones);

    const legs: { upper: Bone; lower: Bone; paw: Bone; isFront: boolean; phase: number }[] = [];
    for (const isFront of [true, false]) for (const side of [-1, 1]) {
        const x = side * form.width;
        const z = isFront ? form.fore : form.hind;
        const upper = bone(rig, x, form.hips, z);
        const lower = bone(upper, 0, -form.thigh, 0);
        const paw = bone(lower, 0, -form.shin, 0);
        const thighWidth = cat ? (isFront ? .044 : .061) : (isFront ? .055 : .079);
        oval(upper, [0, -form.thigh * .29, 0], [thighWidth, form.thigh * .79, thighWidth * 1.1], pigment('leg'));
        const shinWidth = cat ? .028 : .037;
        oval(lower, [0, -form.shin * .38, .003], [shinWidth, form.shin * .72, shinWidth], base);
        oval(paw, [0, 0, .014], [shinWidth * 1.18, form.pawHeight * .51, shinWidth * 1.42], pale);
        const phase = (side < 0 ? .5 : 0) + (isFront ? 0 : cat ? .15 : .23);
        legs.push({ upper, lower, paw, isFront, phase });
    }
    sphere.dispose();
    body.add(rig);
    body.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones);
    for (const [parts, material] of [[pelt, fur], [details, gloss]] as const) {
        const geometry = mergeGeometries(parts)!;
        for (const part of parts) part.dispose();
        const model = new SkinnedMesh(geometry, material);
        body.add(model);
        model.bind(skeleton);
        model.computeBoundingSphere();
        model.boundingSphere!.radius += .20;
    }

    const back = new Object3D();
    back.position.set(0, cat ? .329 : .579, cat ? .132 : .166);
    rig.add(back);
    const target = new Mesh(new SphereGeometry(1, 12, 8), invisible);
    target.name = cat ? 'Acariciar gato' : 'Acariciar perro';
    target.userData.action = config.id;
    target.userData.label = cat ? 'Acariciar al gato' : 'Acariciar al perro';
    target.userData.reach = 2.3;
    target.userData.touchAnchor = back;
    target.position.set(0, (cat ? .251 : .414) * config.size, .016);
    target.scale.set(cat ? .142 : .203, cat ? .183 : .256, cat ? .325 : .51).multiplyScalar(config.size);
    group.add(target);

    const shadow = new Mesh(new PlaneGeometry(cat ? .61 : .89, cat ? 1.04 : 1.38), shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = .028;
    group.add(shadow);
    group.position.copy(spawn);
    const brain = new GardenBehavior(group.position, config.heading + Math.random() * Math.PI, cat, config.speed, Math.random, surface, config.shy);
    let clock = 0, walkCycle = 0, travelling = 0, reaction = 0;
    let nextBark = 0;
    let imported: { mixer: AnimationMixer; model: Object3D; animate: (dt: number, reduced: boolean) => void; bark: () => void } | undefined;
    function vocalize(voice: AnimalVoice) {
        const { x, y, z } = group.position;
        if (voice === 'bark') {
            if (clock < nextBark) return;
            nextBark = clock + 6 + Math.random() * 9;
            imported?.bark();
        }
        sound(voice, x + Math.sin(brain.heading) * 0.19, y + 0.28, z + Math.cos(brain.heading) * 0.19);
    }
    function update(seconds: number, reduced: boolean, visitor: VisitorSignal, companions: readonly Vector3[]) {
        clock += seconds;
        const previous = brain.mood;
        const distance = brain.update(seconds, reduced, visitor, companions);
        if (!cat && previous !== brain.mood && (brain.mood === 'greet' || brain.mood === 'retreat')) vocalize('bark');
        const pace = distance / Math.max(seconds, 0.001);
        travelling = MathUtils.damp(travelling, MathUtils.clamp(pace / config.speed, 0, 1), 10, seconds);
        reaction = MathUtils.damp(reaction, brain.mood === 'pet' ? 1 : 0, 7, seconds);
        group.rotation.y = brain.heading;
        group.userData.behavior = brain.mood;
        if (imported) {
            imported.animate(seconds, reduced);
            return;
        }
        walkCycle = (walkCycle + distance / (cat ? .35 : .51)) % 1;

        const lift = reduced ? 0 : Math.sin(walkCycle * tau * 2) * travelling * (cat ? .009 : .013);
        const petCrouch = reaction * (cat ? .012 : .017);
        rig.position.y = lift - petCrouch;
        head.rotation.x = reduced ? -.16 * reaction : (.08 * Math.cos(walkCycle * tau) * travelling - .20 * reaction)
            + (1 - travelling) * .055 * Math.sin(clock * (cat ? 1.17 : 1.63));
        head.rotation.y = reduced ? 0 : (1 - travelling) * .12 * Math.sin(clock * .72);
        for (const [index, ear] of ears.entries()) {
            ear.rotation.z = reduced ? 0 : .025 * Math.sin(clock * 3.6 + index * 2.1) + reaction * (index ? -.05 : .05);
        }
        for (const [index, tail] of tailBones.entries()) {
            tail.rotation.x = index === 0 ? (cat ? 1.03 : .46) : cat ? .16 - .12 * index : .20 - .105 * index;
            tail.rotation.y = reduced ? 0 : Math.sin(clock * (cat ? 2.22 : 4.3 + reaction * 3.7) - index * .52)
                * (index === 0 ? (cat ? .10 : .31) : .086) * (1 + reaction * .48);
        }
        for (const leg of legs) {
            const phase = (walkCycle + leg.phase) % 1;
            const carry = MathUtils.smoothstep(phase, .64, 1);
            const forward = phase < .64 ? .5 - phase / .64 : carry - .5;
            const height = Math.sin(carry * Math.PI) * travelling * (cat ? .039 : .058);
            const front = forward * (cat ? .24 : .33) * travelling;
            const down = form.hips - form.pawHeight * .60 + lift - petCrouch - height;
            const distance = Math.min(Math.hypot(front, down), form.thigh + form.shin - .0001);
            const bend = leg.isFront ? -1 : 1;
            const shoulder = Math.acos(MathUtils.clamp((distance ** 2 + form.thigh ** 2 - form.shin ** 2) / (2 * distance * form.thigh), -1, 1));
            const knee = Math.acos(MathUtils.clamp((distance ** 2 - form.thigh ** 2 - form.shin ** 2) / (2 * form.thigh * form.shin), -1, 1));
            leg.upper.rotation.x = -Math.atan2(front, down) - bend * shoulder;
            leg.lower.rotation.x = bend * knee;
            leg.paw.rotation.x = -(leg.upper.rotation.x + leg.lower.rotation.x);
        }
    }
    function mount(asset: GLTF) {
        const model = clone(asset.scene);
        model.scale.setScalar(config.size);
        model.traverse((part) => {
            if (part instanceof SkinnedMesh) {
                part.computeBoundingSphere();
                if (part.boundingSphere) part.boundingSphere.radius *= 1.5;
            }
        });
        const shoulder = new Object3D();
        shoulder.position.set(0, cat ? .068 : .060, 0.028);
        model.getObjectByName('Chest')?.add(shoulder);
        if (shoulder.parent) target.userData.touchAnchor = shoulder;
        target.position.set(0, (cat ? .18 : .16) * config.size, .015);
        target.scale.set(cat ? .125 : .145, .17, cat ? .28 : .41).multiplyScalar(config.size);
        body.visible = false;
        group.add(model);
        const mixer = new AnimationMixer(model);
        const idle = mixer.clipAction(asset.animations.find((clip) => clip.name === 'Idle')!).play();
        const walk = mixer.clipAction(asset.animations.find((clip) => clip.name === 'Walk')!).play();
        const trot = mixer.clipAction(asset.animations.find((clip) => clip.name === 'Trot')!).play();
        const sit = mixer.clipAction(asset.animations.find((clip) => clip.name === 'Sit')!);
        sit.setLoop(LoopOnce, 1);
        sit.clampWhenFinished = true;
        const animalHead = model.getObjectByName('Head');
        const barkSource = asset.animations.find((clip) => clip.name === 'Bark');
        const vocal = barkSource && new AnimationClip('Bark jaw', barkSource.duration,
            barkSource.tracks.filter((track) => track.name.startsWith('Jaw.')).map((track) => track.clone()));
        const bark = vocal && mixer.clipAction(AnimationUtils.makeClipAdditive(vocal))
            .setLoop(LoopOnce, 1).setEffectiveTimeScale(vocal.duration / 0.4);
        const stride = cat ? .49 : .57;
        let sitWeight = 0, sitting = false, trotWeight = 0, sniffWeight = 0;
        const animate = (dt: number, reduced: boolean) => {
            const rest = brain.mood === 'rest' && !reduced;
            if (rest && !sitting) sit.reset().play();
            sitting = rest;
            sitWeight = MathUtils.damp(sitWeight, rest ? 1 : 0, 5, dt);
            trotWeight = MathUtils.damp(trotWeight, brain.mood === 'retreat' ? 1 : 0, 7, dt);
            sniffWeight = MathUtils.damp(sniffWeight, brain.mood === 'sniff' && !reduced ? 1 : 0, 6, dt);
            idle.setEffectiveWeight((1 - travelling) * (1 - sitWeight));
            walk.setEffectiveWeight(travelling * (1 - trotWeight) * (1 - sitWeight));
            trot.setEffectiveWeight(travelling * trotWeight * (1 - sitWeight));
            sit.setEffectiveWeight(sitWeight);
            walk.timeScale = Math.max(0.25, brain.speed * walk.getClip().duration / stride);
            trot.timeScale = Math.max(0.30, brain.speed * trot.getClip().duration / (stride * 1.35));
            mixer.update(reduced ? 0 : dt);
            if (animalHead) animalHead.rotation.x += sniffWeight * 0.22 - reaction * 0.13;
        };
        animate(0, false);
        imported = { mixer, model, animate, bark: () => { bark?.reset().play(); } };
    }
    return { group, modelRoot: body, target, update, pet() {
        const release = brain.pet();
        if (!release) return null;
        return { release, contact: () => vocalize(cat ? 'purr' : 'bark') };
    }, mount, stop() {
        if (!imported) return;
        imported.mixer.stopAllAction();
        imported.model.traverse((part) => { if (part instanceof SkinnedMesh) part.skeleton.dispose(); });
    } };
}

export function createGardenAnimals(surface: GardenSurface, sound: AnimalSound) {
    const group = new Group();
    group.name = 'Gatos y perros del jardín';
    // The rest of the garden is authored in plan units. These rigs are in metres.
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    const furMap = coatTexture();
    const fur = new MeshStandardMaterial({ map: furMap, bumpMap: furMap, bumpScale: .012, roughness: .83, vertexColors: true });
    const gloss = new MeshStandardMaterial({ roughness: .39, vertexColors: true });
    const invisible = new MeshBasicMaterial({ visible: false });
    const shade = canvasMap(64, 64, (ctx) => {
        const gradient = ctx.createRadialGradient(32, 32, .6, 32, 32, 29);
        gradient.addColorStop(0, 'rgba(49,36,23,.5)');
        gradient.addColorStop(.55, 'rgba(49,36,23,.24)');
        gradient.addColorStop(1, 'rgba(49,36,23,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 64, 64);
    });
    const shadow = new MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, toneMapped: false });
    const positions: Vector3[] = [];
    const companions = actors.map((config) => {
        const animal = createAnimal(config, fur, gloss, invisible, shadow, surface, spawnNear(config, surface, positions), sound);
        positions.push(animal.group.position);
        return animal;
    });
    const byAction = new Map<string, (typeof companions)[number]>();
    for (const animal of companions) {
        group.add(animal.group);
        byAction.set(animal.target.userData.action, animal);
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const keys = ['tuxedo', 'dachshund', 'ragdoll', 'dachshund'] as const;
    const requested = new Set<keyof typeof animalModels>();
    let disposed = false;
    const visitor: VisitorSignal = { x: Infinity, z: Infinity, y: Infinity, speed: 0 };
    function update(dt: number, x = Infinity, z = Infinity, y = Infinity) {
        const elapsed = Math.min(.12, Math.max(0, dt));
        const delta = Math.hypot(x - visitor.x, z - visitor.z);
        visitor.speed = dt > 0 && delta < 1.3 ? MathUtils.damp(visitor.speed, delta / dt, 9, elapsed) : 0;
        visitor.x = x;
        visitor.y = y;
        visitor.z = z;
        for (const animal of companions) animal.update(elapsed, reduced.matches, visitor, positions);
        for (const [index, animal] of companions.entries()) {
            const key = keys[index];
            if (requested.has(key) || Math.hypot(animal.group.position.x - x, animal.group.position.z - z) > 29) continue;
            requested.add(key);
            void loadCharacter(animalModels[key]).then((asset) => {
                if (disposed) { disposeCharacter(asset.scene); return; }
                companions.forEach((companion, i) => { if (keys[i] === key) companion.mount(asset); });
            }).catch(() => { /* Keep the garden's lightweight rig if the model is unavailable. */ });
        }
    }
    update(0);
    return {
        group,
        targets: companions.map(({ target }) => target),
        update,
        pet: (action: string) => byAction.get(action)?.pet() ?? null,
        dispose() {
            disposed = true;
            companions.forEach((animal) => animal.stop());
            // Geometry, material and texture disposal is owned by the museum's root.
            for (const animal of companions) animal.modelRoot.traverse((object) => {
                if (object instanceof SkinnedMesh && object.skeleton.boneTexture) object.skeleton.dispose();
            });
        },
    };
}
