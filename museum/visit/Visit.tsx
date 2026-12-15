import { metresPerPlanUnit } from '../world/scale';
import { useEffect, useRef, useState } from 'react';
import { ACESFilmicToneMapping, PerspectiveCamera, Raycaster, Scene, Vector2, WebGLRenderer } from 'three';
import type { TimeMode } from '../world/daylight';
import { buildWorld, poses, roomAt } from '../world';
import { ArchivePhotos } from '../editorial/ArchivePhotos';
import { archivePhotos, artistBio } from '../editorial/artistArchive';
import { gardenViews, liftZ, oliveCourtView, type Pose } from '../world/groundPlan';
import { MuseumMark, VisitLoading } from '../editorial/VisitLoading';
import { artworkById, assetUrl } from '../editorial/collection';
import {
    rendererOptions,
    runBenchmarkRoute,
    startDiagnostics,
    type QualityMode,
    type Quality,
} from '../diagnostics/gpu';
import { Controls } from './Controls';
import { FloorPlan, stopForRoom } from './FloorPlan';
import { placeCamera, sampleRoute, stops, tourDuration, type Place } from './navigation';
import './visit.css';

type Props = { mode: 'free' | 'guided'; paused: boolean; onExit: () => void; onArtwork: (id: string) => void };
type Drawer = 'map' | 'help' | 'settings' | 'artist' | 'diagnostics' | null;
const timePreference = 'byron.visit.time';
const timeLabels: Record<TimeMode, string> = { auto: 'Ciclo automático', day: 'Día', evening: 'Tarde', night: 'Noche' };
function preferredTime(): TimeMode {
    try {
        const value = localStorage.getItem(timePreference);
        if (value && Object.hasOwn(timeLabels, value)) return value as TimeMode;
    } catch {
        /* Storage is optional in a private browsing session. */
    }
    return 'auto';
}
function formatTime(seconds: number) {
    const whole = Math.max(0, Math.floor(seconds));
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}
function activeStop(progress: number) {
    for (let i = stops.length - 1; i > 0; i--) {
        if (progress >= stops[i].t) return i;
    }
    return 0;
}
const qualityModes: QualityMode[] = ['auto', 'high', 'balanced', 'light'];

