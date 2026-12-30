import { REVISION, Scene, Vector2, WebGLRenderer, type WebGLRendererParameters } from 'three';
import { networkReport, textureReport } from './budget';

export const rendererOptions = {
    powerPreference: 'high-performance',
    antialias: true,
} satisfies WebGLRendererParameters;
export type Quality = 'high' | 'balanced' | 'light';
export type QualityMode = Quality | 'auto';
const adaptiveSteps: { quality: Quality; scale: number }[] = [
    { quality: 'light', scale: 0.6 },
    { quality: 'light', scale: 0.72 },
    { quality: 'balanced', scale: 0.85 },
    { quality: 'balanced', scale: 1 },
    { quality: 'high', scale: 1 },
];
const defaultStep = { high: 4, balanced: 3, light: 1 };
const densityLimits = { high: 1.5, balanced: 1.25, light: 1 };
const targets = { high: 16.7, balanced: 1000 / 45, light: 1000 / 30 };
interface DiagnosticOptions {
    mode?: QualityMode;
    onQualityChange?: (profile: Quality) => void;
}
interface Times {
    fps: number;
    p95Ms: number | null;
    p99Ms: number | null;
    frames: number;
}
export function frameTimes(intervals: number[]): Times {
    if (!intervals.length) return { fps: 0, p95Ms: null, p99Ms: null, frames: 0 };
    const sorted = [...intervals].sort((a, b) => a - b);
    const quantile = (p: number) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
    return {
        fps: (intervals.length * 1000) / intervals.reduce((a, b) => a + b, 0),
        p95Ms: quantile(0.95),
        p99Ms: quantile(0.99),
        frames: intervals.length,
    };
}

function identify(renderer: WebGLRenderer) {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = ext ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string) : null;
    return {
        engine: 'WebGLRenderer',
        threeRevision: REVISION,
        backend: 'webgl2',
        requestedPowerPreference: rendererOptions.powerPreference,
        contextPowerPreference: gl.getContextAttributes()?.powerPreference ?? 'unknown',
        antialiasContext: gl.getContextAttributes()?.antialias ?? null,
        renderer: rendererName || (gl.getParameter(gl.RENDERER) as string),
        vendor: ext ? (gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) as string) : (gl.getParameter(gl.VENDOR) as string),
        source: ext ? 'WEBGL_debug_renderer_info' : 'WebGL masked',
        softwareRenderer: /llvmpipe|swiftshader|software rasterizer|softpipe|basic render driver/i.test(
            rendererName ?? '',
        )
            ? true
            : null,
        compressionExtensions: (gl.getSupportedExtensions() ?? []).filter((name) =>
            name.includes('compressed_texture'),
        ),
        maxTextureSize: renderer.capabilities.maxTextureSize,
    };
}

export function createVisitRenderer(mode: QualityMode) {
    const antialias = mode === 'high' || (mode !== 'light' && matchMedia('(pointer: fine)').matches);
    const renderer = new WebGLRenderer({ ...rendererOptions, antialias });
    // Context attributes are fixed at creation. Choose the cheaper context before
    // attaching the canvas or allocating any scene resources.
    if (mode !== 'auto' || !antialias || !identify(renderer).softwareRenderer) return renderer;
    renderer.dispose();
    renderer.forceContextLoss();
    return new WebGLRenderer({ ...rendererOptions, antialias: false });
}

interface Run {
    fps: number;
    p95Ms: number | null;
    p99Ms: number | null;
    frames: number;
    intervalsMs: number[];
    profile: Quality;
    drawingBuffer: number[];
}
export interface BenchmarkResult {
    warmupMs: number;
    durationMs: number;
    runs: Run[];
    diagnostics: ReturnType<MuseumDiagnostics['report']>;
}
interface Benchmark {
    sample: (progress: number) => void;
    warmupMs: number;
    durationMs: number;
    count: number;
    origin: number | null;
    last: number | null;
    intervals: number[];
    runs: Run[];
    measuring: boolean;
    resolve: (value: BenchmarkResult) => void;
    reject: (error: Error) => void;
}

