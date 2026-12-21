import { Color, MeshBasicMaterial, type MeshStandardMaterial, type Vector4 } from 'three';
import { canvasMap } from './exteriorMaterials';
import { artworkCenterHeight, fixtureHeight, galleryHeight, screenHeight, trackInset, type HallId } from './groundPlan';
import { metresPerPlanUnit } from './scale';

export const galleryTexts: Record<HallId, string> = {
    music: 'Una flauta, un arco, varias manos. Sigue el ritmo de los instrumentos hasta que el cuerpo de la bailarina lo recoge.',
    material:
        'El giro de la danza se repite en el borde de una copa. Sigue la curva hasta que el objeto se disuelva en planos de color.',
    gallery:
        'La curva vuelve a dibujar un rostro. Del gesto íntimo frente al espejo pasamos a la figura de una mujer a escala de plaza.',
    light: 'La mujer sostiene una vela. Su luz crece de un lienzo a otro hasta ocupar el cielo. De vuelta en el patio, busca el retrato de Byron bajo su firma.',
};

type GalleryFinish = {
    wall: string;
    dado: string;
    rail: string;
    stone: string;
    seat: string;
    // The key is the focused beam, the fill is indirect light returning
    // from the wall and floor. Both are converted from sRGB to linear light.
    key: string;
    fill: string;
    spread: number;
    joints: [along: number, vertical: number, strength: number];
    feature?: { artwork: string; color: string };
};

export const galleryFinishes: Record<HallId, GalleryFinish> = {
    // Clay and fine vertical grooves echo the emphasis on surface and material.
    material: {
        wall: '#c8896b',
        dado: '#89503b',
        rail: '#c08e64',
        stone: '#b39a83',
        seat: '#af7b54',
        key: '#fff7eb',
        fill: '#d9e4ed',
        spread: 0.39,
        joints: [16, 0, 0.18],
    },
    gallery: {
        wall: '#926a7c',
        dado: '#5c3547',
        rail: '#ad8066',
        stone: '#a99691',
        seat: '#8c4c62',
        key: '#ffdec9',
        fill: '#f3dce3',
        spread: 0.355,
        joints: [2.4, 0, 0.1],
        feature: { artwork: 'bg-043', color: '#74475b' },
    },
    // A deep blue field makes the amber candle paintings read along the curve.
    light: {
        wall: '#4e6d8c',
        dado: '#3c5067',
        rail: '#8d9ca6',
        stone: '#8994a2',
        seat: '#496984',
        key: '#e8f4ff',
        fill: '#b6d5f5',
        spread: 0.335,
        joints: [2.7, 0, 0.08],
    },
    music: {
        wall: '#8d9475',
        dado: '#504237',
        rail: '#a98f68',
        stone: '#968e7d',
        seat: '#70654e',
        key: '#ffd497',
        fill: '#ffe1b8',
        spread: 0.355,
        joints: [21, 0, 0.15],
        feature: { artwork: 'bg-047', color: '#685241' },
    },
};