export default function Visit(props: Props) {
    const mount = useRef<HTMLDivElement>(null);
    const dialog = useRef<HTMLDialogElement>(null);
    const returnFocus = useRef<HTMLElement | null>(null);
    const audio = useRef<HTMLAudioElement>(null);
    const runtime = useRef<{
        camera: PerspectiveCamera;
        controls: Controls;
        scene: Scene;
        previewTime: (mode: TimeMode) => void;
        diag: ReturnType<typeof startDiagnostics>;
    } | null>(null);
    const [attempt, retry] = useState(0);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState(false);
    const [progress, setProgress] = useState(0);
    const [room, setRoom] = useState<Place>('outside');
    const here = stopForRoom(room);
    const [timeMode, setTimeMode] = useState<TimeMode>(preferredTime);
    const [drawer, setDrawer] = useState<Drawer>(null);
    const [current, setCurrent] = useState(0);
    const [seconds, setSeconds] = useState(0);
    const [playing, setPlaying] = useState(
        () => props.mode === 'guided' && !matchMedia('(prefers-reduced-motion:reduce)').matches,
    );
    const [photoIndex, setPhotoIndex] = useState(0);
    const [byLift, setByLift] = useState(false);
    const [hint, setHint] = useState<string | null>(null);
    const [muted, setMuted] = useState(true);
    const [mode, setMode] = useState<QualityMode>('auto');
    const [report, setReport] = useState('');
    const [cut, setCut] = useState(false);
    const cutTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const travel = useRef(0);
    const state = useRef({ props, drawer, playing, timeMode });
    state.current = { props, drawer, playing, timeMode };

    useEffect(() => {
        if (drawer) dialog.current?.showModal();
        else if (dialog.current?.open) dialog.current.close();
        runtime.current?.diag.setPaused(Boolean(props.paused || drawer));
        if (props.paused || drawer) runtime.current?.controls.reset();
    }, [drawer, props.paused]);
    useEffect(() => {
        const host = mount.current!;
        let stopped = false,
            raf = 0,
            contextLost = false;
        let renderer: WebGLRenderer | undefined, diag: ReturnType<typeof startDiagnostics> | undefined;
        let world: Awaited<ReturnType<typeof buildWorld>> | undefined, controls: Controls | undefined;
        let resize: ResizeObserver | undefined;
        const events = new AbortController();
        const scene = new Scene();
        const camera = new PerspectiveCamera(56, 1, 0.06, 300);
        const raycaster = new Raycaster();
        const pointer = new Vector2();
        const params = new URLSearchParams(location.search);
        let frameTime = 0,
            lastHover = 0;
        document.addEventListener(
            'visibilitychange',
            () => {
                frameTime = 0;
            },
            { signal: events.signal },
        );
        const blocked = () =>
            state.current.drawer !== null || state.current.props.paused || document.hidden || contextLost;
        function hit(x: number, y: number) {
            if (!world) return null;
            pointer.set(x, y);
            raycaster.setFromCamera(pointer, camera);
            raycaster.far = 8;
            const first = raycaster.intersectObjects(world.targets, false)[0];
            return first?.object.userData.artworkId as string | undefined;
        }
        async function init() {
            setError(false);
            setReady(false);
            setProgress(0);
            setCurrent(0);
            setSeconds(0);
            setHint(null);
            travel.current = 0;
            const forced = params.get('quality') as QualityMode;
            const initial = qualityModes.includes(forced) ? forced : 'auto';
            // Keep thin railings and foliage legible at desktop pixel densities.
            const antialias = initial === 'high' || (initial !== 'light' && matchMedia('(pointer: fine)').matches);
            renderer = new WebGLRenderer({ ...rendererOptions, antialias });
            renderer.toneMapping = ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1;
            const canvas = renderer.domElement;
            canvas.setAttribute('aria-label', 'Vista del museo. Usa WASD para caminar y arrastra para mirar.');
            canvas.tabIndex = 0;
            host.append(canvas);
            placeCamera(camera, params.get('benchmark') === '1' ? oliveCourtView : poses.outside);
            setMode(initial);
            let activeQuality: Quality = 'balanced';
            diag = startDiagnostics(renderer, {
                mode: initial,
                onQualityChange(profile) {
                    activeQuality = profile;
                    world?.setQuality(profile);
                },
            });
            const resizeCanvas = () => {
                if (stopped || !host.clientWidth || !host.clientHeight) return;
                camera.aspect = host.clientWidth / host.clientHeight;
                camera.updateProjectionMatrix();
                renderer?.setSize(host.clientWidth, host.clientHeight, false);
            };
            resize = new ResizeObserver(resizeCanvas);
            resize.observe(host);
            resizeCanvas();
            canvas.addEventListener(
                'webglcontextlost',
                (e) => {
                    e.preventDefault();
                    contextLost = true;
                    controls?.reset();
                    if (!stopped) setError(true);
                },
                { signal: events.signal },
            );
            world = await buildWorld(scene, renderer, (fraction) => {
                if (!stopped) setProgress(fraction);
            });
            if (stopped) {
                world.dispose();
                return;
            }
            world.setQuality(activeQuality);
            world.setTimeMode(state.current.timeMode);
            controls = new Controls(
                canvas,
                camera,
                () => !blocked() && state.current.props.mode === 'free',
                (x, y) => {
                    const id = hit(x, y);
                    if (id) {
                        controls?.reset();
                        inspect(id);
                    }
                },
            );
            const device = diag;
            runtime.current = {
                camera,
                controls,
                scene,
                diag,
                previewTime(value) {
                    world!.setTimeMode(value);
                    renderer!.render(scene, camera);
                },
            };
            world.updateView(camera.position.x, camera.position.z, camera.position.y);
            renderer.render(scene, camera);
            if (contextLost) return;
            device.markReady();
            setReady(true);
            canvas.focus({ preventScroll: true });
            const draw = (time: number) => {
                if (stopped || contextLost) return;
                raf = requestAnimationFrame(draw);
                if (blocked()) {
                    frameTime = 0;
                    return;
                }
                const elapsed = frameTime ? Math.max(0, (time - frameTime) / 1000) : 0;
                frameTime = time;
                if (!device.beforeFrame(time)) {
                    if (state.current.props.mode === 'guided') {
                        if (state.current.playing) {
                            travel.current = Math.min(1, travel.current + Math.min(0.25, elapsed) / tourDuration);
                            sampleRoute(camera, travel.current);
                            if (travel.current >= 1) setPlaying(false);
                        }
                        setCurrent(activeStop(travel.current));
                        setSeconds(Math.floor(travel.current * tourDuration));
                    } else controls?.update(Math.min(0.12, elapsed));
                }
                world!.updateView(camera.position.x, camera.position.z, camera.position.y, elapsed);
                if (time - lastHover > 200) {
                    setRoom(roomAt(camera.position.x, camera.position.z, camera.position.y));
                    setByLift(
                        camera.position.x < 0 &&
                            Math.hypot(camera.position.x, camera.position.z - liftZ * metresPerPlanUnit) < 2.7,
                    );
                    setHint(hit(0, 0) ?? null);
                    lastHover = time;
                }
                renderer!.render(scene, camera);
                device.frame(time);
            };
            raf = requestAnimationFrame(draw);
            if (params.get('benchmark') === '1') {
                runBenchmarkRoute(device, (p) => sampleRoute(camera, p))
                    .then((result) => {
                        if (!stopped)
                            Object.assign(window, {
                                museumBenchmark: { ...result, diagnostics: device.report(scene) },
                            });
                    })
                    .catch((e) => {
                        if (!stopped) Object.assign(window, { museumBenchmarkError: String(e) });
                    });
            }
        }
        init().catch((err) => {
            if (!stopped) {
                console.error('Museum visit:', err);
                setError(true);
            }
        });
        return () => {
            stopped = true;
            events.abort();
            cancelAnimationFrame(raf);
            clearTimeout(cutTimer.current);
            controls?.dispose();
            diag?.dispose();
            resize?.disconnect();
            world?.dispose();
            renderer?.dispose();
            renderer?.forceContextLoss();
            renderer?.domElement.remove();
            runtime.current = null;
        };
    }, [attempt, props.mode]);

    function chooseTime(value: TimeMode) {
        setTimeMode(value);
        runtime.current?.previewTime(value);
        try {
            localStorage.setItem(timePreference, value);
        } catch {
            /* The choice still applies to this visit. */
        }
    }
    function closeDrawer() {
        setDrawer(null);
        requestAnimationFrame(() => returnFocus.current?.focus());
    }
    function openDrawer(which: Drawer) {
        if (!drawer) returnFocus.current = document.activeElement as HTMLElement;
        if (which === 'diagnostics') describe();
        runtime.current?.controls.reset();
        setDrawer(which);
    }
    function describe() {
        const r = runtime.current;
        if (r) setReport(JSON.stringify(r.diag.report(r.scene), null, 2));
    }
    function inspect(id: string) {
        const photo = archivePhotos.findIndex((_, i) => id === 'archive-photo-' + i);
        if (photo < 0) {
            state.current.props.onArtwork(id);
            return;
        }
        setPhotoIndex(photo);
        openDrawer('artist');
    }
    function go(place: Place, atLift = false, view?: Pose) {
        const r = runtime.current;
        if (!r) return;
        const stopIndex = stops.findIndex((s) => s.id === (place === 'archive' ? 'sculpture' : place));
        if (stopIndex < 0) return;
        setPlaying(false);
        closeDrawer();
        r.controls.reset();
        clearTimeout(cutTimer.current);
        const change = () => {
            placeCamera(
                r.camera,
                atLift && place === 'sculpture'
                    ? { position: [-1.2, 1.65, liftZ], target: poses.sculpture.position }
                    : (view ?? poses[place]),
            );
            travel.current = stops[stopIndex].t;
            setCurrent(stopIndex);
            setSeconds(Math.floor(travel.current * tourDuration));
            setRoom(roomAt(r.camera.position.x, r.camera.position.z, r.camera.position.y));
            setHint(null);
            setCut(false);
        };
        if (matchMedia('(prefers-reduced-motion:reduce)').matches) change();
        else {
            setCut(true);
            cutTimer.current = setTimeout(change, 165);
        }
    }
    async function toggleSound() {
        if (!audio.current) return;
        if (!muted) {
            audio.current.pause();
            setMuted(true);
        } else {
            audio.current.volume = 0.23;
            try {
                await audio.current.play();
                setMuted(false);
            } catch {
                setMuted(true);
            }
        }
    }

    return (
        <main className="visit" aria-label="Visita al museo">
            <div className="visit__canvas" ref={mount} />
            <audio ref={audio} src={assetUrl('./src/assets/audio/ambient_sound.mp3')} preload="none" loop />
            {!ready && !error && (
                <VisitLoading
                    stage={
                        progress < 0.4
                            ? 'Preparando la arquitectura…'
                            : progress < 0.9
                              ? 'Colocando las obras…'
                              : 'Iluminando la sala…'
                    }
                    progress={progress}
                />
            )}
            {!ready && !error && (
                <button className="visit__cancel" onClick={props.onExit}>
                    {props.mode === 'guided' ? 'Volver al recorrido' : 'Volver a la portada'}
                </button>
            )}
            {error && (
                <section className="visit__error" role="alert">
                    <MuseumMark />
                    <h1>La visita 3D no está disponible</h1>
                    <p>Puedes seguir explorando las obras desde la colección.</p>
                    <button onClick={() => retry((n) => n + 1)}>Reintentar</button>
                    <button onClick={props.onExit}>
                        {props.mode === 'guided' ? 'Volver al recorrido' : 'Volver a la portada'}
                    </button>
                </section>
            )}
            {ready && !error && (
                <>
                    <header className="visit__top">
                        <div className="visit__location">
                            <MuseumMark />
                            <span>
                                {room === 'outside' ? 'Exterior' : room === 'archive' ? 'Planta alta' : 'Planta baja'}
                                <strong>{here.title}</strong>
                            </span>
                        </div>
                        <nav aria-label="Controles de visita">
                            <button onClick={() => openDrawer('map')}>Plano</button>
                            <button onClick={() => openDrawer('settings')}>Ajustes</button>
                            <button onClick={() => openDrawer('help')} aria-label="Ayuda de navegación">
                                ?
                            </button>
                            <button onClick={props.onExit}>Salir</button>
                        </nav>
                    </header>
                    {props.mode === 'free' && (
                        <>
                            <span className="visit__aim" aria-hidden="true">
                                ·
                            </span>
                            <div className="visit__walk">
                                <div
                                    className="visit__pad"
                                    role="group"
                                    aria-label="Control de movimiento"
                                    onPointerDown={(e) => {
                                        e.currentTarget.setPointerCapture(e.pointerId);
                                        moveStick(e);
                                    }}
                                    onPointerMove={(e) => {
                                        if (e.currentTarget.hasPointerCapture(e.pointerId)) moveStick(e);
                                    }}
                                    onLostPointerCapture={(e) => {
                                        runtime.current?.controls.joystick(0, 0);
                                        e.currentTarget.style.removeProperty('--x');
                                        e.currentTarget.style.removeProperty('--y');
                                    }}
                                >
                                    <i />
                                </div>
                                <span className="visit__keys">
                                    W A S D <b>Caminar</b> · Arrastra para mirar
                                </span>
                            </div>
                        </>
                    )}
                    {byLift && (
                        <button
                            className="visit__lift"
                            onClick={() => go(room === 'archive' ? 'sculpture' : 'archive', true)}
                        >
                            {room === 'archive' ? 'Bajar a escultura' : 'Subir al archivo fotográfico'}
                        </button>
                    )}
                    {hint && (
                        <button className="visit__inspect" onClick={() => inspect(hint)}>
                            {hint.startsWith('archive-photo-')
                                ? 'Ver fotografía de Byron Gálvez'
                                : 'Ver obra · ' + artworkById.get(hint)?.title}
                        </button>
                    )}
                    {props.mode === 'guided' && room === 'archive' && (
                        <button className="visit__tour" onClick={() => go('sculpture')}>
                            Volver al recorrido
                        </button>
                    )}
                    {props.mode === 'guided' && room !== 'archive' && (
                        <div className="visit__tour">
                            <small>
                                Recorrido guiado · {current + 1} / {stops.length}{' '}
                                <time>
                                    {formatTime(seconds)} / {formatTime(tourDuration)}
                                </time>
                            </small>
                            <strong>{stops[current].detail}</strong>
                            <div>
                                <button
                                    disabled={current === 0 && travel.current === 0}
                                    onClick={() => go(stops[Math.max(0, current - 1)].id)}
                                >
                                    Anterior
                                </button>
                                <button
                                    onClick={() => {
                                        if (travel.current >= 1) {
                                            travel.current = 0;
                                            sampleRoute(runtime.current!.camera, 0);
                                        }
                                        setPlaying(!playing);
                                    }}
                                >
                                    {playing ? 'Pausar' : travel.current >= 1 ? 'Repetir' : 'Continuar'}
                                </button>
                                <button
                                    disabled={current === stops.length - 1}
                                    onClick={() => go(stops[Math.min(stops.length - 1, current + 1)].id)}
                                >
                                    Siguiente
                                </button>
                            </div>
                        </div>
                    )}
                    <button className="visit__audio" onClick={toggleSound} aria-pressed={!muted}>
                        {muted ? 'Activar sonido' : 'Silenciar'}
                    </button>
                </>
            )}
            <div className={'visit__fade' + (cut ? ' active' : '')} aria-hidden="true" />
            <dialog
                ref={dialog}
                className={'visit__dialog' + (drawer === 'map' ? ' visit__dialog--map' : '')}
                aria-label={
                    drawer === 'map'
                        ? 'Plano del museo'
                        : drawer === 'help'
                          ? 'Navegación'
                          : drawer === 'settings'
                            ? 'Ajustes de visita'
                            : drawer === 'artist'
                              ? 'Byron Gálvez'
                              : 'Diagnóstico gráfico'
                }
                onCancel={(e) => {
                    e.preventDefault();
                    closeDrawer();
                }}
            >
                <button className="visit__close" onClick={closeDrawer} aria-label="Cerrar">
                    ×
                </button>
                {drawer === 'map' && (
                    <>
                        <h2>Plano del museo</h2>
                        <FloorPlan
                            camera={runtime.current?.camera}
                            room={room}
                            onGo={go}
                            onGardenView={(view) => go('outside', false, gardenViews[view])}
                            onArtwork={(id) => {
                                closeDrawer();
                                props.onArtwork(id);
                            }}
                        />
                    </>
                )}
                {drawer === 'artist' && (
                    <>
                        <h2>Byron Gálvez</h2>
                        <p>1941–2009 · Mixquiahuala, Hidalgo</p>
                        <ArchivePhotos initial={photoIndex} />
                        <p>{artistBio}</p>
                        {room !== 'archive' && (
                            <button onClick={() => go('archive')}>Visitar el archivo fotográfico</button>
                        )}
                    </>
                )}
                {drawer === 'settings' && (
                    <>
                        <h2>Ajustes de visita</h2>
                        <label className="visit__setting">
                            Momento del día
                            <select value={timeMode} onChange={(e) => chooseTime(e.target.value as TimeMode)}>
                                {Object.entries(timeLabels).map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {timeMode === 'auto' && (
                            <p className="visit__setting-note">Un día completo dura seis minutos de visita.</p>
                        )}
                    </>
                )}
                {drawer === 'help' && (
                    <>
                        <h2>Dentro del museo</h2>
                        <p>
                            Camina con W, A, S y D. Mantén Mayús para correr. Arrastra para mirar. En una pantalla
                            táctil, mueve el círculo con un dedo y mira con el otro.
                        </p>
                        <p>
                            Toca una obra para abrir su ficha o el retrato de la entrada para conocer a Byron Gálvez.
                            Encontrarás el ascensor al archivo fotográfico en la sala de escultura.
                        </p>
                        <button onClick={() => openDrawer('diagnostics')}>Diagnóstico gráfico</button>
                    </>
                )}
                {drawer === 'diagnostics' && (
                    <>
                        <h2>Diagnóstico gráfico</h2>
                        <label>
                            Calidad{' '}
                            <select
                                value={mode}
                                onChange={(e) => {
                                    const m = e.target.value as QualityMode;
                                    setMode(m);
                                    runtime.current?.diag.setMode(m);
                                    describe();
                                }}
                            >
                                {qualityModes.map((m, i) => (
                                    <option key={m} value={m}>
                                        {['Automática', 'Alta', 'Equilibrada', 'Ligera'][i]}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <pre>{report}</pre>
                        <button onClick={() => runtime.current?.diag.download(runtime.current.scene)}>
                            Descargar informe
                        </button>
                    </>
                )}
            </dialog>
        </main>
    );

    function moveStick(e: React.PointerEvent<HTMLDivElement>) {
        const rect = e.currentTarget.getBoundingClientRect();
        const dx = (e.clientX - rect.left - rect.width / 2) / (rect.width * 0.36);
        const dy = (e.clientY - rect.top - rect.height / 2) / (rect.height * 0.36);
        const length = Math.max(1, Math.hypot(dx, dy));
        runtime.current?.controls.joystick(dx / length, -dy / length);
        e.currentTarget.style.setProperty('--x', String((dx / length) * 23) + 'px');
        e.currentTarget.style.setProperty('--y', String((dy / length) * 23) + 'px');
    }
}
