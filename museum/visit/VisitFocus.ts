import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Pose } from '../world/groundPlan';
import { worldPoint } from '../world/scale';

type View = { eye: Vector3; look: Quaternion };
function snapshot(camera: PerspectiveCamera): View {
    return { eye: camera.position.clone(), look: camera.quaternion.clone() };
}

// Save the actual visitor position, including their look direction, before inspecting
// the easel or sitting. Map travel can discard even an unfinished return transition.
export class VisitFocus {
    current: 'easel' | 'seat' | null = null;
    private bookmark: View | null = null;
    private transition: { from: View; to: View; elapsed: number } | null = null;
    constructor(private camera: PerspectiveCamera) {}
    get moving() { return this.transition !== null; }
    enter(kind: 'seat' | 'easel', pose: Pose, reduced: boolean) {
        if (this.current || this.moving) return false;
        this.bookmark = snapshot(this.camera);
        this.current = kind;
        const preview = new PerspectiveCamera();
        preview.position.fromArray(worldPoint(pose.position));
        preview.lookAt(new Vector3().fromArray(worldPoint(pose.target)));
        this.move(snapshot(preview), reduced);
        return true;
    }
    leave(reduced: boolean) {
        if (this.bookmark) this.move(this.bookmark, reduced);
        this.bookmark = null;
        this.current = null;
    }
    clear() {
        this.current = null;
        this.bookmark = this.transition = null;
    }
    private move(to: View, reduced: boolean) {
        this.transition = { from: snapshot(this.camera), to, elapsed: 0 };
        if (reduced) this.update(1);
    }
    update(dt: number) {
        const transition = this.transition;
        if (!transition) return;
        transition.elapsed += dt;
        const t = MathUtils.smootherstep(transition.elapsed / 0.62, 0, 1);
        this.camera.position.lerpVectors(transition.from.eye, transition.to.eye, t);
        this.camera.quaternion.slerpQuaternions(transition.from.look, transition.to.look, t);
        if (t === 1) this.transition = null;
    }
}
