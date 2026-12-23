import {
    BoxGeometry,
    Group,
    InstancedMesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    type BufferGeometry,
    type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasMap } from './exteriorMaterials';
import { archiveRoom, foyerBackZ, screenRadius, screenYaw, screenHalfDepth, screenHeight, screenStart, screenEnd, polar, rooms, type Place, type Point } from './groundPlan';
import { metresPerPlanUnit, worldPoint } from './scale';

type Speaker = { position: Point; yaw: number; room: Place };
const speaker = (position: Point, yaw: number, room: Place): Speaker => ({ position: worldPoint(position), yaw, room });

export const speakerPositions: readonly Speaker[] = [
    ...[-4.06, 4.06].map((x) => speaker([x, 3.73, foyerBackZ + 0.12], 0, 'entry')),
    ...[1.45, 2.83, 4.82].map((yaw) => speaker(polar(screenRadius(yaw) - screenHalfDepth - 0.13, yaw, screenHeight - 0.55), screenYaw(yaw) + Math.PI, 'entry')),
    ...rooms.flatMap(({ start, end, id }) => [0.2, 0.5, 0.8].map(fraction => {
        const from = Math.max(start, screenStart), to = Math.min(end, screenEnd);
        const angle = from + (to - from) * fraction;
        return speaker(polar(screenRadius(angle) + screenHalfDepth + 0.13, angle, screenHeight - 0.55), screenYaw(angle), id);
    })),
    speaker([-7.6, archiveRoom.floor + 3.7, archiveRoom.back + 0.20], 0, 'archive'),
];

export function buildAudioSpeakers() {
    const group = new Group();
    group.name = 'Bocinas de la visita';
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    const rubber = new MeshStandardMaterial({ color: '#292723', metalness: 0.12, roughness: 0.76 });
    const bracket = new MeshStandardMaterial({ color: '#494039', metalness: 0.58, roughness: 0.58 });
    const grilleMap = canvasMap(128, 192, (ctx) => {
        ctx.fillStyle = '#45423c';
        ctx.fillRect(0, 0, 128, 192);
        for (let j = 5; j < 192; j += 4)
            for (let i = 5 + (j % 8 ? 0 : 2); i < 128; i += 4) {
                ctx.fillStyle = '#201d1a';
                ctx.beginPath();
                ctx.arc(i, j, 0.96, 0, 2 * Math.PI);
                ctx.fill();
            }
        for (const [y, r] of [[56, 27], [130, 38]]) {
            const disc = ctx.createRadialGradient(64, y, 3, 64, y, r);
            disc.addColorStop(0, 'rgba(22,19,15,.53)');
            disc.addColorStop(0.72, 'rgba(20,17,14,.30)');
            disc.addColorStop(1, 'rgba(30,26,21,0)');
            ctx.fillStyle = disc;
            ctx.fillRect(64 - r, y - r, 2 * r, 2 * r);
        }
    });
    const grille = new MeshStandardMaterial({ map: grilleMap, color: '#c3bcae', roughness: 0.61, metalness: 0.26 });
    const status = new MeshBasicMaterial({ color: '#77765e' });
    function layer(geometry: BufferGeometry, material: Material, offsetY: number, offsetZ: number) {
        const mesh = new InstancedMesh(geometry, material, speakerPositions.length);
        const sample = new Object3D();
        for (const [index, { position, yaw }] of speakerPositions.entries()) {
            const [x, y, z] = position;
            sample.position.set(x + Math.sin(yaw) * offsetZ, y + offsetY, z + Math.cos(yaw) * offsetZ);
            sample.rotation.y = yaw;
            sample.updateMatrix();
            mesh.setMatrixAt(index, sample.matrix);
        }
        mesh.computeBoundingSphere();
        group.add(mesh);
    }
    layer(new RoundedBoxGeometry(0.42, 0.65, 0.26, 2, 0.035), rubber, 0, 0);
    layer(new BoxGeometry(0.16, 0.24, 0.19), bracket, 0.045, -0.186);
    layer(new RoundedBoxGeometry(0.365, 0.55, 0.026, 1, 0.01), grille, 0.011, 0.132);
    layer(new BoxGeometry(0.021, 0.01, 0.008), status, -0.288, 0.131);
    return group;
}
