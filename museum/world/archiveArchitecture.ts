import {
    BoxGeometry,
    CylinderGeometry,
    DoubleSide,
    ExtrudeGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Path,
    PlaneGeometry,
    Shape,
    Vector2,
    type BufferGeometry,
    type Color,
    type Material,
    type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasMap, timber } from './exteriorMaterials';
import { galleryFinishes } from './galleryFinishes';
import {
    archiveAngles,
    archiveInnerRadius,
    archiveOutline,
    archivePhotoAngles,
    archiveRoom as room,
    archiveTrackInset,
    archiveWindow,
    courtZ,
    liftFrontZ,
    liftOpening,
    liftX,
    type Point,
} from './groundPlan';
import { metresPerPlanUnit as scale } from './scale';

type Radius = (angle: number) => number;
const inner: Radius = angle => archiveInnerRadius(angle) * scale;
const outer = room.outer * scale;
const { start, end, height } = room;
const { galleryStart, galleryEnd, sill, head } = archiveWindow;
const wings = [[start, galleryStart], [galleryEnd, end]] as const;
const planPoint = ([x, , z]: Point) => new Vector2(x * scale, -(z - courtZ) * scale);
const radial = (r: number, angle: number) => new Vector2(r * Math.sin(angle), -r * Math.cos(angle));

