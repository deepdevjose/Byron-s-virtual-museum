import {
    DepthTexture, HalfFloatType, Matrix4, Quaternion, ShaderMaterial, UnsignedIntType,
    Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { createDaylight } from './daylight';
import type { createChapterLights } from './chapterLights';
import type { Point } from './groundPlan';
import { lightVolume, screenVertex } from './lightVolume';
import type { ExhibitBeam } from './painting';
import type { FloorQuality } from './polishedFloor';

const finishFragment = `
    varying vec2 screenUV;
    uniform sampler2D sceneColour, sceneDepth, air;
    uniform mat4 toPrevious;
    uniform vec2 resolution, planes, projectionScale;
    uniform float shutter, night, dusk;
    uniform bool hasVolume;

    float viewDepth(float z) {
        return planes.x * planes.y / (planes.y - z * (planes.y - planes.x));
    }

    // Reproject the point, not the previous frame's colour. No history trails
    // remain after a turn. Depth tests keep distant trees out of nearby edges.
    vec3 cameraBlur(vec3 centre, float depth, float eyeZ) {
        vec4 prev = toPrevious * vec4(screenUV*2.-1.,depth*2.-1.,1.);
        if (prev.w <= 0.) return centre;
        vec2 velocity = (screenUV - .5 - .5 * prev.xy / prev.w) * shutter;
        float pixels = length(velocity * resolution);
        if (pixels < .75) return centre;
        velocity *= min(1., 11. / pixels);
        vec3 sum = centre * 2.;
        float weights = 2.;
        for (int i = 0; i < 4; ++i) {
            float t = float(i) * .25 - .375;
            vec2 sampleUV = screenUV + velocity * t;
            vec4 other = texture2D(sceneColour, sampleUV);
            float otherZ = viewDepth(texture2D(sceneDepth,sampleUV).r);
            float weight = (1. - smoothstep(.018,.095,abs(otherZ-eyeZ)/max(.8,eyeZ))) * step(.65,other.a);
            sum += other.rgb * weight;
            weights += weight;
        }
        return mix(centre,sum / weights,smoothstep(.75,2.5,pixels));
    }

    // A restrained split tone in display-linear space. Keep deep shadows open
    // and let the sun add warmth to the highlights as it approaches the horizon.
    vec3 grade(vec3 rgb) {
        float luma = dot(rgb,vec3(.2126,.7152,.0722));
        vec3 c = mix(vec3(luma),rgb,1.025 - .035 * night);
        float low = 1. - smoothstep(.015,.36,luma);
        float high = smoothstep(.21,.91,luma);
        c += .14 * c * (1.-c) * (c-.32);
        c *= 1. + low * vec3(-.039,.005,.058) * (1. + .53*night);
        c += (1. - c) * high * vec3(.046,.018,-.012) * (1. + .82*dusk - .80*night);
        return max(c,vec3(0.));
    }

    void main() {
        vec4 centre = texture2D(sceneColour,screenUV);
        vec3 rgb = centre.rgb;
        // Opaque canvas masks live in spare alpha. They need neither another
        // geometry pass nor colour keying, even while their video is playing.
        if (centre.a > .65) {
            float depth = texture2D(sceneDepth,screenUV).r;
            float eyeZ = viewDepth(depth);
            if (shutter > 0.) rgb = cameraBlur(rgb,depth,eyeZ);
            if (hasVolume) {
                vec4 scatter = texture2D(air,screenUV);
                float reach = min(27.,eyeZ * length(vec3((screenUV*2.-1.)*projectionScale,1.)));
                float confidence = 1. - smoothstep(.12,.52,abs(scatter.a-reach)/max(1.,reach));
                rgb += scatter.rgb * confidence;
            }
        }
        gl_FragColor = vec4(rgb,1.);
        if (centre.a > .22) {
            #include <tonemapping_fragment>
        }
        if (centre.a > .65) gl_FragColor.rgb = grade(gl_FragColor.rgb);
        #include <colorspace_fragment>
    }`;

export function cinematicView(
    renderer: WebGLRenderer, scene: Scene, sky: ReturnType<typeof createDaylight>,
    beams: Map<Point, ExhibitBeam>, chapters: ReturnType<typeof createChapterLights>, hdr: boolean,
) {
    const depth = new DepthTexture(1, 1, UnsignedIntType);
    const colour = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthTexture: depth });
    const air = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    colour.texture.name = 'Escena HDR del museo';
    air.texture.name = 'Dispersión volumétrica';
    const volume = lightVolume(sky.sun, beams, chapters);
    const uniforms = {
        sceneColour: { value: colour.texture }, sceneDepth: { value: depth }, air: { value: air.texture },
        resolution: { value: new Vector2() }, planes: { value: new Vector2() }, projectionScale: { value: new Vector2() },
        shutter: { value: 0 }, toPrevious: { value: new Matrix4() }, hasVolume: { value: false },
        night: sky.atmosphere.night, dusk: sky.atmosphere.dusk,
    };
    const finish = new ShaderMaterial({
        name: 'Obturador y etalonaje', uniforms, vertexShader: screenVertex, fragmentShader: finishFragment,
        depthWrite: false, depthTest: false,
    });
    const quad = new FullScreenQuad(finish);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    // A device can support multisampling on the canvas but not on float targets.
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const colourSamples: Int32Array | null = hdr
        ? gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) : null;
    const depthSamples: Int32Array | null = hdr
        ? gl.getInternalformatParameter(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, gl.SAMPLES) : null;
    const msaa = colourSamples && depthSamples
        ? Math.min(...Array.from(colourSamples).filter(n => n >= 2 && n <= 4 && depthSamples.includes(n))) : 0;
    const inverse = new Matrix4(), previous = new Matrix4(), projection = new Matrix4();
    const eye = new Vector3(), rotation = new Quaternion();
    let lastCamera: PerspectiveCamera | null = null;
    let quality: FloorQuality = 'light';

    function setQuality(next: FloorQuality) {
        quality = hdr ? next : 'light';
        lastCamera = null;
        if (quality === 'light') {
            colour.setSize(1, 1);
            air.setSize(1, 1);
        }
    }

    function render(camera: PerspectiveCamera, elapsed = 0, sharp = false) {
        if (quality === 'light') {
            renderer.render(scene, camera);
            return;
        }
        const high = quality === 'high';
        const size = renderer.getDrawingBufferSize(uniforms.resolution.value);
        if (!size.x || !size.y) return;
        const samples = high && Number.isFinite(msaa) && size.x * size.y * msaa <= 7600000 ? msaa : 0;
        if (samples !== colour.samples) {
            colour.dispose();
            colour.samples = samples;
        }
        if (size.x !== colour.width || size.y !== colour.height) lastCamera = null;
        colour.setSize(size.x, size.y);
        const scale = Math.min(high ? .5 : .33, (high ? 960 : 640) / Math.max(size.x,size.y));
        air.setSize(Math.max(1,Math.round(size.x*scale)), Math.max(1,Math.round(size.y*scale)));

        const reset = renderer.info.autoReset;
        const target = renderer.getRenderTarget();
        if (reset) renderer.info.reset();
        renderer.info.autoReset = false;
        try {
            renderer.setRenderTarget(colour);
            renderer.render(scene, camera);
            inverse.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
            const moving = !sharp && !reduced.matches && elapsed > 0 && elapsed < .1 &&
                lastCamera === camera && projection.equals(camera.projectionMatrix) &&
                eye.distanceToSquared(camera.position) < 2.25 && Math.abs(rotation.dot(camera.quaternion)) > .985 &&
                (!eye.equals(camera.position) || !rotation.equals(camera.quaternion));
            uniforms.shutter.value = moving ? Math.min(.8, .008 / elapsed) : 0;
            if (moving) uniforms.toPrevious.value.multiplyMatrices(previous, inverse);
            previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            projection.copy(camera.projectionMatrix);
            rotation.copy(camera.quaternion);
            eye.copy(camera.position);
            lastCamera = camera;
            uniforms.planes.value.set(camera.near,camera.far);
            uniforms.projectionScale.value.set(1/projection.elements[0], 1/projection.elements[5]);

            uniforms.hasVolume.value = volume.prepare(depth, inverse, eye, high);
            if (uniforms.hasVolume.value) {
                renderer.setRenderTarget(air);
                quad.material = volume.material;
                quad.render(renderer);
            }
            renderer.setRenderTarget(target);
            quad.material = finish;
            quad.render(renderer);
        } finally {
            renderer.setRenderTarget(target);
            renderer.info.autoReset = reset;
        }
    }
    return {
        render, setQuality,
        dispose() {
            colour.dispose();
            air.dispose();
            finish.dispose();
            volume.material.dispose();
            quad.dispose();
        },
    };
}
