import { MathUtils, PerspectiveCamera, Quaternion, Vector3, type Group } from 'three';
import type { floorAt } from '../world/groundPlan';
import type { VisitorAction, VisitorBody } from './VisitorBody';

type Action = {
    gesture: VisitorAction;
    target: Vector3;
    contact?: () => void;
    finish?: () => void;
    release?: () => void;
    prop?: 'water' | 'tea' | 'book' | Group;
    objectBusy?: () => boolean;
};
export class ReachAction {
    private active: Action | null = null;
    private readonly from = new Vector3();
    private readonly approach = new Vector3();
    private readonly steadyEye = new Vector3();
    private readonly fromLook = new Quaternion();
    private readonly aim = new PerspectiveCamera();
    private elapsed = 0;
    private started = false;
    private rising = false;

    constructor(private camera: PerspectiveCamera, private body: VisitorBody, private surface: typeof floorAt) {}

    get busy() { return this.active !== null; }

    begin(action: Action) {
        if (this.active || this.body.busy) return false;
        this.active = action;
        this.elapsed = 0;
        this.started = this.rising = false;
        this.from.copy(this.camera.position);
        this.fromLook.copy(this.camera.quaternion);
        this.approach.copy(this.from);
        const dx = action.target.x - this.from.x, dz = action.target.z - this.from.z;
        const distance = Math.hypot(dx, dz);
        const reach = action.gesture === 'page' ? 0.72 : 0.61;
        const travel = Math.min(1.7, Math.max(0, distance - reach));
        const subdivisions = Math.ceil(travel / 0.065);
        // Follow the same walkable surface as the player throughout the short approach.
        for (let i = 1; i <= subdivisions; i++) {
            const portion = (travel * i) / (subdivisions * distance);
            const x = this.from.x + dx * portion, z = this.from.z + dz * portion;
            const floor = this.surface(x, z, this.from.y);
            if (floor === null || Math.abs(floor + 1.65 - this.from.y) > 0.30) break;
            this.approach.set(x, floor + 1.65, z);
        }
        this.steadyEye.copy(this.approach);
        if (action.gesture === 'pet') this.approach.y -= MathUtils.clamp(this.approach.y - action.target.y - 0.53, 0.12, 0.52);
        this.aim.position.copy(this.approach);
        this.aim.lookAt(action.target);
        return true;
    }

    update(dt: number) {
        const action = this.active;
        if (!action) return;
        this.elapsed += Math.min(dt, 0.12);
        if (!this.started) {
            const duration = MathUtils.lerp(0.20, 0.68, MathUtils.smoothstep(this.from.distanceTo(this.approach), 0, 1.65));
            const t = MathUtils.smootherstep(this.elapsed, 0, duration);
            this.camera.position.lerpVectors(this.from, this.approach, t);
            this.camera.quaternion.slerpQuaternions(this.fromLook, this.aim.quaternion, t);
            if (t < 1) return;
            this.started = true;
            this.elapsed = 0;
            if (!this.body.play(action.gesture, action.target, action.contact, action.prop)) action.contact?.();
            return;
        }
        if (action.gesture === 'visor') {
            const lift = MathUtils.smootherstep(this.elapsed, 0.38, 1.12);
            const rise = Math.atan2(this.approach.y - action.target.y,
                Math.hypot(this.approach.x - action.target.x, this.approach.z - action.target.z));
            this.camera.quaternion.copy(this.aim.quaternion);
            this.camera.rotateX(rise * lift);
        }
        if (this.body.busy || action.objectBusy?.()) return;
        if (action.gesture === 'pet') {
            if (!this.rising) {
                this.rising = true;
                this.elapsed = 0;
            }
            const t = MathUtils.smootherstep(this.elapsed, 0, 0.38);
            this.camera.position.lerpVectors(this.approach, this.steadyEye, t);
            this.aim.position.copy(this.camera.position);
            this.aim.lookAt(action.target);
            this.camera.quaternion.copy(this.aim.quaternion);
            if (t < 1) return;
        }
        this.active = null;
        action.release?.();
        action.finish?.();
    }

    dispose() {
        this.active?.release?.();
        this.active = null;
    }
}
