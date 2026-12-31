import { Matrix4, Vector3 } from 'three';
import { seeded } from './exteriorMaterials';
import { backArcadeZ, mosaicCenterZ, mosaicFarZ, poolZ } from './gardenPlan';
import type { buildHorizon } from './horizon';
import { metresPerPlanUnit as unit } from './scale';

export const trees = ['oak', 'pine', 'cypress', 'willow'] as const;
export type Species = typeof trees[number] | 'barrel' | 'organ' | 'pear' | 'saguaro' | 'grass' | 'flowers';
type Plant = {
    kind: Species;
    matrix: Matrix4;
    size: number;
    tint: number;
    variant: number;
    contact: boolean;
    detail: 'distant' | 'near' | 'full';
};

export function plantingPlan(horizon: ReturnType<typeof buildHorizon>) {
    const plants: Plant[] = [];
    const random = seeded(72031);
    const growth = (x: number, z: number) => horizon.growthAt(x * unit, z * unit);
    // All models are in metres, with the origin at the roots. Only the garden
    // drawings below use the horizontal scale of the architectural plan.
    function place(kind: Species, x: number, y: number, z: number, size: number, contact = true, yaw = random() * 2 * Math.PI) {
        const cover = growth(x, z);
        const herb = kind === 'grass' || kind === 'flowers';
        const tree = trees.some(t => t === kind);
        size *= 1 + (cover - .5) * (herb ? .36 : tree ? .2 : -.12);
        const tint = .88 + random() * .2 + (.5 - cover) * .18;
        const matrix = new Matrix4().makeRotationY(yaw).scale(new Vector3(size, size, size));
        matrix.setPosition(x * unit, y - 0.012, z * unit);
        plants.push({ kind, matrix, size, tint, variant: random(), detail: 'distant', contact });
    }
    function patch(x: number, y: number, z: number, width: number, count: number) {
        const phase = random() * 6.28;
        const density = growth(x, z);
        const total = Math.round(count * (.56 + .81 * density));
        const bloom = .12 + .5 * growth(x + 37, z - 19);
        for (let i = 0; i < total; i++) {
            const a = phase + i * 2.4 + .45 * random();
            const r = width * Math.sqrt((i + random()) / total) * (.76 + .24 * random());
            place(random() < bloom ? 'flowers' : 'grass', x + r * Math.cos(a), y, z + r * .68 * Math.sin(a), .69 + random() * .59);
        }
    }
    function desert(x: number, y: number, z: number, kind: 'pear' | 'organ' | 'saguaro', scale: number) {
        const side = Math.sign(x);
        place(kind, x, y, z, scale, true, side * (1.12 + random() * .85));
        for (let i = 0; i < 3; i++) {
            place('barrel', x - side * (.44 + .21 * (i % 2)), y, z - .42 + i * .45, .66 + random() * .67);
        }
        patch(x + side * .64, y, z - .32, .69, 6);
    }

    // Frame the portico but leave the lettering, front doors and jacarandas clear.
    place('oak', -15.8, -.204, 11.45, .78);
    place('cypress', -19.85, -.204, 10.27, .79);
    place('cypress', -18.48, -.204, 9.68, .61);
    place('cypress', 17.6, -.204, 10.1, .81);
    place('cypress', 19.24, -.204, 11.3, .63);
    place('oak', 23.8, -.78, 3.4, 1.02);
    place('oak', -24.6, -.78, 2.8, 1.12);
    for (const side of [-1, 1]) {
        desert(side * 9.42, -.204, 11.45, 'pear', .86);
        desert(side * 13.65, -.204, 13.38, 'organ', .81);
        desert(side * 18.22, -.204, 14.1, 'pear', 1.15);
        for (let j = 0; j < 17; j++) {
            patch(side * (9.55 + (j % 6) * 1.98), -.204, 9.5 + Math.floor(j / 6) * 2.39 + random() * .74, 1.03, 9);
        }

        // Wildflowers drift along the woodland edge. The stone planters and
        // fountain beds belong to the formal garden in sculptureGarden.ts.
        for (let i = 0; i < 12; i++) {
            const z = 19.6 + (i + random()) * 2.85;
            const x = side * (22 + 5.8 * growth(side * 24, z + 51));
            patch(x, -.78, z, 1.3 + .58 * growth(x, z), 12);
        }

        // Larger dry gardens beyond the rail. Group the tall cacti away from
        // the view corridors and keep the drone stand and the arcade open.
        const stagger = side < 0 ? 2.25 : 0;
        for (let j = 0; j < 8; j++) {
            const z = 22.35 + j * 4.04 + stagger;
            const kind = j === 1 || j === 6 ? 'saguaro' : j % 2 ? 'organ' : 'pear';
            desert(side * (kind === 'saguaro' ? 16.27 : 13.52 + random() * 1.37), -.477, z, kind, .78 + random() * .29);
            patch(side * (12.45 + random() * .57), -.477, z, .95, 8);
            patch(side * (16.6 + random() * .79), -.477, Math.min(z + .88, mosaicFarZ - 1), 1.12, 7);
        }
        for (let j = 0; j < 7; j++) {
            const z = mosaicFarZ + 1.25 + j * 2.06;
            patch(side * (21.6 + random() * 1.1), -.78, z, 1.03, 9);
            if (j === 0 || j === 5) desert(side * 24.1, -.78, z, 'pear', .94);
        }
        place('oak', side * 17.3, -.477, 24.2 + stagger, .85);
        place('oak', side * 16.1, -.477, 43.5 + stagger, .91);
        for (let i = 0; i < 3; i++) place('cypress', side * (17.1 + random()), -.477, 30.3 + stagger + i * 1.62, .59 + random() * .28);
        place('willow', side * 24.6, -.78, poolZ - 4.6 + stagger, 1.1);
        place('willow', side * 15.2, -.78, backArcadeZ + 4.1, .93);
    }

    // Sightlines through the colonnade and towards the river cross several
    // stands. The gaps need to continue through the distant tree line.
    function glade(x: number, z: number) {
        if (z > backArcadeZ && Math.abs(x - 4 - .17 * (z - backArcadeZ)) < 5.8) return true;
        if (x < 0 && Math.abs(z - mosaicCenterZ + x * .095) < 6.3) return true;
        return x > 0 && Math.abs(z - poolZ + 4 - .12 * x) < 6.9;
    }
    for (const side of [-1, 1]) {
        for (let i = 0; i < 29; i++) {
            const x = side * (23 + 11 * random()), z = -12 + 2.91 * i + random();
            if (glade(x, z) || Math.abs(z - poolZ) < 6 || random() > .62 + .55 * growth(x, z)) continue;
            place(growth(x - 26, z + 29) > .66 ? 'pine' : 'oak', x, -.78, z, .58 + .42 * random());
        }
    }
    for (let i = 0; i < 24; i++) {
        const x = -30 + (i + .68 * random()) * 2.55, z = backArcadeZ + 5.8 + random() * 3.7;
        if (!glade(x, z)) place(growth(x, z) < .29 ? 'cypress' : 'oak', x, -.78, z, .68 + .34 * random());
    }
    const { positions, segments } = horizon;
    const sitesPerRing = 240;
    for (let i = 0; i < 3 * sitesPerRing; i++) {
        const ring = i % 3;
        const a = (Math.floor(i / 3) + random()) / sitesPerRing;
        const index = (ring * segments + Math.floor(a * segments)) * 3;
        const t = random();
        const along = (k: number) => positions[k] * (1 - t) + positions[k + segments * 3] * t;
        const x = along(index) / unit, z = along(index + 2) / unit;
        if (glade(x, z) || random() > .42 + .74 * growth(x, z)) continue;
        const pine = growth(x - 26, z + 29) + .14 * ring + .18 * (random() - .5);
        const kind = pine > .68 ? 'pine' : random() < .16 ? 'cypress' : 'oak';
        place(kind, x, Math.max(-.78, along(index + 1)) - .17, z, .52 + .47 * random(), false);
    }
    for (const { position: p, kind } of horizon.trees) {
        place(kind, p.x / unit, p.y - .16, p.z / unit, .46 + .48 * random(), false);
    }
    return plants;
}
