import { AnimationMixer, Bone, Group, MathUtils, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { disposeCharacter } from '../world/characterAssets';
import { runningBlend, walkSpeed } from './gait';
import type { VisitorAction } from './VisitorBody';

type Joint = { upper: Object3D; lower: Object3D; end: Object3D; finger?: Object3D };
const down = new Vector3(0, -1, 0);
const fingerAxis = new Vector3(0, 0, 1);
const straight = new Quaternion();

export class ImportedVisitor {
    readonly model: Group;
    private readonly mixer: AnimationMixer;
    private readonly idle;
    private readonly walk;
    private readonly run;
    private readonly hips: Object3D;
    private hipHeight: number;
    private readonly arms: Joint[];
    private readonly legs: Joint[];
    private readonly fingers;
    private readonly animatedPose;
    private readonly foot = new Quaternion();
    private readonly headParts: SkinnedMesh[] = [];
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
        // Head is also a mesh name in these GLBs. Resolve joints only from
        // bones, allowing for the unique suffix assigned by GLTFLoader.
        const joints = new Map<string, Bone>();
        this.model.traverse(node => {
            if (node instanceof Bone) joints.set(node.name.replace(/_\d+$/, ''), node);
        });
        const bone = (name: string) => {
            const found = joints.get(name);
            if (!found) throw new Error('Missing visitor bone ' + name);
            return found;
        };
        this.hips = bone('Hips');
        this.hipHeight = this.hips.position.y;
        this.arms = ['Left', 'Right'].map(side => ({
            upper: bone(side + 'Arm'), lower: bone(side + 'ForeArm'), end: bone(side + 'Hand'),
            finger: bone(side + 'HandMiddle1'),
        }));
        this.legs = ['Left', 'Right'].map(side => ({
            upper: bone(side + 'UpLeg'), lower: bone(side + 'Leg'), end: bone(side + 'Foot'),
        }));
        this.fingers = ['Left', 'Right'].map((side, i) =>
            ['Index', 'Middle', 'Ring', 'Pinky'].flatMap((digit, j) =>
                [.52, .89, .56].map((angle, k) => ({
                    joint: bone(side + 'Hand' + digit + (k + 1)),
                    index: j === 0,
                    curl: new Quaternion().setFromAxisAngle(fingerAxis, (i ? 1 : -1) * angle * (.9 + j * .07)),
                }))));
        this.animatedPose = [
            ...this.arms.flatMap(a => [a.upper, a.lower, a.end]),
            ...this.legs.flatMap(l => [l.upper, l.lower, l.end]),
            ...this.fingers.flat().map(f => f.joint),
        ].map(joint => ({ joint, rotation: joint.quaternion.clone() }));
        const scale = 1.386 / this.arms[1].upper.getWorldPosition(this.shoulder).y;
        const head = bone('Head');
        let eyeY = head.getWorldPosition(this.shoulder).y + 0.055;
        let faceZ = 0.12;
        // Head, hair, hat and eyes are separate pieces. Keep the original
        // indices and skin weights intact when switching to the drone camera.
        this.model.traverse(part => {
            if (!(part instanceof SkinnedMesh)) return;
            part.frustumCulled = false;
            part.receiveShadow = true;
            const name = part.name.replace(/_\d+$/, '');
            if (!/^(Head|Hair|HairTie|Hat|Hood|Eye_L|Eye_R|Mouth)$/.test(name)) return;
            this.headParts.push(part);
            const bounds = part.geometry.boundingBox;
            if (bounds && name === 'Eye_L') eyeY = (bounds.min.y + bounds.max.y) / 2;
            if (bounds && name === 'Head') faceZ = bounds.max.z;
            part.visible = false;
        });
        head.add(this.visorMount);
        head.worldToLocal(this.visorMount.position.set(0, eyeY - 0.0335 / scale, faceZ + 0.005));
        this.visorMount.scale.setScalar(1 / scale);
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
        this.visorMount.clear();
        if (visor) this.visorMount.add(visor);
    }

    update(dt: number, phase: number, speed: number, drop: number, arms: Joint[], legs: Joint[], reach: number, action?: VisitorAction) {
        const moving = MathUtils.smoothstep(speed, 0.06, walkSpeed);
        const running = runningBlend(speed);
        this.idle.setEffectiveWeight(1 - moving);
        this.walk.setEffectiveWeight(moving * (1 - running));
        this.run.setEffectiveWeight(moving * running);
        this.walk.time = phase / 2 * this.walk.getClip().duration;
        this.run.time = phase / 2 * this.run.getClip().duration;
        this.walk.paused = this.run.paused = true;
        // Constant animation tracks may skip a write. Restore the unmodified
        // pose so seat offsets and grips never accumulate across frames.
        this.hips.position.y = this.hipHeight;
        for (const { joint, rotation } of this.animatedPose) joint.quaternion.copy(rotation);
        this.mixer.update(dt);
        this.hipHeight = this.hips.position.y;
        for (const { joint, rotation } of this.animatedPose) rotation.copy(joint.quaternion);
        this.hips.position.y = this.hipHeight - drop / this.model.scale.y;
        this.model.position.z = 0.145 - reach * 0.055;
        this.model.updateWorldMatrix(true, true);
        const stance = Math.max((1 - moving) * 0.92, MathUtils.smoothstep(drop, 0.02, 0.20));
        if (stance > 0.01) {
            legs.forEach((joint, i) => this.match(this.legs[i], joint, stance));
        }
        if (action && reach > 0.001) {
            const twoHands = action === 'read' || action === 'visor' || action === 'pilot';
            for (let i = twoHands ? 0 : 1; i < 2; i++) {
                this.match(this.arms[i], arms[i], Math.min(reach * 2.5, 1), true);
                const grip = action === 'pet' ? .08 : action === 'read' || action === 'page' ? .43 : 1;
                for (const finger of this.fingers[i]) {
                    const target = action === 'press' && finger.index ? straight : finger.curl;
                    finger.joint.quaternion.slerp(target, grip * reach);
                }
            }
        }
    }

    handPosition(target: Vector3) {
        return this.arms[1].end.getWorldPosition(target);
    }

    // Match the interaction rig's measured wrist and elbow while keeping this model's bone lengths.
    private match(chain: Joint, reference: Joint, weight: number, hand = false) {
        if (!hand) chain.end.getWorldQuaternion(this.foot);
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
            this.align(chain.end, chain.finger?.position ?? chain.end.position, this.target, weight);
        } else {
            // Keep the shoe level as the knee folds to sit on a bench.
            chain.lower.getWorldQuaternion(this.local).invert();
            chain.end.quaternion.copy(this.local.multiply(this.foot));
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
