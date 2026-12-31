import {
    BufferGeometry, Color, Float32BufferAttribute, Group, MathUtils, Mesh, ShaderMaterial, Uint8BufferAttribute, Vector3,
} from 'three';
import type { createDaylight } from './daylight';
import { seeded } from './exteriorMaterials';
import { meadowShader, type createMeadow } from './meadow';
import { gardenExtension } from './gardenPlan';
import type { FloorQuality } from './polishedFloor';
import { metresPerPlanUnit as unit } from './scale';

type Atmosphere = ReturnType<typeof createDaylight>['atmosphere'];
const tau = 2 * Math.PI;
const segments = 448;
const smooth = MathUtils.smoothstep;

// Metres from the estate. Keep the first four rows for the existing groves.
// The sampling interval grows from 12 m on the floodplain to 85 m in the
// far range. The last row descends behind the skyline.
const radii = [
    98, 118, 148, 176, 194, 210, 225, 239, 252, 264, 276, 288, 300, 313, 327,
    343, 361, 382, 405, 432, 464, 501, 544, 591, 640, 692, 743, 795, 851, 910,
    970, 1030, 1095, 1160, 1225, 1290, 1360, 1430, 1500, 1570, 1640, 1710,
    1780, 1850, 1920, 1990, 2060, 2130, 2200, 2280, 2365, 2450, 2535,
];

function reliefNoise() {
    const random = seeded(35019);
    const grid = Float32Array.from({ length: 256 * 256 }, () => random() * 2 - 1);
    const read = (i: number, j: number) => grid[(i & 255) + ((j & 255) << 8)];
    return (x: number, z: number) => {
        const i = Math.floor(x), j = Math.floor(z);
        const u = smooth(x - i, 0, 1), v = smooth(z - j, 0, 1);
        return MathUtils.lerp(MathUtils.lerp(read(i, j), read(i + 1, j), u),
            MathUtils.lerp(read(i, j + 1), read(i + 1, j + 1), u), v);
    };
}

function riverBank(x: number, z: number) {
    return x + 277 + 37 * Math.sin(z * 0.012 - 0.9) + 13 * Math.sin(z * 0.029 + 0.7);
}

function terrainHeight() {
    const noise = reliefNoise();
    const ridge = (x: number, z: number) => 1 - Math.abs(noise(x, z));
    const peak = (distance: number) => Math.exp(-distance * distance);
    return (x: number, z: number, radius: number, a: number, row: number) => {
        if (row === 0) return -1.82;
        if (row < 4) {
            const rolling = 1.45 * Math.sin(a * 6 + 0.3) + 0.82 * Math.cos(a * 9 - row * 0.23)
                + .94 * noise(x / 39, z / 42) + .35 * noise(x / 12, z / 14);
            return Math.max(0.1, (1.4 + row * 1.28 + rolling + 0.85 * Math.cos(a * 4 + row * 1.7)) * 1.45);
        }

        // Offset watersheds and eroded spurs break up the circular sampling grid.
        const warp = noise(x / 340, z / 330) * 112 + noise(x / 109, z / 103) * 28;
        const spine = radius + warp;
        const rock = 0.46 * ridge((x + warp) / 260, z / 215) + 0.31 * ridge(x / 106, (z - warp) / 126)
            + 0.16 * ridge(x / 61, z / 48) + 0.07 * ridge(x / 28, z / 24);
        const cuts = 0.44 + 0.78 * rock;
        const pasture = 8 + 5.4 * noise(x / 84, z / 89) + 2.1 * noise(x / 34, z / 39);
        const bank = Math.abs(riverBank(x, z));
        const floodplain = 0.35 + smooth(bank, 13, 105) * pasture;
        const basin = MathUtils.lerp(floodplain, pasture, smooth(Math.abs(z), 470, 700));
        const hills = peak((spine - 555 - 120 * Math.cos(3 * a)) / 169)
            * (31 + 48 * smooth(Math.cos(5 * a + 0.4), -1, 1)) * smooth(x, -490, -155);
        const middle = peak((spine - 1020 + 157 * Math.sin(3 * a + 0.7)) / 235)
            * (86 + 87 * smooth(Math.sin(a * 4 - 0.9), -1, 1) + 28 * Math.sin(a * 7));
        const saddle = 0.76 + 0.18 * Math.sin(5 * a - 1) + 0.12 * Math.cos(9 * a + 2.5);
        const mountains = peak((spine - 1840 - 193 * Math.cos(2 * a - 0.2)) / 359)
            * (320 * saddle + 147 * peak((x - 490) / 405) + 90 * noise(x / 510, z / 480));
        const gullies = smooth(radius, 340, 1150) * (22 * noise(x / 80, z / 79) + 10 * noise(x / 39, z / 47));
        return Math.max(0.2, basin + cuts * (hills * smooth(radius, 310, 500) + middle + mountains) + gullies);
    };
}

