import {
    Color, MathUtils, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry,
    Scene, SRGBColorSpace, TextureLoader, Vector2, type Texture, type WebGLRenderer,
} from 'three';
import { artworkById, assetUrl } from '../editorial/collection';
import { observationMounts } from '../world/observations';

export function pictureFor(id: string) {
    const record = artworkById.get(id);
    if (record) return { id, title: record.label, image: assetUrl(record.image), video: record.video };
    const still = observationMounts.find(mount => mount.id === id);
    if (still) return { id, title: 'Obra de Byron Gálvez', image: import.meta.env.BASE_URL + still.image, video: undefined };
}

export type Picture = NonNullable<ReturnType<typeof pictureFor>>;

// An independent camera lets the visitor study the entire canvas edge to edge
// and return to the exact same viewpoint, including from a bench or guided stop.
export class PictureView {
    private readonly scene = new Scene();
    private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5);
    private readonly surface = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ toneMapped: false }));
    private readonly abort = new AbortController();
    private readonly pointers = new Map<number, Vector2>();
    private owned?: Texture;
    private version = 0;
    private aspect = 1;
    private imageRatio = 1;
    private scale = 1;
    private opened = false;
    private dirty = true;
    private renderRatio = 1;
    private width = 0;
    private height = 0;

    constructor(private renderer: WebGLRenderer, private onZoom: (scale: number) => void, private onUnavailable: () => void) {
        const canvas = renderer.domElement;
        this.scene.background = new Color('#211d19');
        this.scene.add(this.surface);
        this.camera.position.z = 1;
        const options = { signal: this.abort.signal };
        canvas.addEventListener('wheel', e => {
            if (!this.opened) return;
            e.preventDefault();
            const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
            this.setZoom(this.scale * Math.exp(-delta * 0.002));
        }, { ...options, passive: false });
        canvas.addEventListener('pointerdown', e => {
            if (!this.opened || e.button !== 0) return;
            this.pointers.set(e.pointerId, new Vector2(e.clientX, e.clientY));
            canvas.setPointerCapture(e.pointerId);
        }, options);
        canvas.addEventListener('pointermove', e => {
            const point = this.pointers.get(e.pointerId);
            if (!this.opened || !point) return;
            if (this.pointers.size === 1) {
                const units = 2 / (Math.max(1, canvas.clientHeight) * this.scale);
                this.camera.position.x -= (e.clientX - point.x) * units;
                this.camera.position.y += (e.clientY - point.y) * units;
                this.frame();
            } else if (this.pointers.size === 2) {
                const other = [...this.pointers.values()].find(p => p !== point)!;
                const before = point.distanceTo(other);
                const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
                if (before > 1) this.setZoom(this.scale * after / before);
            }
            point.set(e.clientX, e.clientY);
        }, options);
        for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
            canvas.addEventListener(event, e => this.pointers.delete(e.pointerId), options);
        }
    }

    open(picture: Picture, mounted?: Texture<HTMLImageElement>) {
        this.close();
        const version = this.version;
        this.renderRatio = this.renderer.getPixelRatio();
        this.renderer.setPixelRatio(Math.min(2, Math.max(this.renderRatio, window.devicePixelRatio || 1)));
        this.opened = true;
        this.camera.position.set(0, 0, 1);
        this.setZoom(1);
        if (mounted) this.display(mounted);
        // Preserve the already mounted image until the original is ready.
        if (mounted?.image?.currentSrc === new URL(picture.image, document.baseURI).href) return;
        void new TextureLoader().loadAsync(picture.image).then(texture => {
            if (version !== this.version) { texture.dispose(); return; }
            this.owned = texture;
            texture.colorSpace = SRGBColorSpace;
            this.display(texture);
        }).catch(() => {
            if (version === this.version && !mounted) this.onUnavailable();
        });
    }

    private display(texture: Texture<HTMLImageElement>) {
        this.surface.material.map = texture;
        this.surface.material.needsUpdate = true;
        this.surface.visible = true;
        this.imageRatio = texture.image.width / texture.image.height;
        this.frame();
    }

    setZoom(scale: number) {
        this.scale = MathUtils.clamp(scale, 1, 6);
        this.onZoom(this.scale);
        this.frame();
    }

    private frame() {
        const height = Math.min(2, 2 * this.aspect / this.imageRatio) * 0.97;
        const width = height * this.imageRatio;
        this.surface.scale.set(width, height, 1);
        const limitX = Math.max(0, width / 2 - this.aspect / this.scale);
        const limitY = Math.max(0, height / 2 - 1 / this.scale);
        this.camera.position.x = MathUtils.clamp(this.camera.position.x, -limitX, limitX);
        this.camera.position.y = MathUtils.clamp(this.camera.position.y, -limitY, limitY);
        this.camera.left = -this.aspect;
        this.camera.right = this.aspect;
        this.camera.zoom = this.scale;
        this.camera.updateProjectionMatrix();
        this.dirty = true;
    }

    render() {
        const { clientWidth, clientHeight } = this.renderer.domElement;
        if (clientWidth !== this.width || clientHeight !== this.height) {
            this.width = clientWidth;
            this.height = clientHeight;
            this.aspect = clientWidth / Math.max(1, clientHeight);
            this.frame();
        }
        if (!this.dirty) return;
        this.renderer.render(this.scene, this.camera);
        this.dirty = false;
    }

    close() {
        this.version++;
        if (this.opened) this.renderer.setPixelRatio(this.renderRatio);
        this.opened = false;
        this.pointers.clear();
        this.surface.visible = false;
        this.surface.material.map = null;
        this.owned?.dispose();
        this.owned = undefined;
    }

    dispose() {
        this.close();
        this.abort.abort();
        this.surface.geometry.dispose();
        this.surface.material.dispose();
    }
}
