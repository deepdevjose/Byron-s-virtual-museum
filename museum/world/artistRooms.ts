import { metresPerPlanUnit } from './scale';
import {
    BoxGeometry,
    CanvasTexture,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    SpotLight,
    SRGBColorSpace,
    type Texture,
} from 'three';
import { archiveImage, archivePhotos } from '../editorial/artistArchive';
import { archiveRoom as room, entrancePortrait as portrait, liftZ } from './groundPlan';

function slab(
    parent: Group,
    material: MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
) {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
}

function print(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d')!);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
}

export function buildArtistRooms(stone: Texture, floor: Texture, targets: Mesh[], signature: HTMLImageElement) {
    const group = new Group();
    const bronze = new MeshStandardMaterial({ color: '#51402e', metalness: 0.46, roughness: 0.38 });
    const plaster = new MeshStandardMaterial({
        color: '#bbad99',
        roughness: 0.88,
        emissive: '#554637',
        emissiveIntensity: 0.46,
    });
    const paving = new MeshStandardMaterial({
        color: '#ad9c83',
        map: stone,
        roughness: 0.5,
        emissive: '#40382e',
        emissiveIntensity: 0.32,
    });
    const brass = new MeshStandardMaterial({ color: '#be9960', roughness: 0.4, metalness: 0.45 });
    const bulb = new MeshStandardMaterial({ color: '#fff0d1', emissive: '#ffdb97', emissiveIntensity: 2.1 });
    const upper = new Group();
    upper.name = 'Archivo fotográfico';
    group.add(upper);
    const cx = (room.left + room.right) / 2,
        cz = (room.front + room.back) / 2,
        width = room.right - room.left,
        depth = room.front - room.back;
    const base = room.floor,
        mid = base + room.height / 2;
    for (const x of [room.left, room.right]) {
        targets.push(slab(upper, plaster, x, mid, cz, 0.18, room.height, depth));
    }
    for (const z of [room.front, room.back]) {
        targets.push(slab(upper, plaster, cx, mid, z, width, room.height, 0.18));
        slab(upper, bronze, cx, base + 0.065, z + (z === room.front ? -0.1 : 0.1), width, 0.13, 0.05);
    }
    const floorMap = floor.clone();
    floorMap.repeat.set((width * metresPerPlanUnit) / 2.4, (depth * metresPerPlanUnit) / 2.4);
    floorMap.needsUpdate = true;
    const floorMaterial = paving.clone();
    floorMaterial.map = floorMaterial.bumpMap = floorMap;
    floorMaterial.bumpScale = 0.012;
    targets.push(slab(upper, floorMaterial, cx, base - 0.09, cz, width + 0.18, 0.18, depth + 0.18));
    targets.push(slab(upper, plaster, cx, base + room.height + 0.09, cz, width + 0.25, 0.18, depth + 0.25));
    for (const z of [cz - 1.3, cz + 1.3]) {
        slab(upper, bronze, cx, base + room.height - 0.05, z, width - 0.6, 0.1, 0.13);
        slab(upper, bulb, cx, base + room.height - 0.11, z, width - 0.72, 0.02, 0.04);
    }
    const plaque = print(600, 160, (ctx) => {
        ctx.fillStyle = '#342e29';
        ctx.fillRect(0, 0, 600, 160);
        ctx.fillStyle = '#f1dbaf';
        ctx.font = '52px Georgia';
        ctx.textAlign = 'center';
        ctx.fillText('Ascensor', 300, 75);
        ctx.font = '26px sans-serif';
        ctx.fillText('ESCULTURA  ·  ARCHIVO', 300, 125);
    });
    for (const [parent, level] of [
        [group, 0],
        [upper, base],
    ] as const) {
        for (const side of [-1, 1])
            slab(
                parent,
                bronze,
                -0.14,
                level + 1.13,
                liftZ + (side * 0.41) / metresPerPlanUnit,
                0.08,
                2.26,
                0.8 / metresPerPlanUnit,
            );
        slab(parent, brass, -0.195, level + 2.29, liftZ, 0.045, 0.09, 1.78 / metresPerPlanUnit);
        const sign = new Mesh(
            new PlaneGeometry(1.14 / metresPerPlanUnit, 0.304),
            new MeshBasicMaterial({ map: plaque, toneMapped: false }),
        );
        sign.rotation.y = -Math.PI / 2;
        sign.position.set(-0.18, level + 2.59, liftZ);
        parent.add(sign);
    }
    const panels: { mesh: Mesh<PlaneGeometry, MeshBasicMaterial>; index: number; w: number; h: number }[] = [];
    function panel(parent: Group, index: number, x: number, y: number, z: number, w: number, h: number) {
        targets.push(slab(parent, bronze, x, y, z, (w + 0.07) / metresPerPlanUnit, h + 0.06, 0.105));
        const surface = new Mesh(
            new PlaneGeometry(w / metresPerPlanUnit, h),
            new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
        );
        surface.position.set(x, y, z + 0.055);
        surface.userData.artworkId = 'archive-photo-' + index;
        parent.add(surface);
        targets.push(surface);
        panels.push({ mesh: surface, index, w, h });
    }
    slab(
        group,
        paving,
        portrait.x,
        0.105,
        portrait.z,
        (portrait.width + 0.18) / metresPerPlanUnit,
        0.21,
        0.34 / metresPerPlanUnit,
    );
    panel(group, 0, portrait.x, portrait.height / 2 + 0.18, portrait.z, portrait.width, portrait.height);
    const lighting = new Group();
    lighting.visible = false;
    upper.add(lighting);
    for (let i = 1; i < archivePhotos.length; i++) {
        const x = room.left + 2.03 + (i - 1) * 3.35;
        panel(upper, i, x, base + 1.78, room.back + 0.15, 2.66, 2.5);
        const lamp = new SpotLight(0xffe2bc, 32, 8, 0.9, 0.8);
        lamp.position.set(x, base + room.height - 0.13, cz - 1.3);
        lamp.target.position.set(x, base + 1.5, room.back + 0.1);
        lighting.add(lamp, lamp.target);
    }
    let disposed = false;
    let archiveLoading = false;
    async function photograph({ mesh, index, w, h }: (typeof panels)[number]) {
        const item = archivePhotos[index];
        const picture = new Image();
        picture.src = archiveImage(item.file);
        try {
            await picture.decode();
        } catch {
            /* Keep the title and caption readable if a photograph is unavailable. */
        }
        if (disposed) return;
        const pw = 900,
            ph = Math.round((pw * h) / w);
        const map = print(pw, ph, (ctx) => {
            ctx.fillStyle = index === 0 ? '#30241f' : '#eee5d4';
            ctx.fillRect(0, 0, pw, ph);
            const margin = index === 0 ? 25 : 45,
                foot = index === 0 ? 245 : 108;
            if (picture.naturalWidth) {
                const scale = Math.min(
                    (pw - 2 * margin) / picture.naturalWidth,
                    (ph - margin - foot) / picture.naturalHeight,
                );
                const iw = picture.naturalWidth * scale,
                    ih = picture.naturalHeight * scale;
                ctx.drawImage(picture, (pw - iw) / 2, margin + (ph - margin - foot - ih) / 2, iw, ih);
            }
            ctx.fillStyle = index === 0 ? '#f5e5c8' : '#392e26';
            ctx.font = index === 0 ? '88px Georgia' : '49px Georgia';
            ctx.fillText(index === 0 ? 'Byron Gálvez' : item.title, margin + 12, ph - (index === 0 ? 145 : 46));
            if (!index) {
                const signatureWidth = 175;
                ctx.drawImage(
                    signature,
                    pw - margin - signatureWidth,
                    ph - 129,
                    signatureWidth,
                    (signatureWidth * signature.height) / signature.width,
                );
                ctx.font = '32px sans-serif';
                ctx.fillText('Mixquiahuala, Hidalgo  ·  1941–2009', margin + 14, ph - 89);
                ctx.font = 'italic 36px Georgia';
                ctx.fillText('Pintor, escultor y grabador', margin + 14, ph - 38);
            }
        });
        mesh.material.map = map;
        mesh.material.needsUpdate = true;
    }
    return {
        group,
        ready: photograph(panels[0]),
        update(eyeY: number) {
            lighting.visible = eyeY > base;
            if (lighting.visible && !archiveLoading) {
                archiveLoading = true;
                for (const p of panels.slice(1)) void photograph(p);
            }
        },
        dispose() {
            disposed = true;
        },
    };
}
