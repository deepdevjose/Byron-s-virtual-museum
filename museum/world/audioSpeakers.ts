import { BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import monitorUrl from '../../src/3d/studio-monitor.glb?url';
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
    ...[158, 176, 194, 210].map(degrees => {
        const a = degrees * Math.PI / 180;
        return speaker(polar(archiveRoom.outer - 0.23, a, archiveRoom.floor + 3.72), a + Math.PI, 'archive');
    }),
];


export async function buildAudioSpeakers() {
    const { scene } = await new GLTFLoader().loadAsync(monitorUrl);
    const group = new Group();
    group.name = 'Monitores de estudio';
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    const mount = new Object3D();
    const center = new Vector3(0, -0.1855, 0);
    const bracket = new InstancedMesh(new BoxGeometry(0.14, 0.19, 0.18),
        new MeshStandardMaterial({ color: '#494039', metalness: 0.58, roughness: 0.58 }), speakerPositions.length);
    group.add(bracket);
    // The +Z baffle faces the listener. Keep one draw per model primitive across all rooms.
    scene.updateMatrixWorld(true);
    const parts: { mesh: Mesh; copies: InstancedMesh }[] = [];
    scene.traverse(mesh => {
        if (!(mesh instanceof Mesh)) return;
        const copies = new InstancedMesh(mesh.geometry, mesh.material, speakerPositions.length);
        parts.push({ mesh, copies });
        group.add(copies);
    });
    for (const [i, { position, yaw }] of speakerPositions.entries()) {
        mount.position.fromArray(position);
        mount.rotation.set(0, yaw, 0);
        mount.scale.setScalar(1);
        mount.translateZ(-0.19);
        mount.updateMatrix();
        bracket.setMatrixAt(i, mount.matrix);
        mount.translateZ(0.245);
        mount.rotateX(0.19);
        mount.scale.setScalar(1.6);
        mount.position.addScaledVector(center.clone().applyQuaternion(mount.quaternion), 1.6);
        mount.updateMatrix();
        for (const { mesh, copies } of parts) copies.setMatrixAt(i, mount.matrix.clone().multiply(mesh.matrixWorld));
    }
    return group;
}
