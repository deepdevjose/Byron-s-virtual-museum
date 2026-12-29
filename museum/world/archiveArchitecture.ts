import {
    BoxGeometry,
    CylinderGeometry,
    DoubleSide,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    type BufferGeometry,
    type Color,
    type Material,
    type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasMap } from './exteriorMaterials';
import { galleryFinishes } from './galleryFinishes';
import {
    archiveRoom as room,
    archiveWindow,
    galleryHeight,
    liftBackZ,
    liftFrontZ,
    liftWidth,
    liftX,
} from './groundPlan';
import { metresPerPlanUnit as scale } from './scale';

// Draw in metres from the back-left corner, with Y=0 at the upper landing.
export function addArchiveArchitecture(
    group: Group,
    stone: Texture,
    floor: Texture,
    targets: Mesh[],
    photos: number[],
    railZ: number,
    skylight: Color,
) {
    const width = (room.right - room.left) * scale;
    const depth = (room.front - room.back) * scale;
    const height = room.height;
    const finish = galleryFinishes.gallery;
    const limestone = new MeshStandardMaterial({
        color: '#e5dccc',
        map: stone,
        roughness: 0.77,
        bumpMap: stone,
        bumpScale: 0.008,
        emissive: '#8c7d69',
    });
    limestone.userData.dayGlow = 0.04;
    limestone.userData.nightGlow = 0.16;
    const paving = new MeshStandardMaterial({
        color: finish.stone,
        map: floor,
        roughness: 0.43,
        bumpMap: floor,
        bumpScale: 0.003,
        emissive: finish.stone,
        emissiveMap: floor,
    });
    paving.userData.dayGlow = 0.04;
    paving.userData.nightGlow = 0.12;
    const dado = new MeshStandardMaterial({
        color: finish.dado,
        roughness: 0.81,
        emissive: finish.dado,
        emissiveIntensity: 0.24,
    });
    const brass = new MeshStandardMaterial({
        color: finish.rail,
        roughness: 0.43,
        metalness: 0.36,
        emissive: finish.rail,
        emissiveIntensity: 0.15,
    });
    const bronze = new MeshStandardMaterial({ color: '#514a40', roughness: 0.45, metalness: 0.42 });
    const diffuser = new MeshStandardMaterial({ color: '#fff7ee', emissive: finish.key, roughness: 0.42 });
    diffuser.userData.dayGlow = 1.5;
    diffuser.userData.nightGlow = 2.7;
    const soffit = new MeshStandardMaterial({ color: '#ddd5c8', roughness: 0.89, emissive: '#a8998c' });
    soffit.userData.dayGlow = 0.29;
    soffit.userData.nightGlow = 0.48;

    // Bake the reflected light from the three track heads into the display wall.
    // Increasing this wash at night uses the same circuit as the lights below.
    const wash = canvasMap(1024, 256, (ctx) => {
        const ambient = ctx.createLinearGradient(0, 0, 0, 256);
        ambient.addColorStop(0, '#79656a');
        ambient.addColorStop(0.45, '#9f9194');
        ambient.addColorStop(1, '#665555');
        ctx.fillStyle = ambient;
        ctx.fillRect(0, 0, 1024, 256);
        for (const x of photos) {
            ctx.save();
            ctx.translate((1024 * x) / width, 136);
            ctx.scale(130, 193);
            const pool = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
            pool.addColorStop(0, '#fff5e9');
            pool.addColorStop(0.55, '#e6cabc');
            pool.addColorStop(1, 'rgba(239, 196, 176, 0)');
            ctx.fillStyle = pool;
            ctx.fillRect(-1, -1, 2, 2);
            ctx.restore();
        }
    });
    const plaster = new MeshStandardMaterial({
        color: finish.wall,
        bumpMap: stone,
        bumpScale: 0.001,
        emissive: finish.wall,
        emissiveMap: wash,
        roughness: 0.86,
    });
    plaster.userData.dayGlow = 0.76;
    plaster.userData.nightGlow = 1.26;

    const batches = new Map<Material, BufferGeometry[]>();
    function add(material: Material, geometry: BufferGeometry) {
        const parts = batches.get(material);
        if (parts) parts.push(geometry);
        else batches.set(material, [geometry]);
    }
    function box(material: Material, x: number, y: number, z: number, w: number, h: number, d: number) {
        const geometry = new BoxGeometry(w, h, d).translate(x, y, z);
        if (material === limestone || material === paving) {
            const p = geometry.getAttribute('position'),
                n = geometry.getAttribute('normal'),
                uv = geometry.getAttribute('uv');
            for (let i = 0; i < p.count; i++) {
                const top = Math.abs(n.getY(i)) > 0.5;
                const u = !top && Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i);
                uv.setXY(i, u / 2.4, (top ? -p.getZ(i) : p.getY(i)) / 2.4);
            }
        }
        add(material, geometry);
    }
    // The upper slab and the ceiling of Mujeres share the same shaft opening.
    const cabX = (liftX - room.left) * scale;
    // A narrow construction joint separates the slab edge from the fixed
    // shaft walls. Coincident vertical faces shimmered as the cabin moved.
    const joint = 0.012;
    const left = cabX - liftWidth / 2 - joint,
        right = cabX + liftWidth / 2 + joint;
    const near = (liftFrontZ - room.back) * scale - joint,
        far = (liftBackZ - room.back) * scale + joint;
    const slabDepth = room.floor - galleryHeight - 0.01;
    function floorSection(x0: number, x1: number, z0: number, z1: number) {
        box(paving, (x0 + x1) / 2, -slabDepth / 2, (z0 + z1) / 2, x1 - x0, slabDepth, z1 - z0);
    }
    const edge = 0.18;
    floorSection(-edge, left, -edge, depth + edge);
    floorSection(left, width + edge, -edge, near);
    floorSection(right, width + edge, near, depth + edge);
    floorSection(left, right, far, depth + edge);
    box(soffit, width / 2, height + 0.12, depth / 2, width + 0.56, 0.24, depth + 0.56);
    box(plaster, width / 2, height / 2, 0, width, height, edge * 2);
    box(limestone, width, height / 2, depth / 2, edge * 2, height, depth);
    box(dado, width / 2, 0.352, edge, width, 0.704, 0.028);
    box(brass, width / 2, 0.717, edge + 0.01, width, 0.029, 0.033);
    box(brass, width / 2, 0.002, 0.68, width - 0.38, 0.004, 0.028);

    const { sill, head, bays } = archiveWindow;
    const westStart = (archiveWindow.westStartZ - room.back) * scale;
    const southEnd = (archiveWindow.southEndX - room.left) * scale;
    // The corner window has two perpendicular openings. Work in the same
    // local metres as the glazing, including the solid ends of both walls.
    for (const surface of [limestone, paving, soffit, plaster]) {
        surface.customProgramCacheKey = () => 'archive-window';
        surface.onBeforeCompile = shader => {
            shader.uniforms.archiveSky = { value: skylight };
            shader.vertexShader = 'varying vec3 archivePoint;\n' + shader.vertexShader.replace(
                '#include <begin_vertex>', '#include <begin_vertex>\n archivePoint = position;',
            );
            shader.fragmentShader = 'varying vec3 archivePoint; uniform vec3 archiveSky;\n' +
                shader.fragmentShader.replace('#include <lights_fragment_end>', `
                    vec3 p = archivePoint;
                    float south = ${depth.toFixed(3)} - p.z;
                    vec2 westRay = vec2(p.x, min(0., p.z - ${westStart.toFixed(3)}));
                    vec2 southRay = vec2(south, max(0., p.x - ${southEnd.toFixed(3)}));
                    float skyView = 1.0 / (1.0 + .16 * dot(westRay, westRay))
                                  + 1.0 / (1.0 + .16 * dot(southRay, southRay));
                    float margin = min(min(p.x, ${width.toFixed(3)} - p.x), min(south, p.z));
                    float contact = mix(.65, 1., smoothstep(.16, .65, margin));
                    float cove = exp(-1.2 * max(0., south)) * smoothstep(${southEnd.toFixed(3)}, ${(southEnd + 0.6).toFixed(3)}, p.x);
                    irradiance = vec3(1.07, .95, .81) + archiveSky * (.23 + 1.02 * skyView);
                    irradiance += vec3(1., .72, .48) * cove * (.35 + 1.8 * smoothstep(.0, 4.8, p.y));
                    irradiance *= mix(1., contact, abs((geometryNormal * mat3(viewMatrix)).y));
                    #ifndef USE_SHADOWMAP
                        // Without a shadow map, the roof must still screen the sun.
                        reflectedLight.directDiffuse = vec3(0.);
                        reflectedLight.directSpecular = vec3(0.);
                    #endif
                    #include <lights_fragment_end>
                `);
        };
    }
    box(limestone, 0, height / 2, (westStart - edge) / 2, 2 * edge, height, westStart + edge);
    box(limestone, (width + edge + southEnd) / 2, height / 2, depth, width + edge - southEnd, height, 2 * edge);

    // The two ribbons meet on a single bronze post. The deep stone reveals and
    // projecting sill outline the opening from both the roof and the archive.
    const glazing = new MeshStandardMaterial({
        name: 'Vidrio del mirador',
        color: '#aec6c0',
        roughness: 0.1,
        transparent: true,
        opacity: 0.085,
        depthWrite: false,
        side: DoubleSide,
    });
    glazing.forceSinglePass = true;
    function windowRun(west: boolean, start: number, end: number) {
        const span = end - start,
            center = (start + end) / 2;
        function course(material: Material, along: number, y: number, length: number, h: number, thick: number) {
            if (west) box(material, 0, y, along, thick, h, length);
            else box(material, along, y, depth, length, h, thick);
        }
        // Butt each horizontal course against its perpendicular run. A second
        // slab covering the same corner produces speckles in the grazing light.
        function run(material: Material, y: number, h: number, thick: number) {
            const from = west ? start : start + thick / 2;
            const to = west ? end + thick / 2 : end;
            course(material, (from + to) / 2, y, to - from, h, thick);
        }
        const sillCap = 0.07, railHeight = 0.08;
        run(limestone, (sill - sillCap) / 2, sill - sillCap, 2 * edge);
        run(limestone, (height + head) / 2, height - head, 2 * edge);
        run(limestone, sill - sillCap / 2, sillCap, 0.54);
        run(bronze, sill + railHeight / 2, railHeight, 0.095);
        run(bronze, head - railHeight / 2, railHeight, 0.095);
        const transom = head - 0.58;
        run(bronze, transom, 0.046, 0.085);
        for (let i = 0; i <= bays; i++) {
            if (!west && i === 0) continue;
            const corner = west && i === bays;
            course(bronze, start + (span * i) / bays, (sill + head) / 2, corner ? 0.11 : 0.055, head - sill - 2 * railHeight, 0.11);
        }
        const glass = new PlaneGeometry(span, head - sill);
        if (west) glass.rotateY(Math.PI / 2).translate(0, (sill + head) / 2, center);
        else glass.translate(center, (sill + head) / 2, depth);
        add(glazing, glass);
    }
    windowRun(true, westStart, depth);
    windowRun(false, 0, southEnd);

    box(bronze, width / 2, height - 0.085, railZ, width - 0.9, 0.095, 0.065);
    for (const x of photos) {
        const tilt = Math.atan2(railZ - 0.3, height - 0.35 - 1.78);
        box(bronze, x, height - 0.21, railZ, 0.06, 0.23, 0.06);
        add(bronze, new CylinderGeometry(0.117, 0.117, 0.34, 16).rotateX(tilt).translate(x, height - 0.35, railZ));
        add(
            diffuser,
            new CylinderGeometry(0.101, 0.101, 0.012, 16)
                .translate(0, -0.176, 0)
                .rotateX(tilt)
                .translate(x, height - 0.35, railZ),
        );
    }
    // The north photographs face the painted plaster. Along the opposite side
    // a recessed strip grazes the stone and carries the eye to the corner view.
    const solidWidth = width - southEnd;
    box(bronze, southEnd + solidWidth / 2, height - 0.15, depth - 0.24, solidWidth, 0.12, 0.16);
    box(diffuser, southEnd + solidWidth / 2, height - 0.213, depth - 0.24, solidWidth, 0.014, 0.058);

    for (const [material, parts] of batches) {
        const mesh = new Mesh(mergeGeometries(parts), material);
        mesh.castShadow = !material.transparent && material !== diffuser;
        mesh.receiveShadow = !material.transparent;
        group.add(mesh);
        targets.push(mesh);
        parts.forEach((part) => part.dispose());
    }
    const title = canvasMap(1024, 220, (ctx) => {
        ctx.fillStyle = '#44372e';
        ctx.font = '112px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Archivo fotográfico', 512, 110, 992);
    });
    const lettering = new Mesh(
        new PlaneGeometry(4.3, 0.92),
        new MeshBasicMaterial({ map: title, transparent: true, depthWrite: false, toneMapped: false }),
    );
    lettering.position.set(southEnd + solidWidth * 0.37, 1.93, depth - edge - 0.005);
    lettering.rotation.y = Math.PI;
    group.add(lettering);
}
