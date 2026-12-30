import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { archiveRoom, lanePoint, liftFrontZ, liftX, poses, type LiftFloor } from '../world/groundPlan';
import type { LiftModel } from '../world/lift';
import { metresPerPlanUnit, worldPoint } from '../world/scale';

const stages = [
    ['calling', 1.05], ['opening', 1.05], ['boarding', 2.75], ['closing', 1.05],
    ['travelling', 3.6], ['arriving', 1.05], ['leaving', 2.55], ['sealing', 1.05],
] as const;
type Stage = (typeof stages)[number][0];
export type LiftStatus = { stage: Stage; from: LiftFloor; to: LiftFloor };
export function liftMessage({stage, to}: LiftStatus) {
    const up = to === 'archive';
    switch (stage) {
        case 'calling': return 'Ascensor solicitado';
        case 'opening': return 'Abriendo puertas';
        case 'boarding': return 'Entrando en la cabina';
        case 'closing': return 'Cerrando puertas';
        case 'travelling': return up ? 'Subiendo al archivo fotográfico' : 'Bajando al pasillo de Mujeres';
        case 'arriving': return up ? 'Llegada a planta alta' : 'Llegada a planta baja';
        case 'leaving': return 'Saliendo de la cabina';
        case 'sealing': return 'Cerrando puertas del rellano';
    }
}
const level = (floor: LiftFloor) => floor === 'archive' ? archiveRoom.floor : 0;
const entranceZ = liftFrontZ * metresPerPlanUnit, centerX = liftX * metresPerPlanUnit;
const waitZ = entranceZ - 2.22, insideZ = entranceZ + 1.8;
const look = (yaw: number, pitch: number) => new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'));
const facingCab = look(-Math.PI, 0.015), facingHall = look(0, 0.085);
function exitView([x, y, z]: number[], [tx, ty, tz]: number[]) {
    return { x, z, facing: look(Math.atan2(x - tx, z - tz), Math.atan2(ty - y, Math.hypot(x - tx, z - tz))) };
}
const exits = {
    gallery: exitView([centerX - 0.83, 1.65, entranceZ - 2.04], worldPoint(lanePoint(Math.PI + 0.34, 1.65))),
    archive: exitView(worldPoint(poses.archive.position), worldPoint(poses.archive.target)),
};

// One clock owns the car, both landing doors and the passenger. It only advances
// on visible visit frames and can be interrupted by any floor-plan destination.
export class LiftRide {
    private parked: LiftFloor = 'gallery';
    private from: LiftFloor = 'gallery';
    private to: LiftFloor = 'archive';
    private stageIndex = -1;
    private time = 0;
    private elevation = 0;
    private reduced = false;
    private startPosition = new Vector3();
    private startLook = new Quaternion();

    constructor(private model: Pick<LiftModel, 'set'>, private camera: PerspectiveCamera, private change: (status: LiftStatus | null) => void) {}

    get active() { return this.stageIndex >= 0; }
    get controlsPassenger() { return this.active && stages[this.stageIndex][0] !== 'sealing'; }

    call(from: LiftFloor, reduced: boolean) {
        if (this.active) return;
        this.from = from;
        this.to = from === 'archive' ? 'gallery' : 'archive';
        this.reduced = reduced;
        this.startPosition.copy(this.camera.position);
        this.startLook.copy(this.camera.quaternion);
        this.time = 0;
        this.enter(0);
        this.sample(0);
    }

    cancel() {
        if (!this.active) return;
        this.parked = this.elevation < archiveRoom.floor / 2 ? 'gallery' : 'archive';
        this.model.set(level(this.parked), this.parked, 0, null, 0);
        this.stageIndex = -1;
        this.change(null);
    }

    update(elapsed: number) {
        if (!this.active) return;
        this.time += elapsed;
        while (this.active) {
            const [stage, seconds] = stages[this.stageIndex];
            const duration = (stage === 'calling' && this.parked !== this.from ? 3.0 : seconds) * (this.reduced ? 0.42 : 1);
            if (this.time < duration) {
                this.sample(this.time / duration);
                return;
            }
            this.sample(1);
            this.time -= duration;
            if (this.stageIndex + 1 < stages.length) this.enter(this.stageIndex + 1);
            else this.cancel();
        }
    }

    private enter(index: number) {
        this.stageIndex = index;
        this.change({ stage: stages[index][0], from: this.from, to: this.to });
    }

    private sample(t: number) {
        const stage = stages[this.stageIndex][0], camera = this.camera;
        const p = MathUtils.smootherstep(t, 0, 1), origin = level(this.from), dest = level(this.to);
        const destinationLanding = stage === 'arriving' || stage === 'leaving' || stage === 'sealing';
        const landing = destinationLanding ? this.to : this.from;
        let open = 0, direction = 0;
        this.elevation = level(landing);
        switch (stage) {
            case 'calling': {
                const ease = this.reduced ? 1 : MathUtils.smootherstep(t, 0, this.parked === this.from ? 1 : 0.5);
                camera.position.set(
                    MathUtils.lerp(this.startPosition.x, centerX, ease),
                    MathUtils.lerp(this.startPosition.y, origin + 1.65, ease),
                    MathUtils.lerp(this.startPosition.z, waitZ, ease),
                );
                camera.quaternion.slerpQuaternions(this.startLook, facingCab, ease);
                this.elevation = MathUtils.lerp(level(this.parked), origin, p);
                direction = Math.sign(origin - level(this.parked));
                break;
            }
            case 'opening':
                open = p;
                break;
            case 'boarding': {
                open = 1;
                const walk = this.reduced ? Number(t >= 0.5) : MathUtils.smootherstep(t, 0, 0.68);
                const turn = this.reduced ? walk : MathUtils.smootherstep(t, 0.39, 1);
                camera.position.set(centerX, origin + 1.65, MathUtils.lerp(waitZ, insideZ, walk));
                camera.quaternion.slerpQuaternions(facingCab, facingHall, turn);
                break;
            }
            case 'closing':
                open = 1 - p;
                break;
            case 'travelling':
                direction = Math.sign(dest - origin);
                this.elevation = MathUtils.lerp(origin, dest, p);
                camera.position.y = this.elevation + 1.65;
                break;
            case 'arriving':
                open = p;
                break;
            case 'leaving': {
                open = 1;
                const walk = this.reduced ? Number(t >= 0.5) : MathUtils.smootherstep(t, 0, 0.72);
                const aside = this.reduced ? walk : MathUtils.smootherstep(t, 0.4, 0.88);
                const turn = this.reduced ? walk : MathUtils.smootherstep(t, 0.42, 1);
                const exit = exits[this.to];
                camera.position.set(MathUtils.lerp(centerX, exit.x, aside), dest + 1.65, MathUtils.lerp(insideZ, exit.z, walk));
                camera.quaternion.slerpQuaternions(facingHall, exit.facing, turn);
                break;
            }
            case 'sealing':
                open = 1 - p;
                break;
        }
        this.model.set(this.elevation, landing, open, stage === 'calling' ? this.from : null, direction);
    }
}