// The sky and terrain share the same *linear* horizon and light directions.
// FogExp2 is tuned to the museum and would wash out all the distant peaks.
export const atmosphereShader = `
    uniform vec3 horizon, zenith, sunDirection, moonDirection;
    uniform float dusk, night;
    vec3 sunlight(vec3 albedo, vec3 n, float skyVisibility) {
        float cosSun = max(0., dot(n, sunDirection));
        vec3 fill = mix(vec3(.44,.50,.60), vec3(.053,.078,.14), night);
        vec3 sun = mix(vec3(1.04,.985,.86), vec3(1.14,.52,.22), dusk);
        return albedo * (fill * skyVisibility * (.55 + .45 * n.y) + sun * cosSun * smoothstep(-.045,.23,sunDirection.y)
             + vec3(.09,.12,.19) * night * max(0., dot(n,moonDirection)));
    }
    vec3 sunlight(vec3 albedo, vec3 n) { return sunlight(albedo, n, 1.); }
    vec3 aerial(vec3 rgb, vec3 p) {
        vec3 ray = p - cameraPosition;
        float distanceToEye = max(length(ray), 1.);
        float light = max(0., dot(ray / distanceToEye, sunDirection));
        float valley = exp(-max(p.y, 0.) * .016);
        float depth = max(0., distanceToEye - 55.) * (.00076 + .00052 * valley);
        vec3 air = mix(horizon, zenith, .16 + .17 * (1. - valley));
        air += vec3(1.,.46,.17) * dusk * (.045 + .42 * pow(light, 5.));
        air += vec3(.13,.11,.085) * (1.-night) * pow(light, 18.);
        return mix(rgb, air, 1. - exp(-depth));
    }
`;

const terrainVertex = `
    attribute float bank, openSky;
    varying vec3 point, slope;
    varying float river, visibility;
    void main() {
        point = position;
        slope = normal;
        river = bank;
        visibility = openSky;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }
`;

