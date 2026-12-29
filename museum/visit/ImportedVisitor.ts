import { AnimationMixer, Group, MathUtils, Quaternion, SkinnedMesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { disposeCharacter } from '../world/characterAssets';
import { runningBlend, walkSpeed } from './gait';

type Joint = { upper: Object3D; lower: Object3D; end: Object3D };
const down = new Vector3(0, -1, 0);

export class ImportedVisitor {
    readonly model: Group;
    private readonly mixer: AnimationMixer;
    private readonly idle;
    private readonly walk;
    private readonly run;
    private readonly hips: Object3D;
    private readonly arms: Joint[];
    private readonly legs: Joint[];
    private readonly accessories: SkinnedMesh[] = [];
    private readonly headParts: SkinnedMesh[] = [];
    private readonly cropped = new Map<BufferGeometry, number>();
    private readonly visorMount = new Group();
    private readonly offset = new Vector3();
    private readonly shoulder = new Vector3();
    private readonly elbow = new Vector3();
    private readonly wrist = new Vector3();
    private readonly target = new Vector3();
    private readonly aim = new Vector3();
    private readonly bend = new Vector3();
    private readonly axis = new Vector3();
    private readonly world = new Quaternion();
    private readonly local = new Quaternion();
    private readonly rotation = new Quaternion();

    constructor(asset: GLTF) {
        this.model = asset.scene;
        this.model.name = 'Personaje GLB · ' + asset.scene.name;
        const bone = (name: string) => {
            const found = this.model.getObjectByName(name);
            if (!found) throw new Error('Missing visitor bone ' + name);
            return found;
        };
        this.hips = bone('Hips');
        this.arms = ['L', 'R'].map((side) => ({
            upper: bone('UpperArm_' + side), lower: bone('LowerArm_' + side), end: bone('Hand_' + side),
        }));
        this.legs = ['L', 'R'].map((side) => ({
            upper: bone('UpperLeg_' + side), lower: bone('LowerLeg_' + side), end: bone('Foot_' + side),
        }));
        const scale = 1.386 / this.arms[1].upper.getWorldPosition(this.shoulder).y;
        const neck = bone('Neck').getWorldPosition(this.shoulder).y;
        const head = bone('Head');
        head.add(this.visorMount);
        this.visorMount.position.set(0, -0.031, 0.109);
        this.model.traverse((part) => {
            if (!(part instanceof SkinnedMesh)) return;
            part.frustumCulled = false;
            const name = (Array.isArray(part.material) ? part.material[0] : part.material).name;
            if (/^(Face_|Hair_|Hat_|Glasses_)/.test(name)) {
                this.headParts.push(part);
                if (name.startsWith('Face_')) {
                    const bounds = part.geometry.boundingBox;
                    if (bounds) {
                        const eyes = MathUtils.lerp(bounds.min.y, bounds.max.y, 0.54);
                        head.worldToLocal(this.visorMount.position.set(0, eyes - 0.0335, bounds.max.z + 0.005));
                    }
                }
                part.visible = false;
                return;
            }
            if (/^(Bag_|Gold|Wood_Cane|Stick_Alu|Rubber_Black|Steel)/.test(name)) this.accessories.push(part);
            // The camera sits inside the head. Keep the collar, torso and limbs in its view.
            const g = part.geometry;
            const positions = g.getAttribute('position');
            const indices = g.index;
            const skin = g.getAttribute('skinIndex');
            const weights = g.getAttribute('skinWeight');
            const headIndex = part.skeleton.bones.findIndex((joint) => joint === head);
            if (!indices || !skin || !weights || this.cropped.has(g)) return;
            // Put the triangles normally hidden by the first-person camera
            // last. Changing cameras only changes a draw range, never the GPU buffer.
            const ordered = new (indices.array instanceof Uint32Array ? Uint32Array : Uint16Array)(indices.count);
            let visible = 0, hidden = indices.count;
            const belowHead = (v: number) => positions.getY(v) < neck + 0.044 &&
                !(skin.getX(v) === headIndex && weights.getX(v) > 0.72);
            for (let i = 0; i < indices.count; i += 3) {
                const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2);
                const keep = belowHead(a) && belowHead(b) && belowHead(c);
                const start = keep ? visible : hidden - 3;
                ordered[start] = a;
                ordered[start + 1] = b;
                ordered[start + 2] = c;
                if (keep) visible += 3;
                else hidden -= 3;
            }
            if (visible !== indices.count) {
                indices.array.set(ordered);
                g.setDrawRange(0, visible);
                this.cropped.set(g, visible);
            }
        });
        this.model.scale.setScalar(scale);
        this.model.rotation.y = Math.PI;
        this.model.position.z = 0.145;
        this.mixer = new AnimationMixer(this.model);
        const clip = (name: string) => {
            const found = asset.animations.find((animation) => animation.name === name);
            if (!found) throw new Error('Missing visitor animation ' + name);
            return this.mixer.clipAction(found).play();
        };
        this.idle = clip('Idle');
        this.walk = clip('Walk');
        this.run = clip('Run');
    }

    setPilot(visor: Group | null) {
        const full = visor !== null;
        this.model.traverse(part => {
            if (part instanceof SkinnedMesh) part.castShadow = full;
        });
        for (const part of this.headParts) part.visible = full;
        for (const [geometry, count] of this.cropped) geometry.setDrawRange(0, full ? Infinity : count);
        this.visorMount.clear();
        if (visor) this.visorMount.add(visor);
    }

    update(dt: number, phase: number, speed: number, drop: number, arms: Joint[], legs: Joint[], reach: number, read: boolean) {
        const moving = MathUtils.smoothstep(speed, 0.06, walkSpeed);
        const running = runningBlend(speed);
        this.idle.setEffectiveWeight(1 - moving);
        this.walk.setEffectiveWeight(moving * (1 - running));
        this.run.setEffectiveWeight(moving * running);
        this.walk.time = phase / 2 * this.walk.getClip().duration;
        this.run.time = phase / 2 * this.run.getClip().duration;
        this.walk.paused = this.run.paused = true;
        this.mixer.update(dt);
        this.hips.position.y -= drop / this.model.scale.y;
        this.model.position.z = 0.145 - reach * 0.055;
        this.model.updateWorldMatrix(true, true);
        const stance = Math.max((1 - moving) * 0.92, MathUtils.smoothstep(drop, 0.02, 0.20));
        if (stance > 0.01) {
            legs.forEach((joint, i) => this.match(this.legs[i], joint, stance));
        }
        for (const part of this.accessories) part.visible = reach < 0.12;
        if (reach > 0.001) {
            this.match(this.arms[1], arms[1], Math.min(reach * 2.5, 1), true);
            if (read) this.match(this.arms[0], arms[0], Math.min(reach * 2.5, 1), true);
        }
    }

    handPosition(target: Vector3) {
        return this.arms[1].end.getWorldPosition(target);
    }

    // Match the interaction rig's measured wrist and elbow while keeping this model's bone lengths.
    private match(chain: Joint, reference: Joint, weight: number, hand = false) {
        chain.upper.getWorldPosition(this.shoulder);
        chain.lower.getWorldPosition(this.elbow);
        chain.end.getWorldPosition(this.wrist);
        reference.end.getWorldPosition(this.target);
        reference.lower.getWorldPosition(this.bend);
        const upperLength = this.shoulder.distanceTo(this.elbow);
        const lowerLength = this.elbow.distanceTo(this.wrist);
        this.aim.subVectors(this.target, this.shoulder);
        const distance = MathUtils.clamp(this.aim.length(), Math.abs(upperLength - lowerLength) + 0.001, upperLength + lowerLength - 0.001);
        this.aim.normalize();
        this.bend.sub(this.shoulder).addScaledVector(this.aim, -this.bend.dot(this.aim)).normalize();
        const along = (upperLength ** 2 - lowerLength ** 2 + distance ** 2) / (2 * distance);
        this.elbow.copy(this.shoulder).addScaledVector(this.aim, along)
            .addScaledVector(this.bend, Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)));
        this.target.copy(this.shoulder).addScaledVector(this.aim, distance);
        this.align(chain.upper, chain.lower.position, this.elbow, weight);
        this.align(chain.lower, chain.end.position, this.target, weight);
        if (hand) {
            chain.end.getWorldPosition(this.target);
            reference.end.getWorldQuaternion(this.rotation);
            this.target.add(this.offset.copy(down).applyQuaternion(this.rotation));
            this.align(chain.end, chain.end.position, this.target, weight);
        }
    }

    private align(bone: Object3D, localAxis: Vector3, target: Vector3, weight: number) {
        bone.getWorldQuaternion(this.world);
        bone.getWorldPosition(this.wrist);
        this.axis.copy(localAxis).normalize().applyQuaternion(this.world);
        this.wrist.subVectors(target, this.wrist).normalize();
        this.world.premultiply(this.rotation.setFromUnitVectors(this.axis, this.wrist));
        bone.parent!.getWorldQuaternion(this.local).invert();
        bone.quaternion.slerp(this.local.multiply(this.world), weight);
        bone.updateWorldMatrix(false, true);
    }

    dispose() {
        this.visorMount.clear();
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(this.model);
        disposeCharacter(this.model);
    }
}
