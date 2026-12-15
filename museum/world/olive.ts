import {
    CanvasTexture,
    Color,
    DoubleSide,
    InstancedMesh,
    Mesh,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    SRGBColorSpace,
    Vector3,
} from 'three';
import { seeded } from './exteriorMaterials';

// Reuse the authored canopy's branch endpoints. Each cutout carries a small
// olive twig, with pointed leaves, a central vein and a silvery underside.
export function dressOlive(model: Object3D) {
    model.updateWorldMatrix(true, true);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext('2d')!;
    ctx.translate(15, 166);
    ctx.strokeStyle = '#84755b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(112, -46, 223, -145);
    ctx.stroke();
    for (let i = 0; i < 9; i++)
        for (const side of [-1, 1]) {
            const t = 0.08 + i * 0.095,
                x = t * 222,
                y = -t * (83 + 61 * t);
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(-0.61 + side * (0.5 + 0.14 * Math.sin(i * 4)));
            const len = 47 - i * 2.7,
                breadth = 6.3 - i * 0.26;
            const gradient = ctx.createLinearGradient(0, -breadth, 0, breadth);
            gradient.addColorStop(0, side === 1 ? '#848e60' : '#aab29a');
            gradient.addColorStop(0.51, '#82936b');
            gradient.addColorStop(0.54, '#63784b');
            gradient.addColorStop(1, '#4e633f');
            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(len * 0.3, -breadth, len * 0.65, -breadth, len, 0);
            ctx.bezierCurveTo(len * 0.66, breadth, len * 0.33, breadth, 0, 0);
            ctx.fill();
            ctx.restore();
        }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    const material = new MeshStandardMaterial({ map, alphaTest: 0.42, side: DoubleSide, roughness: 0.73 });
    const centers: Vector3[] = [];
    model.traverse((obj) => {
        if (!(obj instanceof Mesh) || !obj.material.name.startsWith('Foglia')) return;
        const attr = obj.geometry.getAttribute('position');
        for (let i = 0; i < attr.count; i += 43)
            centers.push(new Vector3().fromBufferAttribute(attr, i).applyMatrix4(obj.matrixWorld));
        obj.visible = false;
    });
    const sprays = new InstancedMesh(new PlaneGeometry(1, 0.75), material, centers.length);
    const sprig = new Object3D(),
        random = seeded(1941);
    centers.forEach((p, i) => {
        sprig.position.copy(p);
        sprig.rotation.set((random() - 0.5) * 1.8, random() * 2 * Math.PI, (random() - 0.5) * 1.7);
        sprig.scale.setScalar(0.35 + 0.3 * random());
        sprig.updateMatrix();
        sprays.setMatrixAt(i, sprig.matrix);
        const light = 0.68 + 0.3 * random();
        sprays.setColorAt(i, new Color(light, light, light * 0.96));
    });
    sprays.name = 'Olivo del vestíbulo';
    sprays.castShadow = true;
    sprays.receiveShadow = true;
    return sprays;
}
