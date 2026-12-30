import { useEffect, useRef, useState } from 'react';
import {
    AnimationMixer, Box3, DirectionalLight, HemisphereLight, OrthographicCamera, Scene,
    Vector3, WebGLRenderer, type Group,
} from 'three';
import { disposeCharacter, loadCharacter, visitorModels, type VisitorAvatar } from '../world/characterAssets';

// The first-person body deliberately removes the face. Show the complete source GLB
// here and render on demand so the selector doesn't run a second animation loop.
export function VisitorPreview({ choice }: { choice: VisitorAvatar }) {
    const host = useRef<HTMLDivElement>(null);
    const select = useRef<((avatar: VisitorAvatar) => void) | null>(null);
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    useEffect(() => {
        const frame = host.current!;
        let renderer: WebGLRenderer;
        try {
            renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
        } catch {
            setStatus('error');
            return;
        }
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        const canvas = renderer.domElement;
        canvas.setAttribute('aria-hidden', 'true');
        frame.append(canvas);
        const scene = new Scene();
        const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
        scene.add(new HemisphereLight(0xfff3e2, 0xb5aca4, 2.1));
        const key = new DirectionalLight(0xffe2c4, 2.8);
        key.position.set(-2, 3, 4);
        scene.add(key);
        const rim = new DirectionalLight(0xd5e1f4, 2);
        rim.position.set(2, 2, -2);
        scene.add(rim);
        let model: Group | null = null, request = 0;
        const bounds = new Vector3(1, 2, 1), center = new Vector3();
        function render() {
            const w = frame.clientWidth, h = frame.clientHeight;
            if (!w || !h || !model) return;
            const aspect = w / h;
            const half = Math.max(bounds.y / 2, bounds.x / (2 * aspect)) * 1.12;
            camera.left = -half * aspect; camera.right = half * aspect;
            camera.top = half; camera.bottom = -half;
            camera.position.set(center.x, center.y + 0.13, center.z + 4.5);
            camera.lookAt(center);
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
            renderer.render(scene, camera);
        }
        const resize = new ResizeObserver(render);
        resize.observe(frame);
        select.current = async (id) => {
            const serial = ++request;
            setStatus('loading');
            if (model) { disposeCharacter(model); model = null; }
            renderer.clear();
            try {
                const asset = await loadCharacter(visitorModels[id].url);
                if (serial !== request) { disposeCharacter(asset.scene); return; }
                model = asset.scene;
                model.rotation.y = -0.22;
                const idle = asset.animations.find((clip) => clip.name === 'Idle');
                if (idle) {
                    const mixer = new AnimationMixer(model);
                    mixer.clipAction(idle).play();
                    mixer.update(0.25);
                }
                scene.add(model);
                model.updateMatrixWorld(true);
                const box = new Box3().setFromObject(model, true);
                box.getSize(bounds);
                box.getCenter(center);
                render();
                setStatus('ready');
            } catch {
                if (serial === request) setStatus('error');
            }
        };
        return () => {
            ++request;
            select.current = null;
            resize.disconnect();
            if (model) disposeCharacter(model);
            renderer.dispose(); renderer.forceContextLoss();
            canvas.remove();
        };
    }, []);
    useEffect(() => { select.current?.(choice); }, [choice]);
    return <div className="visit__preview" ref={host} role="img" aria-label={'Vista 3D · ' + visitorModels[choice].label} data-status={status}>
        {status !== 'ready' && <span role="status">{status === 'loading' ? 'Cargando personaje…' : 'Vista previa no disponible'}</span>}
    </div>;
}
