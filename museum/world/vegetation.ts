import {
    Box3, Color, DirectionalLight, DoubleSide, DynamicDrawUsage, Group, HemisphereLight,
    InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh,
    MeshStandardMaterial, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
    Vector3, WebGLRenderTarget, type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import oak from '../../src/3d/oak-tree.glb?url';
import pine from '../../src/3d/pine-tree.glb?url';
import willow from '../../src/3d/weeping-willow.glb?url';
import cypress from '../../src/3d/italian-cypress.glb?url';
import barrel from '../../src/3d/golden-barrel-cactus.glb?url';
import organ from '../../src/3d/organ-pipe-cactus.glb?url';
import pear from '../../src/3d/prickly-pear.glb?url';
import saguaro from '../../src/3d/saguaro-cactus.glb?url';
import grass from '../../src/3d/grass-tuft.glb?url';
import flowers from '../../src/3d/wildflower-patch.glb?url';
import { atmosphereShader, type buildHorizon } from './horizon';
import { plantingPlan, trees, type Species } from './plantingPlan';
import { detailNormals } from './surfaceNormals';
import { subsurface } from './subsurface';
import type { GroundOcclusion } from './ambientOcclusion';
import type { createDaylight } from './daylight';
import type { FloorQuality } from './polishedFloor';
import { metresPerPlanUnit } from './scale';

const sources: Record<Species, string> = { oak, pine, willow, cypress, barrel, organ, pear, saguaro, grass, flowers };
const species = Object.keys(sources) as Species[];
const closeRange: Record<Species, number> = {
    oak: 42, pine: 34, cypress: 46, willow: 41, barrel: 9, organ: 14, pear: 13, saguaro: 23, grass: 8, flowers: 6.8,
};
type Library = Map<Species, Group>;
type Sky = ReturnType<typeof createDaylight>['atmosphere'];

export async function loadVegetation(anisotropy: number) {
    const loader = new GLTFLoader(), models: Library = new Map();
    const queue = [...species];
    async function loadNext() {
        for (let kind = queue.shift(); kind; kind = queue.shift()) {
            try {
                const { scene } = await loader.loadAsync(sources[kind]);
                scene.traverse(part => {
                    if (!(part instanceof Mesh)) return;
                    const m = part.material;
                    if (!(m instanceof MeshStandardMaterial)) return;
                    if (m.alphaTest > 0) m.side = DoubleSide;
                    if (m.normalMap) {
                        // Keep the authored bark and cactus normals and their GLB scale.
                        m.normalMap.anisotropy = Math.min(4, anisotropy);
                    } else if (m.map && part.geometry.hasAttribute('uv')) {
                        try {
                            const strength = m.alphaTest > 0 ? 1.25 : 1.85;
                            m.normalMap = detailNormals(m.map, m.name + ' · relieve', strength, anisotropy, 256);
                            m.normalScale.setScalar(1);
                        } catch {
                            // A texture that cannot be read on canvas is still usable as albedo.
                            console.warn('Se conservó el material original de', m.name);
                        }
                    }
                });
                models.set(kind, scene);
            } catch {
                // A missing ornamental plant should not block the visit.
                console.warn('No se pudo cargar la vegetación', kind);
            }
        }
    }
    await Promise.all([loadNext(), loadNext(), loadNext()]);
    return models;
}

// Bake two profiles per plant in one pass, both from eye level (bottom
// half) and from the aircraft (top half). Only the atlas survives the pass.
function makeAtlas(renderer: WebGLRenderer, models: Library) {
    const tile = Math.min(288, Math.floor(renderer.capabilities.maxTextureSize / 8));
    const target = new WebGLRenderTarget(5 * tile, 8 * tile, {
        generateMipmaps: true, minFilter: LinearMipmapLinearFilter,
    });
    const scene = new Scene(), camera = new OrthographicCamera(0, 5, 8, 0, .1, 10);
    camera.position.z = 4;
    const key = new DirectionalLight(0xfff5e5, 1.55);
    key.position.set(-3, 5, 4);
    scene.add(new HemisphereLight(0xffffff, 0xc7c0ae, 2.08), key);
    const sizes = new Map<Species, { tile: number; span: number; middle: number }>();
    for (const [kind, source] of models) {
        const slot = species.indexOf(kind);
        const box = new Box3().setFromObject(source);
        const middle = (box.min.y + box.max.y) / 2;
        const width = 2 * Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
        const depth = 2 * Math.max(Math.abs(box.min.z), Math.abs(box.max.z));
        const h = box.max.y - box.min.y;
        const breadth = Math.max(width, depth);
        const span = 1.09 * Math.max(breadth, h, breadth * .9 + h * .46);
        sizes.set(kind, { tile: slot, span, middle });
        for (const view of [0, 1, 2, 3]) {
            const pivot = new Group(), copy = source.clone();
            copy.position.y -= middle;
            copy.rotation.y += (view % 2) * Math.PI / 2;
            pivot.add(copy);
            pivot.rotation.x = view >= 2 ? 1.1 : 0;
            pivot.scale.setScalar(1 / span);
            pivot.position.set(slot % 5 + .5, Math.floor(slot / 5) + .5 + view * 2, 0);
            scene.add(pivot);
        }
    }
    const previous = renderer.getRenderTarget(), clear = renderer.getClearColor(new Color());
    const alpha = renderer.getClearAlpha();
    try {
        renderer.setRenderTarget(target);
        renderer.setClearColor(0, 0);
        renderer.clear();
        renderer.render(scene, camera);
    } catch (error) {
        target.dispose();
        throw error;
    } finally {
        renderer.setRenderTarget(previous);
        renderer.setClearColor(clear, alpha);
    }
    return { target, sizes };
}

function distantPlants(atlas: WebGLRenderTarget, sky: Sky, count: number) {
    const geometry = new PlaneGeometry(1, 1);
    const details = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('plant', details);
    const material = new ShaderMaterial({
        uniforms: { ...sky, sheets: { value: atlas.texture } },
        toneMapped: false,
        vertexShader: `
            attribute vec4 plant;
            varying vec2 tileUV;
            varying vec3 centre, facing;
            varying float tint;
            void main() {
                centre = instanceMatrix[3].xyz + vec3(0.,plant.z,0.);
                facing = normalize(cameraPosition - centre);
                vec3 across = normalize(vec3(facing.z,0.,-facing.x) + vec3(.00001,0.,0.));
                // Keep trunks upright and rooted until the view turns aerial.
                vec3 up = mix(vec3(0.,1.,0.), cross(facing, across), smoothstep(.26,.76,facing.y));
                vec3 p = centre + (across * position.x + up * position.y) * plant.y;
                vec2 local = vec2(plant.w < 0. ? 1. - uv.x : uv.x, uv.y);
                tileUV = (vec2(mod(plant.x,5.),floor(plant.x/5.)) + local) / vec2(5.,8.);
                tint = abs(plant.w);
                gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
            }
        `,
        fragmentShader: `
            uniform sampler2D sheets;
            varying vec2 tileUV;
            varying vec3 centre, facing;
            varying float tint;
            ${atmosphereShader}
            void main() {
                vec4 low = texture2D(sheets,tileUV);
                vec4 raised = texture2D(sheets,tileUV + vec2(0.,.5));
                vec4 cutout = mix(low,raised,smoothstep(.42,.79,facing.y));
                if (cutout.a < .24) discard;
                vec3 n = normalize(vec3(0.,.82,0.) + facing * .41);
                vec3 albedo = cutout.rgb * tint / max(cutout.a,.6);
                vec3 lit = sunlight(albedo,n);
                lit += albedo * vec3(.16,.095,.04) * night * (1. - smoothstep(10.,52.,distance(cameraPosition,centre)));
                gl_FragColor = vec4(aerial(lit,centre),1.);
                #include <colorspace_fragment>
            }
        `,
    });
    material.addEventListener('dispose', () => atlas.dispose());
    const cards = new InstancedMesh(geometry, material, count);
    cards.count = 0;
    cards.name = 'Vegetación lejana · valle y laderas';
    cards.instanceMatrix.setUsage(DynamicDrawUsage);
    cards.frustumCulled = false;
    cards.renderOrder = 992;
    return { cards, details };
}

export function buildVegetation(renderer: WebGLRenderer, models: Library, sky: Sky,
    horizon: ReturnType<typeof buildHorizon>, ao: GroundOcclusion) {
    const group = new Group();
    group.name = 'Jardines y bosque perimetral';
    group.scale.set(1 / metresPerPlanUnit, 1, 1 / metresPerPlanUnit);
    const layout = plantingPlan(horizon).filter(p => models.has(p.kind));
    const { target, sizes } = makeAtlas(renderer, models);
    const { cards, details } = distantPlants(target, sky, layout.length);
    group.add(cards);
    const matrix = new Matrix4();
    const batches = new Map<Species, { mesh: InstancedMesh; local: Matrix4; fine: boolean }[]>();
    for (const [kind, model] of models) {
        model.removeFromParent();
        model.updateMatrixWorld(true);
        const tree = trees.some(t => t === kind);
        const capacity = layout.filter(p => p.kind === kind).length;
        const parts: { mesh: InstancedMesh; local: Matrix4; fine: boolean }[] = [];
        model.traverse(part => {
            if (!(part instanceof Mesh)) return;
            const material = part.material;
            const fine = /Spine|Areole|Wool|Grass_Seed|Flower_Bud/.test(material.name);
            const mesh = new InstancedMesh(part.geometry, material, capacity);
            mesh.name = part.name + ' · ' + kind;
            mesh.instanceMatrix.setUsage(DynamicDrawUsage);
            mesh.castShadow = !fine && (tree || kind === 'saguaro' || kind === 'organ' || kind === 'pear');
            mesh.receiveShadow = true;
            if (material instanceof MeshStandardMaterial) {
                // Soft ground lighting at night, strongest at the foot of a tree.
                material.emissive.set('#ffd095');
                material.userData.dayGlow = .014;
                material.userData.nightGlow = tree ? .56 : .37;
                material.onBeforeCompile = shader => {
                    shader.vertexShader = 'varying float rootLight, rootVisibility;\n' + shader.vertexShader.replace(
                        '#include <begin_vertex>', `#include <begin_vertex>
                        rootLight = .21 + .79 / (1. + .19 * position.y * position.y);
                        rootVisibility = mix(.64, 1., smoothstep(.0, .44, position.y));`,
                    );
                    shader.fragmentShader = 'varying float rootLight, rootVisibility;\n' + shader.fragmentShader.replace(
                        '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb * rootLight;',
                    ).replace(
                        '#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse *= rootVisibility;',
                    );
                };
                if (/Leaves|Needles|Blade|Flower_Leaf/.test(material.name)) subsurface(material, 'leaf');
                else if (/Flower_|Daisy|Cornflower|Poppy|Buttercup/.test(material.name)) subsurface(material, 'flower');
                material.needsUpdate = true;
            }
            mesh.count = 0;
            group.add(mesh);
            parts.push({ mesh, local: part.matrixWorld.clone(), fine });
        });
        batches.set(kind, parts);
    }
    for (const plant of layout) {
        if (!plant.contact) continue;
        const { elements: e } = plant.matrix;
        const x = e[12] / metresPerPlanUnit, z = e[14] / metresPerPlanUnit;
        const scale = plant.size / metresPerPlanUnit;
        if (trees.some(t => t === plant.kind)) {
            ao.disc(x, z, .2 * scale, 1.6 * scale, .58);
            ao.disc(x, z, 0, (plant.kind === 'cypress' ? 2.2 : 5.8) * scale, .25);
        } else {
            const herb = plant.kind === 'grass' || plant.kind === 'flowers';
            ao.disc(x, z, (herb ? .12 : .23) * scale, (herb ? .61 : .83) * scale, herb ? .36 : .52);
        }
    }

    let quality: FloorQuality = 'balanced';
    const previous = new Vector3(Infinity, Infinity, Infinity), tint = new Color();
    function update(x: number, y: number, z: number) {
        if ((x - previous.x) ** 2 + (y - previous.y) ** 2 + (z - previous.z) ** 2 < .64) return;
        let changed = !Number.isFinite(previous.x);
        previous.set(x, y, z);
        const budget = quality === 'light' ? .64 : quality === 'high' ? 1.15 : .88;
        for (const p of layout) {
            const e = p.matrix.elements;
            const d2 = (e[12] - x) ** 2 + (e[13] - y) ** 2 + (e[14] - z) ** 2;
            // Hysteresis keeps the same representation through short reversals.
            const range = closeRange[p.kind] * budget * (p.detail === 'distant' ? 1 : 1.12);
            const fineRange = (p.detail === 'full' ? 8.25 : 7.5) * budget;
            const next = d2 >= range * range ? 'distant' : d2 < fineRange * fineRange ? 'full' : 'near';
            if (next !== p.detail) {
                p.detail = next;
                changed = true;
            }
        }
        // Walking the central path usually leaves every plant in its current
        // batch. In that case keep the existing instance buffers on the GPU.
        if (!changed) return;
        cards.count = 0;
        for (const parts of batches.values()) for (const { mesh } of parts) mesh.count = 0;
        for (const p of layout) {
            if (p.detail !== 'distant') {
                tint.setScalar(p.tint);
                for (const { mesh, local, fine } of batches.get(p.kind)!) {
                    if (fine && p.detail !== 'full') continue;
                    mesh.setColorAt(mesh.count, tint);
                    mesh.setMatrixAt(mesh.count++, matrix.multiplyMatrices(p.matrix, local));
                }
            } else {
                const slot = sizes.get(p.kind)!;
                const profile = p.variant % .5 < .25 ? slot.tile : slot.tile + species.length;
                details.setXYZW(cards.count, profile, slot.span * p.size, slot.middle * p.size, p.variant < .5 ? -p.tint : p.tint);
                cards.setMatrixAt(cards.count++, p.matrix);
            }
        }
        details.needsUpdate = cards.instanceMatrix.needsUpdate = true;
        for (const parts of batches.values()) for (const { mesh } of parts) {
            mesh.visible = mesh.count > 0;
            if (!mesh.visible) continue;
            mesh.boundingSphere = null;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
    }
    return {
        group, update,
        setQuality(next: FloorQuality) {
            quality = next;
            previous.setScalar(Infinity);
        },
    };
}