// Local metres around the centre of the oculus. Every course, pane and
// slab uses the same angular stations, including at the ends of the wings.
export function addArchiveArchitecture(
    group: Group,
    stone: Texture,
    floor: Texture,
    targets: Mesh[],
    skylight: Color,
) {
    const finish = galleryFinishes.gallery;
    const limestone = new MeshStandardMaterial({
        color: '#e5dccc', map: stone, roughness: 0.77, bumpMap: stone, bumpScale: 0.008, emissive: '#8c7d69',
    });
    const paving = new MeshStandardMaterial({
        color: finish.stone, map: floor, roughness: 0.43, bumpMap: floor, bumpScale: 0.003,
        emissive: finish.stone, emissiveMap: floor,
    });
    const plaster = new MeshStandardMaterial({
        color: finish.wall, roughness: 0.86, bumpMap: stone, bumpScale: 0.001, emissive: finish.wall,
    });
    const soffit = new MeshStandardMaterial({ color: '#eee4d4', roughness: 0.88, emissive: '#a8998c' });
    const brass = new MeshStandardMaterial({
        color: finish.rail, roughness: 0.39, metalness: 0.43, emissive: finish.rail, emissiveIntensity: 0.15,
    });
    const bronze = new MeshStandardMaterial({ color: '#52453c', roughness: 0.44, metalness: 0.42 });
    const wood = timber(false);
    const oak = new MeshStandardMaterial({
        color: '#bc8866', map: wood, roughness: 0.59, emissive: '#aa7954', emissiveMap: wood,
    });
    const diffuser = new MeshStandardMaterial({ color: '#fff7ee', emissive: finish.key, roughness: 0.42 });
    const glazing = new MeshStandardMaterial({
        name: 'Vidrio de los miradores', color: '#aecac7', roughness: 0.12,
        transparent: true, opacity: 0.095, depthWrite: false, side: DoubleSide,
    });
    glazing.forceSinglePass = true;
    for (const [material, day, night] of [
        [limestone, 0.04, 0.16], [paving, 0.04, 0.12], [plaster, 0.12, 0.28],
        [soffit, 0.24, 0.42], [oak, 0.06, 0.28], [diffuser, 1.5, 2.7],
    ] as const) {
        material.userData.dayGlow = day;
        material.userData.nightGlow = night;
    }

    // Soft indirect light from the glazed wings and clerestory. The three
    // pools on the plaster share their centres with the physical track heads.
    const pools = archivePhotoAngles.map(angle => {
        const p = radial(outer - 0.2, angle);
        return `archiveWash(archivePoint, vec2(${p.x.toFixed(4)}, ${(-p.y).toFixed(4)}))`;
    }).join(' + ');
    for (const material of [limestone, paving, soffit, plaster]) {
        material.customProgramCacheKey = () => 'archive-crescent-' + (material === plaster ? 'display' : 'stone');
        material.onBeforeCompile = shader => {
            shader.uniforms.archiveSky = { value: skylight };
            shader.vertexShader = 'varying vec3 archivePoint;\n' + shader.vertexShader.replace(
                '#include <begin_vertex>', '#include <begin_vertex>\n archivePoint = position;',
            );
            shader.fragmentShader = `
                varying vec3 archivePoint;
                uniform vec3 archiveSky;
                float archiveWash(vec3 p, vec2 centre) {
                    vec2 d = (p.xz - centre) / (2.3 - 0.22 * p.y);
                    return exp(-dot(d, d) - 0.23 * (p.y - 2.25) * (p.y - 2.25));
                }
            ` + shader.fragmentShader.replace('#include <lights_fragment_end>', `
                {
                    vec3 p = archivePoint;
                    float r = length(p.xz);
                    float a = atan(-p.x, -p.z);
                    float edge = ${outer.toFixed(4)} - r;
                    float rim = r - ${inner(Math.PI).toFixed(4)} - ${(inner(start) - inner(Math.PI)).toFixed(4)} * pow(abs(p.x / r), 2.0);
                    float solid = max(0., min(a - ${(galleryStart - Math.PI).toFixed(5)}, ${(galleryEnd - Math.PI).toFixed(5)} - a));
                    float windowDistance = min(length(vec2(edge, solid * r)), abs(p.z));
                    float skyView = 1.0 / (1.0 + .14 * windowDistance * windowDistance);
                    skyView += .42 / (1.0 + .32 * (rim * rim + pow(max(0., 3.1 - p.y), 2.0)));
                    float boundary = max(0., min(min(rim, edge), abs(p.z)));
                    float cove = exp(-1.7 * boundary) * smoothstep(2.1, 4.8, p.y);
                    vec3 bounce = vec3(1.06, .94, .82) + archiveSky * (.22 + 1.36 * skyView);
                    bounce += vec3(1., .73, .48) * cove * 2.15;
                    ${material === plaster ? 'bounce += vec3(3.7, 3.12, 2.55) * (' + pools + ');' : ''}
                    float horizontal = abs((geometryNormal * mat3(viewMatrix)).y);
                    irradiance = bounce * mix(1., mix(.66, 1., smoothstep(.12, .7, boundary)), horizontal);
                    #ifndef USE_SHADOWMAP
                        reflectedLight.directDiffuse = vec3(0.);
                        reflectedLight.directSpecular = vec3(0.);
                    #endif
                }
                #include <lights_fragment_end>
            `);
        };
    }

    const batches = new Map<Material, BufferGeometry[]>();
    function add(material: Material, geometry: BufferGeometry) {
        if (material === limestone || material === paving || material === plaster) {
            const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
            const uv = geometry.getAttribute('uv');
            for (let i = 0; i < p.count; i++) {
                const horizontal = Math.abs(n.getY(i)) > 0.5;
                const u = horizontal || Math.abs(n.getZ(i)) >= Math.abs(n.getX(i)) ? p.getX(i) : p.getZ(i);
                uv.setXY(i, u / 2.4, (horizontal ? -p.getZ(i) : p.getY(i)) / 2.4);
            }
        }
        const parts = batches.get(material) ?? [];
        parts.push(geometry.index ? geometry.toNonIndexed() : geometry);
        if (geometry.index) geometry.dispose();
        batches.set(material, parts);
    }
    function solid(material: Material, shape: Shape, bottom: number, top: number) {
        add(material, new ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false })
            .rotateX(-Math.PI / 2).translate(0, bottom, 0));
    }
    function band(material: Material, radius: Radius, lo: number, hi: number, bottom: number, top: number,
        from = start, to = end) {
        const angles = archiveAngles(from, to);
        solid(material, new Shape([
            ...angles.map(a => radial(radius(a) + hi, a)),
            ...angles.reverse().map(a => radial(radius(a) + lo, a)),
        ]), bottom, top);
    }
    function box(material: Material, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
        add(material, new BoxGeometry(w, h, d).rotateY(yaw).translate(x, y, z));
    }
    function post(material: Material, r: number, a: number, bottom: number, top: number, w: number, d: number) {
        box(material, r * Math.sin(a), (bottom + top) / 2, r * Math.cos(a), w, top - bottom, d, a);
    }
    const outside: Radius = () => outer;
    const slab = new Shape(archiveOutline.map(planPoint));
    slab.holes.push(new Path(liftOpening.map(planPoint)));
    solid(paving, slab, -0.38, 0);
    solid(soffit, new Shape(archiveOutline.map(planPoint)), height, height + 0.26);

    // These continuous bands are the only surfaces at their respective radii.
    const clerestory = 3.03;
    band(limestone, outside, -0.2, 0, 0, sill);
    band(limestone, outside, -0.2, 0, head, height);
    band(limestone, outside, -0.04, 0, sill, head, galleryStart, galleryEnd);
    band(plaster, outside, -0.2, -0.04, sill, head, galleryStart, galleryEnd);
    band(limestone, inner, 0, 0.2, 0, clerestory);
    band(limestone, inner, 0, 0.2, head, height);
    band(bronze, outside, -0.23, -0.2, 0, 0.125);
    band(bronze, inner, 0.2, 0.24, 0, 0.125);
    band(brass, inner, 0.2, 0.232, 0.74, 0.765);
    band(brass, outside, -0.27, -0.2, sill - 0.045, sill);
    band(brass, outside, -0.88, -0.846, 0, 0.005);
    band(brass, inner, 0.65, 0.684, 0, 0.005);

    // Panes meet along shared chords. Uprights and transoms have different
    // reveal depths, so the bronze faces never occupy the same plane.
    function windows(radius: Radius, offset: number, bottom: number, from: number, to: number) {
        const angles = archiveAngles(from, to);
        const points = angles.map(a => radial(radius(a) + offset, a));
        for (let i = 1; i < points.length; i++) {
            const p = points[i - 1], q = points[i];
            add(glazing, new PlaneGeometry(p.distanceTo(q), head - bottom)
                .rotateY(Math.atan2(q.y - p.y, q.x - p.x))
                .translate((p.x + q.x) / 2, (head + bottom) / 2, -(p.y + q.y) / 2));
        }
        angles.forEach((a, i) => {
            if (i % 3 && i !== angles.length - 1) return;
            post(bronze, radius(a) + offset, a, bottom, head, 0.064, 0.145);
        });
        for (const y of [bottom, head - 0.07]) band(bronze, radius, offset - 0.055, offset + 0.055, y, y + 0.07, from, to);
        if (bottom === sill) band(brass, radius, offset - 0.044, offset + 0.044, head - 0.56, head - 0.517, from, to);
    }
    for (const [from, to] of wings) windows(outside, -0.1, sill, from, to);
    windows(inner, 0.1, clerestory, start, end);
    for (const side of [-1, 1]) {
        const near = inner(start) + 0.2, far = outer - 0.2;
        const x = side * (near + far) / 2, width = far - near;
        box(limestone, x, sill / 2, -0.1, width, sill, 0.2);
        box(limestone, x, (height + head) / 2, -0.1, width, height - head, 0.2);
        add(glazing, new PlaneGeometry(width, head - sill).translate(x, (head + sill) / 2, -0.1));
        for (const y of [sill + 0.035, head - 0.035]) box(bronze, x, y, -0.1, width, 0.07, 0.11);
        box(brass, x, head - 0.5385, -0.1, width, 0.043, 0.088);
        for (const t of [0, 1 / 3, 2 / 3, 1]) {
            box(bronze, side * (near + t * width), (head + sill) / 2, -0.1, 0.068, head - sill, 0.15);
        }
        // Stone returns close the corners below the high inner windows.
        box(limestone, side * (outer - 0.1), (sill + head) / 2, -0.011, 0.2, head - sill, 0.022);
        box(limestone, side * (near - 0.1), (clerestory + head) / 2, -0.011, 0.2, head - clerestory, 0.022);
    }

    // The ribs follow the side windows. Each oak pier turns into a narrow
    // ceiling beam, stopping at the perimeter cove.
    for (const a of archiveAngles(start, end).filter((_, i) => i % 3 === 0).slice(1, -1)) {
        const base = inner(a) + 0.2;
        for (const t of [-0.135, 0, 0.135]) {
            const angle = a + t / base;
            post(oak, inner(angle) + 0.265, angle, 0.125, clerestory, 0.085, 0.132);
        }
        if (a > galleryStart && a < galleryEnd) continue;
        const eave = outer - 0.56;
        post(oak, (base + eave) / 2, a, height - 0.097, height, 0.108, eave - base);
    }
    band(bronze, outside, 0, 0.22, height - 0.08, height + 0.19);
    band(brass, outside, 0, 0.25, height + 0.19, height + 0.233);
    band(bronze, inner, -0.16, 0, height - 0.08, height + 0.19);
    band(bronze, outside, -0.56, -0.38, height - 0.145, height);
    band(diffuser, outside, -0.515, -0.438, height - 0.165, height - 0.145);
    band(bronze, inner, 0.42, 0.59, height - 0.16, height);
    band(diffuser, inner, 0.46, 0.55, height - 0.18, height - 0.16);

    const rail = outer - archiveTrackInset;
    band(bronze, outside, -archiveTrackInset - 0.04, -archiveTrackInset + 0.04,
        height - 0.115, height, galleryStart, galleryEnd);
    for (const angle of archivePhotoAngles) {
        post(bronze, rail, angle, height - 0.35, height - 0.115, 0.06, 0.06);
        const tilt = -Math.atan2(archiveTrackInset - 0.42, height - 0.35 - 1.78);
        for (const [material, radius, length, y] of [[bronze, 0.117, 0.34, 0], [diffuser, 0.101, 0.014, -0.177]] as const) {
            add(material, new CylinderGeometry(radius, radius, length, 20)
                .translate(0, y, 0).rotateX(tilt).rotateY(angle)
                .translate(rail * Math.sin(angle), height - 0.35, rail * Math.cos(angle)));
        }
    }
    for (const [material, parts] of batches) {
        const mesh = new Mesh(mergeGeometries(parts), material);
        mesh.castShadow = !material.transparent && material !== diffuser;
        mesh.receiveShadow = !material.transparent;
        group.add(mesh);
        // Reject ground-floor sight lines against the bounds before testing
        // any of the curved surfaces for an obstructed photograph.
        if (material === limestone || material === plaster || material === paving || material === soffit) {
            mesh.geometry.computeBoundingBox();
            targets.push(mesh);
        }
        parts.forEach(part => part.dispose());
    }

    const title = canvasMap(1024, 220, ctx => {
        ctx.fillStyle = '#42342b';
        ctx.font = '107px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Archivo fotográfico', 512, 110, 990);
    });
    const lettering = new Mesh(new PlaneGeometry(2.63, 0.565),
        new MeshBasicMaterial({ map: title, transparent: true, depthWrite: false, toneMapped: false }));
    lettering.position.set(liftX * scale, 3.46, (liftFrontZ - courtZ) * scale - 0.055);
    lettering.rotation.y = Math.PI;
    group.add(lettering);
}
