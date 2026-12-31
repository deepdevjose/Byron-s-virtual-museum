import {
    Color,
    DoubleSide,
    Group,
    InstancedMesh,
    Mesh,
    MeshStandardMaterial,
    Object3D,
    PlaneGeometry,
    RepeatWrapping,
    Vector3,
} from 'three';
import { bark, canvasMap, seeded } from './exteriorMaterials';
import { tree } from './groundPlan';
import { oliveBranches } from './oliveBranches';
import { subsurface } from './subsurface';
import { metresPerPlanUnit } from './scale';

function dressSoil(mesh: Mesh, surface: MeshStandardMaterial) {
    const material = surface.clone();
    const random = seeded(3471);
    material.color.set('#c5b59a');
    material.map = canvasMap(256, 256, (ctx) => {
        ctx.fillStyle = '#6c5841';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2400; i++) {
            const shade = 55 + Math.round(87 * random());
            ctx.fillStyle = `rgba(${shade},${shade * 0.86},${shade * 0.71},.57)`;
            ctx.fillRect(random() * 256, random() * 256, 1 + 3 * random(), 1 + 2 * random());
        }
    });
    material.map.wrapS = material.map.wrapT = RepeatWrapping;
    material.onBeforeCompile = (shader) => {
        shader.vertexShader =
            'varying vec2 soilPoint;\n' +
            shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\n soilPoint = (modelMatrix * vec4(transformed, 1.0)).xz;',
            );
        shader.fragmentShader =
            'varying vec2 soilPoint;\n' +
            shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, soilPoint * .7);');
    };
    mesh.material = material;
    mesh.receiveShadow = true;
}

function oliveSprig() {
    const random = seeded(2147);
    return canvasMap(512, 384, (ctx) => {
        ctx.translate(49, 289);
        ctx.strokeStyle = '#77734d';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(198, -125, 388, -218);
        ctx.stroke();
        for (let i = 0; i < 9; i++) {
            for (const side of [-1, 1]) {
                const t = (i + 0.7 + random() * 0.40) / 10;
                ctx.save();
                ctx.translate(388 * t, -250 * t + 32 * t * t);
                ctx.rotate(-0.5 + side * (0.53 + random() * 0.58));
                const length = 103 - i * 5.1 + 12 * random();
                const breadth = 12.6 - i * 0.64 + 4 * random();
                const pale = random() > 0.70;
                const gradient = ctx.createLinearGradient(0, -breadth, 0, breadth);
                gradient.addColorStop(0, pale ? '#b8c0a2' : '#84945c');
                gradient.addColorStop(0.53, pale ? '#aab995' : '#667a48');
                gradient.addColorStop(0.55, pale ? '#879678' : '#57693e');
                gradient.addColorStop(1, pale ? '#687959' : '#465632');
                ctx.fillStyle = gradient;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.bezierCurveTo(length * 0.28, -breadth, length * 0.63, -breadth * 1.08, length, -breadth * 0.10);
                ctx.bezierCurveTo(length * 0.69, breadth, length * 0.30, breadth * 0.87, 0, 0);
                ctx.fill();

                const vein = pale ? 'rgba(236,242,209,.46)' : 'rgba(207,219,159,.40)';
                ctx.strokeStyle = vein;
                ctx.lineWidth = 0.9;
                ctx.beginPath();
                ctx.moveTo(5, 0);
                ctx.quadraticCurveTo(length * 0.44, breadth * 0.11, length * 0.94, -breadth * 0.10);
                ctx.stroke();
                ctx.restore();
            }
        }
    });
}

export function dressOlive(model: Object3D) {
    model.updateWorldMatrix(true, true);
    const cover: Vector3[] = [];
    model.traverse((obj) => {
        if (!(obj instanceof Mesh) || !(obj.material instanceof MeshStandardMaterial)) return;
        const name = obj.material.name;
        if (name === 'Terra') dressSoil(obj, obj.material);
        if (name === 'Corteccia') obj.visible = false;
        if (!name.startsWith('Foglia')) return;
        const positions = obj.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i += 43) {
            const ground = new Vector3().fromBufferAttribute(positions, i).applyMatrix4(obj.matrixWorld);
            if (ground.y > 0.65) continue;
            cover.push(new Vector3((ground.x - tree.x) * metresPerPlanUnit, ground.y - 0.335,
                (ground.z - tree.z) * metresPerPlanUnit));
        }
        obj.visible = false;
    });

    const group = new Group();
    group.name = 'Olivo del vestíbulo';
    group.position.set(tree.x, 0.335, tree.z);
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    const { geometry, foliage } = oliveBranches();
    const grain = bark();
    grain.repeat.set(1, 1);
    const wood = new MeshStandardMaterial({
        color: '#c7bca9', map: grain, bumpMap: grain, bumpScale: 0.019, roughness: 0.87,
    });
    const branches = new Mesh(geometry, wood);
    branches.name = 'Troncos y ramas del olivo';
    const crownSpread = 1.12;
    branches.scale.set(crownSpread, 1, crownSpread);
    branches.castShadow = branches.receiveShadow = true;
    group.add(branches);

    const material = new MeshStandardMaterial({
        map: oliveSprig(),
        alphaTest: 0.31,
        side: DoubleSide,
        roughness: 0.58,
        emissive: '#47552f',
        emissiveIntensity: 0.11,
    });
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            // The underside scatters a silvery sage tone, unlike the darker face.
            if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29, .36, .21), .33);`,
        );
    };
    subsurface(material, 'leaf');
    const centers = [...cover, ...foliage];
    const sprays = new InstancedMesh(new PlaneGeometry(1, 0.75), material, centers.length);
    const sprig = new Object3D(), color = new Color(), random = seeded(1941);
    centers.forEach((point, i) => {
        const groundCover = i < cover.length;
        sprig.position.copy(point);
        if (!groundCover) {
            sprig.position.x *= crownSpread;
            sprig.position.z *= crownSpread;
        }
        sprig.rotation.set(
            -0.48 + (random() - 0.5) * (groundCover ? 0.65 : 2.3),
            random() * 2 * Math.PI,
            (random() - 0.5) * 2.9,
            'YXZ',
        );
        sprig.scale.setScalar(groundCover ? 0.25 + 0.16 * random() : 0.72 + 0.40 * random());
        sprig.updateMatrix();
        sprays.setMatrixAt(i, sprig.matrix);
        const light = 0.73 + 0.26 * random();
        color.setRGB(light * (0.88 + 0.12 * random()), light, light * (0.79 + 0.21 * random()));
        sprays.setColorAt(i, color);
    });
    sprays.name = 'Copa y follaje del olivo';
    sprays.castShadow = true;
    sprays.receiveShadow = true;
    group.add(sprays);
    return group;
}
