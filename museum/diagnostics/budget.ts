import {
    CompressedTexture,
    DataTexture,
    HalfFloatType,
    FloatType,
    UnsignedByteType,
    RGBAFormat,
    RGBFormat,
    RedFormat,
    RGFormat,
    Material,
    Mesh,
    Scene,
    Texture,
} from 'three';

// Decimal network bytes. GPU allocation estimates below are binary bytes before driver overhead.
export const firstViewBudgets = {
    javascript: 550_000,
    geometryGLB: 1_300_000,
    texturesKTX2: 450_000,
    lightmapsEXR: 1_200_000,
    decoders: 600_000,
    other: 900_000,
} as const;
type Category = keyof typeof firstViewBudgets;

function bucket(url: string): Category {
    const path = new URL(url).pathname;
    if (/basis_transcoder|draco_decoder|draco_wasm_wrapper|meshopt_decoder|\.wasm$/i.test(path)) return 'decoders';
    if (/\.(?:glb|gltf)$/i.test(path)) return 'geometryGLB';
    if (/\.ktx2$/i.test(path)) return 'texturesKTX2';
    if (/\.exr$/i.test(path) && !/probe[^/]*\.exr$/i.test(path)) return 'lightmapsEXR';
    if (/\.(?:js|mjs|jsx|ts|tsx)$/i.test(path)) return 'javascript';
    return 'other';
}

export function networkReport(readyAt: number | null) {
    const transferred = { javascript: 0, geometryGLB: 0, texturesKTX2: 0, lightmapsEXR: 0, decoders: 0, other: 0 };
    const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
        .map((entry) => entry as PerformanceResourceTiming)
        .filter((entry) => /^https?:/.test(entry.name) && (readyAt === null || entry.startTime <= readyAt));
    const opaque = entries.filter(
        (entry) => !entry.transferSize && !entry.encodedBodySize && new URL(entry.name).origin !== location.origin,
    );
    for (const entry of entries) transferred[bucket(entry.name)] += entry.transferSize || 0;
    const total = Object.values(transferred).reduce((a, b) => a + b, 0);
    return {
        budgetBytes: firstViewBudgets,
        transferredBytes: transferred,
        totalReportedBytes: total,
        requestCount: entries.length,
        cachedOrOpaqueCount: entries.filter((e) => !e.transferSize).length,
        opaqueExternalCount: opaque.length,
        withinFirstViewTotal: readyAt !== null && !opaque.length ? total <= 5_000_000 : null,
        scope: 'Solicitudes de la navegación hasta la primera vista. Un GLB cuenta entero como geometría. Los decodificadores embebidos en un bundle se contabilizan con ese bundle. Medir el presupuesto con build de producción y caché fría.',
    };
}

function estimatedBytes(texture: Texture): number | undefined {
    if (texture instanceof CompressedTexture) {
        const bytes = texture.mipmaps?.map((level) => (level as { data?: ArrayBufferView }).data?.byteLength);
        if (bytes?.length && bytes.every((n): n is number => n !== undefined)) return bytes.reduce((a, b) => a + b, 0);
        return;
    }
    const bitmap = texture.image as { width?: number; height?: number } | undefined;
    if (!bitmap?.width || !bitmap.height) return;
    const channelCount = new Map<number, number>([
        [RGBAFormat, 4],
        [RGBFormat, 3],
        [RGFormat, 2],
        [RedFormat, 1],
    ]).get(texture.format);
    const channelSize = new Map<number, number>([
        [UnsignedByteType, 1],
        [HalfFloatType, 2],
        [FloatType, 4],
    ]).get(texture.type);
    if (!channelCount || !channelSize || (texture.mipmaps?.length && !(texture instanceof DataTexture))) return;
    let width = bitmap.width,
        height = bitmap.height,
        pixels = width * height;
    while (texture.generateMipmaps && (width > 1 || height > 1)) {
        width = Math.max(1, Math.floor(width / 2));
        height = Math.max(1, Math.floor(height / 2));
        pixels += width * height;
    }
    return pixels * channelCount * channelSize;
}

export function textureReport(scene: Scene) {
    const seen = new Set<Texture>();
    const atlases = new Set<Texture>();
    scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
            for (const value of Object.values(material)) if (value instanceof Texture) seen.add(value);
            if ('lightMap' in material && material.lightMap instanceof Texture) atlases.add(material.lightMap);
        }
    });
    if (scene.environment) seen.add(scene.environment);
    if (scene.background instanceof Texture) seen.add(scene.background);
    let estimated = 0,
        unknown = 0;
    for (const texture of seen) {
        const size = estimatedBytes(texture);
        if (size === undefined) unknown++;
        else estimated += size;
    }
    return {
        textureCount: seen.size,
        estimatedBytes: estimated,
        unknownCount: unknown,
        lightmaps: [...atlases].map((texture) => ({
            width: (texture.image as { width?: number } | undefined)?.width,
            height: (texture.image as { height?: number } | undefined)?.height,
            halfFloat: texture.type === HalfFloatType,
            estimatedBytes: estimatedBytes(texture) ?? null,
        })),
        scope: 'Texturas referenciadas en materiales. Estimación de almacenamiento, excluye targets, profundidad, réplicas del driver y formatos desconocidos.',
    };
}
