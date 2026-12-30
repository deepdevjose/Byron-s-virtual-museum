import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Vector3 } from 'three';
import { seeded } from './exteriorMaterials';

type Dimensions = [number, number, number];
const point = (p: Dimensions) => new Vector3(...p);

export function oliveBranches() {
    const random = seeded(46283);
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    const foliage: Vector3[] = [];
    const radial = new Vector3();

    function limb(points: Vector3[], base: number, tip: number, steps: number, sides: number) {
        const curve = new CatmullRomCurve3(points);
        const path = curve.getSpacedPoints(steps);
        const frames = curve.computeFrenetFrames(steps, false);
        const first = positions.length / 3;
        const length = curve.getLength();
        const repeats = Math.max(1, Math.round((2 * Math.PI * base) / 0.66));
        const spin = random() * Math.PI * 2;
        for (const [row, center] of path.entries()) {
            const t = row / steps;
            const radius = tip + (base - tip) * (1 - t) ** 1.13;
            for (let col = 0; col <= sides; col++) {
                const angle = col * 2 * Math.PI / sides;
                const ridges = 1 + 0.077 * Math.sin(5 * angle + 1.65 * t + spin)
                    + 0.037 * Math.cos(9 * angle - 0.8 * t + 0.5 * spin);
                radial.copy(frames.normals[row]).multiplyScalar(Math.cos(angle))
                    .addScaledVector(frames.binormals[row], Math.sin(angle));
                positions.push(center.x + radius * ridges * radial.x,
                    center.y + radius * ridges * radial.y, center.z + radius * ridges * radial.z);
                normals.push(radial.x, radial.y, radial.z);
                uvs.push(repeats * col / sides, length * t / 1.85 + spin);
                if (row === steps || col === sides) continue;
                const i = first + row * (sides + 1) + col;
                indices.push(i, i + 1, i + sides + 1, i + 1, i + sides + 2, i + sides + 1);
            }
        }
        const end = path[steps], tangent = frames.tangents[steps];
        const cap = positions.length / 3, lastRing = first + steps * (sides + 1);
        positions.push(end.x, end.y, end.z);
        normals.push(tangent.x, tangent.y, tangent.z);
        uvs.push(0.5, length / 1.85 + spin);
        for (let col = 0; col < sides; col++) indices.push(cap, lastRing + col, lastRing + col + 1);
        return curve;
    }

    function spray(p: Vector3, reach: number, count: number) {
        for (let i = 0; i < count; i++) {
            const angle = random() * 2 * Math.PI;
            const radius = reach * Math.sqrt(random());
            const leaf = p.clone().add(new Vector3(
                Math.cos(angle) * radius, (random() - 0.5) * reach * 1.45, Math.sin(angle) * radius,
            ));
            foliage.push(leaf);
        }
    }

    const trunks: { joints: Dimensions[]; radius: number; heading: number }[] = [
        { joints: [[-0.18, -0.07, 0.08], [-0.18, 1.24, 0.17], [0.65, 2.55, 0.23], [1.13, 3.95, 0.58]], radius: 0.295, heading: 0.42 },
        { joints: [[0.04, -0.09, -0.12], [-0.45, 1.05, -0.22], [-1.45, 2.54, -0.51], [-1.57, 4.19, -0.88]], radius: 0.25, heading: 3.55 },
        { joints: [[0.16, -0.07, 0.14], [0.44, 1.18, 0.39], [0.33, 2.66, 1.41], [-0.11, 3.81, 1.72]], radius: 0.185, heading: 1.55 },
    ];
    for (const trunk of trunks) {
        const stem = limb(trunk.joints.map(point), trunk.radius, 0.123, 22, 24);
        for (let primary = 0; primary < 4; primary++) {
            const heading = trunk.heading + (primary - 1.5) * 0.65 + (random() - 0.5) * 0.38;
            const dx = Math.cos(heading), dz = Math.sin(heading);
            const origin = stem.getPoint(0.47 + primary * 0.16);
            const span = 2.35 + 0.82 * random() + (primary === 0 ? 0.36 : 0);
            const rise = 1.05 + 0.94 * random() + 0.23 * primary;
            const elbow = origin.clone().add(new Vector3(dx * span * 0.38 - dz * 0.25, rise * 0.34, dz * span * 0.38 + dx * 0.25));
            const end = origin.clone().add(new Vector3(dx * span, rise, dz * span));
            const branch = limb([origin, elbow, end], 0.123 - primary * 0.012, 0.025, 13, 14);
            for (let secondary = 0; secondary < 5; secondary++) {
                const fork = branch.getPoint(0.36 + 0.147 * secondary);
                const azimuth = heading + (secondary % 2 ? -1 : 1) * (0.46 + 0.89 * random());
                const spread = 0.72 + 0.87 * random();
                const lift = 0.32 + 0.95 * random();
                const tip = fork.clone().add(new Vector3(Math.cos(azimuth) * spread, lift, Math.sin(azimuth) * spread));
                const bend = fork.clone().lerp(tip, 0.49);
                bend.y -= 0.19;
                const twig = limb([fork, bend, tip], 0.034 - 0.0035 * secondary, 0.006, 7, 8);
                spray(twig.getPoint(0.55), 0.60, 8);
                spray(tip, 0.79, 11);
            }
        }
    }
    for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3 + random() * 0.19;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        limb([point([0, 0.13, 0]), point([dx * 0.5, 0.1, dz * 0.5]), point([dx * 1.16, -0.055, dz * 1.16])],
            0.1, 0.028, 7, 11);
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    return { geometry, foliage };
}
