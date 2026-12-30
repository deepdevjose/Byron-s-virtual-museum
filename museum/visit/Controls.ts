import { MathUtils, PerspectiveCamera, Vector2 } from 'three';
import type { floorAt } from '../world/groundPlan';
import { Footfalls, runningBlend, sprintSpeed, walkSpeed, type GaitFrame } from './gait';
import { turn, walk } from './navigation';

type ControlEvents = {
    lockOnClick: boolean;
    capture: () => void;
    lock: (active: boolean) => void;
    look: (distance: number) => void;
    move: (key: string) => void;
};

export class Controls {
    private keys = new Set<string>();
    private drag: { id: number; x: number; y: number; distance: number } | null = null;
    private readonly listeners = new AbortController();
    private stick = { x: 0, y: 0 };
    private readonly velocity = new Vector2();
    private readonly intent = new Vector2();
    private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    private readonly footfalls = new Footfalls();
    private readonly restingFov: number;
    private supportsLock = true;
    private requestingLock = false;
    private stepOffset = 0;
    private elevationOffset = 0;
    private roll = 0;
    private turnRate = 0;
    constructor(
        private canvas: HTMLCanvasElement,
        private camera: PerspectiveCamera,
        private enabled: () => boolean,
        private select: (x: number, y: number, keyboard?: boolean) => void,
        private surfaceAt: typeof floorAt,
        private input?: ControlEvents,
    ) {
        this.restingFov = camera.fov;
        const options = { signal: this.listeners.signal };
        window.addEventListener(
            'keydown',
            (event) => {
                if (event.key === 'Escape' && this.isLocked) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    this.reset();
                    return;
                }
                if (
                    !this.enabled() ||
                    event.ctrlKey ||
                    event.altKey ||
                    event.metaKey ||
                    (event.target instanceof Element && event.target.closest('input,select,textarea,dialog'))
                )
                    return;
                if (
                    [
                        'KeyW',
                        'KeyA',
                        'KeyS',
                        'KeyD',
                        'ArrowLeft',
                        'ArrowRight',
                        'ArrowUp',
                        'ArrowDown',
                        'ShiftLeft',
                        'ShiftRight',
                    ].includes(event.code)
                ) {
                    this.keys.add(event.code);
                    if (!event.repeat) this.input?.move(event.code);
                    event.preventDefault();
                }
                if (event.code === 'KeyE' && !event.repeat) this.select(0, 0, true);
            },
            options,
        );
        window.addEventListener(
            'keyup',
            (e) => {
                this.keys.delete(e.code);
            },
            options,
        );
        window.addEventListener('blur', () => this.reset(), options);
        document.addEventListener('pointerlockchange', () => {
            if (!this.input) return;
            const locked = this.isLocked;
            this.requestingLock = false;
            if (!locked) this.reset(false);
            else this.drag = null;
            this.input.lock(locked);
            if (locked) this.input.capture();
        }, options);
        document.addEventListener('pointerlockerror', () => {
            if (this.requestingLock) this.lockUnavailable();
        }, options);
        canvas.addEventListener(
            'pointerdown',
            (e) => {
                if (!this.enabled() || e.button !== 0 || this.drag) return;
                canvas.focus({ preventScroll: true });
                if (this.input?.lockOnClick && e.pointerType === 'mouse' && !this.isLocked && this.supportsLock && canvas.requestPointerLock) {
                    if (this.requestingLock) return;
                    this.requestingLock = true;
                    try {
                        canvas.requestPointerLock()?.catch(() => this.lockUnavailable());
                    } catch {
                        this.lockUnavailable();
                    }
                    return;
                }
                if (this.input) this.input.capture();
                this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
                if (!this.isLocked) canvas.setPointerCapture(e.pointerId);
            },
            options,
        );
        canvas.addEventListener(
            'pointermove',
            (e) => {
                if (!this.enabled()) return;
                if (this.isLocked) {
                    this.input?.look(Math.hypot(e.movementX, e.movementY));
                    turn(camera, e.movementX * 0.002, e.movementY * 0.002);
                    return;
                }
                if (!this.drag || e.pointerId !== this.drag.id) return;
                const dx = e.clientX - this.drag.x,
                    dy = e.clientY - this.drag.y;
                this.drag.distance += Math.hypot(dx, dy);
                this.drag.x = e.clientX;
                this.drag.y = e.clientY;
                this.input?.look(Math.hypot(dx, dy));
                turn(camera, dx * 0.004, dy * 0.004);
            },
            options,
        );
        canvas.addEventListener(
            'pointerup',
            (e) => {
                if (!this.drag || this.drag.id !== e.pointerId) return;
                if (this.enabled() && this.drag.distance < 5) {
                    const r = canvas.getBoundingClientRect();
                    if (this.isLocked || e.pointerType === 'touch') this.select(0, 0);
                    else
                        this.select((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height);
                }
                this.drag = null;
            },
            options,
        );
        canvas.addEventListener(
            'pointercancel',
            () => {
                this.drag = null;
            },
            options,
        );
        canvas.addEventListener(
            'lostpointercapture',
            () => {
                this.drag = null;
            },
            options,
        );
    }
    get isLocked() { return document.pointerLockElement === this.canvas; }

