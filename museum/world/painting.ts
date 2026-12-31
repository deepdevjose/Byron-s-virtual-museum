import {
    Color, ExtrudeGeometry, MeshStandardMaterial, Path, Shape, Vector2, Vector3,
    type Texture, type VideoTexture, type Vector4,
} from 'three';
import { worldPoint } from './scale';
import { galleryFinishes } from './galleryFinishes';
import type { HallId, PictureMount } from './groundPlan';

export type ExhibitBeam = { frame: Vector4; source: Vector3 };
export type CanvasFilm = {
    texture: { value: VideoTexture | null };
    scale: { value: Vector2 };
    blend: { value: number };
    aspect: number;
};

// One bevelled moulding, open at the centre. The lip projects beyond the linen,
// catching a narrow highlight above the recessed painting.
export function frameRim(width: number, height: number, border: number) {
    const x = width / 2 + 0.003, y = height / 2 + 0.003;
    const w = x + border * 0.29, h = y + border * 0.29;
    const outline = new Shape();
    outline.moveTo(-w, -h);
    outline.lineTo(-w, h); outline.lineTo(w, h); outline.lineTo(w, -h); outline.closePath();
    const opening = new Path();
    opening.moveTo(-x, -y);
    opening.lineTo(x, -y); opening.lineTo(x, y); opening.lineTo(-x, y); opening.closePath();
    outline.holes.push(opening);
    return new ExtrudeGeometry(outline, {
        depth: 0.031, bevelSize: 0.0025, bevelThickness: 0.003, bevelSegments: 2, steps: 1,
    });
}

export function paintingFinish(mount: Pick<PictureMount, 'position' | 'yaw'> & { room?: HallId }, beam: Pick<ExhibitBeam, 'source'> | undefined,
    map: Texture, probe: Texture | null, width: number, height: number, night: { value: number }) {
    const film: CanvasFilm = {
        texture: { value: null }, scale: { value: new Vector2(1, 1) }, blend: { value: 0 }, aspect: width / height,
    };
    const center = new Vector3().fromArray(worldPoint(mount.position));
    const finish = mount.room && galleryFinishes[mount.room];
    const source = beam?.source ?? center.clone().add(new Vector3(0, 3.65, 2.45));
    const normal = new Vector3(Math.sin(mount.yaw), 0, Math.cos(mount.yaw));
    const incidence = Math.max(0.24, source.clone().sub(center).normalize().dot(normal));
    const tint = new Color('#ffffff').lerp(new Color(finish?.key ?? '#ffead2'), 0.19);
    const fill = new Color('#ffffff').lerp(new Color(finish?.fill ?? '#e7efff'), 0.16);
    const canvas = new MeshStandardMaterial({ map, envMap: probe, envMapIntensity: 0.14, roughness: 0.76, toneMapped: false });
    const rim = new MeshStandardMaterial({
        color: mount.room ? '#ba955e' : '#d8d9d7', envMap: probe, envMapIntensity: 0.88,
        roughness: 0.36, metalness: 0.68,
    });
    for (const material of [canvas, rim]) {
        const linen = material === canvas;
        material.customProgramCacheKey = () => linen ? 'lit-linen' : 'lit-moulding';
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, {
                artLamp: { value: source }, artCenter: { value: center }, artTint: { value: tint },
                artFill: { value: fill }, artNight: night, artCosine: { value: incidence },
                artSpread: { value: finish?.spread ?? 0.41 },
            });
            shader.fragmentShader = `
                uniform vec3 artLamp, artCenter, artTint, artFill;
                uniform float artNight, artCosine, artSpread;
            ` + shader.fragmentShader;
            if (linen) {
                Object.assign(shader.uniforms, {
                    filmFrame: film.texture, filmScale: film.scale, filmAmount: film.blend,
                    artSize: { value: new Vector2(width, height) },
                });
                // Decode the video before blending. Both images share the same
                // UVs, material, depth and lighting, with no second coplanar mesh.
                shader.fragmentShader = `
                    uniform sampler2D filmFrame;
                    uniform vec2 filmScale, artSize;
                    uniform float filmAmount;
                ` + shader.fragmentShader.replace('#include <map_fragment>', `
                    #include <map_fragment>
                    if (filmAmount > 0.0) {
                        vec2 sampleUv = (vMapUv - 0.5) * filmScale + 0.5;
                        vec3 moving = sRGBTransferEOTF(texture2D(filmFrame, sampleUv)).rgb;
                        diffuseColor.rgb = mix(diffuseColor.rgb, moving, filmAmount);
                    }
                    vec2 border = min(vMapUv, 1.0 - vMapUv) * artSize;
                    float innerShade = smoothstep(0.0, 0.016, min(border.x, border.y));
                    float lip = smoothstep(0.0, 0.035, (1.0 - vMapUv.y) * artSize.y);
                    diffuseColor.rgb *= (0.78 + 0.22 * innerShade) * (0.85 + 0.15 * lip);
                    // Fade the woven relief out before the threads become subpixel.
                    vec2 weave = vMapUv * artSize * 560.0;
                    vec2 detail = 1.0 - smoothstep(vec2(0.15), vec2(0.48), fwidth(weave));
                    diffuseColor.rgb *= 1.0 + 0.014 * dot(detail, sin(6.283185 * weave));
                `).replace('#include <opaque_fragment>', `
                    // Preserve saturated pigments at the hot end of the beam.
                    // Compress highlights together rather than clipping each channel.
                    float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
                    if (peak > 0.82) outgoingLight *= (1.0 - 0.18 * exp((0.82 - peak) / 0.18)) / peak;
                    #include <opaque_fragment>
                    // Opaque RGB has its own exposure. Reserve zero alpha for
                    // stills, photographic prints and the film on this canvas.
                    gl_FragColor.a = 0.;
                `);
            }
            // Evaluate just the track head aimed at this work with Three's
            // physical BRDF. The roof screens the sun and unrelated exterior lamps.
            shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
                vec3 toLamp = (viewMatrix * vec4(artLamp, 1.0)).xyz + vViewPosition;
                vec3 centreRay = mat3(viewMatrix) * (artLamp - artCenter);
                float distance2 = max(dot(toLamp, toLamp), 0.01);
                float axial = max(0.2, dot(toLamp, normalize(centreRay)));
                float cone = max(0.0, distance2 - axial * axial) / pow(artSpread * axial, 2.0);
                float falloff = min(1.7, dot(centreRay, centreRay) / distance2);
                float spot = exp(-1.55 * cone) * falloff;
                reflectedLight.directDiffuse = vec3(0.0);
                reflectedLight.directSpecular = vec3(0.0);
                IncidentLight head;
                head.direction = normalize(toLamp);
                head.color = artTint * (2.04 + 0.20 * artNight) * spot / artCosine;
                head.visible = true;
                RE_Direct(head, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
                irradiance = artFill * (1.38 - 0.24 * artNight);
                iblIrradiance = vec3(0.0);
                #include <lights_fragment_end>
            `);
        };
    }
    return { canvas, rim, film };
}
