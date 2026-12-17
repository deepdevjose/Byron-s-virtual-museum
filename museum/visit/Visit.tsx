import { useEffect, useRef, useState } from 'react';
import { ACESFilmicToneMapping, PerspectiveCamera, Raycaster, Scene, Vector2, WebGLRenderer } from 'three';
import type { TimeMode } from '../world/daylight';
import { buildWorld, poses, roomAt, type MuseumWorld } from '../world';
import { ArchivePhotos } from '../editorial/ArchivePhotos';
import { archivePhotos, artistBio } from '../editorial/artistArchive';
import { artistEasel, courtHeight, courtZ, easelApproach, gardenViews, liftAt, liftLobbyPose, oliveCourtView, rooms, type HallId, type LiftFloor, type Pose } from '../world/groundPlan';
import { metresPerPlanUnit } from '../world/scale';
import { seats, seatWithinReach } from '../world/seats';
import { MuseumMark, VisitLoading } from '../editorial/VisitLoading';
import { assetUrl } from '../editorial/collection';
import {
    rendererOptions,
    runBenchmarkRoute,
    startDiagnostics,
    type QualityMode,
    type Quality,
} from '../diagnostics/gpu';
import { Controls } from './Controls';
import { VisitFocus } from './VisitFocus';
import { actionTitle, EaselControls, RoomGuide } from './ExhibitControls';
import { LiftRide, liftMessage, type LiftStatus } from './LiftRide';
import { FloorPlan, stopForRoom } from './FloorPlan';
import { placeCamera, sampleRoute, stops, tourDuration, type Place } from './navigation';
import './visit.css';