    private lockUnavailable() {
        this.requestingLock = false;
        this.supportsLock = false;
        this.input?.capture();
    }

    joystick(x: number, y: number) {
        this.stick = { x, y };
        if (Math.hypot(x, y) > 0.45) this.input?.move('touch');
    }
    update(dt: number, seated = false): GaitFrame | null {
        this.camera.rotateZ(-this.roll);
        const k = this.keys;
        const reduced = this.reducedMotion.matches;
        const turnTarget = (Number(k.has('ArrowRight')) - Number(k.has('ArrowLeft'))) * 1.55;
        this.turnRate = reduced ? turnTarget : MathUtils.damp(this.turnRate, turnTarget, 17, dt);
        turn(this.camera, this.turnRate * dt, 0);
        if (seated) return null;
        const sprint = k.has('ShiftLeft') || k.has('ShiftRight');
        this.intent
            .set(
                this.stick.x + Number(k.has('KeyD')) - Number(k.has('KeyA')),
                this.stick.y + Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown')),
            )
            .clampLength(0, 1)
            .multiplyScalar(sprint ? sprintSpeed : walkSpeed);
        const response = this.intent.lengthSq() === 0 ? 10 : sprint ? 5.2 : 6.4;
        this.velocity.lerp(this.intent, reduced ? 1 : 1 - Math.exp(-dt * response));
        if (this.velocity.lengthSq() < 0.0009) this.velocity.set(0, 0);
        const eye = this.camera.position;
        eye.y -= this.stepOffset + this.elevationOffset;
        const previousFloorEye = eye.y;
        const startX = eye.x,
            startZ = eye.z;
        // Each collision query advances by less than the visitor's clearance.
        const speed = this.velocity.length();
        if (speed > 0) {
            const distance = dt * speed;
            const steps = Math.max(1, Math.ceil(distance / 0.10));
            for (let i = 0; i < steps; i++) {
                walk(this.camera, this.velocity.x / speed, this.velocity.y / speed, distance / steps, this.surfaceAt);
            }
        }
        const distance = Math.hypot(eye.x - startX, eye.z - startZ);
        const pace = distance / Math.max(0.001, dt);
        if (speed === 0) this.footfalls.reset();
        const footfall = this.footfalls.advance(distance, pace);
        const phase = this.footfalls.phase * Math.PI * 2;
        const run = runningBlend(pace);
        const moving = MathUtils.smoothstep(pace, 0, walkSpeed);
        const step = -moving * (MathUtils.lerp(0.008, 0.049, run) * Math.cos(phase) + run * 0.007 * Math.cos(phase * 2));
        // Weight transfers from left to right over two footfalls.
        const lean = moving * MathUtils.lerp(0.0012, 0.008, run) * Math.sin(phase / 2);
        this.stepOffset = reduced ? 0 : MathUtils.damp(this.stepOffset, step, MathUtils.lerp(12, 23, run), dt);
        this.roll = reduced ? 0 : MathUtils.damp(this.roll, lean, 12, dt);
        // Collision uses the actual floor. Ease the final eye height independently.
        this.elevationOffset = reduced ? 0 : MathUtils.damp(this.elevationOffset + previousFloorEye - eye.y, 0, 12, dt);
        eye.y += this.stepOffset + this.elevationOffset;
        this.camera.rotateZ(this.roll);
        const targetFov = this.restingFov + 4 * run;
        this.setFov(reduced ? this.restingFov : MathUtils.damp(this.camera.fov, targetFov, 5, dt));
        return { speed: pace, footfall, phase: this.footfalls.phase };
    }
    private setFov(value: number) {
        const fov = Math.abs(value - this.restingFov) < 0.01 ? this.restingFov : value;
        if (fov === this.camera.fov) return;
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
    }
    reset(releasePointer = true) {
        this.camera.position.y -= this.stepOffset + this.elevationOffset;
        this.camera.rotateZ(-this.roll);
        this.roll = this.stepOffset = this.elevationOffset = this.turnRate = 0;
        this.footfalls.reset();
        this.setFov(this.restingFov);
        this.velocity.set(0, 0);
        this.keys.clear();
        this.stick = { x: 0, y: 0 };
        this.drag = null;
        if (releasePointer && this.isLocked) document.exitPointerLock();
    }
    dispose() {
        this.listeners.abort();
        this.reset();
    }
}
