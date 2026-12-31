import { Mesh, MeshStandardMaterial, SkinnedMesh, Texture, type BufferGeometry, type Material, type Object3D, type Skeleton } from 'three';
import { subsurface } from './subsurface';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import dachshund from '../../src/3d/dachshund.glb?url';
import tuxedo from '../../src/3d/tuxedo.glb?url';
import ragdoll from '../../src/3d/ragdoll.glb?url';
import woman from '../../src/3d/woman-casual.glb?url';
import man from '../../src/3d/man-casual.glb?url';
import runner from '../../src/3d/street-runner.glb?url';
import detective from '../../src/3d/detective.glb?url';

export const animalModels = { dachshund, tuxedo, ragdoll };
export const visitorModels = {
    woman: { url: woman, label: 'Mujer casual' },
    man: { url: man, label: 'Hombre casual' },
    runner: { url: runner, label: 'Deportista' },
    detective: { url: detective, label: 'Detective' },
} as const;
export type VisitorAvatar = keyof typeof visitorModels;

const loader = new GLTFLoader();
export async function loadCharacter(url: string) {
    const asset = await loader.loadAsync(url);
    asset.scene.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        for (const m of Array.isArray(part.material) ? part.material : [part.material]) {
            if (m instanceof MeshStandardMaterial && /^Skin(?:_|$)/.test(m.name)) subsurface(m, 'skin');
        }
    });
    return asset;
}

export function disposeCharacter(scene: Object3D) {
    const materials = new Set<Material>();
    const geometries = new Set<BufferGeometry>();
    const skeletons = new Set<Skeleton>();
    scene.traverse((object) => {
        if (object instanceof SkinnedMesh) skeletons.add(object.skeleton);
        if (!(object instanceof Mesh)) return;
        geometries.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    for (const skeleton of skeletons) skeleton.dispose();
    for (const geometry of geometries) geometry.dispose();
    const textures = new Set<Texture>();
    for (const material of materials) {
        for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
        material.dispose();
    }
    for (const texture of textures) texture.dispose();
    scene.removeFromParent();
}
