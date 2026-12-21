import {
    AdditiveBlending,
    BufferGeometry,
    DoubleSide,
    DynamicDrawUsage,
    Float32BufferAttribute,
    Group,
    InstancedMesh,
    MathUtils,
    Matrix4,
    MeshBasicMaterial,
    Object3D,
    Points,
    ShaderMaterial,
    Vector2,
} from 'three';
import { seeded } from './exteriorMaterials';
import { planterX, poolZ, seatingBays } from './gardenPlan';
import { metresPerPlanUnit } from './scale';

function silhouette(vertices: number[], indices: number[]) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    return geometry;
}

const flocks = [
    { count: 5, z: 17.2, height: 11.4, width: 14.4, depth: 13, speed: 0.34, phase: 2.85 },
    { count: 4, z: poolZ - 1.5, height: 11.3, width: 16.5, depth: 13, speed: -0.29, phase: 1.6 },
];

function flyingBirds() {
    const random = seeded(7853);
    const birds = flocks.flatMap((flock) => Array.from({ length: flock.count }, (_, index) => ({
        flock,
        trail: index * 0.125 + random() * 0.05,
        lateral: (index % 2 === 0 ? -1 : 1) * index * 0.49,
        height: (random() - 0.5) * 1.8,
        size: 0.87 + random() * 0.37,
        beat: 3.6 + random() * 1.5,
        phase: random() * Math.PI * 2,
    })));
    const material = new MeshBasicMaterial({
        color: '#3f3c36',
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        forceSinglePass: true,
    });
    const body = silhouette([
        0, 0.006, 0.19, -0.043, -0.019, 0.074, 0.043, -0.019, 0.074,
        0, 0.047, 0.037, 0, -0.044, -0.049, 0, 0.006, -0.135,
        -0.071, -0.003, -0.211, 0.071, -0.003, -0.211,
    ], [
        0, 1, 3, 0, 3, 2, 0, 2, 4, 0, 4, 1,
        1, 5, 3, 3, 5, 2, 2, 5, 4, 4, 5, 1, 1, 6, 5, 5, 7, 2, 5, 6, 7,
    ]);
    const wing = silhouette([
        0, 0, 0.061, 0.142, 0.014, 0.058, 0.249, 0.003, 0.028,
        0.366, -0.018, -0.071, 0.267, -0.008, -0.098,
        0.143, -0.01, -0.073, 0, 0, -0.063,
    ], [0, 1, 5, 0, 5, 6, 1, 2, 4, 1, 4, 5, 2, 3, 4]);
    const group = new Group();
    group.name = 'Bandadas del jardín';
    const meshes = [body, wing, wing.clone().scale(-1, 1, 1)].map((geometry) => {
        const mesh = new InstancedMesh(geometry, material, birds.length);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        group.add(mesh);
        return mesh;
    });
    const pose = new Object3D(), hinge = new Matrix4(), transform = new Matrix4();
    let previousTime = -1;
    pose.rotation.order = 'YXZ';
    function update(time: number, night: number) {
        material.opacity = 1 - MathUtils.smoothstep(night, 0.05, 0.52);
        group.visible = material.opacity > 0.005;
        if (!group.visible || time === previousTime) return;
        previousTime = time;
        for (const [index, bird] of birds.entries()) {
            const { flock, lateral, trail, height, size, phase, beat } = bird;
            const angle = time * flock.speed + flock.phase - trail * Math.sign(flock.speed);
            const glide = MathUtils.smoothstep(Math.sin(time * 1.65 + phase), -0.22, 0.36);
            const flap = glide * (0.12 + 0.73 * Math.sin(time * beat * Math.PI * 2 + phase)) - 0.10;
            const dx = flock.width * Math.cos(angle) * flock.speed;
            const dz = -flock.depth * Math.sin(angle) * flock.speed;
            pose.position.set(
                (flock.width + lateral) * Math.sin(angle),
                flock.height + height + 1.10 * Math.sin(angle * 2 + 0.42) + 0.11 * Math.sin(time * 1.5 + phase),
                flock.z * metresPerPlanUnit + (flock.depth + lateral) * Math.cos(angle),
            );
            pose.rotation.set(0.09 * Math.cos(angle * 2 + 0.42), Math.atan2(dx, dz), -0.23 * Math.sign(flock.speed));
            pose.scale.setScalar(size);
            pose.updateMatrix();
            meshes[0].setMatrixAt(index, pose.matrix);
            meshes[1].setMatrixAt(index, transform.multiplyMatrices(pose.matrix, hinge.makeRotationZ(flap)));
            meshes[2].setMatrixAt(index, transform.multiplyMatrices(pose.matrix, hinge.makeRotationZ(-flap)));
        }
        for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    }
    return { group, update };
}

