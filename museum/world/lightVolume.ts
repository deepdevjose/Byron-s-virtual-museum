import {
    Color, MathUtils, Matrix4, ShaderMaterial, Vector3, Vector4,
    type DepthTexture, type DirectionalLight,
} from 'three';
import type { createChapterLights } from './chapterLights';
import { galleryFinishes } from './galleryFinishes';
import {
    archivePhotoAngles, archivePhotoPoints, archiveRoom, archiveTrackInset, mounts,
    polar, portraitMount, type Point,
} from './groundPlan';
import { observationMounts } from './observations';
import type { ExhibitBeam } from './painting';
import { metresPerPlanUnit, worldPoint } from './scale';

export const screenVertex = `
    varying vec2 screenUV;
    void main() {
        screenUV = uv;
        gl_Position = vec4(position.xy, 0., 1.);
    }`;

const maxLights = 4;
const volumeFragment = `
    varying vec2 screenUV;
    uniform sampler2D sceneDepth;
    uniform highp sampler2DShadow sunDepth;
    uniform mat4 clipToWorld, worldToSun;
    uniform vec3 eye, sunlight, sunDirection;
    uniform int steps, lightCount;
    uniform vec3 origins[${maxLights}], colours[${maxLights}];
    uniform vec4 axes[${maxLights}];

    // Integrate only between the camera and the nearest visible surface. Each
    // sample sees the same shadow map (including leaf cutouts) as the masonry.
    vec3 shaft(vec3 ray, float reach) {
        float facing = max(0., dot(ray, sunDirection));
        float phase = .18 + .42 * pow(facing, 4.) + .76 * pow(facing, 32.);
        float stride = reach / float(steps);
        vec3 delta = mat3(worldToSun) * ray * stride;
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec3 p = (worldToSun * vec4(eye,1.)).xyz + delta * jitter;
        float lit = 0.;
        for (int i = 0; i < 28; ++i) {
            if (i >= steps) break;
            vec3 border = min(p, 1.-p);
            float edge = min(min(border.x, border.y), border.z);
            if (edge > 0.) {
                float sun = texture(sunDepth, vec3(p.xy,p.z-.00012));
                lit += sun * smoothstep(.0,.055,edge) / (1.+.028*float(i)*stride);
            }
            p += delta;
        }
        return sunlight * phase * lit * stride * .0036;
    }

    // Approximate the integral through a finite cone with a Gaussian at the
    // closest approach of the viewing ray to the physical track-light axis.
    vec3 track(vec3 ray, float reach, vec3 origin, vec4 axis, vec3 colour) {
        vec3 d = eye - origin;
        float align = dot(ray, axis.xyz);
        float sin2 = max(.003, 1.-align*align);
        float t = (dot(d,axis.xyz)*align - dot(d,ray)) / sin2;
        if (sin2 < .035) t = dot(axis.xyz * axis.w * .5 - d, ray);
        vec3 p = d + clamp(t, 0., reach) * ray;
        float h = dot(p, axis.xyz);
        if (h <= 0. || h >= axis.w || t < -1. || t > reach + 1.) return vec3(0.);
        float width = .055 + h * .21;
        vec3 lateral = p - axis.xyz * h;
        float density = exp(-2.6 * dot(lateral,lateral) / (width*width));
        float path = min(width * inversesqrt(sin2), 1.9);
        float trim = smoothstep(.0,.23,h) * (1.-smoothstep(.76,1.,h/axis.w));
        trim *= smoothstep(-path,path,t) * smoothstep(-path,path,reach-t);
        return colour * density * path * trim / (.52 + .21*h*h);
    }

    void main() {
        float z = texture2D(sceneDepth,screenUV).r;
        vec4 surface = clipToWorld * vec4(screenUV * 2.-1., z * 2.-1., 1.);
        vec3 path = surface.xyz / max(surface.w,.00001) - eye;
        float distanceToSurface = max(.001,length(path));
        vec3 ray = path / distanceToSurface;
        float reach = min(27.,distanceToSurface);
        vec3 scatter = vec3(0.);
        if (steps > 0) scatter = shaft(ray,reach);
        for (int i=0; i<${maxLights}; ++i) {
            if (i >= lightCount) break;
            scatter += track(ray,reach,origins[i],axes[i],colours[i]);
        }
        // Store the hit distance for the depth-aware upsample.
        gl_FragColor = vec4(scatter,reach);
    }`;

