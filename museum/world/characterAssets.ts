import { Mesh, SkinnedMesh, Texture, type BufferGeometry, type Material, type Object3D, type Skeleton } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import dachshund from '../../src/3d/dachshund.glb?url';
import tuxedo from '../../src/3d/tuxedo.glb?url';
import ragdoll from '../../src/3d/ragdoll.glb?url';
import handbag from '../../src/3d/older-woman-with-handbag.glb?url';
import walkingStick from '../../src/3d/older-woman-with-walking-stick.glb?url';
import overcoat from '../../src/3d/older-man-in-overcoat.glb?url';
import cane from '../../src/3d/grandfather-with-cane.glb?url';

export const animalModels = { dachshund, tuxedo, ragdoll };
export const visitorModels = {
    woman: { url: handbag, label: 'Mujer con bolso' },
    'woman-stick': { url: walkingStick, label: 'Mujer con bastón' },
    man: { url: overcoat, label: 'Hombre con abrigo' },
    'man-cane': { url: cane, label: 'Hombre con bastón' },
} as const;
export type VisitorAvatar = keyof typeof visitorModels;

const loader = new GLTFLoader();
export function loadCharacter(url: string) {
    return loader.loadAsync(url);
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
