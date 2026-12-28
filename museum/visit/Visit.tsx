import { useEffect, useRef, useState } from 'react';
import { ACESFilmicToneMapping, Group, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, type Object3D, type WebGLRenderer } from 'three';
import { daylightCycleMinutes, type TimeMode } from '../world/daylight';
import { buildWorld, poses, roomAt, type MuseumWorld } from '../world';
import { ArchivePhotos } from '../editorial/ArchivePhotos';
import { artistBio } from '../editorial/artistArchive';
import { visitArchivePhotos } from '../world/visitArchivePhotos';
import { archiveWindowView, artistEasel, courtHeight, courtZ, easelApproach, gardenViews, liftAt, liftLobbyPose, oliveCourtView, portraitMount, portraitPose, rooms, type HallId, type LiftFloor, type Pose } from '../world/groundPlan';
import { metresPerPlanUnit } from '../world/scale';
import { seats, seatWithinReach } from '../world/seats';
import { MuseumMark, VisitLoading } from '../editorial/VisitLoading';
import { artworkById, assetUrl } from '../editorial/collection';
import { PictureView, pictureFor, type Picture } from './PictureView';
import { ArtworkFilms, type FilmState } from './ArtworkFilms';
import {
    createVisitRenderer,
    runBenchmarkRoute,
    startDiagnostics,
    type QualityMode,
    type Quality,
} from '../diagnostics/gpu';
import { Controls } from './Controls';
import type { GaitFrame } from './gait';
import { VisitorBody } from './VisitorBody';
import { ReachAction } from './ReachAction';
import { MediaChoice, movementKeys, rememberMedia, rememberVisitor, savedMedia, savedVisitor, tutorialDone, visitorChoices, VisitorPicker, VisitTutorial, type TutorialStage, type VisitorChoice } from './FreeVisitIntro';
import { VisitFocus } from './VisitFocus';
import { actionTitle, EaselControls, RoomGuide } from './ExhibitControls';
import { LiftRide, liftMessage, type LiftStatus } from './LiftRide';
import { MuseumAudio } from './SceneAudio';
import { FloorPlan, stopForRoom } from './FloorPlan';
import { placeCamera, sampleRoute, stops, tourDuration, type Place } from './navigation';
import './visit.css';