function glowingFireflies() {
    const random = seeded(89931);
    const positions: number[] = [], phases: number[] = [], sizes: number[] = [];
    const clusters = [-1, 1].flatMap((side) => [
        [side * 7.1, 16.5],
        ...seatingBays.filter((_, index) => index % 2 === 0).map((z) => [side * (planterX - 0.61), z]),
        [side * 9.7, poolZ + 3.5],
    ]);
    for (const [x, z] of clusters) {
        for (let i = 0; i < 8; i++) {
            positions.push(
                (x + (random() - 0.5) * 1.4) * metresPerPlanUnit,
                0.23 + random() * 1.28,
                (z + (random() - 0.5) * 4.5) * metresPerPlanUnit,
            );
            phases.push(random() * Math.PI * 2);
            sizes.push(0.85 + random() * 0.45);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('phase', new Float32BufferAttribute(phases, 1));
    geometry.setAttribute('size', new Float32BufferAttribute(sizes, 1));
    const uniforms = { time: { value: 0 }, night: { value: 0 }, pixels: { value: 900 } };
    const material = new ShaderMaterial({
        uniforms,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        vertexShader: `
            uniform float time;
            uniform float night;
            uniform float pixels;
            attribute float phase;
            attribute float size;
            varying float glow;
            varying float warmth;
            void main() {
                vec3 drift = vec3(
                    0.59 * sin(time * 0.69 + phase * 2.3),
                    0.22 * sin(time * 1.13 + phase) + 0.10 * cos(time * 1.91 + phase),
                    0.68 * cos(time * 0.85 + phase * 1.4)
                );
                vec4 view = modelViewMatrix * vec4(position + drift, 1.0);
                gl_Position = projectionMatrix * view;
                gl_PointSize = clamp(pixels * projectionMatrix[1][1] * 0.10 * size / max(-view.z, 0.01), 1.0, 26.0);
                float blink = 0.5 + 0.5 * sin(time * (1.45 + 0.22 * size) + phase * 3.5);
                glow = night * pow(blink, 4.2) * (1.0 - smoothstep(25.0, 63.0, -view.z));
                warmth = 0.5 + 0.5 * sin(phase);
            }
        `,
        fragmentShader: `
            varying float glow;
            varying float warmth;
            void main() {
                vec2 centered = gl_PointCoord * 2.0 - 1.0;
                float radius = dot(centered, centered);
                float halo = exp(-radius * 8.0) * 0.46;
                float core = exp(-radius * 34.0);
                vec3 color = mix(vec3(0.60, 0.98, 0.15), vec3(0.97, 0.80, 0.25), warmth);
                gl_FragColor = vec4(mix(color, vec3(1.0, 0.99, 0.74), core), glow * (halo + core));
                #include <colorspace_fragment>
            }
        `,
    });
    const points = new Points(geometry, material), drawingBuffer = new Vector2();
    points.name = 'Luciérnagas en las jardineras';
    points.frustumCulled = false;
    points.onBeforeRender = (renderer) => {
        uniforms.pixels.value = renderer.getDrawingBufferSize(drawingBuffer).y;
    };
    function update(time: number, night: number) {
        uniforms.time.value = time;
        uniforms.night.value = MathUtils.smoothstep(night, 0.32, 0.96);
        points.visible = uniforms.night.value > 0.005;
    }
    return { points, update };
}

export function createWildlife() {
    const birds = flyingBirds(), fireflies = glowingFireflies();
    const group = new Group();
    group.name = 'Fauna del jardín';
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    group.add(birds.group, fireflies.points);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    function update(elapsed: number, night: number) {
        const time = reducedMotion.matches ? 1.7 : elapsed;
        birds.update(time, night);
        fireflies.update(time, night);
    }
    update(0, 0);
    return { group, update };
}
