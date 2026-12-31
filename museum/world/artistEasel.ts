import {
    BackSide, BufferAttribute, CylinderGeometry, DynamicDrawUsage, Group, MathUtils, Mesh,
    MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { archiveImage } from '../editorial/artistArchive';
import { visitArchivePhotos } from './visitArchivePhotos';
import { artistEasel, easelFeet } from './groundPlan';
import { canvasMap, timber } from './exteriorMaterials';
import { metresPerPlanUnit } from './scale';

const width = 0.78, height = 0.94, rows = 24, hingeHeight = 1.67, duration = 1.12;
const pageCount = visitArchivePhotos.length;

export function buildArtistEasel(targets: Mesh[], signature: HTMLImageElement) {
    const group = new Group();
    group.name = 'Caballete de Byron Gálvez';
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit).multiplyScalar(artistEasel.scale);
    group.position.set(artistEasel.x, 0, artistEasel.z);
    const grain = timber(false);
    grain.rotation = Math.PI / 2;
    grain.repeat.set(0.95, 0.37);
    const oak = new MeshStandardMaterial({
        map: grain, bumpMap: grain, bumpScale: 0.009, color: '#f1d0aa', roughness: 0.6,
        emissiveMap: grain, emissive: '#b78a60', emissiveIntensity: 0.28,
    });
    const brass = new MeshStandardMaterial({ color: '#b39664', metalness: 0.55, roughness: 0.36 });
    const up = new Vector3(0, 1, 0);
    function rail(a: number[], b: number[], w: number, d: number) {
        const start = new Vector3().fromArray(a), end = new Vector3().fromArray(b);
        const direction = end.clone().sub(start);
        const mesh = new Mesh(new RoundedBoxGeometry(w, direction.length(), d, 2, Math.min(w, d) * 0.15), oak);
        mesh.position.copy(start).lerp(end, 0.5);
        mesh.quaternion.setFromUnitVectors(up, direction.normalize());
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }
    for (const side of [-1, 1]) {
        rail([side * 0.45, 0.025, 0.23], [side * 0.033, 1.81, -0.085], 0.067, 0.061);
        rail([side * 0.32, 0.48, 0.15], [0, 0.49, -0.41], 0.022, 0.029);
    }
    rail([0, 0.025, -0.56], [0, 1.75, -0.12], 0.066, 0.062);
    rail([-0.36, 0.41, 0.16], [0.36, 0.41, 0.16], 0.049, 0.052);
    rail([-0.46, 0.70, 0.14], [0.46, 0.70, 0.14], 0.055, 0.20);
    rail([-0.46, 0.715, 0.238], [0.46, 0.715, 0.238], 0.067, 0.024);
    rail([-0.36, hingeHeight, -0.055], [0.36, hingeHeight, -0.055], 0.052, 0.066);
    const foot = new CylinderGeometry(0.034, 0.037, 0.028, 12);
    const footMaterial = new MeshStandardMaterial({ color: '#463629', roughness: 0.9 });
    for (const [x, z] of easelFeet) {
        const pad = new Mesh(foot, footMaterial);
        pad.position.set(x, 0.015, z);
        group.add(pad);
    }
    const axle = new Mesh(new CylinderGeometry(0.023, 0.023, 0.27, 20), brass);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 1.73, -0.093);
    group.add(axle);
    for (const x of [-0.26, 0.26]) {
        const ring = new Mesh(new TorusGeometry(0.054, 0.007, 8, 30), brass);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(x, hingeHeight - 0.007, -0.003);
        group.add(ring);
    }

    const linen = new MeshStandardMaterial({ color: '#c6b699', roughness: 0.95, side: BackSide });
    const pages = visitArchivePhotos.map((photo) => {
        const surface = new PlaneGeometry(width, height, 1, rows).translate(0, -height / 2, 0);
        const verts = surface.getAttribute('position');
        if (verts instanceof BufferAttribute) verts.setUsage(DynamicDrawUsage);
        const front = new Mesh(surface, new MeshBasicMaterial({ color: '#f2e6d2', toneMapped: false }));
        front.material.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
                '#include <opaque_fragment>\n gl_FragColor.a = 0.;');
        };
        front.name = photo.title;
        front.castShadow = true;
        front.userData.action = 'easel';
        targets.push(front);
        const page = new Group();
        page.add(front, new Mesh(surface, linen));
        group.add(page);
        return { page, surface, front };
    });
    let index = 0;
    function stack() {
        pages.forEach(({ page }, i) => {
            const depth = (i - index + pageCount) % pageCount;
            page.position.set(0, hingeHeight - depth * 0.004, 0.056 - depth * 0.015);
            page.rotation.x = -0.13;
        });
    }
    stack();
    // The two faces share a flexible surface. Integrate a small bend from the binding to
    // the free edge so the canvas lifts, turns over the rings and settles behind the stack.
    function bend(i: number, progress: number) {
        const surface = pages[i].surface;
        const verts = surface.getAttribute('position');
        const turn = progress * 2 * Math.PI, flex = Math.sin(turn);
        let y = 0, z = 0;
        for (let row = 0; row <= rows; row++) {
            const t = row / rows;
            if (row) {
                const angle = turn - flex * (0.7 * t + 0.15);
                y -= Math.cos(angle) * height / rows;
                z += Math.sin(angle) * height / rows;
            }
            for (let side = 0; side < 2; side++) {
                const twist = (side - 0.5) * t * t * flex;
                verts.setXYZ(row * 2 + side, (side - 0.5) * width, y + twist * 0.032, z + twist * 0.072);
            }
        }
        verts.needsUpdate = true;
        surface.computeVertexNormals();
        surface.computeBoundingSphere();
    }
    let turning: { leaf: number; reverse: boolean; elapsed: number } | null = null;
    let disposed = false;
    let preparation: Promise<void[]> | undefined;
    async function printPage(i: number) {
        const { front } = pages[i];
        const item = visitArchivePhotos[i], image = new Image();
        image.src = archiveImage(item.file);
        try { await image.decode(); } catch { /* The caption still identifies an unavailable print. */ }
        if (disposed) return;
        const w = 832, h = Math.round(w * height / width), margin = 31, foot = 121;
        const map = canvasMap(w, h, (ctx) => {
            ctx.fillStyle = '#eee6d6';
            ctx.fillRect(0, 0, w, h);
            if (image.naturalWidth) {
                const scale = Math.min((w - margin * 2) / image.naturalWidth, (h - foot - margin) / image.naturalHeight);
                const iw = image.naturalWidth * scale, ih = image.naturalHeight * scale;
                ctx.drawImage(image, (w - iw) / 2, margin + (h - foot - margin - ih) / 2, iw, ih);
            }
            ctx.fillStyle = '#332920';
            ctx.font = '38px Georgia, serif';
            ctx.fillText(i === 0 ? 'Byron Gálvez' : item.title, margin, h - 65, w - 2 * margin - 152);
            ctx.font = '22px sans-serif';
            ctx.fillText(i === 0 ? 'Mixquiahuala, Hidalgo · 1941–2009' : 'Archivo fotográfico · Byron Gálvez', margin, h - 30);
            ctx.fillRect(w - 155, h - 89, 124, 63);
            ctx.drawImage(signature, w - 147, h - 78, 107, 107 * signature.naturalHeight / signature.naturalWidth);
        });
        front.material.color.set(0xffffff);
        front.material.map = map;
        front.material.needsUpdate = true;
    }
    function prepare() {
        return preparation ??= Promise.all(pages.map((_, i) => printPage(i)));
    }
    return {
        group, prepare,
        get index() { return index; },
        get busy() { return turning !== null; },
        grip(step: -1 | 1) {
            return pages[index].front.localToWorld(new Vector3(step * width * 0.38, -height * 0.70, 0.01));
        },
        turn(step: -1 | 1, reduced: boolean) {
            if (turning) return;
            prepare();
            const old = index;
            index = (index + step + pageCount) % pageCount;
            stack();
            if (reduced) return;
            const leaf = step === 1 ? old : index;
            turning = { leaf, reverse: step === -1, elapsed: 0 };
            this.update(0);
        },
        update(dt: number) {
            if (!turning) return;
            turning.elapsed += dt;
            const t = MathUtils.smootherstep(turning.elapsed / duration, 0, 1);
            const u = turning.reverse ? 1 - t : t;
            const page = pages[turning.leaf].page;
            page.position.set(0, hingeHeight + 0.049 * Math.sin(Math.PI * u), 0.058 - 0.049 * u);
            bend(turning.leaf, u);
            if (t === 1) {
                bend(turning.leaf, 0);
                turning = null;
                stack();
            }
        },
        dispose() { disposed = true; },
    };
}