type Props = { mode: 'free' | 'guided'; paused: boolean; onExit: () => void };
type Drawer = 'map' | 'help' | 'settings' | 'artist' | 'room' | 'court' | 'diagnostics' | null;
type SceneAction = { id: string; point: Vector3; object: Object3D };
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
    const audioEngine = useRef<MuseumAudio | null>(null);
    const audioRequest = useRef(0);
    const films = useRef<ArtworkFilms | null>(null);
    const held = useRef<Picture | null>(null);
    const gaze = useRef({ target: '', since: 0, dismissed: '' });
    const pictureView = useRef<PictureView | null>(null);
    const backToVisit = useRef<HTMLButtonElement>(null);
    const [picture, setPicture] = useState<Picture | null>(null);
    const [zoom, setZoom] = useState(1);
    const [imageUnavailable, setImageUnavailable] = useState(false);
    const [filmState, setFilmState] = useState<FilmState>('idle');
    const runtime = useRef<{
        camera: PerspectiveCamera;
        controls: Controls;
        lift: LiftRide;
        focus: VisitFocus;
        easel: MuseumWorld['easel'];
        scene: Scene;
        body: VisitorBody | null;
        reach: ReachAction | null;
        world: MuseumWorld;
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
    const pendingPage = useRef<-1 | 1 | null>(null);
    const [hall, setHall] = useState<HallId>('material');
    const resumeTour = useRef(false);
    const [byLift, setByLift] = useState<LiftFloor | null>(null);
    const [liftStatus, setLiftStatus] = useState<LiftStatus | null>(null);
    const [hint, setHint] = useState<string | null>(null);
    const [nearSeat, setNearSeat] = useState<string | null>(null);
    const [muted, setMuted] = useState(true);
    const [soundChoice, setSoundChoice] = useState(() => savedMedia('sound') === null || savedMedia('video') === null);
    const [videoAllowed, setVideoAllowed] = useState(() => savedMedia('video') === 'on');
    const [soundStarting, setSoundStarting] = useState(false);
    const [soundError, setSoundError] = useState(false);
    const free = props.mode === 'free';
    const [visitor, setVisitor] = useState<VisitorChoice>(() => savedVisitor() ?? 'woman');
    const [choosingVisitor, setChoosingVisitor] = useState(() => free && !savedVisitor());
    const [touch] = useState(() => matchMedia('(hover: none) and (pointer: coarse)').matches);
    const [tutorial, setTutorial] = useState<TutorialStage>(() => free && !tutorialDone() ? (touch ? 'look' : 'capture') : 'done');
    const [practiceKeys, setPracticeKeys] = useState<ReadonlySet<string>>(() => new Set());
    const practice = useRef({ step: tutorial, look: 0, keys: new Set<string>() });
    const [pointerLocked, setPointerLocked] = useState(false);
    const [worldHint, setWorldHint] = useState('');
    const [interacting, setInteracting] = useState(false);
    const [mode, setMode] = useState<QualityMode>('auto');
    const [report, setReport] = useState('');
    const [cut, setCut] = useState(false);
    const cutTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const travel = useRef(0);
    const state = useRef({ props, drawer, playing, timeMode, choosingVisitor, soundChoice, videoAllowed, muted, visitor });
    state.current = { props, drawer, playing, timeMode, choosingVisitor, soundChoice, videoAllowed, muted, visitor };

    useEffect(() => {
        const player = new ArtworkFilms(next => {
            setFilmState(next);
            audioEngine.current?.setArtworkPlaying(next === 'playing');
        });
        films.current = player;
        player.element.className = 'visit__film';
        player.element.setAttribute('aria-label', 'Animación de la obra');
        mount.current!.append(player.element);
        player.setPermission(!state.current.soundChoice && state.current.videoAllowed, !state.current.muted);
        if (!state.current.soundChoice && savedMedia('sound') === 'on') void enableSound(false);
        return () => {
            player.dispose();
            player.element.remove();
            films.current = null;
            audioRequest.current++;
            audioEngine.current?.dispose();
            audioEngine.current = null;
        };
    }, []);
    useEffect(() => { films.current?.setMuted(muted); }, [muted]);
    useEffect(() => {
        if (picture) backToVisit.current?.focus({ preventScroll: true });
    }, [picture]);
    useEffect(() => {
        if (ready && !soundChoice && !choosingVisitor) mount.current?.querySelector('canvas')?.focus({ preventScroll: true });
    }, [ready, soundChoice, choosingVisitor]);
    useEffect(() => {
        if (station === 'easel' && !pointerLocked) mount.current?.parentElement?.querySelector<HTMLButtonElement>('[aria-label="Fotografía siguiente"]')?.focus({ preventScroll: true });
    }, [station, pointerLocked]);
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
        let body: VisitorBody | null = null, reach: ReachAction | null = null;
        let resize: ResizeObserver | undefined;
        const events = new AbortController();
        const scene = new Scene();
        const camera = new PerspectiveCamera(56, 1, 0.15, 300);
        const raycaster = new Raycaster();
        const pointer = new Vector2();
        const params = new URLSearchParams(location.search);
        let frameTime = 0,
            lastHover = 0;
        document.addEventListener(
            'visibilitychange',
            () => {
                frameTime = 0;
                gaze.current.target = '';
            },
            { signal: events.signal },
        );
        const blocked = () =>
            state.current.drawer !== null || state.current.props.paused || document.hidden || contextLost;
        const armed = () => !state.current.choosingVisitor && !state.current.soundChoice;
        function nearAction() {
            if (runtime.current?.focus.current) return null;
            const {x, y, z} = camera.position;
            const dx = x - artistEasel.x * metresPerPlanUnit, dz = z - artistEasel.z * metresPerPlanUnit;
            if (Math.abs(y - 1.65) < 0.45 && dz > 0.15 && Math.hypot(dx, dz) < 3.3) return 'easel';
            return seatWithinReach(x, y, z)?.id;
        }
        function hit(x: number, y: number): SceneAction | null {
            if (!world) return null;
            pointer.set(x, y);
            camera.updateWorldMatrix(true, false);
            raycaster.setFromCamera(pointer, camera);
            raycaster.far = 13;
            const first = raycaster.intersectObjects(world.targets, false)[0];
            if (!first) return null;
            const { object, point } = first;
            const data = object.userData;
            // Only the portrait has a longer viewing distance on narrow screens.
            if (first.distance > 8 && data.artworkId !== portraitMount.id) return null;
            const call = data.liftCall;
            const id = call === liftAt(camera.position.x, camera.position.y, camera.position.z) && call ?
                'lift-call' : data.action ?? data.artworkId;
            if (typeof id !== 'string') return null;
            if (id.startsWith('seat-') && (first.distance >= 3.4 || runtime.current?.focus.current)) return null;
            if (id === 'easel' && (first.distance > 4.5 || runtime.current?.focus.current === 'seat')) return null;
            if (typeof data.reach === 'number' && first.distance > data.reach) return null;
            return { id, point, object };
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
            setPointerLocked(false);
            setInteracting(false);
            setWorldHint('');
            pendingPage.current = null;
            travel.current = 0;
            const forced = params.get('quality') as QualityMode;
            const initial = qualityModes.includes(forced) ? forced : 'auto';
            renderer = createVisitRenderer(initial);
            renderer.toneMapping = ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1;
            const canvas = renderer.domElement;
            canvas.setAttribute('aria-label', 'Vista del museo. Pulsa E para interactuar con lo que apunta el cursor.');
            canvas.tabIndex = 0;
            host.append(canvas);
            pictureView.current = new PictureView(renderer, setZoom, () => setImageUnavailable(true));
            placeCamera(camera, params.get('benchmark') === '1' ? oliveCourtView : poses.outside);
            setMode(initial);
            let activeQuality: Quality = 'balanced';
            diag = startDiagnostics(renderer, {
                mode: initial,
                onQualityChange(profile) {
                    if (profile === activeQuality) return;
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
                    if (held.current) leavePicture();
                    controls?.reset();
                    silence(false);
                    if (!stopped) setError(true);
                },
                { signal: events.signal },
            );
            world = await buildWorld(scene, renderer, (fraction) => {
                if (!stopped) setProgress(fraction);
            }, (voice, x, y, z) => audioEngine.current?.animalSound(voice, x, y, z));
            if (stopped) {
                world.dispose();
                return;
            }
            world.setQuality(activeQuality);
            world.setTimeMode(state.current.timeMode);
            if (free && params.get('benchmark') !== '1') {
                body = new VisitorBody(camera, state.current.visitor);
                reach = new ReachAction(camera, body, world.surfaceAt);
                scene.add(body.group);
            }
            const focus = new VisitFocus(camera);
            const lift = new LiftRide(world.lift, camera, (status) => {
                setLiftStatus(status);
                audioEngine.current?.updateLift(status);
                if (status) {
                    const arrived = ['arriving', 'leaving', 'sealing'].includes(status.stage);
                    setRoom(arrived ? status.to : status.from);
                    if (status.stage === 'sealing' && !blocked()) canvas.focus({ preventScroll: true });
                } else {
                    setByLift(liftAt(camera.position.x, camera.position.y, camera.position.z));
                }
            });
            controls = new Controls(
                canvas,
                camera,
                () => !blocked() && !held.current && !lift.controlsPassenger && !focus.moving && !reach?.busy && !world?.easel.busy &&
                    (free ? armed() : focus.current === 'seat'),
                (x, y, keyboard) => {
                    if (keyboard && focus.current === 'seat') { leaveStation(); return; }
                    const target = hit(x, y);
                    if (focus.current === 'easel') {
                        if (target?.id === 'easel') turnPage(target.object.worldToLocal(target.point.clone()).x < -0.17 ? -1 : 1);
                        else if (keyboard) turnPage(1);
                        return;
                    }
                    const id = target?.id ?? (keyboard ? nearAction() : null);
                    if (id) {
                        controls?.reset(false);
                        inspect(id, target);
                    }
                },
                world.surfaceAt,
                free ? {
                    lockOnClick: !touch,
                    capture: () => { if (practice.current.step === 'capture') advanceTutorial('look'); },
                    lock: setPointerLocked,
                    look: (distance) => {
                        if (practice.current.step !== 'look') return;
                        practice.current.look += distance;
                        if (practice.current.look >= 12) advanceTutorial('move');
                    },
                    move: (key) => {
                        if (practice.current.step !== 'move') return;
                        if (key === 'touch') advanceTutorial('done');
                        else if (movementKeys.some((code) => key === code) && !practice.current.keys.has(key)) {
                            practice.current.keys.add(key);
                            setPracticeKeys(new Set(practice.current.keys));
                            if (practice.current.keys.size === movementKeys.length) advanceTutorial('done');
                        }
                    },
                } : undefined,
            );
            if (!free) canvas.addEventListener('click', (event) => {
                if (blocked() || held.current || !armed() || lift.controlsPassenger || focus.moving) return;
                const rect = canvas.getBoundingClientRect();
                const target = hit(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
                if (focus.current === 'easel' && target?.id === 'easel') turnPage(1);
                else if (!focus.current && target) inspect(target.id, target);
            }, { signal: events.signal });
            window.addEventListener('keydown', (event) => {
                if (held.current && event.key === 'Escape') {
                    event.preventDefault();
                    leavePicture();
                    return;
                }
                if (blocked() || !focus.current || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
                if (event.key === 'Escape' && !controls?.isLocked && !reach?.busy) { event.preventDefault(); leaveStation(); }
                else if (free && focus.current === 'easel' && event.code === 'KeyS') leaveStation();
                else if (focus.current === 'easel' && ['ArrowLeft','ArrowRight'].includes(event.key)) {
                    event.preventDefault();
                    turnPage(event.key === 'ArrowRight' ? 1 : -1);
                }
            }, { signal: events.signal });
            const device = diag;
            function sampleSound(elapsed: number, gait: GaitFrame | 'guided' | null = null) {
                audioEngine.current?.update(camera, elapsed, {
                    room: roomAt(camera.position.x, camera.position.z, camera.position.y),
                    gait,
                    doorOpening: world!.doorOpening,
                    night: world!.nightAmount,
                });
            }
            runtime.current = {
                camera,
                controls,
                lift,
                focus,
                easel: world.easel,
                scene,
                body,
                reach,
                world,
                diag,
                previewTime(value) {
                    world!.setTimeMode(value);
                    sampleSound(0);
                    renderer!.render(scene, camera);
                },
            };
            world.updateView(camera.position.x, camera.position.z, camera.position.y);
            body?.update(0);
            renderer.render(scene, camera);
            if (contextLost) return;
            device.markReady();
            setReady(true);
            let wasInteracting = false;
            const draw = (time: number) => {
                if (stopped || contextLost) return;
                raf = requestAnimationFrame(draw);
                if (blocked()) {
                    gaze.current.target = '';
                    if (frameTime) sampleSound(0);
                    frameTime = 0;
                    return;
                }
                const elapsed = frameTime ? Math.max(0, (time - frameTime) / 1000) : 0;
                frameTime = time;
                if (held.current) {
                    pictureView.current?.render();
                    return;
                }
                const startX = camera.position.x, startZ = camera.position.z;
                const scriptedWalk = reach?.busy || lift.controlsPassenger;
                let gait: GaitFrame | 'guided' | null = null;
                const measuring = device.beforeFrame(time);
                if (!measuring) lift.update(elapsed);
                // The landing doors can finish closing while the visitor walks away.
                if (!measuring && !lift.controlsPassenger) {
                    if (reach?.busy) reach.update(elapsed);
                    else if (focus.moving) {
                        focus.update(elapsed);
                        if (!focus.moving && pendingPage.current) {
                            const page = pendingPage.current;
                            pendingPage.current = null;
                            turnPage(page);
                        }
                    }
                    else if (focus.current && (free || focus.current === 'seat')) controls?.update(Math.min(0.12, elapsed), true);
                    else if (!focus.current && state.current.props.mode === 'guided') {
                        if (armed() && state.current.playing) {
                            gait = 'guided';
                            travel.current = Math.min(1, travel.current + Math.min(0.25, elapsed) / tourDuration);
                            sampleRoute(camera, travel.current);
                            if (travel.current >= 1) setPlaying(false);
                        }
                        setCurrent(activeStop(travel.current));
                        setSeconds(Math.floor(travel.current * tourDuration));
                    } else if (!focus.current && armed()) {
                        gait = controls?.update(Math.min(0.12, elapsed)) ?? null;
                    }
                }
                const wasTurning = world!.easel.busy;
                world!.updateView(camera.position.x, camera.position.z, camera.position.y, elapsed, audioEngine.current?.pulse ?? 0);
                if (body) {
                    const { x, y, z } = camera.position;
                    const floor = lift.controlsPassenger ? undefined : world!.surfaceAt(x, z, y) ?? undefined;
                    const scriptedDistance = scriptedWalk ? Math.hypot(x - startX, z - startZ) : 0;
                    const scriptedSpeed = scriptedDistance / Math.max(elapsed, 0.001);
                    const speed = scriptedSpeed < 4.6 ? scriptedSpeed : 0;
                    const motion = gait && gait !== 'guided' ? gait : { speed, footfall: 0 };
                    body.update(elapsed, { ...motion, floor, seated: focus.current === 'seat' });
                    if (speed > 0.1) gait = 'guided';
                }
                sampleSound(elapsed, gait);
                if (!reach && wasTurning && !world!.easel.busy) setTurning(false);
                const acting = free && (Boolean(reach?.busy) || lift.controlsPassenger || world!.easel.busy);
                if (acting !== wasInteracting) {
                    wasInteracting = acting;
                    setInteracting(acting);
                }
                if (!lift.controlsPassenger && !focus.moving && time - lastHover > 120) {
                    setRoom(roomAt(camera.position.x, camera.position.z, camera.position.y));
                    setByLift(liftAt(camera.position.x, camera.position.y, camera.position.z));
                    const hitTarget = hit(0, 0);
                    const target = hitTarget?.id;
                    const dwell = gaze.current;
                    const animated = armed() && !measuring && !acting && focus.current !== 'easel' && films.current?.allowed
                        && target && artworkById.get(target)?.video ? target : '';
                    if (dwell.dismissed !== animated) dwell.dismissed = '';
                    if (animated !== dwell.target) {
                        dwell.target = animated;
                        dwell.since = time;
                    } else if (animated && !dwell.dismissed && time - dwell.since >= 1000) {
                        inspect(animated, hitTarget);
                    }
                    const nearby = nearAction();
                    const seat = target?.startsWith('seat-') ? target : nearby?.startsWith('seat-') ? nearby : null;
                    setNearSeat(seat);
                    const suggested = target ?? nearby;
                    const special = suggested?.startsWith('visitor-') || suggested?.startsWith('pet-');
                    setHint(special || suggested === 'lift-call' || suggested?.startsWith('seat-') ? null : suggested ?? null);
                    setWorldHint(target && (!focus.current || target === 'easel') ?
                        (target === 'easel' && focus.current === 'easel' ? 'Pasar lienzo' :
                         target === 'lift-call' ? 'Presionar botón' : hitTarget.object.userData.label ?? actionTitle(target)) : '');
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
                silence(false);
                setError(true);
            }
        });
        return () => {
            stopped = true;
            events.abort();
            cancelAnimationFrame(raf);
            clearTimeout(cutTimer.current);
            if (held.current) leavePicture();
            pictureView.current?.dispose();
            pictureView.current = null;
            controls?.dispose();
            reach?.dispose();
            body?.dispose();
            diag?.dispose();
            resize?.disconnect();
            world?.dispose();
            renderer?.dispose();
            renderer?.forceContextLoss();
            renderer?.domElement.remove();
            runtime.current = null;
        };
    }, [attempt, props.mode]);

    function advanceTutorial(step: TutorialStage) {
        practice.current.step = step;
        setTutorial(step);
        if (step === 'done') tutorialDone(true);
    }
    function chooseVisitor(choice: VisitorChoice) {
        setVisitor(choice);
        runtime.current?.body?.setAvatar(choice);
        rememberVisitor(choice);
    }
    function confirmVisitor() {
        chooseVisitor(visitor);
        setChoosingVisitor(false);
    }
    function actionLocked() {
        const r = runtime.current;
        return Boolean(r && free && (r.reach?.busy || r.easel.busy || r.lift.controlsPassenger));
    }
    function exitVisit() {
        if (!actionLocked()) props.onExit();
    }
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
        if (actionLocked()) return;
        if (!state.current.drawer) returnFocus.current = document.activeElement as HTMLElement;
        if (which === 'diagnostics') describe();
        runtime.current?.controls.reset();
        setDrawer(which);
    }
    function describe() {
        const r = runtime.current;
        if (r) setReport(JSON.stringify(r.diag.report(r.scene), null, 2));
    }
    function setVideoPermission(allowed: boolean, audioAllowed: boolean) {
        films.current?.setPermission(allowed, audioAllowed, true);
    }
    function openPicture(id: string) {
        const selected = pictureFor(id);
        const r = runtime.current;
        if (!selected || !r || !pictureView.current || held.current) return;
        if (state.current.drawer) setDrawer(null);
        clearTimeout(cutTimer.current);
        setCut(false);
        r.controls.reset();
        held.current = selected;
        setImageUnavailable(false);
        gaze.current.dismissed = id;
        pictureView.current.open(selected, r.world.pictureTextures.get(id));
        setPicture(selected);
        if (selected.video && films.current?.allowed) films.current.open(selected.video);
    }
    function leavePicture() {
        if (!held.current) return;
        gaze.current.dismissed = held.current.id;
        held.current = null;
        pictureView.current?.close();
        films.current?.close();
        setPicture(null);
        mount.current?.querySelector('canvas')?.focus({ preventScroll: true });
    }
    function inspect(id: string, hit?: SceneAction | null) {
        if (actionLocked()) return;
        if (id === 'lift-call') { callLift(); return; }
        if (hit && (id.startsWith('visitor-') || id.startsWith('pet-'))) {
            const r = runtime.current;
            if (!r?.reach || r.focus.current || r.focus.moving) return;
            const data = hit.object.userData;
            r.controls.reset(false);
            if (id.startsWith('pet-')) {
                const pet = r.world.pet(id);
                if (!pet) return;
                const target = data.touchAnchor?.getWorldPosition(new Vector3()) ?? hit.point;
                if (!r.reach.begin({ gesture: 'pet', target, ...pet })) pet.release();
            } else {
                const prop = id === 'visitor-book' ? 'book' : id === 'visitor-tea' ? 'tea' : 'water';
                const contact = data.contactObject ?? hit.object;
                const target = contact.userData.contact?.isVector3 ? contact.localToWorld(contact.userData.contact.clone()) : hit.point;
                const display = data.handProp instanceof Group ? data.handProp : null;
                r.reach.begin({ gesture: prop === 'book' ? 'read' : 'drink', target, prop: display ?? prop,
                    contact: () => { if (display) display.visible = false; },
                    release: () => { if (display) display.visible = true; } });
            }
            return;
        }
        if (id === 'easel' || id.startsWith('seat-')) {
            const r = runtime.current;
            if (!r || r.lift.controlsPassenger || r.focus.current || r.focus.moving) return;
            const seat = id === 'easel' ? undefined : seats.find(s => s.id === id);
            if (id !== 'easel' && !seat) return;
            const kind = seat ? 'seat' : 'easel';
            const distance = artistEasel.scale * Math.max(free ? 1.33 : 2.12, 0.53 / (Math.tan(r.camera.fov * Math.PI / 360) * r.camera.aspect));
            const view: Pose = seat?.pose ?? {
                position: [artistEasel.x + 0.09, 1.55, artistEasel.z + distance / metresPerPlanUnit],
                target: [artistEasel.x, 1.08 * artistEasel.scale, artistEasel.z],
            };
            r.controls.reset(!free);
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
        const photo = visitArchivePhotos.findIndex((_, i) => id === 'archive-photo-' + i);
        if (photo < 0) {
            openPicture(id);
            return;
        }
        setPhotoIndex(photo);
        openDrawer('artist');
    }
    function turnPage(step: -1 | 1) {
        const r = runtime.current;
        if (!r || r.focus.current !== 'easel' || r.easel.busy || r.reach?.busy || state.current.drawer) return;
        if (r.reach && r.focus.moving) {
            if (!pendingPage.current) pendingPage.current = step;
            setTurning(true);
            return;
        }
        const turn = () => {
            r.easel.turn(step, reducedMotion());
            setEaselIndex(r.easel.index);
            if (!r.reach) setTurning(r.easel.busy);
        };
        if (r.reach) {
            r.controls.reset(false);
            const started = r.reach.begin({ gesture: 'page', target: r.easel.grip(step), contact: turn,
                objectBusy: () => r.easel.busy, finish: () => setTurning(false) });
            if (started) setTurning(true);
        } else turn();
    }
    function leaveStation() {
        const r = runtime.current;
        if (!r?.focus.current || actionLocked()) return;
        pendingPage.current = null;
        r.controls.reset(!free);
        r.focus.leave(reducedMotion());
        setStation(null);
        setPlaying(resumeTour.current);
        resumeTour.current = false;
        mount.current?.querySelector('canvas')?.focus({ preventScroll: true });
    }
    function callLift() {
        const r = runtime.current;
        if (!r || r.lift.active || r.focus.current || r.focus.moving || actionLocked()) return;
        const { x, y, z } = r.camera.position;
        const floor = liftAt(x, y, z);
        if (!floor) return;
        clearTimeout(cutTimer.current);
        setCut(false);
        setPlaying(false);
        setHint(null);
        r.controls.reset(!free);
        if (r.reach) {
            const button = r.world.lift.callButton(floor);
            r.reach.begin({ gesture: 'press', target: button.localToWorld(new Vector3(-0.014, 0, 0)),
                contact: () => r.world.lift.press(floor), finish: () => r.lift.call(floor, reducedMotion()) });
        } else r.lift.call(floor, reducedMotion());
    }
    function go(place: Place, view?: Pose) {
        const r = runtime.current;
        if (!r || actionLocked()) return;
        const stopIndex = stops.findIndex((s) => s.id === (place === 'archive' ? 'gallery' : place));
        if (stopIndex < 0) return;
        r.lift.cancel();
        r.focus.clear();
        setStation(null);
        pendingPage.current = null;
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
            setWorldHint('');
            setCut(false);
        };
        if (drawer === 'map' || matchMedia('(prefers-reduced-motion:reduce)').matches) change();
        else {
            setCut(true);
            cutTimer.current = setTimeout(change, 165);
        }
    }
    function chooseVideo(allowed: boolean, audioAllowed: boolean) {
        rememberMedia('video', allowed);
        setVideoAllowed(allowed);
        setVideoPermission(allowed, audioAllowed);
    }

    function confirmMedia(sound: boolean, video: boolean) {
        chooseVideo(video, sound);
        if (sound) void enableSound();
        else silence();
        setSoundChoice(false);
    }

    function silence(remember = true) {
        audioRequest.current++;
        audioEngine.current?.disable();
        if (remember) rememberMedia('sound', false);
        setMuted(true);
        setSoundStarting(false);
        setSoundError(false);
    }
    async function enableSound(remember = true) {
        if (!audio.current || (!remember && navigator.userActivation?.hasBeenActive === false)) return;
        const request = ++audioRequest.current;
        if (remember) rememberMedia('sound', true);
        setSoundStarting(true);
        setSoundError(false);
        let enabled = false;
        try {
            audioEngine.current ??= new MuseumAudio(audio.current);
            enabled = await audioEngine.current.enable();
        } catch {
            /* The visual visit is still available. */
        }
        if (request !== audioRequest.current) return;
        setMuted(!enabled);
        setSoundStarting(false);
        setSoundError(!enabled);
    }

    return (
        <main className={'visit' + (picture ? ' visit--picture' : '')} data-film={filmState} aria-label="Visita al museo">
            <div className="visit__canvas" ref={mount} inert={soundChoice || choosingVisitor} />
            <audio ref={audio} src={assetUrl('./src/assets/audio/ambient_sound.mp3')} preload="none" loop />
            {!error && (soundChoice || choosingVisitor) && (
                <div className="visit__intro">
                    {soundChoice ? <MediaChoice onConfirm={confirmMedia} /> :
                        <VisitorPicker choice={visitor} onChoice={setVisitor} onConfirm={confirmVisitor} />}
                    <button className="visit__intro-exit" type="button" onClick={exitVisit}>
                        {free ? 'Volver a la portada' : 'Volver al recorrido'}
                    </button>
                </div>
            )}
            {!ready && !error && !soundChoice && !choosingVisitor && (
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
            {!ready && !error && !soundChoice && !choosingVisitor && (
                <button className="visit__cancel" onClick={exitVisit}>
                    {props.mode === 'guided' ? 'Volver al recorrido' : 'Volver a la portada'}
                </button>
            )}
            {error && (
                <section className="visit__error" role="alert">
                    <MuseumMark />
                    <h1>La visita 3D no está disponible</h1>
                    <p>Puedes seguir explorando las obras desde la colección.</p>
                    <button onClick={() => {
                        retry((n) => n + 1);
                        if (!state.current.soundChoice && savedMedia('sound') === 'on') void enableSound(false);
                    }}>Reintentar</button>
                        <button onClick={exitVisit}>
                        {props.mode === 'guided' ? 'Volver al recorrido' : 'Volver a la portada'}
                    </button>
                </section>
            )}
            {ready && !error && picture && <section className="visit__picture-tools" aria-label="Detalle de la obra">
                <div className="visit__picture-caption">
                    <h2>{picture.title}</h2>
                    <span role="status">{filmState === 'error' ? 'El video no pudo cargarse.' : filmState === 'loading' ? 'Cargando video…' :
                        filmState === 'blocked' ? 'Pulsa reproducir para iniciar el video.' : imageUnavailable ? 'No se pudo cargar la imagen.' : ''}</span>
                </div>
                {filmState !== 'playing' && <div className="visit__zoom" role="group" aria-label="Zoom del cuadro">
                    <button aria-label="Alejar" disabled={zoom <= 1} onClick={() => pictureView.current?.setZoom(zoom / 1.5)}>−</button>
                    <output>{Math.round(zoom * 100)} %</output>
                    <button aria-label="Acercar" disabled={zoom >= 6} onClick={() => pictureView.current?.setZoom(zoom * 1.5)}>+</button>
                </div>}
                {picture.video && videoAllowed && ['blocked', 'error', 'ended'].includes(filmState) &&
                    <button onClick={() => films.current?.open(picture.video!)}>Reproducir video</button>}
                <button ref={backToVisit} onClick={leavePicture}>Volver al recorrido</button>
            </section>}
            {ready && !error && !soundChoice && !choosingVisitor && rooms.some(chapter => chapter.id === room) && (
                <span className="visit__chapter-arrival" key={room} role="status">{here.title}</span>
            )}
            {ready && !error && !picture && !soundChoice && !choosingVisitor && (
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
                            <button disabled={interacting || choosingVisitor} onClick={() => openDrawer('map')}>Plano</button>
                            <button disabled={interacting || choosingVisitor} onClick={() => openDrawer('settings')}>Ajustes</button>
                            <button disabled={interacting || choosingVisitor} onClick={() => openDrawer('help')} aria-label="Ayuda de navegación">
                                ?
                            </button>
                            <button disabled={interacting} onClick={exitVisit}>Salir</button>
                        </nav>
                    </header>
                    {free && (!liftStatus || liftStatus.stage === 'sealing') && !choosingVisitor && !soundChoice && (
                        <>
                            <span className="visit__aim" data-active={Boolean(worldHint && !interacting)} aria-hidden="true">
                                {worldHint && !interacting && (!hint || pointerLocked || station === 'easel') && <small>{worldHint}{pointerLocked ? ' · Clic o E' : touch ? ' · Toca' : ''}</small>}
                            </span>
                            {!station && !interacting && <div className="visit__walk">
                                <div
                                    className="visit__pad"
                                    role="group"
                                    aria-label="Control de movimiento"
                                    onPointerDown={(e) => {
                                        if (actionLocked()) return;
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
                                {tutorial === 'done' && <span className="visit__keys">
                                    W A S D <b>Caminar</b> · {pointerLocked ? 'Esc para soltar el ratón' : 'Clic para fijar el ratón'}
                                </span>}
                            </div>}
                            {tutorial !== 'done' && <VisitTutorial step={tutorial} pressed={practiceKeys} locked={pointerLocked} touch={touch} />}
                        </>
                    )}
                    {byLift && !liftStatus && !station && !pointerLocked && (
                        <button className="visit__lift" disabled={interacting} onClick={callLift} aria-label="Llamar al ascensor">
                            <span aria-hidden="true">{byLift === 'archive' ? '↓' : '↑'}</span>
                            <strong>Llamar al ascensor</strong>
                            <small>{byLift === 'archive' ? 'Planta baja · Mujeres' : 'Planta alta · Archivo fotográfico'}</small>
                        </button>
                    )}
                    <div className="visit__lift-status" role="status" aria-live="polite" aria-atomic="true">
                        {liftStatus && liftMessage(liftStatus)}
                    </div>
                    {station === 'easel' && <EaselControls index={easelIndex} busy={turning || interacting} worldControls={pointerLocked} onTurn={turnPage}
                        onBio={() => { setPhotoIndex(easelIndex); openDrawer('artist'); }} onLeave={leaveStation} />}
                    {station === 'seat' && !pointerLocked && <button className="visit__stand" onClick={leaveStation}>Levantarse de la banca</button>}
                    {nearSeat && !station && !liftStatus && !pointerLocked && <button className="visit__sit" onClick={() => inspect(nearSeat)}>Sentarse en la banca</button>}
                    {hint && !liftStatus && station !== 'easel' && !pointerLocked && !interacting && (
                        <button className="visit__inspect" onClick={() => inspect(hint)}>
                            {actionTitle(hint)}
                        </button>
                    )}
                    {props.mode === 'guided' && room === 'archive' && !liftStatus && !station && (
                        <div className="visit__tour visit__archive-tour" role="group" aria-label="Recorrido por el archivo">
                            <button onClick={() => go('archive', byLift ? archiveWindowView : poses.archive)}>
                                {byLift ? 'Mirar por el ventanal' : 'Volver a las fotografías'}
                            </button>
                            <button onClick={() => go('gallery')}>Volver al recorrido</button>
                        </div>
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
                    {!soundChoice && !choosingVisitor && <button
                        className={'visit__audio' + (station === 'easel' ? ' visit__audio--reading' : '')}
                        onClick={() => muted && !soundStarting ? void enableSound() : silence()}
                        aria-pressed={!muted || soundStarting}
                    >
                        {muted && !soundStarting ? 'Activar sonido' : 'Silenciar'}
                    </button>}
                    {soundError && <p className="visit__sound-error" role="status">El sonido no se pudo iniciar. Puedes intentarlo de nuevo.</p>}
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
                              : drawer === 'room' ? 'Cartela del recorrido'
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
                            onPortrait={() => go('entry', portraitPose)}
                            onArtwork={openPicture}
                        />
                    </>
                )}
                {drawer === 'room' && <RoomGuide id={hall} onEnter={() => go(hall)}
                    onArtwork={openPicture} />}
                {drawer === 'court' && <>
                    <h2>Patio del olivo</h2>
                    <p>Desde el caballete, deja el olivo a tu izquierda y rodea las tres esculturas. A la derecha empieza Música. Sigue la línea de latón por Abstracción, Mujeres y Luces para volver al patio.</p>
                    <button onClick={() => go('entry', portraitPose)}>Ir al retrato de Byron Gálvez</button>
                    <button onClick={() => go('entry', { position: oliveCourtView.position, target: [0, courtHeight, courtZ] })}>Mirar el tragaluz</button>
                </>}
                {drawer === 'artist' && (
                    <>
                        <h2>Byron Gálvez</h2>
                        <p>1941–2009 · Mixquiahuala, Hidalgo</p>
                        <ArchivePhotos initial={photoIndex} photos={visitArchivePhotos} />
                        <p>{artistBio}</p>
                        {room !== 'archive' && (
                            <button onClick={() => go('archive')}>Visitar el archivo fotográfico</button>
                        )}
                    </>
                )}
                {drawer === 'settings' && (
                    <>
                        <h2>Ajustes de visita</h2>
                        <label className="visit__setting visit__setting--check">
                            <input type="checkbox" checked={videoAllowed} onChange={(event) => chooseVideo(event.target.checked, !muted)} />
                            Reproducir videos de las obras
                        </label>
                        {free && <label className="visit__setting">
                            Personaje
                            <select value={visitor} onChange={(event) => chooseVisitor(event.target.value as VisitorChoice)}>
                                {visitorChoices.map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
                            </select>
                        </label>}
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
                            <p className="visit__setting-note">Un día completo dura {daylightCycleMinutes} minutos de visita.</p>
                        )}
                    </>
                )}
                {drawer === 'help' && (
                    <>
                        <h2>Dentro del museo</h2>
                        <p>Haz clic dentro de la vista para fijar el ratón y pulsa Esc para soltarlo. Camina con W, A, S y D. Mantén Mayús para correr. En una pantalla táctil, usa el círculo para moverte y arrastra para mirar.</p>
                        <p>Acércate a un objeto, apúntalo con el punto central y haz clic o pulsa E. Así puedes pasar los lienzos del caballete, llamar al ascensor, leer la biografía o acariciar a los animales del jardín.</p>
                        <p>Selecciona un cuadro para acercarte a su textura. Usa la rueda, dos dedos o los botones de zoom y arrastra para recorrer la imagen. Si activaste el video, basta con mirar una obra animada durante un segundo.</p>
                        <p>El plano te lleva a cada capítulo del pasillo. Acércate a una banca para sentarte y pulsa E para levantarte.</p>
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