// Use the room's actual targets, in metres. This also works on the short
// facets of the screen, where a single picture spans several pieces of plaster.
// No point or spot light is added to the renderer per painting.
export function exhibitWall(
    base: MeshStandardMaterial,
    finish: GalleryFinish,
    tile: number[],
    targets: Vector4[],
    side: 'outer' | 'feature' | 'inner',
) {
    const inner = side === 'inner';
    const wall = base.clone();
    wall.color.set(inner ? '#dfd5c4' : finish.wall);
    const drop = fixtureHeight - artworkCenterHeight;
    const reach = Math.hypot(drop, trackInset);
    wall.customProgramCacheKey = () => 'gallery-plaster-' + targets.length;
    wall.onBeforeCompile = (shader, renderer) => {
        base.onBeforeCompile(shader, renderer);
        shader.uniforms.galleryTile = { value: tile };
        shader.uniforms.galleryHeight = { value: inner ? screenHeight : galleryHeight };
        shader.uniforms.galleryDado = { value: new Color(inner ? '#c4b7a3' : finish.dado) };
        shader.uniforms.galleryKey = { value: new Color(finish.key) };
        shader.uniforms.galleryFill = { value: new Color(finish.fill) };
        shader.uniforms.gallerySpread = { value: finish.spread };
        shader.uniforms.galleryJoints = { value: inner ? [0, 0, 0] : finish.joints };
        shader.uniforms.galleryFeature = { value: new Color(finish.feature?.color ?? finish.wall) };
        shader.uniforms.hasGalleryFeature = { value: Number(side === 'feature') };
        shader.uniforms.targets = { value: targets };
        shader.uniforms.innerWall = { value: Number(inner) };
        shader.vertexShader =
            'varying vec2 wallPlan;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
            wallPlan = position.xz * ${metresPerPlanUnit.toFixed(1)};`,
            );
        shader.fragmentShader =
            `
            varying vec2 wallPlan;
            uniform vec4 targets[${targets.length}];
            uniform vec4 galleryTile;
            uniform float galleryHeight, hasGalleryFeature, gallerySpread, innerWall;
            uniform vec3 galleryDado, galleryJoints, galleryFeature, galleryKey, galleryFill;
        ` +
            shader.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    `#include <color_fragment>
            vec2 bay = (vec2(vLightMapUv.x, 1.0 - vLightMapUv.y) - galleryTile.xy) / (galleryTile.zw - galleryTile.xy);
            float level = bay.y * galleryHeight;
            float dado = 1.0 - smoothstep(0.70, 0.73, level);
            vec2 grid = galleryJoints.xy * vMapUv;
            vec2 seam = abs(fract(grid + 0.5) - 0.5);
            vec2 aa = max(fwidth(grid), vec2(0.0001));
            vec2 groove = 1.0 - smoothstep(vec2(0.02) - aa, vec2(0.02) + aa, seam);
            float relief = max(groove.x, groove.y * step(0.001, galleryJoints.y));
            float stripe = (1.0 - smoothstep(0.32, 0.325, abs(bay.x - 0.5))) * hasGalleryFeature;
            diffuseColor.rgb *= mix(vec3(1.0), galleryFeature / max(diffuse, vec3(0.001)), stripe);
            diffuseColor.rgb = mix(diffuseColor.rgb, galleryDado * (0.88 - galleryJoints.z * relief), dado);`,
                )
                .replace(
                    '#include <lights_fragment_end>',
                    `// A tilted cone widens on its way down the wall. The cosine
            // of incidence and inverse-square falloff soften the lower edge.
            float lateral2 = 1000.0;
            vec2 frame = vec2(0.);
            for (int i = 0; i < ${targets.length}; ++i) {
                vec2 offset = wallPlan - targets[i].xy;
                float d2 = dot(offset, offset);
                if (d2 < lateral2) {
                    lateral2 = d2;
                    frame = targets[i].zw;
                }
            }
            float dy = level - ${artworkCenterHeight.toFixed(2)};
            float throwLength = max(0.65, ${reach.toFixed(4)} - dy * ${(drop / reach).toFixed(4)});
            float radius = throwLength * gallerySpread;
            float offAxis = (lateral2 + ${((trackInset / reach) ** 2).toFixed(4)} * dy * dy) / (radius * radius);
            float beam = exp(-1.55 * offAxis) * min(2.5, pow(${reach.toFixed(4)} / throwLength, 3.0));
            float shadow = smoothstep(0.0, 0.43, level) * smoothstep(0.0, 0.62, galleryHeight - level);
            vec3 fill = mix(vec3(1.0,0.98,0.95), galleryFill, 0.58 + 0.38 * electricLight);
            vec3 spot = galleryKey * beam * (4.9 + 0.9 * electricLight);
            irradiance = (fill * (2.25 - 0.96 * electricLight) + spot) * mix(1.0, 0.57, innerWall);
            irradiance *= mix(0.54, 1.0, shadow);
            // The frame shades the plaster slightly below its lower edge. Keep
            // unloaded bays and lettering clear, including in low quality mode.
            vec2 edge = vec2(sqrt(lateral2), abs(dy + .063)) - frame;
            float penumbra = smoothstep(0., .105, length(max(edge, vec2(0.))));
            irradiance *= 1. - step(.01, frame.x) * (1. - penumbra) * .55;
            // Use the track distribution instead of the previous room's baked
            // hotspots, and exclude the sun from the covered corridor.
            reflectedLight.directDiffuse = vec3(0.);
            reflectedLight.directSpecular = vec3(0.);
            #include <lights_fragment_end>`,
                );
    };
    return wall;
}

