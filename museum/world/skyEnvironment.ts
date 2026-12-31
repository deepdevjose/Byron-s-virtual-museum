import {
    DataTexture, DataUtils, EquirectangularReflectionMapping, Euler, HalfFloatType, LinearFilter,
    LinearSRGBColorSpace, MathUtils, Matrix3, Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping,
    RGBAFormat, type Object3D, type Vector3,
} from 'three';

// Centre of the sun in the original 2048 × 1024 Radiance panorama, before flipY.
const azimuth = (1218.5 / 2048 - .5) * 2 * Math.PI;
const elevation = (.5 - 239.5 / 1024) * Math.PI;

// Keep the full panorama for the background. Three prefilters just this 512 × 256
// copy for rough surfaces. The directional light already accounts for the solar disc.
function outdoorProbe(panorama: DataTexture) {
    const { data, width, height } = panorama.image;
    if (!(data instanceof Uint16Array)) return null;
    const w = width / 4, h = height / 4;
    const pixels = new Uint16Array(w * h * 4);
    const cap = DataUtils.toHalfFloat(3);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const src = ((4 * y + 2) * width + 4 * x + 2) * 4;
            const dst = (y * w + x) * 4;
            // Positive half-floats retain their ordering as unsigned integers.
            for (let c = 0; c < 3; c++) pixels[dst + c] = Math.min(data[src + c], cap);
            pixels[dst + 3] = data[src + 3];
        }
    }
    const map = new DataTexture(pixels, w, h, RGBAFormat, HalfFloatType);
    map.name = 'Luz del cielo sobre la plaza';
    map.colorSpace = LinearSRGBColorSpace;
    map.mapping = EquirectangularReflectionMapping;
    map.magFilter = map.minFilter = LinearFilter;
    map.wrapS = RepeatWrapping;
    map.flipY = true;
    map.needsUpdate = true;
    return map;
}

export function skyEnvironment(panorama: DataTexture | null, hdrTargets: boolean) {
    if (panorama) panorama.wrapS = RepeatWrapping;
    const probe = panorama && hdrTargets ? outdoorProbe(panorama) : null;
    const surfaces = new Map<MeshStandardMaterial, number>();
    const orientation = new Matrix3();
    const rotation = new Matrix4(), axis = new Matrix4(), angles = new Euler();
    let intensity = 0;

    function apply(material: MeshStandardMaterial, response: number) {
        // WebGLMaterials negates each Euler component for the environment lookup.
        material.envMapRotation.set(-angles.x, -angles.y, -angles.z);
        material.envMapIntensity = intensity * response;
    }

    return {
        uniforms: { skyHDR: { value: panorama }, skyOrientation: { value: orientation } },
        bind(...groups: Object3D[]) {
            if (!probe) return;
            // Keep the gallery probes, paintings and emissive fixtures independent.
            for (const group of groups) group.traverse((mesh) => {
                if (!(mesh instanceof Mesh)) return;
                const m = mesh.material;
                if (!(m instanceof MeshStandardMaterial) || m.envMap || m.alphaTest || m.emissive.getHex()) return;
                if (m.roughness > .8 && m.metalness === 0) return;
                const response = m.metalness > .15 ? .62 : m.roughness < .3 ? .32 : .14;
                surfaces.set(m, response);
                m.envMap = probe;
                apply(m, response);
            });
        },
        update(sun: Vector3) {
            if (!panorama) return;
            // Rotate the world ray into the photograph's solar frame. This keeps
            // the photographed hotspot on the same bearing as the shadow caster.
            rotation.makeRotationY(-azimuth)
                .multiply(axis.makeRotationZ(elevation - Math.asin(MathUtils.clamp(sun.y, -1, 1))))
                .multiply(axis.makeRotationY(Math.atan2(sun.z, sun.x)));
            orientation.setFromMatrix4(rotation);
            angles.setFromRotationMatrix(rotation);
            intensity = MathUtils.smoothstep(sun.y, -.025, .32);
            surfaces.forEach((response, material) => apply(material, response));
        },
        dispose() {
            surfaces.forEach((_, material) => {
                if (material.envMap === probe) material.envMap = null;
            });
            surfaces.clear();
            probe?.dispose();
        },
    };
}
