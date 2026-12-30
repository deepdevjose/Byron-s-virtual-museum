import {
    BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
    Object3D, PlaneGeometry, Vector3, type Material, type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import aircraftUrl from '../../src/3d/cinema-octocopter.glb?url';
import dockUrl from '../../src/3d/drone-docking-station.glb?url';
import visorUrl from '../../src/3d/ar-headset.glb?url';
import remoteUrl from '../../src/3d/drone-remote-controller.glb?url';
import { canvasMap, timber } from './exteriorMaterials';
import { droneDock, flightStand } from './gardenPlan';
import { metresPerPlanUnit as unit } from './scale';

export const plazaY = -0.75;
const dockScale = 1.32;
export const home = new Vector3(droneDock.x * unit, plazaY + 0.12 + 0.512 * dockScale, droneDock.z * unit);
export type DroneStation = ReturnType<typeof buildDroneStation>;

export async function loadFlightModels() {
    const loader = new GLTFLoader();
    return Promise.all([aircraftUrl, dockUrl, visorUrl, remoteUrl].map(async url => (await loader.loadAsync(url)).scene));
}

export function buildDroneStation(models: Group[], stone: Texture, shade: MeshBasicMaterial, targets: Mesh[]) {
    const [aircraft, dock, visor, remote] = models;
    const group = new Group();
    group.name = 'El Pisal · Estación de vuelo';
    group.scale.set(1 / unit, 1, 1 / unit);
    const stand = new Group();
    stand.position.set(flightStand.x * unit, plazaY, flightStand.z * unit);
    stand.rotation.y = -Math.PI / 2;
    group.add(stand, aircraft, dock);
    const brass = new MeshStandardMaterial({ color: '#cca56c', metalness: 0.56, roughness: 0.37 });
    const limestone = new MeshStandardMaterial({ map: stone, color: '#e7d6bd', roughness: 0.76 });
    const wood = new MeshStandardMaterial({ map: timber(false), color: '#966745', roughness: 0.65 });
    const enamel = new MeshStandardMaterial({ color: '#233835', roughness: 0.46, metalness: 0.22 });
    const glow = new MeshStandardMaterial({ color: '#ffedcc', emissive: '#ffcd84' });
    glow.userData.dayGlow = 0.43;
    glow.userData.nightGlow = 2.1;
    function slab(parent: Group, mat: Material, w: number, h: number, d: number, x: number, y: number, z: number) {
        const part = new Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.023, h / 3, d / 3)), mat);
        part.position.set(x, y, z);
        part.castShadow = mat !== glow;
        part.receiveShadow = true;
        parent.add(part);
    }
    function contact(parent: Group, w: number, d: number, x: number, y: number, z: number) {
        const mesh = new Mesh(new PlaneGeometry(w, d), shade);
        mesh.position.set(x, y, z);
        mesh.rotation.x = -Math.PI / 2;
        parent.add(mesh);
    }
    contact(stand, 2.5, 1.45, 0, 0.008, 0);
    slab(stand, limestone, 1.34, 0.13, 0.76, 0, 0.065, 0);
    slab(stand, brass, 1.22, 0.035, 0.63, 0, 0.145, 0);
    slab(stand, enamel, 1.16, 0.88, 0.57, 0, 0.59, 0);
    for (let k = -8; k <= 8; k++)
        slab(stand, wood, 0.048, 0.83, 0.056, k * 0.067, 0.585, 0.294);
    slab(stand, glow, 1.26, 0.016, 0.65, 0, 1.027, 0);
    slab(stand, limestone, 1.42, 0.085, 0.78, 0, 1.08, 0);
    slab(stand, enamel, 1.30, 0.018, 0.675, 0, 1.131, 0);
    // The engraved panel sits behind the equipment, clear of the pickup area.
    slab(stand, brass, 1.22, 0.46, 0.053, 0, 1.51, -0.315);
    for (const x of [-0.49, 0.49]) slab(stand, brass, 0.032, 0.22, 0.032, x, 1.23, -0.315);
    const plaque = canvasMap(1536, 560, ctx => {
        ctx.fillStyle = '#19312e';
        ctx.fillRect(0, 0, 1536, 560);
        ctx.fillStyle = '#ddbc88';
        ctx.font = '40px Arial';
        ctx.fillText('E L   P I S A L      /      0 1', 82, 102);
        ctx.fillStyle = '#fff3de';
        ctx.font = '142px Georgia, serif';
        ctx.fillText('Vista aérea', 74, 292);
        ctx.strokeStyle = '#c4a36d';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(80, 369); ctx.lineTo(1456, 369); ctx.stroke();
        ctx.font = '49px Georgia, serif';
        ctx.fillText('01    Visor', 82, 480);
        ctx.fillText('02    Control', 823, 480);
        for (const x of [1205, 1378]) for (const y of [120, 266]) {
            ctx.beginPath(); ctx.arc(x, y, 66, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(1292, 193); ctx.stroke();
        }
    });
    const sign = new Mesh(new PlaneGeometry(1.19, 0.432), new MeshBasicMaterial({ map: plaque, toneMapped: false }));
    sign.position.set(0, 1.51, -0.287);
    stand.add(sign);
    const hidden = new MeshBasicMaterial({ visible: false });
    const items = { 'drone-visor': visor, 'drone-remote': remote };
    for (const [id, model] of Object.entries(items)) {
        const headset = model === visor;
        const x = headset ? -0.31 : 0.31;
        const riser = new Mesh(new CylinderGeometry(0.206, 0.219, 0.04, 48), brass);
        riser.position.set(x, 1.16, 0.025);
        stand.add(riser);
        slab(stand, enamel, 0.339, 0.014, 0.253, x, 1.187, 0.025);
        model.position.set(x, 1.195, headset ? 0.112 : 0.05);
        stand.add(model);
        const target = new Mesh(new BoxGeometry(0.57, 0.39, 0.49), hidden);
        target.position.set(x, 1.24, 0.043);
        Object.assign(target.userData, { action: id, reach: 2.65 });
        stand.add(target);
        targets.push(target);
    }
    dock.position.set(home.x, plazaY + 0.12, home.z);
    dock.scale.setScalar(dockScale);
    dock.rotation.y = -Math.PI / 2;
    const parked = dock.getObjectByName('Parked_Drone');
    if (parked) parked.visible = false;
    contact(group, 2.6, 2.7, home.x, plazaY + 0.008, home.z);
    slab(group, limestone, 1.6, 0.12, 1.58, home.x, plazaY + 0.06, home.z);
    aircraft.position.copy(home);
    aircraft.scale.setScalar(0.49);
    aircraft.rotation.y = Math.PI + 0.18;
    const rotors: Object3D[] = [];
    aircraft.traverse(node => {
        if (node.name.startsWith('Rotor_')) rotors.push(node);
    });
    const gimbal = aircraft.getObjectByName('Gimbal');
    // Optical centre of the supplied camera, just beyond its front glass.
    const lens = new Object3D();
    lens.position.set(0, gimbal ? -0.26 : 0.30, 0.233);
    (gimbal ?? aircraft).add(lens);
    for (const model of models) model.traverse(object => {
        if (!(object instanceof Mesh)) return;
        object.castShadow = object.receiveShadow = true;
        const mat = object.material;
        // Dark industrial surfaces should remain legible next to the path lights.
        if (mat instanceof MeshStandardMaterial) {
            mat.metalness = Math.min(mat.metalness, 0.54);
            if (mat.name.startsWith('Lamp_')) {
                mat.emissive.copy(mat.color);
                mat.emissiveIntensity = 1.8;
            }
        }
    });
    return { group, aircraft, rotors, gimbal, lens, items };
}