const terrainFragment = `
    varying vec3 point, slope;
    varying float river, visibility;
    uniform sampler2D landNormals;
    ${meadowShader}
    ${atmosphereShader}
    void main() {
        vec3 n = normalize(slope);
        vec2 p = point.xz;
        float scrub = texture2D(weather, p * .0043).r;
        float broad = texture2D(weather, p * .00046 + vec2(.3,.1)).r;
        float grain;
        vec2 gradient;
        vec3 land = meadow(p, scrub, broad, landNormals, grain, gradient);
        float exposed = smoothstep(.13,.64, 1. - n.y + .32 * scrub + point.y * .0009);
        land = mix(land, mix(vec3(.135,.113,.108), vec3(.37,.29,.20), broad), exposed);
        float flatland = smoothstep(171.,241.,length(p)) * (1. - smoothstep(435.,640.,length(p)));
        float edge = abs(river);
        // Warm and sage-coloured parcels on the lower slopes, seen from above.
        vec2 lots = mat2(.88,.475,-.475,.88) * p / vec2(53.,32.) + .27 * broad;
        vec2 cell = floor(lots);
        vec2 borders = abs(fract(lots) - .5);
        float crop = fract(sin(dot(cell, vec2(54.21,13.37))) * 3456.82);
        float field = flatland * smoothstep(.944,.996,n.y) * smoothstep(.32,.53,broad);
        vec3 earth = mix(vec3(.106,.154,.052),vec3(.36,.286,.124),crop);
        earth *= .73 + .43 * grain - .23 * smoothstep(.449,.495,max(borders.x,borders.y));
        land = mix(land,earth,field * .80);
        float channel = 1. - smoothstep(404.,504.,abs(p.y));
        float bankWidth = 8. + (scrub - .5) * 4.;
        float lane = abs(river - 39. - 4. * sin(p.y * .038));
        float pathWidth = max(.55, fwidth(lane));
        land = mix(land,vec3(.39,.312,.185),channel * .74 * (1. - smoothstep(1.,1. + pathWidth,lane)) / max(1.,pathWidth));
        land = mix(land,vec3(.045,.117,.063),channel * (1. - smoothstep(11.,30.,edge)) * .84);
        // Project the XZ detail onto the hill. Use the geometric slope for
        // land use and the unperturbed river plane for water reflections.
        vec3 delta = vec3(gradient.x, 0., gradient.y);
        vec3 groundNormal = normalize(n + (delta - n * dot(n,delta)) * (1. + .45 * exposed));
        vec3 rgb = sunlight(land, groundNormal, visibility);
        float water = channel * (1. - smoothstep(bankWidth - .7,bankWidth + .7,edge));
        vec3 viewRay = normalize(point - cameraPosition);
        float glint = pow(max(0.,dot(reflect(viewRay,vec3(0.,1.,0.)),sunDirection)),95.);
        vec3 reflected = mix(zenith, horizon, .57) * vec3(.39,.57,.59) * (.82 + .33 * grain);
        reflected += vec3(.84,.55,.27) * glint * (1. - night);
        rgb = mix(rgb, reflected, water);
        gl_FragColor = vec4(aerial(rgb, point), 1.);
        #include <colorspace_fragment>
    }
`;

// Integrate the raised horizon around each vertex on the full-resolution
// terrain. The squared sine of its elevation is the blocked diffuse fraction.
// Measuring above the tangent plane leaves an unobstructed slope bright.
function bakeSkyVisibility(geometry: BufferGeometry, positions: Float32Array) {
    const normals = geometry.getAttribute('normal');
    const visibility = new Uint8Array(normals.count);
    const directions = [[1,0], [1,1], [0,1], [-1,1], [-1,0], [-1,-1], [0,-1], [1,-1]];
    for (let k = 0; k < visibility.length; k++) {
        const row = Math.floor(k / segments), column = k % segments;
        const nx = normals.getX(k), ny = normals.getY(k), nz = normals.getZ(k);
        const x = positions[3*k], y = positions[3*k+1], z = positions[3*k+2];
        let blocked = 0;
        for (const [dr, dc] of directions) {
            let horizon = 0;
            for (let step = 1; step <= 4; step *= 2) {
                const r = row + step * dr;
                if (r < 0 || r >= radii.length) break;
                const index = 3 * (r * segments + (column + dc * step + segments) % segments);
                const dx = positions[index] - x, dy = positions[index + 1] - y, dz = positions[index + 2] - z;
                const raised = nx * dx + ny * dy + nz * dz;
                if (raised > 0) horizon = Math.max(horizon, raised * raised / (dx * dx + dy * dy + dz * dz));
            }
            blocked += horizon;
        }
        visibility[k] = Math.round(255 * (1 - Math.min(.44, blocked / directions.length)));
    }
    geometry.setAttribute('openSky', new Uint8BufferAttribute(visibility, 1, true));
}

