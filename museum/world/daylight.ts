import {
    BackSide,
    Color,
    DataTexture,
    DirectionalLight,
    FogExp2,
    Group,
    HemisphereLight,
    LinearFilter,
    LinearMipmapLinearFilter,
    MathUtils,
    Mesh,
    RedFormat,
    RepeatWrapping,
    ShaderMaterial,
    SphereGeometry,
    Vector3,
    type Scene,
} from 'three';
import { skyEnvironment } from './skyEnvironment';

export type TimeMode = 'adaptive' | 'auto' | 'day' | 'evening' | 'night';
export const daylightCycleMinutes = 18;
const cycleSeconds = daylightCycleMinutes * 60;
const phase = { day: 0.09, evening: 0.227, night: 0.54 };

// A tileable, band-limited density field. Building its octaves once lets the sky
// sample two moving cloud decks and their sunward slope without ray marching.
function cloudField() {
    const size = 512;
    const field = new Float32Array(size * size);
    let seed = 48317;
    let amplitude = 1,
        sum = 0;
    for (let cells = 4; cells <= 256; cells *= 2) {
        const grid = new Float32Array(cells * cells);
        for (let i = 0; i < grid.length; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            grid[i] = seed / 0x100000000;
        }
        const indices = new Uint16Array(size);
        const blends = new Float32Array(size);
        for (let i = 0; i < size; i++) {
            const sample = (i * cells) / size;
            indices[i] = Math.floor(sample);
            const t = sample - indices[i];
            blends[i] = t * t * (3 - 2 * t);
        }
        const mask = cells - 1;
        for (let y = 0; y < size; y++) {
            const row = indices[y] * cells,
                next = ((indices[y] + 1) & mask) * cells;
            for (let x = 0; x < size; x++) {
                const a = indices[x],
                    b = (a + 1) & mask;
                const top = grid[row + a] + blends[x] * (grid[row + b] - grid[row + a]);
                const bottom = grid[next + a] + blends[x] * (grid[next + b] - grid[next + a]);
                field[y * size + x] += amplitude * (top + blends[y] * (bottom - top));
            }
        }
        sum += amplitude;
        amplitude *= 0.55;
    }
    const texture = new DataTexture(
        Uint8Array.from(field, (v) => Math.round((v * 255) / sum)),
        size,
        size,
        RedFormat,
    );
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

const vertexShader = `
    varying vec3 direction;
    void main() {
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
    }
`;

const fragmentShader = `
    varying vec3 direction;
    uniform sampler2D weather;
    uniform vec3 sunDirection, moonDirection, horizon, zenith;
    uniform float night, dusk, wind;
    #ifdef SKY_HDR
        uniform sampler2D skyHDR;
        uniform mat3 skyOrientation;
    #endif

    float starHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
        vec3 ray = normalize(direction);
        float up = max(ray.y, 0.);
        float towardSun = clamp(dot(ray, sunDirection), -1., 1.);
        float towardMoon = dot(ray, moonDirection);
        float sunlit = 1. - smoothstep(.06, .94, night);
        float haze = exp2(-up * 5.8);
        vec3 sky = mix(zenith, horizon, haze);
        vec3 amber = vec3(1., .32, .095);
        sky += dusk * amber * haze * (.09 + .58 * pow(max(towardSun, 0.), 4.));
        sky += mix(vec3(.85,.88,.9), amber, dusk) * sunlit *
            (.095 * exp(-9. * (1.-towardSun)) + .54 * exp(-145. * (1.-towardSun)));
        sky += vec3(1.6,1.32,.94) * smoothstep(.999967,.999989,towardSun) * sunlit;

        if (night > .025 && up > .018) {
            vec2 starsUV = vec2(atan(ray.z,ray.x)*.15915494+.5, asin(clamp(ray.y,-1.,1.))*.31830989+.5);
            vec2 cell = starsUV * vec2(560.,280.);
            vec2 index = floor(cell);
            float seed = starHash(index);
            vec2 offset = vec2(starHash(index+2.3), starHash(index+7.1)) * .64 + .18;
            vec2 local = fract(cell) - offset;
            local.x *= max(.18,length(ray.xz));
            float star = exp(-dot(local,local)*165.) * smoothstep(.975,.997,seed);
            sky += vec3(.65,.72,.9) * star * night * smoothstep(.018,.22,up);
            sky += vec3(.05,.072,.13) * exp(-135. * (1.-towardMoon)) * night;
            sky += vec3(1.03,1.03,.95) * smoothstep(.999946,.999966,towardMoon) * night;
        }

        // Project onto two cloud heights. The oblique projection compresses
        // distant clouds and the horizon fade removes sampling at infinity.
        vec2 plane = ray.xz / (.105 + up);
        vec2 drift = vec2(wind,wind*.26);
        vec2 uv = plane * .105 + drift + vec2(.41,.68);
        float bend = texture2D(weather, uv*.62+vec2(.27,.61)).r;
        uv += (bend-.5)*vec2(.16,-.09);
        float mass = texture2D(weather,uv).r;
        float detail = texture2D(weather,uv*2.71+vec2(.63,.13)).r;
        float wisps = texture2D(weather,uv*7.4+vec2(.17,.39)).r;
        float density = mass+.21*(detail-.5)+.075*(wisps-.5);
        float cloud = smoothstep(.455,.625,density);
        float front = texture2D(weather,uv+sunDirection.xz*.014).r;
        // The rim stays bright where density falls away towards the sun.
        float litEdge = clamp(.74+(mass-front)*7.-.27*smoothstep(.53,.70,density),0.,1.);
        vec2 cirrusUV = vec2(plane.x*.052+plane.y*.028,plane.y*.32) - drift*.51;
        float veil = smoothstep(.50,.70,texture2D(weather,cirrusUV+vec2(.8,.34)).r);
        float horizonFade = smoothstep(-.008,.16,ray.y);
        vec3 cirrus = mix(vec3(.94,.95,.96),vec3(1.,.65,.47),dusk);
        cirrus = mix(cirrus,vec3(.04,.055,.091),night);
        sky = mix(sky,cirrus,.33*veil*horizonFade);
        vec3 shadow = mix(vec3(.51,.62,.73),vec3(.40,.28,.37),dusk);
        vec3 light = mix(vec3(1.,.985,.945),vec3(1.,.62,.37),dusk);
        vec3 clouds = mix(shadow,light,litEdge);
        clouds = mix(clouds,mix(vec3(.016,.023,.045),vec3(.070,.088,.128),litEdge),night);
        sky = mix(sky,clouds,.86*cloud*horizonFade);
        #ifdef SKY_HDR
            // Fade both horizons into the valley haze. The rotating panorama
            // never exposes its lower hemisphere, even at dawn or from the drone.
            vec3 viewRay = normalize(skyOrientation * ray);
            float blend = smoothstep(-.025,.32,sunDirection.y) * smoothstep(.0,.17,up)
                        * smoothstep(.0,.14,viewRay.y);
            if (blend > .001) {
                vec2 uvHDR = vec2(atan(viewRay.z,viewRay.x)*.15915494+.5,
                                  asin(clamp(viewRay.y,-1.,1.))*.31830989+.5);
                vec3 radiance = min(texture2D(skyHDR,uvHDR).rgb,vec3(16.));
                radiance *= mix(vec3(1.05,1.13,1.22),vec3(1.32,.79,.52),dusk);
                // Captures keep linear highlights. Only the display needs the
                // filmic transform, as for the stone and glass in the same view.
                #ifdef TONE_MAPPING
                    radiance = toneMapping(radiance);
                #endif
                sky = mix(sky,radiance,blend * .95);
            }
        #endif
        gl_FragColor = vec4(sky,1.);
        #include <colorspace_fragment>
    }
`;

const dayHorizon = new Color('#d2e1e7'),
    dayZenith = new Color('#478dcc');
const duskHorizon = new Color('#edb79c'),
    duskZenith = new Color('#5979aa');
const nightHorizon = new Color('#34465d'),
    nightZenith = new Color('#0d172e');
const daylightColor = new Color('#fff0d5'),
    sunsetColor = new Color('#ffaf64');
const skyFill = new Color('#e2ecfe'),
    sunsetFill = new Color('#dab9be'),
    nightFill = new Color('#a9c3ed');
const groundFill = new Color('#c2ae8d'),
    nightGround = new Color('#6a6673');

export function createDaylight(scene: Scene, panorama: DataTexture | null, hdrTargets: boolean) {
    const previousFog = scene.fog;
    const fog = new FogExp2(0xcad9e3, 0.0028);
    scene.fog = fog;
    const weather = cloudField();
    const environment = skyEnvironment(panorama, hdrTargets);
    const uniforms = {
        weather: { value: weather },
        sunDirection: { value: new Vector3() },
        moonDirection: { value: new Vector3() },
        zenith: { value: new Color() },
        horizon: { value: new Color() },
        night: { value: 0 },
        dusk: { value: 0 },
        wind: { value: 0 },
    };
    const material = new ShaderMaterial({
        uniforms: { ...uniforms, ...environment.uniforms },
        defines: panorama ? { SKY_HDR: 1 } : {},
        vertexShader,
        fragmentShader,
        side: BackSide,
        depthWrite: false,
        toneMapped: Boolean(panorama),
    });
    const sphere = new Mesh(new SphereGeometry(1, 32, 20), material);
    sphere.name = 'Bóveda celeste';
    sphere.renderOrder = 1000;
    sphere.frustumCulled = false;

    const sun = new DirectionalLight(),
        moon = new DirectionalLight('#bdd2ff', 0);
    sun.target.position.set(0, 2, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 156 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.00035;
    sun.shadow.autoUpdate = false;
    const fill = new HemisphereLight();
    // The roof openings see the same sky as the garden, in linear light.
    const skylight = new Color();
    const group = new Group();
    group.name = 'Luz del cielo';
    group.add(sphere, sun, sun.target, moon, fill);
    scene.add(group);

    const latitude = (20 * Math.PI) / 180,
        declination = (-6 * Math.PI) / 180;
    const focus = new Vector3(0, 2, 18);
    const center = new Vector3(),
        right = new Vector3(),
        top = new Vector3(),
        up = new Vector3(0, 1, 0);
    let shadowInterval = 1 / 8;
    let shadowElapsed = 0;
    let shadowFocusChanged = true;
    function softenShadows() {
        // Radius is in PCF texels. Specify the penumbra on the ground in metres
        // so changing quality does not change the apparent size of the light.
        const lowSun = 1 - MathUtils.smoothstep(uniforms.sunDirection.value.y, .06, .78);
        const span = sun.shadow.camera.right - sun.shadow.camera.left;
        sun.shadow.radius = (.14 + .095 * lowSun) * sun.shadow.mapSize.x / span;
        sun.shadow.intensity = .94 - .14 * lowSun;
        sun.shadow.normalBias = .014 + .22 * span / sun.shadow.mapSize.x;
    }
    // Snap the projected origin to shadow texels when recentering. The previous
    // shadow matrix stays valid between captures while the direct light moves.
    function refreshSunShadow() {
        const direction = uniforms.sunDirection.value;
        right.crossVectors(up, direction).normalize();
        top.crossVectors(direction, right);
        const step = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
        center.copy(focus);
        for (const axis of [right, top]) {
            const d = focus.dot(axis);
            center.addScaledVector(axis, Math.round(d / step) * step - d);
        }
        sun.target.position.copy(center);
        sun.position.copy(center).addScaledVector(direction, 72);
        // PCF still binds a depth sampler when the visit opens at night.
        sun.shadow.needsUpdate = sun.shadow.map === null || sun.intensity > 0;
        shadowElapsed = 0;
        shadowFocusChanged = false;
    }
    let mode: TimeMode = 'adaptive',
        lastLocalSecond = -1,
        autoPhase = phase.day;
    function localPhase() {
        const now = new Date();
        lastLocalSecond = Math.floor(now.getTime() / 1000);
        // The solar orbit peaks at phase zero. Civil noon belongs there,
        // irrespective of the server's clock or the visitor's UTC offset.
        return ((now.getHours() + 12) % 24 + now.getMinutes() / 60 + now.getSeconds() / 3600) / 24;
    }
    function illuminate() {
        const a = (mode === 'adaptive' ? localPhase() : mode === 'auto' ? autoPhase : phase[mode]) * 2 * Math.PI;
        const direction = uniforms.sunDirection.value;
        direction.set(
            -Math.sin(a) * Math.cos(declination),
            Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(a),
            Math.sin(latitude) * Math.cos(declination) * Math.cos(a) - Math.cos(latitude) * Math.sin(declination),
        );
        const y = direction.y;
        environment.update(direction);
        softenShadows();
        const night = 1 - MathUtils.smoothstep(y, -0.18, 0.1);
        const dusk = (1 - MathUtils.smoothstep(y, 0.04, 0.46)) * (1 - night);
        uniforms.night.value = night;
        uniforms.dusk.value = dusk;
        uniforms.horizon.value.copy(dayHorizon).lerp(duskHorizon, dusk).lerp(nightHorizon, night);
        uniforms.zenith.value.copy(dayZenith).lerp(duskZenith, dusk).lerp(nightZenith, night);
        fog.color.copy(uniforms.horizon.value);
        sun.position.copy(sun.target.position).addScaledVector(direction, 72);
        sun.color.copy(daylightColor).lerp(sunsetColor, dusk);
        sun.intensity = 2.65 * MathUtils.smoothstep(y, -0.058, 0.2);
        const moonDir = uniforms.moonDirection.value
            .set(Math.sin(a - 0.73), -Math.cos(a) * 0.68, Math.cos(a + 0.38))
            .normalize();
        moon.position.copy(moonDir).multiplyScalar(64);
        moon.intensity = 0.4 * night * MathUtils.smoothstep(moonDir.y, -0.03, 0.25);
        fill.color
            .copy(skyFill)
            .lerp(sunsetFill, dusk * 0.8)
            .lerp(nightFill, night);
        fill.groundColor.copy(groundFill).lerp(nightGround, night);
        fill.intensity = (1.08 - dusk * 0.26) * (1 - night) + 0.38 * night;
        skylight.copy(fill.color).multiplyScalar(fill.intensity);
    }
    illuminate();
    refreshSunShadow();
    return {
        sun,
        skylight,
        atmosphere: uniforms,
        bindExterior: environment.bind,
        focusShadows(x: number, z: number) {
            // Leave a margin inside the 76 m map and avoid oscillating at grid boundaries.
            const fx = MathUtils.clamp(x, -30, 30),
                fz = MathUtils.clamp(z - 2, -42, 132);
            if (Math.hypot(focus.x - fx, focus.z - fz) < 6) return;
            focus.set(fx, 2, fz);
            shadowFocusChanged = true;
        },
        setShadows(size: number, highQuality: boolean) {
            shadowInterval = 1 / (highQuality ? 12 : 8);
            if (sun.shadow.mapSize.x !== size) {
                sun.shadow.map?.dispose();
                sun.shadow.map = null;
                sun.shadow.mapSize.set(size, size);
            }
            softenShadows();
            refreshSunShadow();
        },
        get nightAmount() {
            // Garden lamps come up during golden hour, before stars are visible.
            return 1 - MathUtils.smoothstep(uniforms.sunDirection.value.y, -0.13, 0.3);
        },
        setMode(next: TimeMode) {
            mode = next;
            illuminate();
            refreshSunShadow();
        },
        update(dtSeconds: number) {
            const dt = Math.max(0, dtSeconds);
            // Tile offset wraps only after both components have made whole turns.
            uniforms.wind.value = (uniforms.wind.value + dt * 0.0007) % 10000;
            if (mode === 'auto' && dt) {
                autoPhase = (autoPhase + dt / cycleSeconds) % 1;
                shadowElapsed += dt;
                illuminate();
            } else if (mode === 'adaptive' && Math.floor(Date.now() / 1000) !== lastLocalSecond) {
                // Resync after sleeping, changing time zone or returning to the tab.
                illuminate();
                shadowFocusChanged = true;
            }
            if (sun.intensity > 0 && (shadowFocusChanged || shadowElapsed >= shadowInterval)) refreshSunShadow();
        },
        dispose() {
            scene.remove(group);
            if (scene.fog === fog) scene.fog = previousFog;
            sphere.geometry.dispose();
            material.dispose();
            weather.dispose();
            environment.dispose();
            sun.dispose();
            moon.dispose();
        },
    };
}
