import { SRGBColorSpace, VideoTexture } from 'three';
import type { CanvasFilm } from '../world/painting';
import { artworkById, assetUrl } from '../editorial/collection';
import { portraitMount, rooms } from '../world/groundPlan';

export type FilmState = 'idle' | 'loading' | 'playing' | 'blocked' | 'error';

const walkingOrder = [portraitMount.id, ...rooms.flatMap(room => room.works)];
const films = [...new Set(walkingOrder.flatMap(id => {
    const url = artworkById.get(id)?.video;
    return url ? [assetUrl(url)] : [];
}))];
const memoryBudget = 32 * 1024 * 1024;
function saveData() {
    return (navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData;
}

// One playback element retains the visitor's media gesture across changes of work.
// A separate, serial queue warms the HTTP cache. Recently downloaded clips can
// play directly from a blob, including when the browser uses a separate media cache.
export class ArtworkFilms {
    readonly element = document.createElement('video');
    allowed = false;
    private source: string | null = null;
    private state: FilmState = 'idle';
    private muted = true;
    private priming = false;
    private request = 0;
    private pending: string[] = [];
    private loading: AbortController | null = null;
    private warmingUrl: string | null = null;
    private timer?: ReturnType<typeof setTimeout>;
    private releaseTimer?: ReturnType<typeof setTimeout>;
    private releaseIdle?: number;
    private texture: VideoTexture | null = null;
    private recent = new Map<string, { url: string; size: number }>();
    private bytes = 0;
    private listeners = new AbortController();
    private surface: CanvasFilm | null = null;

    constructor(private onState: (state: FilmState) => void) {
        const video = this.element;
        // WebGL requires CORS on the media request, even for inline playback.
        video.crossOrigin = 'anonymous';
        video.playsInline = true;
        video.loop = true;
        video.disablePictureInPicture = true;
        video.disableRemotePlayback = true;
        video.preload = 'none';
        const options = { signal: this.listeners.signal };
        video.addEventListener('playing', () => {
            const surface = this.surface;
            if (!this.source || !surface || this.state === 'idle' || video.paused || !video.videoWidth || !video.videoHeight) return;
            if (!this.texture) {
                const texture = new VideoTexture(video);
                texture.colorSpace = SRGBColorSpace;
                texture.needsUpdate = true;
                this.texture = texture;
            }
            surface.texture.value = this.texture;
            // Centre-crop to the real stretcher, never stretch the moving image.
            const ratio = video.videoWidth / video.videoHeight;
            surface.scale.value.set(Math.min(1, surface.aspect / ratio), Math.min(1, ratio / surface.aspect));
            this.report('playing');
        }, options);
        video.addEventListener('error', () => {
            if (this.source && this.state !== 'idle' && video.error) this.fail('error');
        }, options);
        document.addEventListener('visibilitychange', () => {
            // Visit clears the gaze and stops the decoder when the tab is hidden.
            if (!document.hidden) this.schedule();
        }, options);
    }

    get playing() {
        return this.state === 'playing';
    }

    setPermission(allowed: boolean, audioAllowed: boolean, gesture = false) {
        this.setMuted(!audioAllowed);
        if (allowed !== this.allowed) {
            this.allowed = allowed;
            if (!allowed) {
                this.close();
                this.clearQueue();
                return;
            }
            this.pending = [...films];
            this.schedule();
        }
        if (allowed && gesture && !this.source && films[0]) {
            // Prime the same decoder the canvas will use during the walk.
            const token = ++this.request;
            this.priming = true;
            this.element.src = this.recent.get(films[0])?.url ?? films[0];
            this.element.muted = true;
            void this.element.play().catch(() => {}).then(() => {
                if (token === this.request) {
                    this.priming = false;
                    this.element.pause();
                    this.element.removeAttribute('src');
                    this.element.load();
                    this.element.muted = this.muted;
                }
            });
        }
    }

    setMuted(muted: boolean) {
        this.muted = muted;
        this.element.muted = this.priming || muted;
        if (!muted && this.playing && this.element.paused && !document.hidden) this.play(this.request);
    }

    // A passing glance only changes queue priority. Switching the media
    // element here would start and tear down decoders on every pan.
    prepare(url: string) {
        if (!this.allowed || saveData()) return;
        const next = assetUrl(url);
        if (next === this.source || next === this.warmingUrl || this.recent.has(next)) return;
        const index = this.pending.indexOf(next);
        if (index === 0) return;
        if (index > 0) this.pending.splice(index, 1);
        this.pending.unshift(next);
        this.schedule();
    }

    open(url: string, surface: CanvasFilm) {
        if (!this.allowed) return;
        if (this.surface === surface && (this.state === 'playing' || this.state === 'loading')) {
            this.setMuted(this.muted);
            return;
        }
        this.cancelRelease();
        const next = assetUrl(url);
        const resume = this.source === next && this.surface === surface && !this.element.error;
        if (!resume) this.detach();
        const token = ++this.request;
        this.surface = surface;
        this.priming = false;
        this.source = next;
        this.interruptWarmup();
        this.pending = this.pending.filter(item => item !== this.source);
        this.element.muted = this.muted;
        if (!resume) this.element.src = this.recent.get(next)?.url ?? next;
        this.report('loading');
        this.play(token);
    }

    private play(token: number) {
        void this.element.play().catch((error: DOMException) => {
            if (this.request !== token || document.hidden) return;
            if (error.name === 'NotAllowedError' && !this.element.muted) {
                this.element.muted = true;
                this.play(token);
                return;
            }
            this.fail(error.name === 'NotAllowedError' ? 'blocked' : 'error');
        });
    }

    private fail(state: 'blocked' | 'error') {
        ++this.request;
        this.report(state);
        this.deferRelease();
    }

    update(dt: number) {
        const surface = this.surface;
        if (!surface) return;
        const step = Math.min(0.1, dt);
        if (this.state === 'playing') {
            surface.blend.value = Math.min(1, surface.blend.value + step / 0.36);
        } else if (this.state !== 'loading' && surface.blend.value > 0) {
            surface.blend.value = Math.max(0, surface.blend.value - step / 0.26);
            // Stop binding the paused frame; keep a single decoder available
            // for a quick glance back without another seek or GPU allocation.
            if (!surface.blend.value) surface.texture.value = null;
        }
    }

    private detach() {
        if (!this.surface) return;
        this.surface.blend.value = 0;
        this.texture?.dispose();
        this.texture = null;
        this.surface.texture.value = null;
        this.surface = null;
    }

    private cancelRelease() {
        clearTimeout(this.releaseTimer);
        if (this.releaseIdle !== undefined) window.cancelIdleCallback(this.releaseIdle);
        this.releaseTimer = this.releaseIdle = undefined;
    }

    private deferRelease() {
        this.cancelRelease();
        const token = this.request;
        const release = () => {
            this.releaseIdle = undefined;
            if (token === this.request) this.close();
        };
        this.releaseTimer = setTimeout(() => {
            this.releaseTimer = undefined;
            if (typeof window.requestIdleCallback === 'function') {
                this.releaseIdle = window.requestIdleCallback(release, { timeout: 1800 });
            } else release();
        }, 2400);
    }

    close(fade = false) {
        ++this.request;
        this.priming = false;
        this.element.pause();
        this.report('idle');
        if (fade && this.surface) {
            this.deferRelease();
            return;
        }
        this.cancelRelease();
        this.source = null;
        this.detach();
        if (this.element.hasAttribute('src')) {
            this.element.removeAttribute('src');
            this.element.preload = 'none';
            this.element.load();
        }
        this.schedule();
    }

    private report(state: FilmState) {
        if (state !== this.state) {
            this.state = state;
            this.onState(state);
        }
    }

    private schedule() {
        if (!this.allowed || !this.pending.length || this.loading || this.timer || this.source ||
            document.hidden || saveData()) return;
        this.timer = setTimeout(() => {
            this.timer = undefined;
            if (document.hidden || this.source) return;
            const next = this.pending.shift();
            if (next) void this.warm(next);
        }, 400);
    }

    private async warm(url: string) {
        const controller = new AbortController();
        this.loading = controller;
        this.warmingUrl = url;
        try {
            const response = await fetch(url, { signal: controller.signal, priority: 'low' });
            if (!response.ok || Number(response.headers.get('content-length')) > memoryBudget) {
                await response.body?.cancel();
                return;
            }
            const clip = await response.blob();
            if (controller.signal.aborted || clip.size > memoryBudget || !clip.size) return;
            while (this.bytes + clip.size > memoryBudget) {
                const oldest = this.recent.entries().next().value;
                if (!oldest) break;
                this.bytes -= oldest[1].size;
                URL.revokeObjectURL(oldest[1].url);
                this.recent.delete(oldest[0]);
            }
            this.recent.set(url, { url: URL.createObjectURL(clip), size: clip.size });
            this.bytes += clip.size;
        } catch {
            // A failed speculative request is retried normally if the visitor selects that work.
        } finally {
            if (this.loading === controller) {
                this.loading = null;
                this.warmingUrl = null;
                this.schedule();
            }
        }
    }

    private interruptWarmup() {
        clearTimeout(this.timer);
        this.timer = undefined;
        if (this.warmingUrl) this.pending.unshift(this.warmingUrl);
        this.loading?.abort();
        this.loading = null;
        this.warmingUrl = null;
    }

    private clearQueue() {
        this.interruptWarmup();
        this.pending = [];
        for (const clip of this.recent.values()) URL.revokeObjectURL(clip.url);
        this.recent.clear();
        this.bytes = 0;
    }

    dispose() {
        this.listeners.abort();
        this.allowed = false;
        this.close();
        this.clearQueue();
    }
}