// A shared inner row stitches adjacent resolutions without holes. All index
// ranges live in one buffer, so a quality change never regenerates the valley.
function terrainIndices(geometry: BufferGeometry) {
    const indices: number[] = [];
    const ranges = { high: [0, 0], balanced: [0, 0], light: [0, 0] };
    for (const quality of ['high', 'balanced', 'light'] as const) {
        const start = indices.length;
        let stride = 1;
        for (let j = 0; j < radii.length - 1; j++) {
            const step = radii[j] < 430 || quality === 'high' ? 1 : quality === 'light' ? 4 : 2;
            const row = j * segments;
            for (let i = 0; i < segments; i += step) {
                const far = row + segments + (i + step) % segments;
                indices.push(row + i, row + segments + i, far);
                for (let k = i; k < i + step; k += stride)
                    indices.push(row + k, far, row + (k + stride) % segments);
            }
            stride = step;
        }
        ranges[quality] = [start, indices.length - start];
        if (quality === 'high') {
            // Derive shading once from the full surface. Coarser triangles
            // must not bias the normals at the vertices shared by all LODs.
            geometry.setIndex(indices);
            geometry.computeVertexNormals();
        }
    }
    geometry.setIndex(indices);
    return (quality: FloorQuality) => geometry.setDrawRange(ranges[quality][0], ranges[quality][1]);
}

