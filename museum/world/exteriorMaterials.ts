import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

export function seeded(seed: number) {
    return () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

export function canvasMap(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext('2d')!);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}

function tile(map: CanvasTexture, repeatX: number, repeatY: number) {
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(repeatX, repeatY);
    return map;
}

// Periodic value noise keeps sediment, grain and bark continuous across UV seams.
export function noiseField(w: number, h: number, random: () => number) {
    const values = Float32Array.from({ length: w * h }, () => random() * 2 - 1);
    return (u: number, v: number) => {
        const x = (u - Math.floor(u)) * w,
            y = (v - Math.floor(v)) * h;
        const i = Math.floor(x),
            j = Math.floor(y),
            fx = x - i,
            fy = y - j;
        const a = fx * fx * (3 - 2 * fx),
            b = fy * fy * (3 - 2 * fy);
        const left = j * w + i,
            right = j * w + ((i + 1) % w),
            below = ((j + 1) % h) * w;
        return (
            (values[left] * (1 - a) + values[right] * a) * (1 - b) +
            (values[below + i] * (1 - a) + values[below + ((i + 1) % w)] * a) * b
        );
    };
}

export function limestone() {
    const random = seeded(1941),
        drift = noiseField(4, 5, random),
        layers = noiseField(9, 86, random),
        aggregate = noiseField(32, 46, random);
    return tile(
        canvasMap(512, 512, (ctx) => {
            const pixels = ctx.createImageData(512, 512);
            for (let y = 0; y < 512; y++)
                for (let x = 0; x < 512; x++) {
                    const u = x / 512,
                        v = y / 512;
                    const beds = layers(u, v + 0.045 * drift(u, v));
                    const d =
                        11 * drift(u, v) +
                        12 * beds +
                        6 * aggregate(u, v) +
                        7 * (random() - 0.5) -
                        13 * Math.max(0, beds - 0.35);
                    const offset = (y * 512 + x) * 4;
                    pixels.data[offset] = 221 + d;
                    pixels.data[offset + 1] = 209 + d;
                    pixels.data[offset + 2] = 191 + d;
                    pixels.data[offset + 3] = 255;
                }
            ctx.putImageData(pixels, 0, 0);
            for (let i = 0; i < 4900; i++) {
                const x = random() * 512,
                    y = random() * 512,
                    length = 0.3 + random() ** 3 * 6;
                ctx.fillStyle = i % 5 ? 'rgba(123,99,72,.23)' : 'rgba(255,247,228,.62)';
                ctx.fillRect(x, y, length, 0.4 + random() * 1.2);
            }
        }),
        0.4,
        0.4,
    );
}

export function timber(joined = true) {
    const random = seeded(711),
        knot = noiseField(3, 3, random),
        longGrain = noiseField(5, 110, random);
    return tile(
        canvasMap(512, 256, (ctx) => {
            const pixels = ctx.createImageData(512, 256);
            for (let y = 0; y < 256; y++)
                for (let x = 0; x < 512; x++) {
                    const u = x / 512,
                        v = y / 256,
                        n = knot(u, v);
                    const grain = longGrain(u, v + 0.033 * n);
                    const d = 12 * n + 16 * grain + 4 * (random() - 0.5);
                    const offset = (y * 512 + x) * 4;
                    pixels.data[offset] = 166 + d;
                    pixels.data[offset + 1] = 118 + d * 0.84;
                    pixels.data[offset + 2] = 76 + d * 0.64;
                    pixels.data[offset + 3] = 255;
                }
            ctx.putImageData(pixels, 0, 0);
            for (let i = 0; joined && i < 8; i++) {
                ctx.fillStyle = 'rgba(60,41,25,.56)';
                ctx.fillRect(0, 32 * i, 512, 1.1);
                ctx.fillStyle = 'rgba(248,200,145,.31)';
                ctx.fillRect(0, 32 * i + 1.2, 512, 0.7);
            }
        }),
        0.28,
        0.55,
    );
}

export function bark() {
    const random = seeded(613),
        flow = noiseField(4, 5, random),
        grooves = noiseField(54, 6, random),
        scales = noiseField(25, 21, random);
    return tile(
        canvasMap(384, 512, (ctx) => {
            const pixels = ctx.createImageData(384, 512);
            for (let y = 0; y < 512; y++)
                for (let x = 0; x < 384; x++) {
                    const u = x / 384,
                        v = y / 512,
                        d = flow(u, v),
                        groove = grooves(u + 0.041 * d, v);
                    const relief =
                        23 * groove -
                        36 * Math.max(0, (-groove - 0.21) * 1.6) +
                        15 * scales(u + 0.025 * d, v) +
                        8 * (random() - 0.5);
                    const offset = (y * 384 + x) * 4;
                    pixels.data[offset] = 128 + relief;
                    pixels.data[offset + 1] = 111 + relief * 0.92;
                    pixels.data[offset + 2] = 88 + relief * 0.84;
                    pixels.data[offset + 3] = 255;
                }
            ctx.putImageData(pixels, 0, 0);
        }),
        1,
        0.66,
    );
}
