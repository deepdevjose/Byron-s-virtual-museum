import { metresPerPlanUnit } from './scale';
import {
    BufferGeometry,
    CatmullRomCurve3,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshStandardMaterial,
    SphereGeometry,
    Vector3,
    type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sculptureStands } from './groundPlan';

// Sculpted cross sections follow the gesture in each catalogue photograph.
// The side and rear volumes are interpretations shown as such on the pedestals.
type Section = [number, number, number, number, number];
function casting(sections: Section[]) {
    const spine = new CatmullRomCurve3(sections.map(([x, y, z]) => new Vector3(x, y, z)));
    const positions: number[] = [],
        indices: number[] = [];
    const rings = (sections.length - 1) * 7,
        sides = 18,
        front = new Vector3(0, 0, 1);
    for (let i = 0; i <= rings; i++) {
        const t = i / rings,
            p = spine.getPoint(t),
            axis = spine.getTangent(t);
        const across = axis.clone().cross(front).normalize(),
            depth = across.clone().cross(axis).normalize();
        const segment = Math.min(sections.length - 2, Math.floor(i / 7)),
            f = i / 7 - segment;
        const a = sections[segment],
            b = sections[segment + 1];
        const rx = a[3] + (b[3] - a[3]) * f,
            rz = a[4] + (b[4] - a[4]) * f;
        for (let j = 0; j < sides; j++) {
            const angle = (j * 2 * Math.PI) / sides;
            positions.push(
                ...p
                    .clone()
                    .addScaledVector(across, rx * Math.cos(angle))
                    .addScaledVector(depth, rz * Math.sin(angle))
                    .toArray(),
            );
            if (i < rings) {
                const v = i * sides + j,
                    n = i * sides + ((j + 1) % sides);
                indices.push(v, v + sides, n, n, v + sides, n + sides);
            }
        }
    }
    for (let j = 1; j < sides - 1; j++)
        indices.push(0, j, j + 1, rings * sides, rings * sides + j + 1, rings * sides + j);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
}
const figures: Section[][][] = [
    [
        [
            [-0.12, 0, 0.08, 0.1, 0.09],
            [0.02, 0.08, 0.02, 0.065, 0.075],
            [0.06, 0.58, 0.03, 0.08, 0.075],
            [0.09, 1.02, 0, 0.12, 0.09],
            [0.04, 1.32, 0, 0.09, 0.07],
            [-0.05, 1.55, -0.01, 0.19, 0.1],
            [0.08, 1.72, 0, 0.055, 0.06],
        ],
        [
            [0.09, 1.02, 0, 0.1, 0.08],
            [-0.18, 0.89, -0.02, 0.085, 0.07],
            [-0.31, 0.57, -0.08, 0.072, 0.05],
            [0.08, 0.58, -0.17, 0.048, 0.05],
            [0.37, 0.55, -0.24, 0.014, 0.035],
        ],
        [
            [-0.05, 1.54, 0, 0.12, 0.08],
            [-0.29, 1.61, 0.04, 0.055, 0.05],
            [-0.52, 1.58, 0.04, 0.045, 0.034],
            [-0.65, 1.63, 0.07, 0.035, 0.025],
            [-0.63, 1.73, 0.08, 0.011, 0.016],
        ],
        [
            [0.04, 1.57, 0, 0.08, 0.065],
            [0.26, 1.61, 0.03, 0.072, 0.06],
            [0.47, 1.47, 0.04, 0.054, 0.048],
            [0.36, 1.28, 0.13, 0.032, 0.034],
            [0.41, 1.18, 0.16, 0.014, 0.022],
        ],
    ],
    [
        [
            [0, 0, 0, 0.16, 0.12],
            [-0.03, 0.38, 0, 0.12, 0.095],
            [0.01, 0.75, 0.02, 0.13, 0.087],
            [-0.03, 1.2, 0, 0.082, 0.07],
            [0.02, 1.48, -0.03, 0.15, 0.1],
            [0.06, 1.84, 0.01, 0.035, 0.045],
        ],
        [
            [-0.03, 1.42, 0, 0.08, 0.08],
            [-0.29, 1.54, 0, 0.14, 0.08],
            [-0.4, 1.18, 0.02, 0.095, 0.07],
            [-0.31, 0.84, 0.11, 0.045, 0.04],
            [-0.47, 0.56, 0.17, 0.018, 0.032],
        ],
        [
            [0.05, 1.48, 0, 0.11, 0.07],
            [0.26, 1.56, -0.07, 0.13, 0.08],
            [0.46, 1.12, -0.03, 0.12, 0.08],
            [0.48, 0.93, 0.01, 0.08, 0.07],
            [0.17, 0.88, 0.13, 0.045, 0.04],
            [0.24, 1.02, 0.15, 0.014, 0.02],
        ],
    ],
    [
        [
            [-0.49, 0, 0.08, 0.095, 0.09],
            [-0.39, 0.12, 0.09, 0.08, 0.09],
            [-0.25, 0.68, 0.02, 0.13, 0.1],
            [-0.09, 0.48, 0.03, 0.15, 0.12],
            [0.16, 0.15, 0, 0.18, 0.14],
            [0.26, 0.3, -0.06, 0.17, 0.13],
            [0.16, 0.75, -0.08, 0.08, 0.06],
            [0.08, 1.13, 0, 0.11, 0.09],
        ],
        [
            [0.13, 0.23, -0.08, 0.14, 0.12],
            [-0.2, 0.45, -0.2, 0.12, 0.09],
            [-0.39, 0.64, -0.17, 0.095, 0.08],
            [-0.52, 0.14, -0.11, 0.05, 0.045],
        ],
        [
            [0.11, 1.09, 0, 0.095, 0.07],
            [-0.09, 1.1, 0.02, 0.075, 0.065],
            [-0.23, 1.17, 0.04, 0.067, 0.056],
            [-0.17, 1.45, 0.1, 0.035, 0.036],
            [-0.12, 1.52, 0.12, 0.016, 0.023],
        ],
        [
            [0.16, 0.18, -0.08, 0.1, 0.1],
            [0.43, 0.19, -0.18, 0.09, 0.08],
            [0.51, 0.59, -0.19, 0.085, 0.07],
            [0.58, 1.03, -0.15, 0.14, 0.11],
            [0.6, 1.16, -0.11, 0.09, 0.07],
        ],
    ],
];
export function sculptureStudies(probe: Texture | null, targets: Mesh[]) {
    const group = new Group();
    const heads = [
        [0.09, 1.8, 0, 0.1, 0.13, 0.086],
        [0.07, 1.94, 0.015, 0.14, 0.09, 0.1],
        [0.085, 1.27, 0.015, 0.095, 0.15, 0.09],
    ];
    figures.forEach((limbs, i) => {
        const parts = limbs.map(casting);
        const [x, y, z, w, h, d] = heads[i];
        parts.push(new SphereGeometry(1, 22, 16).scale(w, h, d).rotateZ(-0.18).translate(x, y, z));
        // All cast surfaces use smooth normals; no texture coordinates are needed.
        for (const g of parts) g.deleteAttribute('uv');
        const geo = mergeGeometries(parts);
        parts.forEach((g) => g.dispose());
        const metal = new MeshStandardMaterial({
            color: ['#96724a', '#849086', '#966f55'][i],
            roughness: 0.35,
            metalness: 0.74,
            envMap: probe,
            envMapIntensity: 1.25,
        });
        const figure = new Mesh(geo, metal),
            stand = sculptureStands[i];
        figure.position.set(stand.position[0], 0.85, stand.position[2]);
        figure.rotation.y = stand.angle + Math.PI;
        figure.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
        figure.castShadow = true;
        figure.receiveShadow = true;
        figure.userData.artworkId = stand.id;
        targets.push(figure);
        group.add(figure);
    });
    return group;
}
