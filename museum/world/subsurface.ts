import { ShaderChunk, type MeshStandardMaterial } from 'three';

const profiles = {
    skin:   { tint: '1.0, .38, .21', wrap: .38, transmission: .17 },
    leaf:   { tint: '.83, 1.0, .46', wrap: .24, transmission: .62 },
    flower: { tint: '1.0, .79, .92', wrap: .29, transmission: .52 },
};
const treated = new WeakSet<MeshStandardMaterial>();

// Local approximation for thin surfaces. Wrap diffuse light across the terminator
// and transmit a wider, tinted lobe when the light is behind the surface.
// Evaluate after Three has applied distance attenuation and each light's shadow.
export function subsurface(material: MeshStandardMaterial, profile: keyof typeof profiles) {
    if (treated.has(material)) return material;
    treated.add(material);
    const { tint, wrap, transmission } = profiles[profile];
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + '-scatter-' + profile;
    material.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        const lighting = ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,', `
            if (directLight.visible) {
                float nDotL = dot(geometryNormal, directLight.direction);
                float wrapped = max(0., (nDotL + ${wrap}) / (1. + ${wrap})) - max(0., nDotL);
                float forward = max(0., -dot(geometryViewDir, directLight.direction));
                float through = max(0., -nDotL) * (.22 + .78 * pow(forward, 3.));
                reflectedLight.directDiffuse += RECIPROCAL_PI * material.diffuseColor * directLight.color
                    * vec3(${tint}) * (.62 * wrapped + ${transmission} * through);
            }
            RE_Direct( directLight,`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lighting);
    };
    material.needsUpdate = true;
    return material;
}
