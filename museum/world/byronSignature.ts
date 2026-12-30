import {
    ExtrudeGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    NoColorSpace,
    PlaneGeometry,
    RepeatWrapping,
    ShapePath,
    ShapeUtils,
    type Texture,
    Vector2,
} from 'three';
import { canvasMap, seeded } from './exteriorMaterials';
import { signatureZ } from './groundPlan';
import { metresPerPlanUnit } from './scale';

// Keep sub-pixel curves but discard nearly collinear samples before triangulating.
function simplify(points: Vector2[], start: number, end: number, path: ShapePath) {
    const a = points[start],
        b = points[end];
    const dx = b.x - a.x,
        dy = b.y - a.y;
    let max = 0.65 * Math.hypot(dx, dy),
        split = -1;
    for (let i = start + 1; i < end; i++) {
        const distance = Math.abs(dx * (points[i].y - a.y) - dy * (points[i].x - a.x));
        if (distance > max) {
            split = i;
            max = distance;
        }
    }
    if (split < 0) path.lineTo(b.x, b.y);
    else {
        simplify(points, start, split, path);
        simplify(points, split, end, path);
    }
}

// March the half-alpha contour once, keeping the ink to the right of each edge.
// This preserves the artist's actual strokes as well as the counters of the name.
function outlines({ data, width, height }: ImageData) {
    const next = new Map<number, number>();
    for (let y = 0; y < height - 1; y++) {
        for (let x = 0; x < width - 1; x++) {
            const pixel = y * width + x,
                alpha = pixel * 4 + 3;
            const a = data[alpha] >= 128,
                b = data[alpha + 4] >= 128;
            const d = data[alpha + width * 4] >= 128,
                c = data[alpha + width * 4 + 4] >= 128;
            // Every crossing is identified by the pixel it starts on and its axis.
            const top = 2 * pixel,
                left = top + 1,
                right = top + 3,
                bottom = top + width * 2;
            if (a && !b) next.set(top, !d ? left : !c ? bottom : right);
            if (b && !c) next.set(right, !a ? top : !d ? left : bottom);
            if (c && !d) next.set(bottom, !b ? right : !a ? top : left);
            if (d && !a) next.set(left, !c ? bottom : !b ? right : top);
        }
    }
    const path = new ShapePath();
    for (const start of next.keys()) {
        let edge = start;
        const points: Vector2[] = [];
        do {
            const vertical = edge % 2,
                pixel = edge >> 1;
            const i = pixel * 4 + 3;
            const t = (127.5 - data[i]) / (data[i + 4 * (vertical ? width : 1)] - data[i]);
            points.push(
                new Vector2(
                    (pixel % width) - width / 2 + (vertical ? 0 : t),
                    height / 2 - Math.floor(pixel / width) - (vertical ? t : 0),
                ),
            );
            const after = next.get(edge)!;
            next.delete(edge);
            edge = after;
        } while (next.has(edge));
        if (edge !== start || Math.abs(ShapeUtils.area(points)) < 5) continue;
        const middle = Math.floor(points.length / 2);
        points.push(points[0]);
        path.moveTo(points[0].x, points[0].y);
        simplify(points, 0, middle, path);
        simplify(points, middle, points.length - 1, path);
    }
    return path.toShapes(false);
}

export function buildByronSignature(signature: HTMLImageElement, targets: Mesh[], envMap: Texture | null = null) {
    const group = new Group();
    group.name = 'Firma de Byron Gálvez';
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    // The faces of the wooden battens are 0.0695 plan units ahead of the shaft.
    group.position.set(0, 4.5, signatureZ + 0.07);
    const mask = document.createElement('canvas');
    mask.width = 1024;
    mask.height = 512;
    const ctx = mask.getContext('2d')!;
    const aspect = signature.naturalWidth / signature.naturalHeight;
    const w = Math.min(976, 382 * aspect);
    ctx.drawImage(signature, (mask.width - w) / 2, 15, w, w / aspect);
    ctx.font = '500 69px sans-serif';
    const name = 'BYRON GÁLVEZ';
    const tracking = (848 - ctx.measureText(name).width) / (name.length - 1);
    let x = (mask.width - 848) / 2;
    for (const glyph of name) {
        ctx.fillText(glyph, x, 484);
        x += ctx.measureText(glyph).width + tracking;
    }
    const scale = 5.15 / mask.width;
    const geometry = new ExtrudeGeometry(outlines(ctx.getImageData(0, 0, mask.width, mask.height)), {
        depth: 12,
        bevelSize: 0.78,
        bevelThickness: 0.94,
        bevelSegments: 1,
    });
    geometry.scale(scale, scale, scale);
    const random = seeded(1941);
    // Satin finish. ExtrudeGeometry's front UVs are in the same units as the mask.
    const brushing = canvasMap(64, 256, (ctx) => {
        for (let i = 0; i < 256; i++) {
            const value = 162 + Math.floor(random() * 92);
            ctx.fillStyle = `rgb(${value},${value},${value})`;
            ctx.fillRect(0, i, 64, 1);
        }
    });
    brushing.colorSpace = NoColorSpace;
    brushing.wrapS = brushing.wrapT = RepeatWrapping;
    brushing.repeat.set(1 / 128, 1 / 128);
    const letters = new Mesh(
        geometry,
        new MeshStandardMaterial({
            color: '#eff3f7',
            metalness: envMap ? 0.84 : 0.32,
            roughness: 0.42,
            roughnessMap: brushing,
            envMap,
            envMapIntensity: 1.36,
            emissive: '#bcc8d4',
            emissiveIntensity: 0.23,
        }),
    );
    letters.position.z = 0.014;
    letters.name = 'Firma en aluminio cepillado';
    letters.userData.action = 'court';
    targets.push(letters);
    // Contact shadow follows the open strokes, including the accent and letter holes.
    const shadow = canvasMap(512, 256, (c) => {
        c.shadowBlur = 3;
        c.shadowColor = '#000';
        c.drawImage(mask, 0, 0, 512, 256);
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = '#160e0a';
        c.fillRect(0, 0, 512, 256);
    });
    const contact = new Mesh(
        new PlaneGeometry(mask.width * scale, mask.height * scale),
        new MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, opacity: 0.67 }),
    );
    contact.position.set(0.012, -0.039, 0.002);
    group.add(contact, letters);
    return group;
}
