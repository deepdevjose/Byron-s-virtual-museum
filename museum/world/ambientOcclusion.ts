import {
    BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat,
    type BufferGeometry, type MeshStandardMaterial,
} from 'three';
import { metresPerPlanUnit as unit } from './scale';
import type { Point } from './groundPlan';

// One linear visibility map for the ground level. Ground meshes are authored
// in plan coordinates, with the horizontal scale applied by the scene root.
const width = 1280, height = 2048, density = 8 * unit;
const originX = width / 2, originZ = 72 * 8;

export function createGroundOcclusion() {
    const visibility = new Uint8Array(width * height).fill(255);
    const map = new DataTexture(visibility, width, height, RedFormat);
    map.name = 'Oclusión ambiental · plaza y planta baja';
    map.channel = 2;
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.needsUpdate = true;

    // Approximate the solid angle blocked by a raised edge. The dimensions
    // and soft radius are in plan units. Zero extents give a circular falloff.
    function box(x: number, z: number, w: number, d: number, radius: number, strength: number, yaw = 0, rounding = 0) {
        const cx = originX + x * density, cz = originZ + z * density;
        const a = w * density / 2, b = d * density / 2, r = radius * density;
        const c = Math.cos(yaw), s = Math.sin(yaw);
        const round = rounding * density;
        const ex = Math.abs(a * c) + Math.abs(b * s) + r + round;
        const ez = Math.abs(a * s) + Math.abs(b * c) + r + round;
        const x0 = Math.max(1, Math.floor(cx - ex)), x1 = Math.min(width - 1, Math.ceil(cx + ex));
        const z0 = Math.max(1, Math.floor(cz - ez)), z1 = Math.min(height - 1, Math.ceil(cz + ez));
        for (let j = z0; j < z1; j++) {
            const dz = j + .5 - cz;
            for (let i = x0; i < x1; i++) {
                const dx = i + .5 - cx;
                const u = Math.max(0, Math.abs(dx * c - dz * s) - a);
                const v = Math.max(0, Math.abs(dx * s + dz * c) - b);
                const distance2 = round ? Math.max(0, Math.sqrt(u * u + v * v) - round) ** 2 : u * u + v * v;
                if (distance2 >= r * r) continue;
                const blocked = 1 - Math.sqrt(1.16 * distance2 / (distance2 + .16 * r * r));
                const k = j * width + i;
                // Contiguous wall facets and overlapping plants share a shadow.
                visibility[k] = Math.min(visibility[k], Math.round(255 * (1 - strength * blocked)));
            }
        }
    }

    function disc(x: number, z: number, radius: number, reach: number, strength: number) {
        box(x, z, 0, 0, reach, strength, 0, radius);
    }

    function wall(a: Point, b: Point) {
        const dx = b[0] - a[0], dz = b[2] - a[2];
        box((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, Math.hypot(dx, dz), .065, .63, .43, -Math.atan2(dz, dx));
    }

    // Use the standard PBR AO path so direct sunlight, spotlights and emission
    // remain independent. The existing colour and lightmap UVs are untouched.
    function receive(geometry: BufferGeometry, material: MeshStandardMaterial) {
        const p = geometry.getAttribute('position');
        const uv = new Float32Array(p.count * 2);
        for (let i = 0; i < p.count; i++) {
            uv[2 * i] = (originX + density * p.getX(i)) / width;
            uv[2 * i + 1] = (originZ + density * p.getZ(i)) / height;
        }
        geometry.setAttribute('uv2', new BufferAttribute(uv, 2));
        material.aoMap = map;
    }

    return { map, box, disc, wall, receive };
}

export type GroundOcclusion = ReturnType<typeof createGroundOcclusion>;
