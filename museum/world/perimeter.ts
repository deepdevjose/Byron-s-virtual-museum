import {
    BoxGeometry,
    Group,
    InstancedMesh,
    MathUtils,
    MeshStandardMaterial,
    Object3D,
    Vector3,
    type Texture,
} from 'three';
import { sideArcadeStart, walkEndZ } from './gardenPlan';
import { metresPerPlanUnit } from './scale';

type Point = readonly [x: number, z: number];
// Follow the stair beds, the planted edge of the avenue and the outer colonnade.
const fenceSide: Point[] = [
    [7.89, 11],
    [7.89, 16.8],
    [9.86, 17.5],
    [9.86, 18.65],
    [10.76, 19.35],
    [10.76, sideArcadeStart - 0.25],
    [19.64, sideArcadeStart - 0.25],
    [19.64, walkEndZ + 0.13],
];
const loop: Point[] = [...fenceSide, ...fenceSide.slice().reverse().map(([x, z]): Point => [-x, z])];
const runs = loop.slice(1).map((end, i) => {
    const start = loop[i];
    const dx = end[0] - start[0];
    const dz = end[1] - start[1];
    return { start, end, dx, dz, length: Math.hypot(dx, dz) };
});
const grade = (z: number) => -0.75 * MathUtils.clamp((z - 11) / 6, 0, 1);

export function perimeterAllows(worldX: number, worldZ: number) {
    const x = worldX / metresPerPlanUnit;
    const z = worldZ / metresPerPlanUnit;
    if (z < fenceSide[0][1] - 0.22 || z > walkEndZ + 0.4) return true;
    for (const { start, dx, dz, length } of runs) {
        const fromX = x - start[0], fromZ = z - start[1];
        const t = MathUtils.clamp((fromX * dx + fromZ * dz) / (length * length), 0, 1);
        if ((fromX - t * dx) ** 2 + (fromZ - t * dz) ** 2 < 0.225 ** 2) return false;
    }
    return true;
}

export function buildPerimeter(travertine: Texture) {
    const group = new Group();
    group.name = 'Cerca perimetral del jardín';
    const iron = new MeshStandardMaterial({ color: '#49443c', roughness: 0.55, metalness: 0.47 });
    const stone = new MeshStandardMaterial({ color: '#b4a58a', map: travertine, roughness: 0.77 });
    const bronze = new MeshStandardMaterial({ color: '#877250', roughness: 0.44, metalness: 0.62 });
    const batches = new Map([iron, stone, bronze].map(material => [material, [] as Object3D['matrix'][]]));
    const stamp = new Object3D(), axis = new Vector3(1, 0, 0), direction = new Vector3();
    function post(material: MeshStandardMaterial, x: number, z: number, bottom: number, height: number, width: number) {
        stamp.position.set(x, bottom + height / 2, z);
        stamp.scale.set(width, height, width);
        stamp.quaternion.identity();
        stamp.updateMatrix();
        batches.get(material)!.push(stamp.matrix.clone());
    }
    function rail(material: MeshStandardMaterial, a: Point, b: Point, h: number, height: number, depth: number, inset: number) {
        const ay = grade(a[1]), by = grade(b[1]);
        direction.set(b[0] - a[0], by - ay, b[1] - a[1]);
        stamp.position.set((a[0] + b[0]) * 0.5, (ay + by) * 0.5 + h, (a[1] + b[1]) * 0.5);
        stamp.scale.set(direction.length() - 2 * inset, height, depth);
        stamp.quaternion.setFromUnitVectors(axis, direction.normalize());
        stamp.updateMatrix();
        batches.get(material)!.push(stamp.matrix.clone());
    }
    for (const { start, end, dx, dz, length } of runs) {
        const panels = Math.max(1, Math.round(length / 1.72));
        const at = (f: number): Point => [start[0] + f * dx, start[1] + f * dz];
        for (let i = 0; i < panels; i++) {
            const a = at(i / panels), b = at((i + 1) / panels);
            const ground = grade(a[1]);
            post(stone, a[0], a[1], ground - 0.18, 0.43, 0.21);
            post(iron, a[0], a[1], ground + 0.249, 1.18, 0.054);
            post(bronze, a[0], a[1], ground + 1.415, 0.048, 0.063);
            rail(stone, a, b, 0.023, 0.39, 0.164, 0.104);
            rail(iron, a, b, 0.34, 0.046, 0.035, 0.028);
            rail(iron, a, b, 1.28, 0.049, 0.039, 0.028);
            const bars = Math.max(2, Math.round((length / panels) / 0.215));
            for (let j = 1; j < bars; j++) {
                const [x, z] = at((i + j / bars) / panels);
                post(iron, x, z, grade(z) + 0.35, 0.91, 0.014);
            }
        }
        if (end === loop.at(-1)) {
            const ground = grade(end[1]);
            post(stone, end[0], end[1], ground - 0.18, 0.43, 0.21);
            post(iron, end[0], end[1], ground + 0.249, 1.18, 0.054);
            post(bronze, end[0], end[1], ground + 1.415, 0.048, 0.063);
        }
    }
    const geometry = new BoxGeometry();
    for (const [material, transforms] of batches) {
        const mesh = new InstancedMesh(geometry, material, transforms.length);
        transforms.forEach((transform, i) => mesh.setMatrixAt(i, transform));
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        group.add(mesh);
    }
    return group;
}
