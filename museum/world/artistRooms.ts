import { BoxGeometry, Group, Mesh, PlaneGeometry, Vector3, type Color, type Texture } from 'three';
import { archiveImage } from '../editorial/artistArchive';
import { visitArchivePhotos } from './visitArchivePhotos';
import { addArchiveArchitecture } from './archiveArchitecture';
import { canvasMap } from './exteriorMaterials';
import { archiveRoom as room, liftFrontZ, liftX } from './groundPlan';
import { metresPerPlanUnit } from './scale';
import { paintingFinish } from './painting';

export function buildArtistRooms(stone: Texture, floor: Texture, targets: Mesh[], skylight: Color, night: { value: number }) {
    const group = new Group();
    group.name = 'Archivo fotográfico';
    group.position.set(room.left, room.floor, room.back);
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);

    // The portrait hangs downstairs. The other three photographs line the north wall.
    const photoCenters = visitArchivePhotos.slice(1).map((_, i) => (2.03 + i * 3.35) * metresPerPlanUnit);
    const railZ = 2.65;
    addArchiveArchitecture(group, stone, floor, targets, photoCenters, railZ, skylight);
    const width = 2.66,
        height = 2.5;
    const pw = 900,
        ph = Math.round((pw * height) / width),
        margin = 45,
        foot = 108;
    const frameGeometry = new BoxGeometry(width + 0.07, height + 0.06, 0.1);
    const printGeometry = new PlaneGeometry(width, height);
    const panels = photoCenters.map((x, i) => {
        const item = visitArchivePhotos[i + 1];
        const map = canvasMap(pw, ph, (ctx) => {
            ctx.fillStyle = '#eee5d4';
            ctx.fillRect(0, 0, pw, ph);
            ctx.fillStyle = '#392e26';
            ctx.font = '49px Georgia';
            ctx.fillText(item.title, margin + 12, ph - 46, pw - 2 * margin);
        });
        const worldX = room.left * metresPerPlanUnit + x;
        const finish = paintingFinish(
            { position: [worldX / metresPerPlanUnit, room.floor + 1.78, room.back + 0.352 / metresPerPlanUnit], yaw: 0 },
            { source: new Vector3(worldX, room.floor + room.height - 0.35, room.back * metresPerPlanUnit + railZ) },
            map, null, width, height, night,
        );
        const frame = new Mesh(frameGeometry, finish.rim);
        frame.position.set(x, 1.78, 0.3);
        const surface = new Mesh(printGeometry, finish.canvas);
        surface.userData.artworkId = 'archive-photo-' + (i + 1);
        surface.position.set(x, 1.78, 0.352);
        group.add(frame, surface);
        targets.push(frame, surface);
        return { map, item };
    });
    let disposed = false;
    let loading = false;
    async function photograph({ map, item }: (typeof panels)[number]) {
        const picture = new Image();
        picture.src = archiveImage(item.file);
        try {
            await picture.decode();
        } catch {
            /* Keep the caption if the image is unavailable. */
            return;
        }
        if (disposed) return;
        const scale = Math.min((pw - 2 * margin) / picture.naturalWidth, (ph - margin - foot) / picture.naturalHeight);
        const iw = picture.naturalWidth * scale,
            ih = picture.naturalHeight * scale;
        map.image.getContext('2d')!.drawImage(picture, (pw - iw) / 2, margin + (ph - margin - foot - ih) / 2, iw, ih);
        map.needsUpdate = true;
    }
    return {
        group,
        update(x: number, z: number, eyeY: number) {
            // Start decoding on approach to the lift, including direct map arrivals upstairs.
            if (
                loading ||
                (eyeY < room.floor && Math.hypot(x - liftX * metresPerPlanUnit, z - liftFrontZ * metresPerPlanUnit) > 8)
            )
                return;
            loading = true;
            panels.forEach((panel) => void photograph(panel));
        },
        dispose() {
            disposed = true;
        },
    };
}
