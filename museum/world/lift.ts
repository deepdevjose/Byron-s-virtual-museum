import {
    BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
    PlaneGeometry, PointLight, type Material, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasMap, seeded, timber } from './exteriorMaterials';
import { archiveRoom, liftDepth, liftX, liftWidth, liftFrontZ, type LiftFloor } from './groundPlan';
import { metresPerPlanUnit } from './scale';

type Box = [x: number, y: number, z: number, depth: number, height: number, width: number];

// A frame, a wall or a moving leaf needs one draw per finish.
function fittings(parent: Group, material: Material, boxes: Box[]) {
    const pieces = boxes.map(([x, y, z, d, h, w]) => new BoxGeometry(d, h, w).translate(x, y, z));
    const mesh = new Mesh(mergeGeometries(pieces), material);
    pieces.forEach((piece) => piece.dispose());
    parent.add(mesh);
    return mesh;
}

export function buildLift(stone: Texture, probe: Texture | null, targets: Mesh[]) {
    const group = new Group();
    group.name = 'Ascensor';
    group.position.set(liftX, 0, liftFrontZ);
    group.rotation.y = -Math.PI / 2;
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);

    const random = seeded(426);
    const brushed = canvasMap(256, 256, (ctx) => {
        const image = ctx.createImageData(256, 256);
        for (let x = 0; x < 256; x++) {
            const grain = 219 + 14 * random() + 9 * Math.sin(x / 39);
            for (let y = 0; y < 256; y++) {
                const tone = grain + 5 * random();
                image.data.set([tone, tone, tone, 255], 4 * (x + y * 256));
            }
        }
        ctx.putImageData(image, 0, 0);
    });
    const bronze = new MeshStandardMaterial({ color: '#bb9978', map: brushed, roughness: 0.36, metalness: 0.55, envMap: probe });
    const trim = new MeshStandardMaterial({ color: '#665648', roughness: 0.48, metalness: 0.42, envMap: probe });
    const limestone = new MeshStandardMaterial({ map: stone, color: '#d4c4a9', roughness: 0.68 });
    const woodMap = timber();
    const oak = new MeshStandardMaterial({ map: woodMap, roughness: 0.56, emissive: '#9a7855', emissiveMap: woodMap, emissiveIntensity: 0.34 });
    const dark = new MeshStandardMaterial({ color: '#36312b', roughness: 0.83 });
    const light = new MeshBasicMaterial({ color: '#ffe5b3', toneMapped: false });
    const glass = new MeshStandardMaterial({ color: '#9db4ac', transparent: true, opacity: 0.19, depthWrite: false, roughness: 0.19 });
    const top = archiveRoom.floor;
    const opening = 1.48, head = 2.28, half = liftWidth / 2;
    const pier = (liftWidth - opening) / 2;
    const cab = new Group();
    cab.name = 'Cabina del ascensor';
    group.add(cab);

    // Each pair slides into the side pockets. The narrow glazed lights show the
    // stationary landing sills and shaft markers passing during the ride.
    function doors(parent: Group, x: number) {
        return [-1, 1].map((side) => {
            const leaf = new Group(), w = opening / 2, slit = 0.105, lower = 0.91, upper = 1.94;
            const edge = (w - slit) / 2;
            leaf.position.set(x, 0, 0);
            parent.add(leaf);
            fittings(leaf, bronze, [
                [0, lower / 2, 0, 0.045, lower, w],
                [0, (head + upper) / 2, 0, 0.045, head - upper, w],
                [0, (upper + lower) / 2, -(w + slit) / 4, 0.045, upper - lower, edge],
                [0, (upper + lower) / 2, (w + slit) / 4, 0.045, upper - lower, edge],
            ]);
            fittings(leaf, glass, [[0, (lower + upper) / 2, 0, 0.015, upper - lower, slit]]);
            fittings(leaf, trim, [[0, head / 2, -side * (w / 2 - 0.007), 0.049, head, 0.014]]);
            return leaf;
        });
    }

    const display = canvasMap(512, 120, () => {});
    const displayMaterial = new MeshBasicMaterial({ map: display, toneMapped: false });
    function sign(parent: Group, x: number, y: number, inside = false) {
        const mesh = new Mesh(new PlaneGeometry(0.83, 0.195), displayMaterial);
        mesh.rotation.y = inside ? Math.PI / 2 : -Math.PI / 2;
        mesh.position.set(x, y, 0);
        parent.add(mesh);
    }

    const shaftHeight = top + archiveRoom.height;
    // Join the side walls behind the jambs. Their outer faces used to overlap
    // across the full height of each landing, especially visible upstairs.
    const returnStart = 0.08;
    const returnDepth = liftDepth - 0.015 - returnStart;
    targets.push(fittings(group, limestone, [
        [returnStart + returnDepth / 2, shaftHeight / 2, -half + 0.07, returnDepth, shaftHeight, 0.14],
        [returnStart + returnDepth / 2, shaftHeight / 2, half - 0.07, returnDepth, shaftHeight, 0.14],
        [0.02, (top + head) / 2, 0, 0.12, top - head, liftWidth],
        [0.02, top + (head + archiveRoom.height) / 2, 0, 0.12, archiveRoom.height - head, liftWidth],
    ]));
    const guideMarks: Box[] = [];
    for (let y = head + 0.35; y < top; y += 0.55) {
        guideMarks.push([0.094, y, 0, 0.014, 0.035, opening + 0.08]);
    }
    // End inside the partition and between the returns so the shaft has one face at each joint.
    fittings(group, trim, [[liftDepth - 0.06, shaftHeight / 2, 0, 0.09, shaftHeight, liftWidth - 0.28], ...guideMarks]);
    fittings(group, dark, [[liftDepth / 2, top + 2.9, 0, liftDepth - 0.18, 0.1, liftWidth - 0.28]]);

    function landing(level: LiftFloor, elevation: number) {
        const lobby = new Group();
        lobby.name = level === 'archive' ? 'Rellano del archivo' : 'Rellano de Mujeres';
        lobby.position.y = elevation;
        group.add(lobby);
        targets.push(fittings(lobby, limestone, [-1, 1].map((s): Box =>
            [0.015, head / 2, s * (opening + pier) / 2, 0.13, head, pier])));
        fittings(lobby, trim, [
            [-0.062, head / 2, -opening / 2 - 0.045, 0.095, head, 0.09],
            [-0.062, head / 2, opening / 2 + 0.045, 0.095, head, 0.09],
            [-0.062, head + 0.046, 0, 0.095, 0.092, opening + 0.18],
            [0.025, 0.006, 0, 0.27, 0.012, opening],
        ]);
        sign(lobby, -0.049, 2.53);
        const z = opening / 2 + pier * 0.48;
        const plate = fittings(lobby, trim, [[-0.071, 1.19, z, 0.036, 0.34, 0.19]]);
        const buttonMat = new MeshStandardMaterial({ color: '#d7bd91', metalness: 0.36, roughness: 0.31, emissive: '#ffb855', emissiveIntensity: 0.12 });
        const button = new Mesh(new CylinderGeometry(0.066, 0.066, 0.025, 28).rotateZ(Math.PI / 2), buttonMat);
        button.position.set(-0.101, 1.19, z);
        lobby.add(button);
        for (const mesh of [button, plate]) {
            mesh.userData.liftCall = level;
            targets.push(mesh);
        }
        const arrow = canvasMap(96, 96, (ctx) => {
            ctx.strokeStyle = '#403125';
            ctx.lineWidth = 9;
            ctx.lineJoin = 'round';
            const up = level === 'gallery';
            ctx.beginPath();
            ctx.moveTo(18, up ? 62 : 34); ctx.lineTo(48, up ? 32 : 64); ctx.lineTo(78, up ? 62 : 34);
            ctx.stroke();
        });
        const face = new Mesh(new PlaneGeometry(0.096, 0.096), new MeshBasicMaterial({ map: arrow, transparent: true, depthWrite: false }));
        face.rotation.y = -Math.PI / 2;
        face.position.x = -0.017;
        button.add(face);
        return { doors: doors(lobby, 0.115), button };
    }
    const lower = landing('gallery', 0), upper = landing('archive', top);
    // Wrap the exposed upper shaft and bridge the recessed floor joint.
    // The side courses stop at the rear course, leaving the sill unobstructed.
    const skirtStart = -0.048, skirtEnd = liftDepth - 0.015;
    fittings(group, trim, [
        ...[-1, 1].map((side): Box => [
            (skirtStart + skirtEnd) / 2, top + 0.0625, side * (half + 0.019),
            skirtEnd - skirtStart, 0.125, 0.038,
        ]),
        [skirtEnd + 0.024, top + 0.0625, 0, 0.048, 0.125, liftWidth + 0.076],
    ]);
    fittings(group, bronze, [[-0.059, top + 3.03, 0, 0.038, 0.027, liftWidth - 0.4]]);

    const cabHeight = 2.63, innerHalf = half - 0.18, back = liftDepth - 0.2;
    const interiorWidth = innerHalf * 2, cabFront = 0.295;
    fittings(cab, dark, [
        [(cabFront + back) / 2, cabHeight - 0.035, 0, back - cabFront, 0.07, interiorWidth],
        [back - 0.01, cabHeight / 2, 0, 0.08, cabHeight, interiorWidth],
        [cabFront, (cabHeight + head) / 2, 0, 0.065, cabHeight - head, interiorWidth],
        ...[-1, 1].map((s): Box => [cabFront, head / 2, s * (opening + (interiorWidth - opening) / 2) / 2, 0.065, head, (interiorWidth - opening) / 2]),
    ]);
    fittings(cab, oak, [
        [back - 0.075, 1.32, 0, 0.065, 2.47, interiorWidth - 0.08],
        ...[-1, 1].map((s): Box => [(back + cabFront) / 2, cabHeight / 2, s * innerHalf, back - cabFront, cabHeight, 0.07]),
    ]);
    // The landing sill ends at 0.16 m. Keep the moving deck on the cabin side
    // of that joint instead of rendering two almost coincident floor surfaces.
    const deckStart = 0.16;
    fittings(cab, limestone, [[(back + deckStart) / 2, -0.026, 0, back - deckStart, 0.078, interiorWidth]]);
    fittings(cab, bronze, [
        [back - 0.17, 0.93, 0, 0.045, 0.052, interiorWidth - 0.34],
        ...[-1, 1].map((s): Box => [(back + cabFront) / 2, 0.93, s * (innerHalf - 0.075), back - cabFront - 0.28, 0.052, 0.045]),
    ]);
    fittings(cab, light, [
        [back / 2 + 0.1, cabHeight - 0.084, 0, 1.65, 0.024, 1.20],
        ...[-1, 1].map((s): Box => [back - 0.12, 1.32, s * (innerHalf - 0.09), 0.025, 2.42, 0.022]),
    ]);
    const ceilingLight = new PointLight(0xffe8ca, 7, 4);
    ceilingLight.position.set(back / 2, cabHeight - 0.12, 0);
    cab.add(ceilingLight);
    sign(cab, cabFront + 0.041, 2.435, true);
    // Even the raised edge of each sliding leaf must clear the cabin jamb.
    const innerDoors = doors(cab, 0.224);
    let lastReading = '';
    const callButton = (floor: LiftFloor) => (floor === 'gallery' ? lower : upper).button;
    function press(floor: LiftFloor) {
        const button = callButton(floor);
        button.position.x = -0.098;
        button.material.emissiveIntensity = 1.6;
    }
    function set(elevation: number, landingFloor: LiftFloor, open: number, called: LiftFloor | null, direction: number) {
        cab.position.y = elevation;
        for (const [i, side] of [-1, 1].entries()) {
            const closed = side * opening / 4;
            const slide = side * open * (opening / 2 + 0.025);
            innerDoors[i].position.z = closed + slide;
            lower.doors[i].position.z = closed + (landingFloor === 'gallery' ? slide : 0);
            upper.doors[i].position.z = closed + (landingFloor === 'archive' ? slide : 0);
        }
        for (const [floor, item] of [['gallery', lower], ['archive', upper]] as const) {
            const lit = floor === called;
            item.button.material.emissiveIntensity = lit ? 1.6 : 0.12;
            item.button.position.x = lit ? -0.098 : -0.101;
        }
        const reading = (direction > 0 ? '↑   ' : direction < 0 ? '↓   ' : '') + (elevation >= top / 2 ? '01' : 'PB');
        if (reading !== lastReading) {
            lastReading = reading;
            const ctx = display.image.getContext('2d')!;
            ctx.fillStyle = '#211e19'; ctx.fillRect(0, 0, 512, 120);
            ctx.strokeStyle = '#7f6a4d'; ctx.lineWidth = 4; ctx.strokeRect(3, 3, 506, 114);
            ctx.fillStyle = '#e2c49b'; ctx.font = '28px sans-serif'; ctx.textAlign = 'left';
            ctx.textBaseline = 'middle'; ctx.fillText('ASCENSOR', 28, 63);
            ctx.fillStyle = '#ffdb91'; ctx.font = 'bold 61px monospace'; ctx.textAlign = 'right'; ctx.fillText(reading, 480, 65);
            display.needsUpdate = true;
        }
    }
    set(0, 'gallery', 0, null, 0);
    return { group, set, callButton, press };
}
export type LiftModel = ReturnType<typeof buildLift>;
