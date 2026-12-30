import {
    BoxGeometry,
    DoubleSide,
    Group,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    type Material,
} from 'three';
import { entranceGlassZ, entranceHalfDoor } from './groundPlan';
import { metresPerPlanUnit } from './scale';

const half = entranceHalfDoor * metresPerPlanUnit;
const head = 2.78;
const railHeight = 0.075;
const centreSeam = 0.018;
const slide = half + 0.042;
const doorPlane = entranceGlassZ(entranceHalfDoor * 2) - 0.09;
const planScale = 1 / metresPerPlanUnit;
export const entranceDoorSound = { z: doorPlane * metresPerPlanUnit, slide };

export function buildEntranceDoors() {
    const group = new Group();
    group.name = 'Puerta automática de acceso';
    group.position.z = doorPlane;
    group.scale.set(planScale, 1, planScale);

    const bronze = new MeshStandardMaterial({ color: '#4e4336', metalness: 0.58, roughness: 0.39 });
    const sill = new MeshStandardMaterial({ color: '#aaa08d', metalness: 0.52, roughness: 0.53 });
    const glass = new MeshPhysicalMaterial({
        color: '#9cbeb8',
        roughness: 0.15,
        metalness: 0.06,
        clearcoat: 0.8,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: DoubleSide,
    });
    glass.forceSinglePass = true;
    const etched = new MeshBasicMaterial({
        color: '#d3c9b5', opacity: 0.54, transparent: true, depthWrite: false, side: DoubleSide,
    });

    function box(parent: Group, material: Material, x: number, y: number, z: number, w: number, h: number, d: number) {
        const mesh = new Mesh(new BoxGeometry(w, h, d), material);
        mesh.position.set(x, y, z);
        parent.add(mesh);
    }
    const openingWidth = 2 * half;
    box(group, bronze, 0, head - 0.035, 0, openingWidth * 2 + 0.12, railHeight, 0.15);
    box(group, bronze, 0, head - 0.019, 0.345, openingWidth + 0.13, 0.043, 0.54);
    box(group, sill, 0, 0.006, 0.16, openingWidth + 0.18, 0.012, 0.62);
    for (const z of [-0.055, 0.053]) box(group, bronze, 0, 0.013, z, openingWidth + 0.15, 0.004, 0.018);
    const led = new MeshBasicMaterial({ color: '#a2a08a' });
    for (const side of [-1, 1]) {
        box(group, bronze, 0, head - 0.135, side * 0.072, 0.33, 0.079, 0.07);
        box(group, led, 0, head - 0.153, side * 0.109, 0.068, 0.011, 0.004);
    }

    const width = half - centreSeam / 2;
    const panelHeight = head - 0.11;
    const glassGeometry = new PlaneGeometry(width - 0.078, panelHeight - 0.099);
    const marking = new PlaneGeometry(width - 0.084, 0.032);
    const leaves = [-1, 1].map((side) => {
        const leaf = new Group();
        leaf.name = side < 0 ? 'Hoja izquierda del acceso' : 'Hoja derecha del acceso';
        const panel = new Mesh(glassGeometry, glass);
        panel.position.y = (panelHeight + 0.036) / 2;
        leaf.add(panel);
        for (const edge of [-1, 1]) {
            box(leaf, bronze, edge * (width / 2 - 0.021), panelHeight / 2 + 0.027, 0, 0.042, panelHeight, 0.06);
            const band = new Mesh(marking, etched);
            band.position.set(0, 1.08 + edge * 0.048, 0.003);
            band.renderOrder = 2;
            leaf.add(band);
        }
        box(leaf, bronze, 0, 0.058, 0, width - 0.083, 0.065, 0.057);
        box(leaf, bronze, 0, panelHeight + 0.015, 0, width - 0.083, 0.041, 0.057);
        group.add(leaf);
        return { leaf, side };
    });

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let progress = 0;
    let opening = 0;
    let nearby = false;
    function setLeaves() {
        opening = MathUtils.smoothstep(progress, 0, 1);
        const offset = opening * slide;
        for (const { leaf, side } of leaves) leaf.position.x = side * (width / 2 + centreSeam / 2 + offset);
        group.userData.opening = progress;
    }
    setLeaves();

    return {
        group,
        get opening() { return opening; },
        update(x: number, z: number, y: number, dt = 0) {
            const distance = Math.abs(z - doorPlane * metresPerPlanUnit);
            const inPassage = distance < 0.19 && Math.abs(x) < half;
            const next = y < 3.7 && Math.abs(x) < (nearby ? 3.45 : 2.9) && distance < (nearby ? 4.75 : 4.0);
            if (next !== nearby) {
                nearby = next;
                led.color.set(nearby ? '#a9e6bc' : '#a2a08a');
            }
            const goal = nearby ? 1 : 0;
            // A map jump onto the threshold must resolve to an open passage immediately.
            const amount = inPassage || reducedMotion.matches ? goal :
                MathUtils.clamp(progress + Math.sign(goal - progress) * Math.min(dt, 0.12) / 0.78, 0, 1);
            if (amount === progress) return;
            progress = amount;
            setLeaves();
        },
        allows(x: number, z: number, y: number) {
            if (y > 3.7 || Math.abs(z - doorPlane * metresPerPlanUnit) >= 0.33) return true;
            const edge = centreSeam / 2 + MathUtils.smoothstep(progress, 0, 1) * slide;
            const distance = Math.abs(x);
            return distance + 0.28 < edge || distance - 0.28 > edge + width;
        },
    };
}
