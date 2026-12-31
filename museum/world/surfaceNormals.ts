import {
    DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, type Texture,
} from 'three';

// Heights run in increasing UV order. Use centred differences across the tile
// seam and store the source height in alpha for materials that also tint by it.
export function heightNormals(
    name: string, heights: Uint8Array, width: number, height: number,
    strength: number, anisotropy: number, coverage?: Uint8Array,
) {
    const pixels = new Uint8Array(width * height * 4);
    const scale = strength / 510;
    for (let y = 0; y < height; y++) {
        const row = y * width;
        const below = (y === 0 ? height - 1 : y - 1) * width;
        const above = (y + 1 === height ? 0 : y + 1) * width;
        for (let x = 0; x < width; x++) {
            const i = row + x;
            const left = x === 0 ? row + width - 1 : i - 1, right = x + 1 === width ? row : i + 1;
            let dx = (heights[left] - heights[right]) * scale;
            let dy = (heights[below + x] - heights[above + x]) * scale;
            // A transparent gap between two leaves is not a groove.
            if (coverage) {
                dx *= Math.min(coverage[i], coverage[left], coverage[right]) / 255;
                dy *= Math.min(coverage[i], coverage[below + x], coverage[above + x]) / 255;
            }
            const nz = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
            pixels[4 * i] = Math.round(127.5 + dx * nz);
            pixels[4 * i + 1] = Math.round(127.5 + dy * nz);
            pixels[4 * i + 2] = Math.round(127.5 + nz);
            pixels[4 * i + 3] = heights[i];
        }
    }
    const map = new DataTexture(pixels, width, height);
    map.name = name;
    map.colorSpace = NoColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.anisotropy = Math.min(4, anisotropy);
    map.needsUpdate = true;
    return map;
}

// A subtle approximation for the grain of procedural finishes and for GLB
// materials that supply only colour. Keep both maps in the same UV space.
export function detailNormals(source: Texture, name: string, strength: number, anisotropy: number, limit = 512) {
    const image = source.image as HTMLCanvasElement | ImageBitmap | HTMLImageElement;
    const ratio = Math.min(1, limit / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * ratio));
    const height = Math.max(1, Math.round(image.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const brush = canvas.getContext('2d', { willReadFrequently: true })!;
    if (source.flipY) brush.setTransform(1, 0, 0, -1, 0, height);
    brush.drawImage(image, 0, 0, width, height);
    const { data } = brush.getImageData(0, 0, width, height);
    const heights = new Uint8Array(width * height), coverage = new Uint8Array(width * height);
    for (let i = 0; i < heights.length; i++) {
        const p = i * 4;
        heights[i] = (data[p] + 2 * data[p + 1] + data[p + 2]) >> 2;
        coverage[i] = data[p + 3];
    }
    const map = heightNormals(name, heights, width, height, strength, anisotropy, coverage);
    map.wrapS = source.wrapS;
    map.wrapT = source.wrapT;
    map.repeat.copy(source.repeat);
    map.offset.copy(source.offset);
    map.center.copy(source.center);
    map.rotation = source.rotation;
    map.channel = source.channel;
    return map;
}