export function exhibitFloor(base: MeshStandardMaterial, finish: GalleryFinish, tile: number[], bays: number) {
    const floor = base.clone();
    floor.color.set(finish.stone);
    floor.customProgramCacheKey = () => 'gallery-floor';
    floor.onBeforeCompile = (shader, renderer) => {
        base.onBeforeCompile(shader, renderer);
        shader.uniforms.floorTile = { value: tile };
        shader.uniforms.floorInlay = { value: new Color(finish.rail) };
        shader.uniforms.floorFill = { value: new Color(finish.fill) };
        shader.uniforms.floorBays = { value: bays };
        shader.fragmentShader =
            'uniform vec4 floorTile; uniform vec3 floorInlay, floorFill; uniform float floorBays;\n' +
            shader.fragmentShader
                .replace(
                    '#include <color_fragment>',
                    `#include <color_fragment>
                vec2 lane = (vec2(vLightMapUv.x, 1.0 - vLightMapUv.y) - floorTile.xy) / (floorTile.zw - floorTile.xy);
                float radial = lane.y;
                float aa = max(fwidth(radial), 0.0002);
                float edge = min(radial, 1.0 - radial);
                float occlusion = 1.0 - smoothstep(0.0, 0.07, edge);
                float inlay = smoothstep(.900 - aa, .900 + aa, radial) - smoothstep(.906 - aa, .906 + aa, radial);
                diffuseColor.rgb = mix(diffuseColor.rgb, floorInlay, inlay * 0.74);
                diffuseColor.rgb *= 1.0 - 0.36 * occlusion;`,
                )
                .replace(
                    '#include <lights_fragment_end>',
                    `// Diffuse return near the walls, fading towards the centre of the lane.
                float spill = (0.5 - 0.5 * cos(6.283185 * lane.x * floorBays)) * (1.0 - smoothstep(.0, .44, edge));
                vec3 bounce = mix(vec3(1.0), floorFill, 0.38 + 0.31 * electricLight);
                irradiance = mix(vec3(2.35), lightMapIrradiance, .28) * bounce * (1.0 - 0.35 * electricLight);
                irradiance += floorFill * spill * 0.76;
                // The covered promenade has no direct view of the setting sun.
                // Retain the indoor probe without reflecting the sun through the lift shaft.
                reflectedLight.directSpecular = vec3(0.);
                #include <lights_fragment_end>`,
                );
    };
    return floor;
}

// Let a small amount of the chapter's light reach the soffit. Ease back
// to the same plaster colour on both sides of an open chapter boundary.
export function exhibitCeiling(base: MeshStandardMaterial, finish: GalleryFinish, tile: number[]) {
    const ceiling = base.clone();
    ceiling.color.set('#d6d1c9');
    ceiling.customProgramCacheKey = () => 'gallery-soffit';
    ceiling.onBeforeCompile = (shader, renderer) => {
        base.onBeforeCompile(shader, renderer);
        shader.uniforms.ceilingTile = { value: tile };
        shader.uniforms.ceilingBounce = { value: new Color(finish.fill) };
        shader.fragmentShader =
            'uniform vec4 ceilingTile; uniform vec3 ceilingBounce;\n' +
            shader.fragmentShader.replace(
                '#include <lights_fragment_end>',
                `
            vec2 section = (vec2(vLightMapUv.x, 1.0 - vLightMapUv.y) - ceilingTile.xy) / (ceilingTile.zw - ceilingTile.xy);
            float blend = smoothstep(0.0, 0.14, min(section.x, 1.0 - section.x));
            float reflected = smoothstep(0.18, 0.95, section.y);
            vec3 returnLight = mix(vec3(1.0, 0.92, 0.82), ceilingBounce, blend);
            irradiance = (vec3(0.74) + lightMapIrradiance * vec3(0.22, 0.28, 0.41)) * returnLight;
            irradiance *= (1.0 - 0.27 * electricLight) * (0.8 + 0.36 * reflected);
            #include <lights_fragment_end>`,
            );
    };
    return ceiling;
}

export function roomText(id: HallId, title: string, number: number) {
    // Printed directly on the plaster. Keep the wall texture and the track
    // light visible between the letters, including at grazing angles.
    const map = canvasMap(1470, 700, (ctx) => {
        const ink = id === 'light' ? '#131d27' : '#33231f';
        ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '46px Georgia, serif';
        ctx.fillText('0' + number, 735, 92);
        ctx.fillRect(524, 92, 141, 3);
        ctx.fillRect(805, 92, 141, 3);
        ctx.font = '154px Georgia, serif';
        ctx.fillText(title, 735, 245);
        ctx.font = '45px Georgia, serif';
        const lines: string[] = [];
        let line = '';
        for (const word of galleryTexts[id].split(' ')) {
            const next = line ? line + ' ' + word : word;
            if (ctx.measureText(next).width > 1030) {
                lines.push(line);
                line = word;
            } else line = next;
        }
        lines.push(line);
        lines.forEach((text, i) => ctx.fillText(text, 735, 405 + i * 62));
    });
    return new MeshBasicMaterial({ map, toneMapped: false, transparent: true, depthWrite: false });
}
