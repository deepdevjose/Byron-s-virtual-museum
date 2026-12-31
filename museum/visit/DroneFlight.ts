import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector2, Vector3 } from 'three';
import { home, plazaY, type DroneStation } from '../world/droneStation';
import { backArcadeZ, poolZ, sculptureX } from '../world/gardenPlan';
import { landscapeFar, metresPerPlanUnit as unit } from '../world/scale';

type Stage = 'parked' | 'arming' | 'launch' | 'fly' | 'return' | 'landing';
export type FlightInfo = {
    stage: Stage; visor: boolean; framingPilot: boolean; height: number; speed: number; distance: number; heading: number; limit: boolean;
    countdown: number;
};
const rotorIntroSeconds = 9;
const up = new Vector3(0, 1, 0);
const startYaw = 0.18;
const ceiling = 52;
const keys = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
const museum = new Vector3(0, 3.6, 16);

// Keep low passes over open paving and water. The wider aerial route clears
// the building, the tree crowns, the arcade and the sculpture above the jets.
function clearance(x: number, z: number) {
    if (z < 35 || Math.abs(x) > 17.1 || z > (backArcadeZ - 2) * unit) return 18;
    if (Math.abs(x) > 13 && Math.abs(z - home.z) > 3) return 15;
    if (Math.abs(x - sculptureX * unit) < 5.3 && Math.abs(z - (poolZ + 1.85) * unit) < 4.2) return 11;
    return 2.3;
}

export class DroneFlight {
    readonly camera = new PerspectiveCamera(70, 1, 0.06, landscapeFar);
    private stage: Stage = 'parked';
    private visor = false;
    private watching = false;
    private elapsed = 0;
    private flightNumber = 0;
    private lastInfo = -1;
    private yaw = startYaw;
    private pitch = -0.19;
    private tilt = 0;
    private bank = 0;
    private power = 0;
    private limit = false;
    private pressed = new Set<string>();
    private drag: { id: number; x: number; y: number } | null = null;
    private stick = new Vector2();
    private velocity = new Vector3();
    private desired = new Vector3();
    private before = new Vector3();
    private offset = new Vector3();
    private destination = new Vector3();
    private pilot = new Vector3();
    private framing: 'pilot' | 'museum' | null = null;
    private cameraSide = 0;
    private lensRotation = new Euler(0, 0, 0, 'YXZ');
    private stabilized = new Quaternion();
    private cruise = 0;
    private climbing = false;

    constructor(private station: DroneStation, canvas: HTMLCanvasElement, signal: AbortSignal,
        private blocked: () => boolean, private report: (value: FlightInfo | null) => void) {
        const options = { signal };
        window.addEventListener('keydown', e => {
            if (!this.active || this.blocked() || e.ctrlKey || e.altKey || e.metaKey) return;
            if (keys.includes(e.code)) {
                e.preventDefault();
                if (this.stage === 'fly') this.pressed.add(e.code);
            } else if (!e.repeat) {
                if (e.code === 'KeyV') this.switchCamera();
                if (e.code === 'KeyF') this.switchSubject();
                if (e.code === 'KeyR') this.returnHome();
                if (e.key === 'Escape') this.leave();
            }
        }, options);
        window.addEventListener('keyup', e => this.pressed.delete(e.code), options);
        window.addEventListener('blur', () => this.resetInputs(), options);
        canvas.addEventListener('pointerdown', e => {
            if (!this.active || this.blocked() || this.drag || e.button !== 0) return;
            canvas.setPointerCapture(e.pointerId);
            this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }, options);
        canvas.addEventListener('pointermove', e => {
            if (!this.active || this.blocked() || this.drag?.id !== e.pointerId) return;
            this.framing = null;
            this.yaw -= (e.clientX - this.drag.x) * 0.005;
            this.pitch = MathUtils.clamp(this.pitch - (e.clientY - this.drag.y) * 0.005, -1.54, 0.48);
            this.drag.x = e.clientX;
            this.drag.y = e.clientY;
        }, options);
        canvas.addEventListener('lostpointercapture', e => {
            if (e.pointerId === this.drag?.id) this.drag = null;
        }, options);
    }