type Props = { mode: 'free' | 'guided'; paused: boolean; onExit: () => void; onArtwork: (id: string) => void };
type Drawer = 'map' | 'help' | 'settings' | 'artist' | 'room' | 'court' | 'diagnostics' | null;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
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
        lift: LiftRide;
        focus: VisitFocus;
        easel: MuseumWorld['easel'];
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
    const [station, setStation] = useState<'easel' | 'seat' | null>(null);
    const [easelIndex, setEaselIndex] = useState(0);
    const [turning, setTurning] = useState(false);
    const [hall, setHall] = useState<HallId>('material');
    const resumeTour = useRef(false);
    const [byLift, setByLift] = useState<LiftFloor | null>(null);
    const [liftStatus, setLiftStatus] = useState<LiftStatus | null>(null);
    const [hint, setHint] = useState<string | null>(null);
    const [nearSeat, setNearSeat] = useState<string | null>(null);
    const [muted, setMuted] = useState(true);
    const [mode, setMode] = useState<QualityMode>('auto');
    const [report, setReport] = useState('');
    const [cut, setCut] = useState(false);
    const cutTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const travel = useRef(0);
    const state = useRef({ props, drawer, playing, timeMode });
    state.current = { props, drawer, playing, timeMode };

    useEffect(() => {
        if (station === 'easel') mount.current?.parentElement?.querySelector<HTMLButtonElement>('[aria-label="Fotografía siguiente"]')?.focus({ preventScroll: true });
    }, [station]);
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
        function nearAction() {
            if (runtime.current?.focus.current) return null;
            const {x, y, z} = camera.position;
            const dx = x - artistEasel.x * metresPerPlanUnit, dz = z - artistEasel.z * metresPerPlanUnit;
            if (Math.abs(y - 1.65) < 0.45 && dz > 0.15 && Math.hypot(dx, dz) < 3.3) return 'easel';
            return seatWithinReach(x, y, z)?.id;
        }
        function hit(x: number, y: number) {
            if (!world) return null;
            pointer.set(x, y);
            camera.updateWorldMatrix(true, false);
            raycaster.setFromCamera(pointer, camera);
            raycaster.far = 8;
            const first = raycaster.intersectObjects(world.targets, false)[0];
            const call = first?.object.userData.liftCall;
            if (call && call === liftAt(camera.position.x, camera.position.y, camera.position.z)) return 'lift-call';
            const action = first?.object.userData.action as string | undefined;
            if (action?.startsWith('seat-')) return first.distance < 3.4 && !runtime.current?.focus.current ? action : null;
            if (action === 'easel' && (first.distance > 4.5 || runtime.current?.focus.current === 'seat')) return null;
            if (action) return action;
            return first?.object.userData.artworkId as string | undefined;
        }
        async function init() {
            setError(false);
            setReady(false);
            setProgress(0);
            setCurrent(0);
            setSeconds(0);
            setHint(null);
            setNearSeat(null);
            setByLift(null);
            setLiftStatus(null);
            setStation(null);
            setTurning(false);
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
            const focus = new VisitFocus(camera);
            const lift = new LiftRide(world.lift, camera, (status) => {
                setLiftStatus(status);
                if (status) {
                    const arrived = ['arriving', 'leaving', 'sealing'].includes(status.stage);
                    setRoom(arrived ? status.to : status.from);
                } else {
                    setByLift(liftAt(camera.position.x, camera.position.y, camera.position.z));
                    if (!blocked()) canvas.focus({ preventScroll: true });
                }
            });
            controls = new Controls(
                canvas,
                camera,
                () => !blocked() && !lift.active && !focus.moving &&
                    (focus.current === 'seat' || (!focus.current && state.current.props.mode === 'free')),
                (x, y, keyboard) => {
                    if (keyboard && focus.current === 'seat') { leaveStation(); return; }
                    const id = hit(x, y) ?? (keyboard ? nearAction() : null);
                    if (id) {
                        controls?.reset();
                        inspect(id);
                    }
                },
            );
            let beganOnEasel = false;
            canvas.addEventListener('pointerdown', () => { beganOnEasel = focus.current === 'easel'; }, { signal: events.signal });
            canvas.addEventListener('click', (event) => {
                if (blocked() || lift.active || focus.moving) return;
                const rect = canvas.getBoundingClientRect();
                const id = hit(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
                if (beganOnEasel && focus.current === 'easel' && id === 'easel') turnPage(1);
                else if (state.current.props.mode === 'guided' && !focus.current && id) inspect(id);
            }, { signal: events.signal });
            window.addEventListener('keydown', (event) => {
                if (blocked() || !focus.current || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
                if (event.key === 'Escape') { event.preventDefault(); leaveStation(); }
                else if (focus.current === 'easel' && ['ArrowLeft','ArrowRight'].includes(event.key)) {
                    event.preventDefault();
                    turnPage(event.key === 'ArrowRight' ? 1 : -1);
                }
            }, { signal: events.signal });
            const device = diag;
            runtime.current = {
                camera,
                controls,
                lift,
                focus,
                easel: world.easel,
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
                    if (lift.active) lift.update(elapsed);
                    else if (focus.moving) focus.update(elapsed);
                    else if (focus.current === 'seat') controls?.update(Math.min(0.12, elapsed), true);
                    else if (!focus.current && state.current.props.mode === 'guided') {
                        if (state.current.playing) {
                            travel.current = Math.min(1, travel.current + Math.min(0.25, elapsed) / tourDuration);
                            sampleRoute(camera, travel.current);
                            if (travel.current >= 1) setPlaying(false);
                        }
                        setCurrent(activeStop(travel.current));
                        setSeconds(Math.floor(travel.current * tourDuration));
                    } else if (!focus.current) controls?.update(Math.min(0.12, elapsed));
                }
                const wasTurning = world!.easel.busy;
                world!.updateView(camera.position.x, camera.position.z, camera.position.y, elapsed);
                if (wasTurning && !world!.easel.busy) setTurning(false);
                if (!lift.active && !focus.moving && focus.current !== 'easel' && time - lastHover > 160) {
                    setRoom(roomAt(camera.position.x, camera.position.z, camera.position.y));
                    setByLift(liftAt(camera.position.x, camera.position.y, camera.position.z));
                    const target = hit(0, 0);
                    const nearby = nearAction();
                    const seat = target?.startsWith('seat-') ? target : nearby?.startsWith('seat-') ? nearby : null;
                    setNearSeat(seat);
                    const suggested = target ?? nearby;
                    setHint(suggested === 'lift-call' || suggested?.startsWith('seat-') ? null : suggested ?? null);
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
        requestAnimationFrame(() => {
            const target = returnFocus.current;
            if (target?.isConnected) target.focus({ preventScroll: true });
            else mount.current?.querySelector('canvas')?.focus({ preventScroll: true });
        });
    }
    function openDrawer(which: Drawer) {
        if (!state.current.drawer) returnFocus.current = document.activeElement as HTMLElement;
        if (which === 'diagnostics') describe();
        runtime.current?.controls.reset();
        setDrawer(which);
    }
    function describe() {
        const r = runtime.current;
        if (r) setReport(JSON.stringify(r.diag.report(r.scene), null, 2));
    }
    function inspect(id: string) {
        if (id === 'lift-call') { callLift(); return; }
        if (id === 'easel' || id.startsWith('seat-')) {
            const r = runtime.current;
            if (!r || r.lift.active || r.focus.current || r.focus.moving) return;
            const seat = id === 'easel' ? undefined : seats.find(s => s.id === id);
            if (id !== 'easel' && !seat) return;
            const kind = seat ? 'seat' : 'easel';
            const distance = Math.max(2.12, 0.53 / (Math.tan(r.camera.fov * Math.PI / 360) * r.camera.aspect));
            const view: Pose = seat?.pose ?? {
                position: [artistEasel.x + 0.09, 1.55, artistEasel.z + distance / metresPerPlanUnit],
                target: [artistEasel.x, 1.08, artistEasel.z],
            };
            r.controls.reset();
            if (!r.focus.enter(kind, view, reducedMotion())) return;
            resumeTour.current = state.current.playing;
            setPlaying(false);
            setStation(kind);
            setHint(null);
            setEaselIndex(r.easel.index);
            return;
        }
        if (id.startsWith('room-')) {
            const gallery = rooms.find(r => 'room-' + r.id === id);
            if (gallery) { setHall(gallery.id); openDrawer('room'); }
            return;
        }
        if (id === 'court') { openDrawer('court'); return; }
        const photo = archivePhotos.findIndex((_, i) => id === 'archive-photo-' + i);
        if (photo < 0) {
            state.current.props.onArtwork(id);
            return;
        }
        setPhotoIndex(photo);
        openDrawer('artist');
    }
    function turnPage(step: -1 | 1) {
        const r = runtime.current;
        if (!r || r.focus.current !== 'easel' || r.easel.busy || state.current.drawer) return;
        r.easel.turn(step, reducedMotion());
        setEaselIndex(r.easel.index);
        setTurning(r.easel.busy);
    }
    function leaveStation() {
        const r = runtime.current;
        if (!r?.focus.current) return;
        r.controls.reset();
        r.focus.leave(reducedMotion());
        setStation(null);
        setPlaying(resumeTour.current);
        resumeTour.current = false;
        mount.current?.querySelector('canvas')?.focus({ preventScroll: true });
    }
    function callLift() {
        const r = runtime.current;
        if (!r || r.lift.active || r.focus.current || r.focus.moving) return;
        const { x, y, z } = r.camera.position;
        const floor = liftAt(x, y, z);
        if (!floor) return;
        clearTimeout(cutTimer.current);
        setCut(false);
        setPlaying(false);
        setHint(null);
        r.controls.reset();
        r.lift.call(floor, reducedMotion());
    }
    function go(place: Place, view?: Pose) {
        const r = runtime.current;
        if (!r) return;
        const stopIndex = stops.findIndex((s) => s.id === (place === 'archive' ? 'sculpture' : place));
        if (stopIndex < 0) return;
        r.lift.cancel();
        r.focus.clear();
        setStation(null);
        resumeTour.current = false;
        setPlaying(false);
        closeDrawer();
        r.controls.reset();
        clearTimeout(cutTimer.current);
        const change = () => {
            const guidedEasel = place === 'entry' && props.mode === 'guided' && drawer !== 'map';
            placeCamera(r.camera, view ?? (guidedEasel ? easelApproach : poses[place]));
            travel.current = stops[stopIndex].t;
            setCurrent(stopIndex);
            setSeconds(Math.floor(travel.current * tourDuration));
            setRoom(roomAt(r.camera.position.x, r.camera.position.z, r.camera.position.y));
            setByLift(liftAt(r.camera.position.x, r.camera.position.y, r.camera.position.z));
            setNearSeat(null);
            setHint(null);
            setCut(false);
        };
        if (drawer === 'map' || matchMedia('(prefers-reduced-motion:reduce)').matches) change();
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
                            <div className="visit__room">
                                <span className="visit__floor-label">
                                    {room === 'outside' ? 'Exterior' : room === 'archive' ? 'Planta alta' : 'Planta baja'}
                                </span>
                                <strong>{here.title}</strong>
                            </div>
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
                    {props.mode === 'free' && !liftStatus && !station && (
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
                    {byLift && !liftStatus && !station && (
                        <button className="visit__lift" onClick={callLift} aria-label="Llamar al ascensor">
                            <span aria-hidden="true">{byLift === 'archive' ? '↓' : '↑'}</span>
                            <strong>Llamar al ascensor</strong>
                            <small>{byLift === 'archive' ? 'Planta baja · Escultura' : 'Planta alta · Archivo fotográfico'}</small>
                        </button>
                    )}
                    <div className="visit__lift-status" role="status" aria-live="polite" aria-atomic="true">
                        {liftStatus && liftMessage(liftStatus)}
                    </div>
                    {station === 'easel' && <EaselControls index={easelIndex} busy={turning} onTurn={turnPage}
                        onBio={() => { setPhotoIndex(easelIndex); openDrawer('artist'); }} onLeave={leaveStation} />}
                    {station === 'seat' && <button className="visit__stand" onClick={leaveStation}>Levantarse de la banca</button>}
                    {nearSeat && !station && !liftStatus && <button className="visit__sit" onClick={() => inspect(nearSeat)}>Sentarse en la banca</button>}
                    {hint && !liftStatus && station !== 'easel' && (
                        <button className="visit__inspect" onClick={() => inspect(hint)}>
                            {actionTitle(hint)}
                        </button>
                    )}
                    {props.mode === 'guided' && room === 'archive' && !liftStatus && !station && (
                        <button className="visit__tour" onClick={() => go('sculpture')}>
                            Volver al recorrido
                        </button>
                    )}
                    {props.mode === 'guided' && room !== 'archive' && !liftStatus && !station && (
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
                    <button className={'visit__audio' + (station === 'easel' ? ' visit__audio--reading' : '')} onClick={toggleSound} aria-pressed={!muted}>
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
                              : drawer === 'room' ? 'Cartela de sala'
                              : drawer === 'court' ? 'Patio del olivo'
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
                            onGardenView={(view) => go('outside', gardenViews[view])}
                            onLift={(floor) => go(floor, liftLobbyPose(floor))}
                            onEasel={() => go('entry', easelApproach)}
                            onArtwork={(id) => {
                                closeDrawer();
                                props.onArtwork(id);
                            }}
                        />
                    </>
                )}
                {drawer === 'room' && <RoomGuide id={hall} onEnter={() => go(hall)}
                    onArtwork={id => { closeDrawer(); props.onArtwork(id); }} />}
                {drawer === 'court' && <>
                    <h2>Patio del olivo</h2>
                    <p>Las seis salas rodean este patio. Sobre el olivo, los anillos del tragaluz dejan entrar la luz de la plaza. Mira hacia arriba para seguir sus nervaduras.</p>
                    <button onClick={() => go('entry', { position: oliveCourtView.position, target: [0, courtHeight, courtZ] })}>Mirar el tragaluz</button>
                </>}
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
                            Toca una obra para abrir su ficha. En el patio del olivo, el caballete de madera reúne cuatro fotografías de Byron. Pasa los lienzos con las flechas y abre «Sobre Byron» para leer su semblanza.
                        </p>
                        <p>Acércate a una banca para sentarte. Puedes girar la vista mientras descansas. Selecciona una cartela junto a la puerta de una sala para descubrir sus obras. Con el teclado, apunta y pulsa E.</p>
                        <p>En la sala de escultura, pulsa la botonera del ascensor o «Llamar al ascensor» para viajar al archivo fotográfico.</p>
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
