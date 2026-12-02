import { PerspectiveCamera } from 'three';
import { turn, walk } from './navigation';

export class Controls {
    private keys = new Set<string>();
    private drag: { id: number; x: number; y: number; distance: number } | null = null;
    private readonly listeners = new AbortController();
    private stick = { x: 0, y: 0 };
    constructor(
        private canvas: HTMLCanvasElement,
        private camera: PerspectiveCamera,
        private enabled: () => boolean,
        private select: (x: number, y: number) => void,
    ) {
        const options = { signal: this.listeners.signal };
        window.addEventListener(
            'keydown',
            (event) => {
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
                    event.preventDefault();
                }
                if (event.code === 'KeyE' && !event.repeat) this.select(0, 0);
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
        canvas.addEventListener(
            'dblclick',
            () => {
                if (this.enabled() && matchMedia('(pointer:fine)').matches)
                    canvas.requestPointerLock?.()?.catch(() => {});
            },
            options,
        );
        canvas.addEventListener(
            'pointerdown',
            (e) => {
                if (!this.enabled() || e.button !== 0 || this.drag) return;
                canvas.focus({ preventScroll: true });
                this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
                if (document.pointerLockElement !== canvas) canvas.setPointerCapture(e.pointerId);
            },
            options,
        );
        canvas.addEventListener(
            'pointermove',
            (e) => {
                if (!this.enabled()) return;
                if (document.pointerLockElement === canvas)
                    return turn(camera, e.movementX * 0.002, e.movementY * 0.002);
                if (!this.drag || e.pointerId !== this.drag.id) return;
                const dx = e.clientX - this.drag.x,
                    dy = e.clientY - this.drag.y;
                this.drag.distance += Math.hypot(dx, dy);
                this.drag.x = e.clientX;
                this.drag.y = e.clientY;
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
                    if (document.pointerLockElement === canvas) this.select(0, 0);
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
    joystick(x: number, y: number) {
        this.stick = { x, y };
    }
    update(dt: number) {
        const k = this.keys;
        turn(this.camera, (Number(k.has('ArrowRight')) - Number(k.has('ArrowLeft'))) * dt * 1.55, 0);
        walk(
            this.camera,
            this.stick.x + Number(k.has('KeyD')) - Number(k.has('KeyA')),
            this.stick.y + Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown')),
            dt * (k.has('ShiftLeft') || k.has('ShiftRight') ? 4.8 : 2.9),
        );
    }
    reset() {
        this.keys.clear();
        this.stick = { x: 0, y: 0 };
        this.drag = null;
        if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    }
    dispose() {
        this.listeners.abort();
        this.reset();
    }
}
