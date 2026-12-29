import {
    Color,
    CylinderGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    PointLight,
    Vector3,
    SpotLight,
} from 'three';
import { canvasMap } from './exteriorMaterials';
import { courtHeight, courtZ, foyerHeight, passageHeight, polar, screenHeight, tree, type Point } from './groundPlan';
import { metresPerPlanUnit } from './scale';

// The lights in the foyer and the indirect light below the brass trim
// are local to these surfaces. Avoid spilling through the walls or adding
// a real-time light for every sconce and every segment of the cove.
export function architecturalWash(base: MeshStandardMaterial, area: 'court' | 'foyer' | 'planters') {
    const material = base.clone();
    material.customProgramCacheKey = () => 'indirect-' + area;
    const lighting = {
        court: `
            float fromTrim = max(0., ${(screenHeight - 0.15).toFixed(3)} - wallPosition.y);
            float cove = exp(-fromTrim * 1.85);
            float contact = smoothstep(.0, .5, wallPosition.y);
            float openSky = .68 + .32 * smoothstep(.3, ${screenHeight.toFixed(2)}, wallPosition.y);
            vec3 daylight = vec3(.89, .78, .67) + skyReturn * (1.79 * openSky);
            irradiance = daylight * (.62 + .38 * contact);
            irradiance += vec3(1., .72, .44) * (1.1 + 3.7 * electricLight) * cove;`,
        foyer: `
            vec2 delta = vec2(abs(wallPosition.x) - 9.04, wallPosition.y - 2.68);
            float along = abs(delta.y);
            float width = 0.32 + 0.45 * along;
            float beam = exp(-delta.x * delta.x / (width * width)) / (1.0 + along * along * 0.64);
            float halo = 1.0 / (1.0 + 4.8 * dot(delta, delta));
            float indirect = (.52 + .48 * smoothstep(.0, .45, wallPosition.y)) * (1.0 - .45 * electricLight);
            float glazing = smoothstep(7., 16., wallPosition.z);
            irradiance = (vec3(.92, .86, .77) + skyReturn * (.42 + .56 * glazing) + lightMapIrradiance * .16) * indirect;
            irradiance += vec3(1., .61, .28) * (beam + halo) * (2.45 + 3.8 * electricLight);`,
        planters: `
            float down = max(0., ${(passageHeight - 0.94).toFixed(2)} - wallPosition.y);
            float recessed = smoothstep(0.25, 1.42, wallPosition.y);
            float border = smoothstep(0., .65, min(wallPosition.z + 2.30, 5.40 - wallPosition.z));
            vec3 ambient = vec3(1.12, .98, .85) + skyReturn * 1.04;
            irradiance = ambient * (0.7 + 0.3 * recessed);
            irradiance += vec3(1., .73, .43) * border * (1.45 + 3.55 * electricLight) * exp(-.69 * down);`,
    }[area];
    material.onBeforeCompile = (shader, renderer) => {
        base.onBeforeCompile(shader, renderer);
        shader.vertexShader =
            'varying vec3 wallPosition;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
            wallPosition = position * vec3(${metresPerPlanUnit.toFixed(1)}, 1., ${metresPerPlanUnit.toFixed(1)});`,
            );
        shader.fragmentShader =
            'varying vec3 wallPosition;\n' +
            shader.fragmentShader.replace(
                '#include <lights_fragment_end>',
                lighting + '\n#include <lights_fragment_end>',
            );
    };
    return material;
}

export function museumLights() {
    const group = new Group();
    const sources: { light: SpotLight | PointLight; day: number; night: number }[] = [];
    group.name = 'Iluminación del patio y del vestíbulo';
    const bronze = new MeshStandardMaterial({ color: '#65533f', metalness: 0.6, roughness: 0.39 });
    const housing = new CylinderGeometry(0.17, 0.17, 0.34, 20);
    const glass = new CylinderGeometry(0.146, 0.146, 0.018, 20);
    const ring = new CylinderGeometry(0.22, 0.22, 0.1, 20);
    // Balance warm modelling light on the bronze with cooler skylight from
    // the far side. Work in metres before applying the plan's X/Z scale.
    function accent(angle: number, target: Point, color: string, aperture: number, day: number, night: number) {
        const origin = polar(6.65, angle, courtHeight - 0.31);
        const fixture = new Group();
        fixture.position.fromArray(origin);
        fixture.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
        const mount = new Mesh(ring, bronze);
        mount.position.y = 0.26;
        const pivot = new Mesh(new CylinderGeometry(0.055, 0.055, 0.25, 8), bronze);
        pivot.position.y = 0.12;
        const head = new Mesh(housing, bronze);
        const forward = new Vector3(
            (target[0] - origin[0]) * metresPerPlanUnit,
            target[1] - origin[1],
            (target[2] - origin[2]) * metresPerPlanUnit,
        );
        head.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), forward.normalize());
        const source = new MeshStandardMaterial({ color: '#faf6ed', emissive: color });
        source.userData.dayGlow = 0.58;
        source.userData.nightGlow = 2.5;
        const lens = new Mesh(glass, source);
        lens.position.y = -0.172;
        const light = new SpotLight(color, day, 23, aperture, 0.84, 2);
        light.position.y = -0.193;
        light.target.position.fromArray(target);
        sources.push({ light, day, night });
        head.add(lens, light);
        fixture.add(mount, pivot, head);
        group.add(fixture, light.target);
    }
    accent(Math.PI / 3, [3.6, 1.35, courtZ + 0.3], '#ffdfb0', 0.71, 51, 330);
    accent(Math.PI * 0.86, [1.6, 1.23, courtZ - 0.2], '#dbeaff', 0.74, 37, 286);
    accent(Math.PI * 1.59, [tree.x + 0.66, 1.8, tree.z], '#ffe8cb', 0.86, 25, 195);

    const foyer = new PointLight('#ffd6a1', 38, 16, 2);
    foyer.position.set(0, foyerHeight - 1.34, 6.12);
    sources.push({ light: foyer, day: 38, night: 185 });
    const oliveLight = new SpotLight('#ffdaa0', 3, 8.5, 0.68, 0.88, 2);
    oliveLight.position.set(tree.x + 0.75, 0.63, tree.z + 0.65);
    oliveLight.target.position.set(tree.x - 0.12, 3.1, tree.z);
    sources.push({ light: oliveLight, day: 3, night: 30 });
    const uplight = new Mesh(glass, new MeshBasicMaterial({ color: '#ffe4b5' }));
    uplight.position.copy(oliveLight.position);
    uplight.position.y -= 0.039;
    uplight.scale.set(0.25, 1, 0.25);
    group.add(foyer, oliveLight, oliveLight.target, uplight);
    return {
        group,
        update(night: number, level: number) {
            for (const source of sources) {
                source.light.intensity = (source.day + (source.night - source.day) * night) * level;
            }
        },
    };
}

export function courtInscription() {
    const size = 1024;
    const radius = 414;
    const map = canvasMap(size, size, (ctx) => {
        ctx.translate(size / 2, size / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffeed0';
        ctx.shadowColor = 'rgba(255,158,62,.85)';
        ctx.shadowBlur = 10;

        function arc(text: string, azimuth: number, direction: number, font: string) {
            ctx.font = font;
            const glyphs = Array.from(text, (glyph) => ({ glyph, width: ctx.measureText(glyph).width + 2.4 }));
            let offset = -glyphs.reduce((total, glyph) => total + glyph.width, 0) / 2;
            for (const { glyph, width } of glyphs) {
                const angle = azimuth + (direction * (offset + width / 2)) / radius;
                ctx.save();
                ctx.translate(radius * Math.cos(angle), radius * Math.sin(angle));
                ctx.rotate(angle + (direction * Math.PI) / 2);
                ctx.fillText(glyph, 0, 0);
                ctx.restore();
                offset += width;
            }
        }
        arc('Byron Gálvez', Math.PI / 2, -1, 'bold 65px Georgia, serif');
        arc('MUSEO VIRTUAL', -Math.PI / 2, 1, '500 39px sans-serif');
        ctx.shadowBlur = 5;
        ctx.strokeStyle = 'rgba(236,181,115,.58)';
        ctx.lineWidth = 2.1;
        for (const side of [-1, 1]) {
            ctx.beginPath();
            const angle = side < 0 ? Math.PI : 0;
            ctx.arc(0, 0, radius, angle - 0.62, angle + 0.62);
            ctx.stroke();
        }
    });
    const diameter = ((tree.radius + 0.71) * size) / radius;
    const material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    const mesh = new Mesh(new PlaneGeometry(diameter, diameter), material);
    mesh.name = 'Inscripción luminosa del patio';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(tree.x, 0.009, tree.z);
    mesh.renderOrder = 2;
    const brass = new Color('#bc895c');
    const warmLight = new Color('#fff6e9');
    return {
        mesh,
        update(night: number) {
            material.color.copy(brass).lerp(warmLight, night);
        },
    };
}