export class MuseumDiagnostics {
    private gpu: ReturnType<typeof identify>;
    private mode: QualityMode;
    private level: Quality;
    private mobile = matchMedia('(pointer:coarse)').matches && Math.min(innerWidth, innerHeight) < 850;
    private last: number | null = null;
    private windowStart = 0;
    private slowWindows = 0;
    private fastWindows = 0;
    private times: number[] = [];
    private latest = frameTimes([]);
    private changes: { atMs: number; quality: Quality; ratio: number }[] = [];
    private readyAt: number | null = null;
    private losses = 0;
    private paused = false;
    private lastDowngrade = -Infinity;
    private step = defaultStep.balanced;
    private priorRate: Times | null = null;
    private holdUntil = 0;
    private test: Benchmark | null = null;
    private lastBenchmark: { warmupMs: number; durationMs: number; runs: Run[] } | null = null;
    private disposed = false;
    private onChange?: (profile: Quality) => void;
    private renderer: WebGLRenderer;

    constructor(renderer: WebGLRenderer, options: DiagnosticOptions = {}) {
        this.renderer = renderer;
        this.mode = options.mode ?? 'auto';
        this.onChange = options.onQualityChange;
        this.gpu = identify(renderer);
        this.level = this.mode === 'auto' ? this.startingQuality() : this.mode;
        this.apply(this.level, this.mode === 'auto' && this.gpu.softwareRenderer ? 0 : undefined);
        document.addEventListener('visibilitychange', this.visibility);
        renderer.domElement.addEventListener('webglcontextlost', this.lost);
    }
    private startingQuality(): Quality {
        return this.mobile || this.gpu.softwareRenderer ? 'light' : 'balanced';
    }
    private apply(profile: Quality, step = defaultStep[profile]) {
        this.level = profile;
        this.step = step;
        const ratio = Math.min(devicePixelRatio || 1, densityLimits[profile]) * adaptiveSteps[step].scale;
        this.renderer.setPixelRatio(ratio);
        this.changes.push({ atMs: performance.now(), quality: profile, ratio });
        if (this.changes.length > 256) this.changes.shift();
        this.onChange?.(profile);
    }
    private reset() {
        this.last = null;
        this.windowStart = 0;
        this.times = [];
        this.slowWindows = 0;
        this.fastWindows = 0;
    }
    private abort(reason: string) {
        this.test?.reject(new Error(reason));
        this.test = null;
        this.reset();
    }
    private visibility = () => {
        if (document.hidden) this.abort('Medición interrumpida al ocultar la pestaña.');
        else this.reset();
    };
    private lost = () => {
        this.losses++;
        this.abort('Medición interrumpida por pérdida del contexto.');
    };
    setMode(mode: QualityMode) {
        this.mode = mode;
        this.priorRate = null;
        this.holdUntil = 0;
        this.reset();
        this.apply(mode === 'auto' ? this.startingQuality() : mode, mode === 'auto' && this.gpu.softwareRenderer ? 0 : undefined);
    }
    markReady() {
        this.readyAt ??= performance.now();
        this.reset();
    }
    setPaused(paused: boolean) {
        if (this.paused !== paused) {
            this.paused = paused;
            this.abort('Medición interrumpida al pausar la visita.');
        }
    }
    beforeFrame(time: number) {
        const test = this.test;
        if (!test || this.paused || document.hidden) return false;
        test.origin ??= time;
        const elapsed = time - test.origin;
        test.sample(Math.min(1, elapsed / (test.measuring ? test.durationMs : Math.max(1, test.warmupMs))));
        return true;
    }
    frame(time: number = performance.now()) {
        if (this.disposed || this.readyAt === null || this.paused || document.hidden) return;
        const dt = this.last === null ? 0 : time - this.last;
        this.last = time;
        if (dt > 0) this.times.push(dt);
        this.windowStart ||= time;
        if (time - this.windowStart >= 3000) {
            this.latest = frameTimes(this.times);
            this.times = [];
            this.windowStart = time;
            if (this.mode === 'auto') this.adapt(time);
        }
        this.measure(time);
    }
    private targetFrameMs() {
        if (this.mode !== 'auto') return targets[this.mode];
        return this.mobile ? targets.light : this.level === 'high' ? targets.high : targets.balanced;
    }
    private adapt(time: number) {
        const ms = this.latest.p95Ms ?? 0;
        const target = this.targetFrameMs();
        this.slowWindows = ms > target * 1.02 ? this.slowWindows + 1 : 0;
        this.fastWindows = ms > 0 && ms <= target * 0.8 ? this.fastWindows + 1 : 0;
        if (time < this.holdUntil) return;
        let next = this.step;
        if (this.slowWindows >= 2 && this.step > 0) {
            // Compare before/after. A resolution drop cannot resolve CPU, compositor or thermal stalls.
            if (
                this.priorRate &&
                this.latest.fps < this.priorRate.fps * 1.05 &&
                ms > (this.priorRate.p95Ms ?? 0) * 0.95
            ) {
                this.priorRate = null;
                this.holdUntil = time + 15000;
                this.slowWindows = 0;
                return;
            }
            this.priorRate = this.latest;
            this.lastDowngrade = time;
            next--;
        } else if (this.fastWindows >= 5 && time - this.lastDowngrade > 30000 && this.step < (this.mobile ? 2 : 4)) {
            next++;
            this.priorRate = null;
        }
        if (next === this.step) return;
        this.apply(adaptiveSteps[next].quality, next);
        this.slowWindows = 0;
        this.fastWindows = 0;
    }
    private measure(time: number) {
        const test = this.test;
        if (!test || test.origin === null) return;
        if (test.measuring && test.last !== null && time > test.last) test.intervals.push(time - test.last);
        test.last = time;
        if (time - test.origin < (test.measuring ? test.durationMs : test.warmupMs)) return;
        if (test.measuring) {
            test.runs.push({
                ...frameTimes(test.intervals),
                intervalsMs: test.intervals,
                profile: this.level,
                drawingBuffer: this.renderer.getDrawingBufferSize(new Vector2()).toArray(),
            });
        }
        if (test.runs.length === test.count) {
            this.test = null;
            this.lastBenchmark = { warmupMs: test.warmupMs, durationMs: test.durationMs, runs: test.runs };
            test.resolve({
                warmupMs: test.warmupMs,
                durationMs: test.durationMs,
                runs: test.runs,
                diagnostics: this.report(),
            });
            return;
        }
        test.measuring = true;
        test.origin = null;
        test.last = null;
        test.intervals = [];
    }
    run(sample: (progress: number) => void, warmupMs = 15000, durationMs = 30000, count = 3) {
        if (this.test || this.disposed || document.hidden || this.readyAt === null || this.paused)
            return Promise.reject<BenchmarkResult>(
                new Error('La visita debe estar visible, lista y sin una medición activa.'),
            );
        return new Promise<BenchmarkResult>((resolve, reject) => {
            this.test = {
                sample,
                warmupMs,
                durationMs,
                count,
                origin: null,
                last: null,
                intervals: [],
                runs: [],
                measuring: false,
                resolve,
                reject,
            };
        });
    }
    report(scene?: Scene) {
        const canvas = this.renderer.domElement;
        const entered = performance.getEntriesByName('museum:enter', 'mark').at(-1)?.startTime;
        return {
            timestamp: new Date().toISOString(),
            gpu: this.gpu,
            browser: navigator.userAgent,
            mode: this.mode,
            profile: this.level,
            targetFrameMs: this.targetFrameMs(),
            recentFrameTimes: this.latest,
            contextLosses: this.losses,
            devicePixelRatio,
            pixelRatio: this.renderer.getPixelRatio(),
            canvasCSS: [canvas.clientWidth, canvas.clientHeight],
            drawingBuffer: [canvas.width, canvas.height],
            readyAtMs: this.readyAt,
            clickToReadyMs:
                this.readyAt !== null && entered !== undefined && this.readyAt >= entered
                    ? this.readyAt - entered
                    : null,
            completedRoute: this.lastBenchmark?.runs.map(({ intervalsMs: _intervals, ...stats }) => stats) ?? null,
            qualityChanges: [...this.changes],
            drawCalls: this.renderer.info.render.calls,
            triangles: this.renderer.info.render.triangles,
            resources: { ...this.renderer.info.memory },
            materialTextureStorage: scene ? textureReport(scene) : null,
            openingTransfer: networkReport(this.readyAt),
        };
    }
    download(scene?: Scene) {
        const blob = new Blob([JSON.stringify({ ...this.report(scene), rawRoute: this.lastBenchmark }, null, 2)], {
            type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'museo-diagnostico.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    dispose() {
        this.disposed = true;
        this.abort('La visita terminó.');
        document.removeEventListener('visibilitychange', this.visibility);
        this.renderer.domElement.removeEventListener('webglcontextlost', this.lost);
    }
}
export const startDiagnostics = (renderer: WebGLRenderer, options?: DiagnosticOptions) =>
    new MuseumDiagnostics(renderer, options);
export const runBenchmarkRoute = (diag: MuseumDiagnostics, sample: (progress: number) => void) => diag.run(sample);
