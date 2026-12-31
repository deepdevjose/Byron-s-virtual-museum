// On broad, nearly flat surfaces a screen-space random PCF disk can look like
// moving grain. Anchor this weighted disk in the solar map instead. Correct
// each comparison for the receiving plane's slope, especially near sunset.
const groundFilter = `
    #include <shadowmap_pars_fragment>
    #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0 && NUM_SPOT_LIGHT_SHADOWS == 0
        float groundShadow(sampler2DShadow depths, vec2 size, float intensity,
                           float bias, float radius, vec4 projected) {
            vec3 p = projected.xyz / projected.w;
            vec3 dx = dFdx(p), dy = dFdy(p);
            vec2 margin = min(p.xy, 1. - p.xy);
            float edge = min(margin.x, margin.y);
            if (edge <= 0. || p.z > 1. || p.z < 0.) return 1.;
            intensity *= smoothstep(.0, .065, edge);
            if (size.x < 1800.) return getShadow(depths, size, intensity, bias, radius, projected);
            float det = dx.x * dy.y - dx.y * dy.x;
            vec2 slope = vec2(0.);
            if (abs(det) > 1.e-12)
                slope = vec2(dx.z * dy.y - dy.z * dx.y, dx.x * dy.z - dy.x * dx.z) / det;
            vec2 scale = radius / size;
            vec2 dz = clamp(slope * scale, vec2(-.006), vec2(.006));
            vec3 u = vec3(scale.x, 0., dz.x), v = vec3(0., scale.y, dz.y);
            p.z += bias;
            float sum = 4. * texture(depths, p);
            for (int i = 0; i < 4; ++i) {
                sum += 2. * texture(depths, p + .42*u + .12*v);
                sum += texture(depths, p + .80*u - .12*v);
                sum += texture(depths, p + .65*u + .52*v);
                vec3 tmp = u;
                u = v;
                v = -tmp;
            }
            return mix(1., sum * .05, intensity);
        }
        #define getShadow groundShadow
    #endif
`;

export function softGroundShadows(fragment: string) {
    return fragment.replace('#include <shadowmap_pars_fragment>', groundFilter);
}
