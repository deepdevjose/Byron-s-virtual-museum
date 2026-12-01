import { createElement, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { startDiagnostics, rendererOptions, type MuseumDiagnostics, type QualityMode } from './gpu';
import fixtureUrl from './fixture.glb?url';

const params = new URLSearchParams(location.search);
const host = params.get('host') === 'r3f' ? 'r3f' : 'native';
const profile = params.get('profile') || 'balanced';
const mode = (['high', 'balanced', 'light', 'auto'].includes(profile) ? profile : 'balanced') as QualityMode;
const mount = document.querySelector<HTMLElement>('#scene')!;
const status = document.querySelector<HTMLOutputElement>('#status')!;
const ray = new THREE.Raycaster();
let renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, scene: THREE.Scene;
let diag: MuseumDiagnostics, model: THREE.Group, viewChanger: (group: THREE.Group) => void;
let zoomed = false,
    paused = false,
    progress = 0,
    lastTime = 0,
    destination: number | null = null;
let version = 0,
    interruptedDestinations = 0,
    ready = false;
const mem: { geometries: number; textures: number }[] = [];
const fixtureBytes = fetch(fixtureUrl).then((response) => {
    if (!response.ok) throw Error('GLB');
    return response.arrayBuffer();
});
const loader = new GLTFLoader();

function pose(p: number) {
    const z = 5 - 6 * p;
    camera.position.set(Math.sin(p * Math.PI) * 1.4, 1.65, z);
    camera.lookAt(0, 1.7, -5.4);
}
function tick(time: number) {
    if (!ready) return;
    if (!diag.beforeFrame(time)) {
        if (destination !== null) {
            progress = destination;
            destination = null;
        } else if (!paused && !zoomed) {
            progress = (progress + Math.min((time - lastTime) / 30000, 0.01)) % 1;
        }
        pose(zoomed ? 1 : progress);
    }
    lastTime = time;
    renderer.render(scene, camera);
    diag.frame(time);
}
function shared(gl: THREE.WebGLRenderer, world: THREE.Scene, eye: THREE.PerspectiveCamera) {
    renderer = gl;
    camera = eye;
    scene = world;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = false;
    camera.fov = 55;
    camera.near = 0.08;
    camera.far = 90;
    camera.updateProjectionMatrix();
    diag = startDiagnostics(renderer, { mode });
    world.background = new THREE.Color(0xc8b89c);
    world.add(new THREE.HemisphereLight(0xfff5e8, 0x968c7d, 1.6));
    const sun = new THREE.DirectionalLight(0xfff1d5, 2.2);
    sun.position.set(-4, 7, 2);
    world.add(sun);
    pose(0);
}
function release(group: THREE.Group) {
    group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((m) => m.dispose());
    });
}
async function cycle() {
    const ticket = ++version;
    const { scene: loaded } = await loader.parseAsync(await fixtureBytes, '');
    if (ticket !== version) {
        release(loaded);
        return;
    }
    const previous = model;
    model = loaded;
    viewChanger(model);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    if (previous) release(previous);
    ready = true;
    diag.markReady();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    mem.push({ ...renderer.info.memory });
    status.value = host + ' · ' + diag.report().gpu.renderer;
    document.documentElement.dataset.ready = 'true';
}
function openFromScene(clientX: number, clientY: number) {
    const rect = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(
        new THREE.Vector2((2 * (clientX - rect.left)) / rect.width - 1, 1 - (2 * (clientY - rect.top)) / rect.height),
        camera,
    );
    const mesh = model?.getObjectByName('artwork');
    if (mesh && ray.intersectObject(mesh).length) zoomed = true;
}
function startNative() {
    const gl = new THREE.WebGLRenderer(rendererOptions);
    mount.appendChild(gl.domElement);
    shared(gl, new THREE.Scene(), new THREE.PerspectiveCamera());
    viewChanger = (group) => {
        for (const child of [...scene.children]) if (child instanceof THREE.Group) scene.remove(child);
        scene.add(group);
    };
    const resize = () => {
        gl.setSize(mount.clientWidth, mount.clientHeight, false);
        camera.aspect = mount.clientWidth / mount.clientHeight;
        camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener('resize', resize);
    gl.domElement.addEventListener('click', (evt) => openFromScene(evt.clientX, evt.clientY));
    gl.setAnimationLoop(() => tick(performance.now()));
    void cycle().catch(fail);
}
function LabScene() {
    const ctx = useThree();
    const [group, setGroup] = useState<THREE.Group | null>(null);
    const initialized = useRef(false);
    useEffect(() => {
        if (initialized.current) return;
        initialized.current = true;
        shared(ctx.gl, ctx.scene, ctx.camera as THREE.PerspectiveCamera);
        viewChanger = setGroup;
        void cycle().catch(fail);
    }, [ctx.gl, ctx.scene, ctx.camera]);
    useFrame(() => tick(performance.now()), 1);
    return group ? (
        <primitive
            object={group}
            dispose={null}
            onClick={(event: { clientX: number; clientY: number }) => openFromScene(event.clientX, event.clientY)}
        />
    ) : null;
}
function fail(error: unknown) {
    status.value = String(error);
    document.documentElement.dataset.error = String(error);
}
function inspect() {
    zoomed = !zoomed;
    return zoomed;
}
function pause() {
    paused = !paused;
    return paused;
}
function replace(p: number) {
    if (destination !== null) interruptedDestinations++;
    destination = p;
}
function view() {
    return { paused, zoomed, progress, interruptedDestinations, mem, host, report: diag.report(scene) };
}
function centerArtwork() {
    const artwork = model.getObjectByName('artwork')!;
    const point = artwork.getWorldPosition(new THREE.Vector3()).project(camera);
    const rect = renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (rect.width * (point.x + 1)) / 2, y: rect.top + (rect.height * (1 - point.y)) / 2 };
}
async function measure(quick = false) {
    const result = await diag.run(pose, quick ? 750 : 15000, quick ? 1500 : 30000, quick ? 1 : 3);
    status.value = host + ' · ' + result.runs.map((r) => r.fps.toFixed(1) + ' FPS').join(' / ');
    return { ...result, lifecycle: mem, scene: 'fixture.glb', host, quick, diagnostics: diag.report(scene) };
}
Object.assign(window, { bench: { view, cycle, measure, replace, centerArtwork } });
document.querySelector('#inspect')!.addEventListener('click', inspect);
document.querySelector('#pause')!.addEventListener('click', pause);
document.querySelector('#replace')!.addEventListener('click', () => replace(0.72));
document.querySelector('#cycle')!.addEventListener('click', () => void cycle().catch(fail));
document.querySelector('#run')!.addEventListener('click', () => void measure().catch(fail));
try {
    if (host === 'r3f')
        createRoot(mount).render(createElement(Canvas, { gl: rendererOptions, dpr: 1, children: <LabScene /> }));
    else startNative();
} catch (error) {
    fail(error);
}
