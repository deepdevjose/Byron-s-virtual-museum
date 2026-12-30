import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, RepeatWrapping } from 'three';
import { canvasMap, seeded } from './exteriorMaterials';
import type { Point } from './groundPlan';

export function planterFinishes() {
    const random = seeded(912);
    const soilMap = canvasMap(256, 256, (ctx) => {
        ctx.fillStyle = '#4a3b2b';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2100; i++) {
            const tone = 0.1 + random() * 0.34;
            ctx.fillStyle = i % 3 ? `rgba(35,25,17,${tone})` : `rgba(180,147,103,${tone})`;
            ctx.fillRect(random() * 256, random() * 256, 1 + random() * 4, 1 + random() * 2);
        }
    });
    soilMap.wrapS = soilMap.wrapT = RepeatWrapping;
    const leafMap = canvasMap(128, 256, (ctx) => {
        const shade = ctx.createLinearGradient(0, 0, 128, 0);
        shade.addColorStop(0, '#354835');
        shade.addColorStop(0.42, '#7b8b52');
        shade.addColorStop(0.48, '#a8aa6f');
        shade.addColorStop(0.52, '#536441');
        shade.addColorStop(1, '#637d4d');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, 128, 256);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(218,225,156,.2)';
        for (let i = 8; i < 256; i += 12) {
            ctx.beginPath();
            ctx.moveTo(0, i - 9);
            ctx.quadraticCurveTo(31, i - 5, 64, i);
            ctx.quadraticCurveTo(96, i - 4, 128, i - 11);
            ctx.stroke();
        }
    });
    return {
        soil: new MeshStandardMaterial({
            map: soilMap, bumpMap: soilMap, bumpScale: 0.018, roughness: 1, side: DoubleSide,
        }),
        leaves: new MeshStandardMaterial({
            map: leafMap, vertexColors: true, side: DoubleSide, roughness: 0.64,
            emissive: '#526a38', emissiveIntensity: 0.045,
        }),
    };
}

export function planterLeaves(outline: Point[], soilY: number) {
    const random = seeded(5481);
    const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
    const color = new Color();
    for (let plant = 0; plant < 29; plant++) {
        const along = (plant + 0.8) / 30;
        const z = outline[0][2] + (outline[2][2] - outline[0][2]) * along;
        const outer = outline[1][0] + (outline[2][0] - outline[1][0]) * along;
        const x = outline[0][0] + (outer - outline[0][0]) * (0.22 + 0.61 * random());
        const angle = random() * 2 * Math.PI;
        const size = 0.76 + 0.52 * random();
        for (let leaf = 0; leaf < 9; leaf++) {
            const yaw = angle + leaf * 2.399 + random() * 0.65;
            const dx = Math.sin(yaw), dz = Math.cos(yaw);
            const length = size * (0.105 + 0.125 * random());
            const height = size * (0.23 + 0.34 * random());
            const width = size * (0.017 + 0.016 * random());
            const tint = 0.7 + random() * 0.44;
            color.setRGB(tint * (0.91 + random() * 0.09), tint, tint * (0.81 + random() * 0.15));
            const first = positions.length / 3;
            for (let row = 0; row <= 5; row++) {
                const t = row / 5;
                const spread = width * (0.07 + Math.sin(t * Math.PI) ** 0.65) * (1 - 0.44 * t);
                const reach = length * t ** 1.55;
                const lift = soilY + height * (1.5 * t - 0.64 * t ** 2);
                for (const side of [-1, 0, 1]) {
                    positions.push(x + reach * dx + side * spread * dz,
                        lift - Math.abs(side) * spread * 0.5, z + reach * dz - side * spread * dx);
                    uvs.push((side + 1) / 2, t);
                    colors.push(color.r, color.g, color.b);
                }
                if (row === 5) continue;
                for (let i = first + row * 3; i < first + row * 3 + 2; i++) {
                    indices.push(i, i + 3, i + 1, i + 1, i + 3, i + 4);
                }
            }
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}