// The low roofs, bell towers and riverside trees give the eye familiar
// dimensions. Anchor them to the rows shared by every terrain resolution.
type ValleyTree = { position: Vector3; kind: 'cypress' | 'willow' };
function settlements(positions: Float32Array, banks: Float32Array, atmosphere: Atmosphere, trees: ValleyTree[]) {
    const random = seeded(10183);
    const points: number[] = [], tints: number[] = [], facade: number[] = [];
    const plaster = ['#e7d6b5', '#d3ae85', '#c69972', '#ded0b6', '#e6ddd0'].map(c => new Color(c));
    const tiles = ['#98563d', '#b57854', '#ad9980', '#775c50'].map(c => new Color(c));
    function vertex(p: Vector3, color: Color, u = 0, v = -1) {
        points.push(p.x, p.y, p.z);
        tints.push(color.r, color.g, color.b);
        facade.push(u, v);
    }
    function triangle(a: Vector3, b: Vector3, c: Vector3, color: Color) {
        vertex(a, color);
        vertex(b, color);
        vertex(c, color);
    }
    function house(p: Vector3, angle: number, tower: boolean) {
        const w = tower ? 1.55 : 2.2 + random() * 1.52;
        const d = tower ? 1.55 : 1.9 + random() * 1.22;
        const h = tower ? 11 : random() > 0.76 ? 5.6 : 3.05;
        const wall = plaster[Math.floor(random() * plaster.length)];
        const roof = tiles[Math.floor(random() * tiles.length)];
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const at = (x: number, y: number, z: number) =>
            new Vector3(p.x + dx * x + dz * z, p.y + y, p.z - dz * x + dx * z);
        const eaves = [at(-w,h,d), at(w,h,d), at(w,h,-d), at(-w,h,-d)];
        const ridge = at(0, h + (tower ? 3.5 : .6 + random() * .85), 0);
        for (let i = 0; i < 4; i++) {
            const a = eaves[i], b = eaves[(i + 1) % 4];
            const footA = a.clone().setY(p.y - 2.6), footB = b.clone().setY(p.y - 2.6);
            const bays = Math.round(a.distanceTo(b) / 2.6);
            vertex(footA,wall,0,-2.6); vertex(footB,wall,bays,-2.6); vertex(b,wall,bays,h);
            vertex(footA,wall,0,-2.6); vertex(b,wall,bays,h); vertex(a,wall,0,h);
            triangle(a, b, ridge, roof);
        }
    }
    for (const [bearing, row, spread] of [[28,15,6], [124,12,4], [202,14,5], [282,16,6]]) {
        const col = Math.round(bearing / 360 * segments);
        for (let j = -2; j <= 2; j++) {
            for (let i = -spread; i <= spread; i += 2) {
                const k = (row + j) * segments + col + i;
                const tower = i === 0 && j === 0 && (bearing === 28 || bearing === 282);
                if (Math.abs(banks[k]) < 24 || (!tower && random() < .22)) continue;
                const p = new Vector3().fromArray(positions, 3 * k);
                if (Math.abs(i) + Math.abs(j) > spread || (!tower && random() < .22)) trees.push({ position: p, kind: 'cypress' });
                else house(p, bearing * Math.PI / 180 + .27 * (random() - .5), tower);
            }
        }
    }
    for (let k = 4 * segments; k < 19 * segments; k++) {
        const edge = Math.abs(banks[k]);
        if (edge > 30 || edge < 12 || random() < .36) continue;
        trees.push({ position: new Vector3().fromArray(positions, k * 3), kind: 'willow' });
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    geometry.setAttribute('tint', new Float32BufferAttribute(tints, 3));
    geometry.setAttribute('facade', new Float32BufferAttribute(facade, 2));
    geometry.computeVertexNormals();
    const material = new ShaderMaterial({
        uniforms: { ...atmosphere }, toneMapped: false,
        vertexShader: `
            attribute vec3 tint;
            attribute vec2 facade;
            varying vec3 point, facing, albedo;
            varying vec2 bay;
            void main() {
                point = position;
                facing = normal;
                albedo = tint;
                bay = facade;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
            }
        `,
        fragmentShader: `
            varying vec3 point, facing, albedo;
            varying vec2 bay;
            ${atmosphereShader}
            void main() {
                vec3 rgb = sunlight(albedo, normalize(facing));
                vec2 pane = abs(fract(bay / vec2(1.,2.8)) - .5);
                vec2 blur = min(vec2(.22),fwidth(bay / vec2(1.,2.8)) * .48);
                vec2 glass = 1. - smoothstep(vec2(.17,.22) - blur, vec2(.19,.24) + blur, pane);
                float lit = glass.x * glass.y * step(.4,bay.y);
                rgb = mix(rgb, vec3(.031,.034,.036) + vec3(1.8,.89,.29) * smoothstep(.02,.74,night), lit);
                gl_FragColor = vec4(aerial(rgb,point),1.);
                #include <colorspace_fragment>
            }
        `,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'Caseríos y alamedas de la ribera';
    mesh.renderOrder = 991;
    return mesh;
}

export function buildHorizon(atmosphere: Atmosphere, meadow: ReturnType<typeof createMeadow>) {
    const group = new Group();
    group.name = 'Valle y sierras';
    // The scene root scales horizontal plan units. The relief is authored in metres.
    group.scale.set(1 / unit, 1, 1 / unit);
    const height = terrainHeight();
    const positions = new Float32Array(radii.length * segments * 3);
    const banks = new Float32Array(radii.length * segments);
    for (let j = 0; j < radii.length; j++) {
        for (let i = 0; i < segments; i++) {
            const a = (i / segments) * tau;
            // Uneven woodland fingers reach towards the garden, leaving
            // the rear colonnade and flight corridor on level ground.
            const fingers = Math.max(-13, 11 * Math.sin(5 * a + 1.2) + 7 * Math.cos(9 * a) + 3.4 * Math.sin(17 * a));
            const fringe = MathUtils.lerp(fingers, 9, smooth(Math.cos(a), .44, .84));
            const r = radii[j] + unit * 2.4 * Math.sin(3 * a + 0.61 * Math.min(j, 3))
                + fringe * (1 - smooth(radii[j], 118, 218));
            const x = r * Math.sin(a), z = r * Math.cos(a) + unit * (8 + gardenExtension * Math.max(0, Math.cos(a)) ** 2);
            const k = j * segments + i;
            positions[3 * k] = x;
            positions[3 * k + 1] = height(x, z, r, a, j);
            positions[3 * k + 2] = z;
            banks[k] = riverBank(x, z);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('bank', new Float32BufferAttribute(banks, 1));
    const setQuality = terrainIndices(geometry);
    bakeSkyVisibility(geometry, positions);
    setQuality('balanced');
    const land = new Mesh(geometry, new ShaderMaterial({
        uniforms: { ...atmosphere, growthMap: { value: meadow.map }, landNormals: { value: meadow.normalMap } },
        vertexShader: terrainVertex, fragmentShader: terrainFragment, toneMapped: false,
    }));
    land.name = 'Río, parcelas y cordilleras';
    // Opaque museum surfaces reject distant fragments before the sky pass.
    land.renderOrder = 990;
    const trees: ValleyTree[] = [];
    group.add(land, settlements(positions, banks, atmosphere, trees));
    return { group, positions, segments, trees, growthAt: meadow.growthAt, setQuality };
}
