import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils, RedFormat, RepeatWrapping } from 'three';
import { noiseField, seeded } from './exteriorMaterials';
import { heightNormals } from './surfaceNormals';

// The meadow, hills and planting plan share the same field in world metres.
// Bake it once so the fragment shaders only need a filtered texture lookup.
const period = 384;
export function createMeadow(weather: DataTexture, anisotropy: number) {
    const random = seeded(73219);
    const bendX = noiseField(8, 7, random), bendZ = noiseField(7, 9, random);
    const broad = noiseField(6, 7, random), grove = noiseField(17, 15, random);
    const patch = noiseField(41, 46, random), tuft = noiseField(97, 89, random);

    function growthAt(x: number, z: number) {
        const u = x / period, v = z / period;
        const a = u + .038 * bendX(u, v), b = v + .038 * bendZ(u, v);
        const value = .42 * broad(a, b) + .31 * grove(a, b) + .19 * patch(a, b) + .08 * tuft(u, v);
        return MathUtils.smoothstep(value, -.48, .48);
    }

    const size = 256;
    const pixels = new Uint8Array(size * size);
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const x = (i + .5) * period / size, z = (j + .5) * period / size;
            pixels[i + j * size] = Math.round(255 * growthAt(x, z));
        }
    }
    const map = new DataTexture(pixels, size, size, RedFormat);
    map.name = 'Vegetación del valle';
    map.wrapS = map.wrapT = RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    map.needsUpdate = true;
    // The daylight field is a tileable single-channel height field. Clouds
    // drift in the sky shader only, so the ground always stays fixed.
    const { data, width, height } = weather.image;
    const normalMap = heightNormals('Pradera y laderas', data as Uint8Array, width, height, 7, anisotropy);
    return { growthAt, map, normalMap };
}

export const meadowShader = `
    uniform sampler2D weather, growthMap;
    vec3 meadow(vec2 p, float scrub, float broad, sampler2D relief, out float grain, out vec2 gradient) {
        float growth = texture2D(growthMap, p / ${period.toFixed(1)}).r;
        // Normals and colour share both samples and their mip levels.
        vec4 middle = texture2D(relief, p * .042);
        vec4 fine = texture2D(relief, p * .17);
        grain = middle.a;
        float flecks = fine.a;
        gradient = (middle.xy * 2. - 1.) * .52 + (fine.xy * 2. - 1.) * .84;
        // Break up the edges of the larger patches with fine, stationary grain.
        float green = .64 * growth + .36 * (1. - scrub) + .23 * (grain - .5);
        green = mix(green, 1. - broad * .58 - scrub * .42, smoothstep(165., 385., length(p)));
        vec3 grass = mix(vec3(.295,.229,.112), vec3(.137,.154,.061), smoothstep(.08,.54,green));
        grass = mix(grass, vec3(.038,.079,.035), smoothstep(.46,.92,green));
        return grass * (.55 + .57 * grain + .31 * flecks);
    }
`;
