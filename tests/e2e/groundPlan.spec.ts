import { test, expect } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { placeCamera, sampleRoute, stops, walk } from '../../museum/visit/navigation';
import { LiftRide } from '../../museum/visit/LiftRide';
import {
    archiveBenchCenter,
    archiveRoom,
    archiveWindowView,
    floorAt,
    courtRadius,
    courtZ,
    facadeRadius,
    screenRadius,
    screenHeight,
    screenHalfDepth,
    screenArc,
    lanePoint,
    liftAt,
    liftLobbyPose,
    mounts,
    portraitMount,
    portraitPose,
    pictureSize,
    signatureZ,
    polar,
    roomAt,
    rooms,
    screenEnd,
    screenStart,
    sculptureStands,
    tree,
    type Point,
} from '../../museum/world/groundPlan';
import { seatWithinReach } from '../../museum/world/seats';
import { observationMounts } from '../../museum/world/observations';
import { worldPoint } from '../../museum/world/scale';
import catalogue from '../../src/data/artworks.json' with { type: 'json' };

function floor(point: Point) {
    const [x, y, z] = worldPoint(point);
    return floorAt(x, z, y);
}

test('la pared sigue la fachada a media anchura sin cambiar el patio original', () => {
    expect(courtRadius).toBe(10.4);
    expect(screenHeight).toBeCloseTo(5.025, 6);
    for (const [x, , z] of screenArc(screenStart, screenEnd, screenHalfDepth)) {
        const distance = Math.hypot(x, z - courtZ);
        const angle = Math.atan2(x, z - courtZ);
        const facade = facadeRadius(angle);
        expect(facade - distance).toBeCloseTo((facade - courtRadius - screenHalfDepth) / 2, 5);
        expect(floor(polar(screenRadius(angle), angle))).toBeNull();
    }
});

test('cada imagen se cuelga una vez y se conserva el orden de los capítulos', () => {
    expect(rooms.map((room) => room.title)).toEqual(['Música', 'Abstracción', 'Mujeres', 'Luces']);
    const images = [...mounts, portraitMount].map((m) => catalogue.find((w) => w.id === m.id)!.image);
    expect(images).toHaveLength(24);
    expect(new Set(images)).toEqual(new Set(catalogue.map((w) => w.image)));
    for (const room of rooms) {
        const positions = mounts.filter((m) => m.room === room.id);
        expect(positions.map((m) => m.id)).toEqual(room.works);
        const stills = observationMounts.filter((m) => m.room === room.id);
        expect(stills).toHaveLength(room.bays.length - 2);
        for (const work of positions) {
            expect(catalogue.find((entry) => entry.id === work.id)?.video).toBeTruthy();
            expect(work.angle).toBeGreaterThan(Math.max(room.start, screenStart));
            expect(work.angle).toBeLessThan(Math.min(room.end, screenEnd));
            const [x, , z] = work.position;
            expect(Math.hypot(x, z - courtZ) - screenRadius(work.angle)).toBeCloseTo(screenHalfDepth + 0.019, 2);
            expect(Math.cos(work.yaw - work.angle)).toBeGreaterThan(0.9);
        }
        for (const work of stills) {
            expect(work.angle).toBeGreaterThan(room.angles[work.bay]);
            expect(work.angle).toBeLessThan(room.angles[work.bay + 1]);
            expect(Math.cos(work.yaw - work.angle)).toBeLessThan(-0.89);
            expect(catalogue.find((entry) => entry.id === work.id)).toBeUndefined();
        }
        for (const work of [...positions, ...stills]) expect(floor(lanePoint(work.angle))).toBe(0);
    }
    expect(new Set(observationMounts.map((m) => m.image)).size).toBe(25);
    expect(portraitMount.position[0]).toBe(0);
    expect(portraitMount.position[2]).toBeGreaterThan(signatureZ);
    expect(portraitMount.position[1] + portraitMount.maxHeight / 2).toBeLessThan(3);
    expect(floor(portraitPose.position)).toBe(0);
});

test('los formatos conservan la imagen íntegra y dejan margen sobre el zócalo', () => {
    for (const work of [...mounts, ...observationMounts]) {
        for (const ratio of [0.58, 1, 1.75, 2.39]) {
            const { width, height } = pictureSize(work, ratio * 1000, 1000);
            expect(width / height).toBeCloseTo(ratio, 7);
            expect(work.position[1] - height / 2 - 0.046).toBeGreaterThan(0.79);
            expect(work.position[1] + height / 2 + 0.046).toBeLessThan(screenHeight);
            expect(width).toBeLessThanOrEqual(work.maxWidth + 1e-6);
        }
    }
});

test('el retrato y la firma caben al finalizar el recorrido y al llegar desde el plano', () => {
    for (const aspect of [412 / 915, 16 / 9]) {
        const camera = new PerspectiveCamera(56, aspect, 0.15, 300);
        placeCamera(camera, portraitPose);
        const fromMap = camera.position.clone();
        sampleRoute(camera, 1);
        expect(camera.position.distanceTo(fromMap)).toBeLessThan(0.001);
        camera.updateMatrixWorld();
        for (const x of [-2.45, 2.45]) {
            for (const y of [0.55, 5.7]) {
                const point = new Vector3(x, y, worldPoint(portraitMount.position)[2]).project(camera);
                expect(Math.max(Math.abs(point.x), Math.abs(point.y))).toBeLessThan(1);
            }
        }
    }
});

