import { BoxGeometry, Group, Mesh, PlaneGeometry, Vector3, type Color, type Texture } from 'three';
import { archiveImage } from '../editorial/artistArchive';
import { visitArchivePhotos } from './visitArchivePhotos';
import { addArchiveArchitecture } from './archiveArchitecture';
import { canvasMap } from './exteriorMaterials';
import {
    archivePhotoAngles, archivePhotoPoints, archiveRoom as room, archiveTrackInset, courtZ, liftFrontZ, liftX, polar,
} from './groundPlan';
import { metresPerPlanUnit, worldPoint } from './scale';
import { frameRim, paintingFinish } from './painting';

export function buildArtistRooms(stone: Texture, floor: Texture, targets: Mesh[], skylight: Color, night: { value: number }) {
    const group = new Group();
    group.name = 'Archivo fotográfico';
    group.position.set(0, room.floor, courtZ);
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);

    addArchiveArchitecture(group, stone, floor, targets, skylight);
    const width = 2.66,
        height = 2.5;
    const pw = 900,
        ph = Math.round((pw * height) / width),
        margin = 45,
        foot = 108;
    const frameGeometry = frameRim(width, height, 0.11).translate(0, 0, -0.018);
    const backing = new BoxGeometry(width + 0.06, height + 0.06, 0.21).translate(0, 0, -0.125);
    const printGeometry = new PlaneGeometry(width, height);
    const panels = archivePhotoPoints.map((position, i) => {
        const item = visitArchivePhotos[i + 1];
        const map = canvasMap(pw, ph, (ctx) => {
            ctx.fillStyle = '#eee5d4';
            ctx.fillRect(0, 0, pw, ph);
            ctx.fillStyle = '#392e26';
            ctx.font = '49px Georgia';
            ctx.fillText(item.title, margin + 12, ph - 46, pw - 2 * margin);
        });
        const angle = archivePhotoAngles[i], yaw = angle + Math.PI;
        const lamp = polar(room.outer - archiveTrackInset / metresPerPlanUnit, angle, room.floor + room.height - 0.35);
        const finish = paintingFinish(
            { position, yaw }, { source: new Vector3().fromArray(worldPoint(lamp)) },
            map, null, width, height, night,
        );
        const mount = new Group();
        mount.position.set(position[0] * metresPerPlanUnit, position[1] - room.floor, (position[2] - courtZ) * metresPerPlanUnit);
        mount.rotation.y = yaw;
        const frame = new Mesh(frameGeometry, finish.rim);
        const surface = new Mesh(printGeometry, finish.canvas);
        surface.userData.artworkId = 'archive-photo-' + (i + 1);
        mount.add(new Mesh(backing, finish.rim), frame, surface);
        group.add(mount);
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