    get active() { return this.watching; }
    get parked() { return this.stage === 'parked'; }
    get session() { return this.flightNumber; }
    get arming() { return this.stage === 'arming'; }
    get audioOffset() { return this.arming ? this.elapsed : rotorIntroSeconds; }
    get position() { return this.station.aircraft.position; }
    get motor() { return this.power * (0.72 + 0.28 * Math.min(1, this.velocity.length() / 9)); }

    resetInputs() {
        this.pressed.clear();
        this.drag = null;
        this.stick.set(0, 0);
        this.velocity.set(0, 0, 0);
    }
    joystick(x: number, y: number) { this.stick.set(x, y).clampLength(0, 1); }
    altitude(up: boolean, down: boolean) {
        const code = up ? 'KeyE' : 'KeyQ';
        if (down) this.pressed.add(code);
        else this.pressed.delete(code);
    }
    private change(stage: Stage) {
        this.stage = stage;
        this.elapsed = 0;
        this.lastInfo = -1;
    }
    // Start the recording at hand contact, including the time spent lifting
    // the controls. The camera transfers to the drone when the gesture ends.
    takeEquipment() {
        if (!this.parked) return;
        this.flightNumber++;
        this.resetInputs();
        this.position.copy(home);
        this.power = this.bank = this.tilt = 0;
        this.change('arming');
    }
    launch(visor: boolean, eye: Vector3) {
        if (this.parked) this.takeEquipment();
        if (!this.arming || this.active) return;
        this.watching = true;
        this.visor = visor;
        this.pilot.copy(eye);
        this.pilot.y -= 0.58;
        this.framing = 'pilot';
        this.cameraSide = 1;
        this.aimCamera(1);
        this.limit = false;
        this.station.items['drone-remote'].visible = false;
        this.station.items['drone-visor'].visible = !visor;
        this.publish();
    }
    switchCamera() {
        this.visor = !this.visor;
        this.station.items['drone-visor'].visible = !this.visor;
        this.publish();
    }
    switchSubject() {
        if (!this.active || (!this.arming && this.stage !== 'fly' && this.stage !== 'launch')) return;
        this.framing = this.framing === 'pilot' ? 'museum' : 'pilot';
        this.publish();
    }
    private aimCamera(weight: number) {
        if (!this.framing) return;
        const p = this.position;
        const subject = this.framing === 'pilot' ? this.pilot : museum;
        const dx = p.x - subject.x, dz = p.z - subject.z;
        const distance = Math.hypot(dx, dz);
        if (distance > 0.15) {
            const angle = Math.atan2(dx, dz) - this.yaw;
            this.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * weight;
        }
        const pitch = Math.atan2(subject.y - p.y, distance);
        this.pitch = MathUtils.lerp(this.pitch, MathUtils.clamp(pitch, -1.54, 0.48), weight);
    }
    returnHome() {
        if (this.arming) { this.leave(); return; }
        if (this.stage !== 'fly' && this.stage !== 'launch') return;
        this.resetInputs();
        this.framing = null;
        this.cruise = Math.max(this.position.y, this.position.distanceTo(home) < 2 ? 3 : 19);
        this.climbing = true;
        this.limit = false;
        this.change('return');
    }
    leave() {
        if (!this.active) return;
        if (this.arming) {
            this.change('parked');
            this.power = 0;
            this.yaw = startYaw;
            this.station.aircraft.rotation.set(0, startYaw + Math.PI, 0, 'YXZ');
            this.station.gimbal?.quaternion.identity();
        } else this.returnHome();
        this.watching = false;
        this.station.aircraft.visible = true;
        this.station.items['drone-remote'].visible = this.station.items['drone-visor'].visible = true;
        this.resetInputs();
        this.report(null);
    }
    private publish() {
        if (!this.active) return;
        this.lastInfo = this.elapsed;
        this.report({
            visor: this.visor, framingPilot: this.framing === 'pilot', stage: this.stage, height: this.position.y - plazaY,
            countdown: this.arming ? Math.ceil(Math.max(0, rotorIntroSeconds - this.elapsed)) : 0,
            speed: this.velocity.length(), distance: this.position.distanceTo(home),
            heading: (Math.round(-this.yaw * 180 / Math.PI) % 360 + 360) % 360, limit: this.limit,
        });
    }
    private manual(dt: number) {
        const axis = (positive: string, negative: string) =>
            Number(this.pressed.has(positive)) - Number(this.pressed.has(negative));
        if (this.framing && (this.stick.lengthSq() > 0 || this.pressed.size > 0)) this.framing = null;
        this.yaw += axis('ArrowLeft', 'ArrowRight') * dt * 1.65;
        this.pitch = MathUtils.clamp(this.pitch + axis('ArrowUp', 'ArrowDown') * dt, -1.54, 0.48);
        const side = this.stick.x + axis('KeyD', 'KeyA');
        const forward = this.stick.y + axis('KeyW', 'KeyS');
        const speed = this.pressed.has('ShiftLeft') || this.pressed.has('ShiftRight') ? 15 : 8;
        this.desired.set(side, 0, -forward).clampLength(0, 1).multiplyScalar(speed).applyAxisAngle(up, this.yaw);
        this.desired.y = axis('KeyE', 'KeyQ') * 5.5;
        this.velocity.lerp(this.desired, 1 - Math.exp(-dt * 5));
        const p = this.position;
        this.limit = false;
        // Slide along a boundary instead of lifting abruptly or clipping through the roof.
        for (const axis of ['y', 'x', 'z'] as const) {
            const previous = p[axis];
            p[axis] += this.velocity[axis] * dt;
            if (p.y < clearance(p.x, p.z) || p.y > ceiling || Math.abs(p.x) > 37 ||
                p.z < -58 || p.z > backArcadeZ * unit + 1) {
                p[axis] = previous;
                this.velocity[axis] = 0;
                this.limit = true;
            }
        }
        this.bank = MathUtils.damp(this.bank, -0.13 * side, 5, dt);
        this.tilt = MathUtils.damp(this.tilt, -0.12 * forward, 5, dt);
    }
    private automatic(dt: number) {
        const p = this.position;
        this.before.copy(p);
        this.bank = MathUtils.damp(this.bank, 0, 6, dt);
        this.tilt = MathUtils.damp(this.tilt, 0, 6, dt);
        if (this.stage === 'launch') {
            p.y = MathUtils.lerp(home.y, 3.75, MathUtils.smootherstep(this.elapsed, 0, 2.28));
            p.x = MathUtils.lerp(home.x, 11.3, MathUtils.smootherstep(this.elapsed, 1.10, 3.13));
            if (this.elapsed >= 3.13) this.change('fly');
        } else if (this.stage === 'return') {
            this.destination.copy(this.climbing ? p : home);
            this.destination.y = this.cruise;
            const distance = p.distanceTo(this.destination);
            const step = Math.min(this.climbing ? 7 : 21, 2 + distance * 1.5) * dt;
            if (distance <= step) {
                p.copy(this.destination);
                if (this.climbing) this.climbing = false;
                else this.change('landing');
            } else p.lerp(this.destination, step / distance);
            if (!this.climbing && distance > 1) {
                const angle = Math.atan2(p.x - home.x, p.z - home.z) - this.yaw;
                this.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-3 * dt));
                this.pitch = MathUtils.damp(this.pitch, -0.36, 3, dt);
            }
        } else if (this.stage === 'landing') {
            const touchdown = 2.9 + this.cruise / 9;
            const t = MathUtils.smootherstep(this.elapsed, 0, touchdown);
            p.y = MathUtils.lerp(this.cruise, home.y, t);
            const angle = startYaw - this.yaw;
            this.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-1.65 * dt));
            this.pitch = MathUtils.damp(this.pitch, -0.17, 3, dt);
            if (this.elapsed >= touchdown + 0.62) {
                this.leave();
                this.change('parked');
                this.power = 0;
                this.yaw = startYaw;
            }
        }
        this.velocity.subVectors(p, this.before).divideScalar(Math.max(0.001, dt));
    }

    update(elapsed: number, aspect: number) {
        if (this.parked) return;
        const dt = Math.min(0.075, elapsed);
        // The intro follows active visit time even on slow frames. Only flight
        // physics use the capped step. Hidden tabs pause the visit clock.
        this.elapsed += this.arming ? elapsed : dt;
        if (this.arming && this.active && this.elapsed >= rotorIntroSeconds) {
            const overshoot = this.elapsed - rotorIntroSeconds;
            this.change('launch');
            this.elapsed = Math.min(overshoot, dt);
        }
        if (this.stage === 'fly') this.manual(dt);
        else this.automatic(dt);
        if (this.active) this.aimCamera(1 - Math.exp(-dt * 9));
        const { aircraft, rotors, gimbal } = this.station;
        const onPad = this.stage === 'landing' && this.position.y <= home.y + 0.005;
        if (!this.parked) this.power = MathUtils.damp(this.power, onPad ? 0 : 1, 5, dt);
        const spin = this.motor * (this.arming ? MathUtils.smootherstep(this.elapsed, 0, rotorIntroSeconds) : 1);
        for (let i = 0; i < rotors.length; i++)
            rotors[i].rotation.y += (i % 2 ? -1 : 1) * dt * (38 + i * 0.42) * spin;
        const turn = this.arming ? 0 : this.stage === 'launch' ? MathUtils.smootherstep(this.elapsed, 0, 1.15) : 1;
        const delta = this.yaw - startYaw;
        const bearing = startYaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * turn;
        aircraft.rotation.set(-this.tilt, bearing + Math.PI, -this.bank, 'YXZ');
        if (gimbal) {
            this.stabilized.setFromEuler(this.lensRotation.set(-this.pitch, this.yaw + Math.PI, 0, 'YXZ'));
            gimbal.quaternion.copy(aircraft.quaternion).invert().multiply(this.stabilized);
        }
        aircraft.visible = !this.active || !this.visor;
        if (!this.active) return;
        const cam = this.camera;
        if (cam.aspect !== aspect) { cam.aspect = aspect; cam.updateProjectionMatrix(); }
        cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
        if (this.visor) {
            // A stabilized lens under the fuselage, with no propellers in shot.
            this.station.lens.getWorldPosition(cam.position);
        } else {
            // Move the chase lens off-axis so the drone cannot cover its pilot.
            this.cameraSide = MathUtils.damp(this.cameraSide, this.framing === 'pilot' ? 1 : 0, 6, dt);
            this.offset.set(this.cameraSide * (aspect < 0.8 ? 0.62 : 1.05), 0.48, aspect < 0.8 ? 2.65 : 1.95)
                .applyQuaternion(cam.quaternion);
            cam.position.copy(this.position).add(this.offset);
            cam.position.y = Math.max(home.y + 0.45, cam.position.y);
            if (this.stage === 'fly') {
                for (let i = 0; i < 6 && cam.position.y < clearance(cam.position.x, cam.position.z); i++)
                    cam.position.lerp(this.position, 0.16);
            }
            cam.lookAt(this.destination.copy(this.position).addScaledVector(
                this.offset.set(0, 0, -1).applyQuaternion(cam.quaternion), 1.2));
        }
        if (this.elapsed - this.lastInfo >= 0.12) this.publish();
    }
}