test('el pasillo se recorre en ambos sentidos y el muro bajo solo se cruza por los extremos', () => {
    const entry = (rooms[0].start + screenStart) / 2;
    const exit = (rooms.at(-1)!.end + screenEnd) / 2;
    for (const angle of [entry, exit]) {
        for (let r = courtRadius - 1; r < facadeRadius(angle) - 0.5; r += 0.04) expect(floor(polar(r, angle))).toBe(0);
    }
    for (const room of rooms) expect(floor(polar(screenRadius(room.panelAngle), room.panelAngle))).toBeNull();
    for (const stand of sculptureStands) expect(floor(stand.position)).toBeNull();
    expect(floor([tree.x, 0, tree.z])).toBeNull();
    for (const level of ['archive', 'gallery'] as const) {
        const lobby = liftLobbyPose(level).position;
        expect(floor(lobby)).not.toBeNull();
        expect(liftAt(...worldPoint(lobby))).toBe(level);
    }

    const path = Array.from({ length: 1601 }, (_, i) => lanePoint(entry + ((exit - entry) * i) / 1600, 1.65));
    const titles = rooms.map((r) => r.id);
    for (const direction of [path, [...path].reverse()]) {
        expect(direction.filter((p) => floor(p) === null)).toEqual([]);
        const chapters = direction.map((p) => {
            const [x, y, z] = worldPoint(p);
            return roomAt(x, z, y);
        });
        expect(chapters.filter((id, i) => id !== chapters[i - 1])).toEqual(
            direction === path ? titles : [...titles].reverse(),
        );
    }
});

test('la cámara sigue el pasillo sin regresar al patio entre capítulos', () => {
    const camera = new PerspectiveCamera();
    const places: string[] = [];
    const blocked: number[] = [];
    for (let i = 0; i <= 10000; i++) {
        sampleRoute(camera, i / 10000);
        const { x, y, z } = camera.position;
        const level = floorAt(x, z, y);
        if (level === null || Math.abs(y - level - 1.65) > 0.08) blocked.push(i);
        const place = roomAt(x, z, y);
        if (places.at(-1) !== place) places.push(place);
    }
    expect(blocked).toEqual([]);
    expect(places.slice(places.indexOf('music'))).toEqual(['music', 'material', 'gallery', 'light', 'entry']);
    for (const stop of stops) {
        sampleRoute(camera, stop.t);
        const { x, y, z } = camera.position;
        expect(roomAt(x, z, y)).toBe(stop.id);
    }
});

test('al desembarcar se puede avanzar hacia cada sala mientras se cierran las puertas', () => {
    for (const reducedMotion of [false, true]) {
        const camera = new PerspectiveCamera();
        const lift = new LiftRide({ set() {} }, camera, () => {});
        for (const [from, to] of [['gallery', 'archive'], ['archive', 'gallery']] as const) {
            placeCamera(camera, liftLobbyPose(from));
            lift.call(from, reducedMotion);
            for (let i = 0; i < 200 && lift.controlsPassenger; i++) lift.update(0.1);
            expect(lift.controlsPassenger).toBe(false);
            expect(lift.active).toBe(true);
            const landing = camera.position.clone();
            expect(liftAt(landing.x, landing.y, landing.z)).toBe(to);

            const forward = camera.getWorldDirection(new Vector3());
            for (let i = 0; i < 40; i++) {
                walk(camera, 0, 1, 0.1, floorAt);
                lift.update(1 / 24);
            }
            expect(lift.active).toBe(false);
            const { x, y, z } = camera.position;
            expect(roomAt(x, z, y)).toBe(to);
            expect(y).toBeCloseTo(landing.y);
            expect(camera.position.clone().sub(landing).dot(forward)).toBeCloseTo(4);
        }
    }
});

test('la banca del archivo mira a las fotografías y deja paso entre el ascensor y el ventanal', () => {
    const [x, base, z] = archiveBenchCenter;
    const approach: Point = [x, base + 1.65, z - 0.65];
    expect(floor([x, base + 1.65, z])).toBeNull();
    expect(floor(approach)).toBe(base);
    const seat = seatWithinReach(...worldPoint(approach));
    expect(seat?.id).toBe('seat-archive');
    const camera = new PerspectiveCamera();
    placeCamera(camera, seat!.pose);
    const photo = new Vector3(...worldPoint([archiveRoom.left + 5.38, base + 1.78, archiveRoom.back + 0.176]));
    expect(camera.position.distanceTo(photo)).toBeLessThan(8);
    expect(camera.getWorldDirection(new Vector3()).dot(photo.sub(camera.position).normalize())).toBeGreaterThan(0.99);

    const landing = liftLobbyPose('archive').position;
    const window = archiveWindowView.position;
    for (let i = 0; i <= 80; i++) {
        const t = i / 80;
        expect(floor([landing[0] + t * (window[0] - landing[0]), base + 1.65, landing[2] + t * (window[2] - landing[2])])).toBe(base);
    }
    expect(floor([x, base + 1.65, archiveRoom.front - 0.5])).toBe(base);
});