export function lightVolume(sun: DirectionalLight, beams: Map<Point, ExhibitBeam>, chapters: ReturnType<typeof createChapterLights>) {
    type Circuit = ReturnType<ReturnType<typeof createChapterLights>['circuit']>;
    function fixture(origin: Vector3, point: Point, key: Color, circuit?: Circuit) {
        const direction = new Vector3().fromArray(worldPoint(point)).sub(origin);
        const length = direction.length();
        direction.normalize();
        return { origin, axis: new Vector4(direction.x, direction.y, direction.z, length), key, circuit, distance: 0 };
    }
    const fixtures = [...mounts, ...observationMounts].flatMap(mount => {
        const beam = beams.get(mount.position);
        if (!mount.room || !beam) return [];
        return [fixture(beam.source, mount.position, new Color(galleryFinishes[mount.room].key), chapters.circuit(mount.room))];
    });
    const portrait = beams.get(portraitMount.position);
    if (portrait) fixtures.push(fixture(portrait.source, portraitMount.position, new Color('#ffe4bc')));
    archivePhotoPoints.forEach((point, i) => {
        const lamp = polar(archiveRoom.outer - archiveTrackInset / metresPerPlanUnit, archivePhotoAngles[i],
            archiveRoom.floor + archiveRoom.height - .35);
        fixtures.push(fixture(new Vector3().fromArray(worldPoint(lamp)), point, new Color('#ffebce')));
    });
    const selected: typeof fixtures = [];
    const uniforms = {
        sceneDepth: { value: null as DepthTexture | null },
        sunDepth: { value: null as DepthTexture | null },
        clipToWorld: { value: new Matrix4() }, worldToSun: { value: sun.shadow.matrix },
        eye: { value: new Vector3() }, sunlight: { value: new Color() }, sunDirection: { value: new Vector3() },
        steps: { value: 0 }, lightCount: { value: 0 },
        origins: { value: Array.from({ length: maxLights }, () => new Vector3()) },
        axes: { value: Array.from({ length: maxLights }, () => new Vector4()) },
        colours: { value: Array.from({ length: maxLights }, () => new Color()) },
    };
    const material = new ShaderMaterial({
        name: 'Luz en suspensión', uniforms, vertexShader: screenVertex, fragmentShader: volumeFragment,
        depthTest: false, depthWrite: false, toneMapped: false,
    });
    function prepare(depth: DepthTexture, inverse: Matrix4, eye: Vector3, high: boolean) {
        uniforms.sceneDepth.value = depth;
        uniforms.clipToWorld.value.copy(inverse);
        uniforms.eye.value.copy(eye);
        uniforms.sunDepth.value = sun.shadow.map?.depthTexture ?? null;
        uniforms.steps.value = sun.intensity > .015 && uniforms.sunDepth.value ? (high ? 28 : 16) : 0;
        uniforms.sunlight.value.copy(sun.color).multiplyScalar(sun.intensity);
        uniforms.sunDirection.value.subVectors(sun.position, sun.target.position).normalize();
        selected.length = 0;
        for (const lamp of fixtures) {
            if (lamp.circuit && lamp.circuit.show.value < .005) continue;
            lamp.distance = lamp.origin.distanceToSquared(eye);
            if (lamp.distance < 196) selected.push(lamp);
        }
        selected.sort((a,b) => a.distance - b.distance);
        // Fade the last cone out as its neighbour moves into the four light budget.
        const limit = selected[maxLights]?.distance ?? 196;
        uniforms.lightCount.value = Math.min(selected.length, maxLights);
        for (let i = 0; i < uniforms.lightCount.value; i++) {
            const { origin, axis, key, circuit, distance } = selected[i];
            const falloff = 1 - MathUtils.smoothstep(distance, Math.min(.72 * limit, 64), limit);
            uniforms.origins.value[i].copy(origin);
            uniforms.axes.value[i].copy(axis);
            const colour = uniforms.colours.value[i].copy(key);
            if (circuit) {
                colour.lerp(circuit.a.value, .33)
                    .multiplyScalar(.065 * falloff * circuit.show.value * (.84 + .32*circuit.pulse.value));
            } else {
                colour.multiplyScalar(.042 * falloff * (origin === portrait?.source ? chapters.courtLevel : 1));
            }
        }
        return uniforms.steps.value > 0 || uniforms.lightCount.value > 0;
    }
    return { material, prepare };
}
