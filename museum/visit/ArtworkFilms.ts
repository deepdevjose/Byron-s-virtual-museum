import { artworkById, assetUrl } from '../editorial/collection';
import { portraitMount, rooms } from '../world/groundPlan';

export type FilmState = 'idle' | 'loading' | 'playing' | 'ended' | 'blocked' | 'error';

const walkingOrder = [portraitMount.id, ...rooms.flatMap(room => room.works)];
const films = [...new Set(walkingOrder.flatMap(id => {
    const url = artworkById.get(id)?.video;
    return url ? [assetUrl(url)] : [];
}))];
const memoryBudget = 32 * 1024 * 1024;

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
    private recent = new Map<string, { url: string; size: number }>();
    private bytes = 0;
    private listeners = new AbortController();
    private resumeWhenVisible = false;

    constructor(private onState: (state: FilmState) => void) {
        const video = this.element;
        video.playsInline = true;
        video.preload = 'none';
        const options = { signal: this.listeners.signal };
        video.addEventListener('playing', () => {
            if (this.source && !video.paused) this.report('playing');
        }, options);
        video.addEventListener('ended', () => {
            if (this.source && video.ended) this.report('ended');
        }, options);
        video.addEventListener('error', () => {
            if (this.source && video.error) this.report('error');
        }, options);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.resumeWhenVisible = Boolean(this.source && (this.state === 'playing' || this.state === 'loading'));
                if (this.resumeWhenVisible) video.pause();
            } else if (this.resumeWhenVisible && this.source) {
                this.resumeWhenVisible = false;
                this.play(this.request);
            } else this.schedule();
        }, options);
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
            // Call play inside the actual click. Some browsers still require a
            // second gesture; the focused view exposes retry in that case.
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
    }

    open(url: string) {
        if (!this.allowed) return;
        const token = ++this.request;
        this.priming = false;
        this.source = assetUrl(url);
        this.resumeWhenVisible = false;
        this.interruptWarmup();
        this.pending = this.pending.filter(item => item !== this.source);
        this.element.muted = this.muted;
        this.element.src = this.recent.get(this.source)?.url ?? this.source;
        this.report('loading');
        this.play(token);
    }

    private play(token: number) {
        void this.element.play().catch((error: DOMException) => {
            if (this.request !== token || this.resumeWhenVisible || error.name === 'AbortError') return;
            this.report(error.name === 'NotAllowedError' ? 'blocked' : 'error');
        });
    }

    close() {
        ++this.request;
        this.priming = false;
        this.source = null;
        this.resumeWhenVisible = false;
        this.element.pause();
        if (this.element.hasAttribute('src')) {
            this.element.removeAttribute('src');
            this.element.load();
        }
        this.report('idle');
        this.schedule();
    }

    private report(state: FilmState) {
        if (state !== this.state) {
            this.state = state;
            this.onState(state);
        }
    }

    private schedule() {
        const connection = (navigator as Navigator & { connection?: { saveData: boolean } }).connection;
        if (!this.allowed || !this.pending.length || this.loading || this.timer || this.source ||
            document.hidden || connection?.saveData) return;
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
            if (!response.ok) return;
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
