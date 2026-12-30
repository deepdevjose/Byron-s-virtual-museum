import { metresPerPlanUnit } from '../world/scale';
import { useState } from 'react';
import type { PerspectiveCamera } from 'three';
import { artworkLabel } from '../editorial/collection';
import {
    rearWalkStart,
    backArcadeZ,
    arcadeColumns,
    sculptureX,
    mosaicDepth,
    mosaicNearZ,
    mosaicWidth,
    flightStand,
    poolDepth,
    poolWidth,
    poolZ,
    walkEndZ,
} from '../world/gardenPlan';
import {
    archiveBenches,
    archiveEastView,
    archiveGlazing,
    archiveLiftFaceZ,
    archiveLiftFootprint,
    archiveOutline,
    archivePhotoAngles,
    archivePhotoPoints,
    archivePhotoViews,
    archiveWindowView,
    sculptureStands,
    artistEasel,
    liftX,
    liftDoorWidth,
    liftFrontZ,
    liftHalfSpan,
    liftBackZ,
    arc,
    courtZ,
    screenArc,
    screenRadius,
    lanePoint,
    signatureHalfWidth,
    signatureZ,
    screenStart,
    screenEnd,
    entranceBays,
    entranceGlassZ,
    foyerBackZ,
    gardens,
    galleryBenchSize,
    polar,
    courtRadius,
    rooms,
    mounts,
    portraitMount,
    tree,
    portalWidth,
    type LiftFloor,
    type Place,
    type Point,
    type Pose,
} from '../world/groundPlan';
import { observationMounts } from '../world/observations';
import { stops } from './navigation';

const stopById = new Map(stops.map((stop) => [stop.id, stop]));
export function stopForRoom(room: Place) {
    return room === 'archive'
        ? { id: room, title: 'Archivo fotográfico', detail: 'Fotografías de Byron Gálvez' }
        : stopById.get(room)!;
}

type Props = {
    camera?: PerspectiveCamera;
    room: Place;
    onGo: (place: Place, view?: Pose) => void;
    onGardenView: (view: 'pisal' | 'fountain' | 'drone') => void;
    onLift: (floor: LiftFloor) => void;
    onEasel: () => void;
    onPortrait: () => void;
    onArtwork: (id: string) => void;
};
export function FloorPlan({ camera, room, onGo, onGardenView, onLift, onEasel, onPortrait, onArtwork }: Props) {
    const [view, setView] = useState(room === 'archive' ? 'archive' : room === 'outside' ? 'site' : 'ground');
    const floors = (
        <div className="visit__floors" role="group" aria-label="Plantas del museo">
            <button aria-pressed={view === 'site'} onClick={() => setView('site')}>
                Conjunto
            </button>
            <button aria-pressed={view === 'ground'} onClick={() => setView('ground')}>
                Planta baja
            </button>
            <button aria-pressed={view === 'archive'} onClick={() => setView('archive')}>
                Planta alta
            </button>
        </div>
    );
    if (view === 'archive') {
        const path = (points: Point[]) => 'M' + points.map(([x, , z]) => x + ' ' + z).join(' L');
        const lookouts = [
            { title: 'Mirador oriente', x: 13.2, pose: archiveEastView },
            { title: 'Mirador poniente', x: -13.2, pose: archiveWindowView },
        ];
        return (
            <>
                {floors}
                <h3>Archivo fotográfico</h3>
                <svg className="visit__plan visit__archive-plan" viewBox="-18 -29 36 19.5" aria-label="Plano de planta alta">
                    <path d={path(archiveOutline) + ' Z'} />
                    {archivePhotoPoints.map(([x, , z], i) => link('archive', 'la fotografía ' + (i + 1),
                        <g transform={`translate(${x} ${z}) rotate(${-archivePhotoAngles[i] * 180 / Math.PI})`}>
                            <rect x="-1" y="-.7" width="2" height="1.4" fill="transparent" stroke="none" />
                            <line className="works" x1={-1.33 / metresPerPlanUnit} x2={1.33 / metresPerPlanUnit} />
                        </g>,
                        () => onGo('archive', archivePhotoViews[i]),
                    ))}
                    {archiveBenches.map(({ center: [x, , z], yaw }) => (
                        <rect key={yaw} className="bench" transform={`rotate(${-yaw * 180 / Math.PI} ${x} ${z})`}
                            x={x - galleryBenchSize.width / (2 * metresPerPlanUnit)}
                            y={z - galleryBenchSize.depth / (2 * metresPerPlanUnit)}
                            width={galleryBenchSize.width / metresPerPlanUnit}
                            height={galleryBenchSize.depth / metresPerPlanUnit} rx=".08">
                            <title>Banca del archivo</title>
                        </rect>
                    ))}
                    {lookouts.map(({ title, x, pose }, i) => link('archive', title, <>
                        <path className="visit__glazing" d={path(archiveGlazing[i])} />
                        <path className="visit__glazing-line" d={path(archiveGlazing[i])} />
                        <text x={x} y={courtZ + 1.44}>{title}</text>
                    </>, () => onGo('archive', pose)))}
                    {liftMarker('archive')}
                    {room === 'archive' && camera && (
                        <circle
                            className="you"
                            r=".33"
                            cx={camera.position.x / metresPerPlanUnit}
                            cy={camera.position.z / metresPerPlanUnit}
                        />
                    )}
                </svg>
                <div className="visit__list">
                    <button onClick={() => onGo('archive')}>Ir al archivo fotográfico</button>
                    {lookouts.map(({ title, pose }) => (
                        <button key={title} onClick={() => onGo('archive', pose)}>{title}</button>
                    ))}
                    <button onClick={() => onLift('archive')}>Ir al ascensor</button>
                </div>
            </>
        );
    }
    const destinations = [
        ...rooms,
        { id: 'entry' as const, title: 'Vestíbulo' },
        { id: 'sculpture' as const, title: 'Esculturas del patio' },
    ];
    function pin(x: number, z: number, n: number, active: boolean) {
        return (
            <g transform={`translate(${x} ${z})`} className={'visit__room-pin' + (active ? ' active' : '')}>
                <circle r="1.22" />
                <text y=".46">{n}</text>
            </g>
        );
    }
    function link(id: Place, title: string, children: React.ReactNode, go = () => onGo(id)) {
        return (
            <a
                key={title}
                href={'#' + id}
                aria-label={'Ir a ' + title}
                onClick={(e) => {
                    e.preventDefault();
                    go();
                }}
            >
                {children}
            </a>
        );
    }
    function liftMarker(floor: LiftFloor) {
        return (
            <a
                href="#ascensor"
                aria-label={'Ir al ascensor de planta ' + (floor === 'archive' ? 'alta' : 'baja')}
                onClick={(event) => {
                    event.preventDefault();
                    onLift(floor);
                }}
            >
                {floor === 'archive' ? <>
                    <polygon className="visit__shaft"
                        points={archiveLiftFootprint.map(([x, , z]) => x + ',' + z).join(' ')} />
                    <line x1={liftX - liftDoorWidth / (2 * metresPerPlanUnit)}
                        x2={liftX + liftDoorWidth / (2 * metresPerPlanUnit)}
                        y1={archiveLiftFaceZ} y2={archiveLiftFaceZ} stroke="#ffe1aa" strokeWidth=".22" />
                </> : <rect
                    className="visit__shaft"
                    x={liftX - liftHalfSpan}
                    y={liftFrontZ}
                    width={2 * liftHalfSpan}
                    height={liftBackZ - liftFrontZ}
                />}
                <text x={liftX} y={floor === 'archive' ? liftBackZ + 2.1 : (liftFrontZ + liftBackZ) / 2 + 0.22}>
                    {floor === 'archive' ? 'Ascensor' : '↕'}
                </text>
            </a>
        );
    }
    return (
        <>
            {floors}
            <div className="visit__map-layout">
                <figure className="visit__map-figure">
                    <svg
                        className="visit__plan"
                        viewBox={view === 'site' ? `-21 -31 42 ${walkEndZ + 33}` : '-18 -29.5 36 39'}
                        aria-label="Plano de planta baja"
                    >
                        {link(
                            'outside',
                            'Plaza de acceso',
                            <g className="forecourt">
                                <rect x="-19.55" y={rearWalkStart} width="39.1" height={walkEndZ - rearWalkStart} />
                                {arcadeColumns.map((x) => (
                                    <rect
                                        key={x}
                                        x={x - 0.3}
                                        y={backArcadeZ - 0.34}
                                        width=".6"
                                        height=".68"
                                        className="bench"
                                    />
                                ))}
                                <rect x="-9" y="8" width="18" height={walkEndZ - 8 + 0.5} className="forecourt" />
                            </g>,
                        )}
                        {link(
                            'outside',
                            'la explanada de El Pisal',
                            <>
                                <rect
                                    x={-mosaicWidth / 2}
                                    y={mosaicNearZ}
                                    width={mosaicWidth}
                                    height={mosaicDepth}
                                    className="visit__mosaic"
                                />
                            </>,
                            () => onGardenView('pisal'),
                        )}
                        {link(
                            'outside',
                            'la fuente',
                            <>
                                <rect
                                    x={-poolWidth / 2}
                                    y={poolZ - poolDepth / 2}
                                    width={poolWidth}
                                    height={poolDepth}
                                    className="visit__pool"
                                />
                                <rect
                                    className="bench"
                                    x={sculptureX - 2.09}
                                    y={poolZ + 0.885}
                                    width="4.18"
                                    height="1.93"
                                />
                            </>,
                            () => onGardenView('fountain'),
                        )}
                        {view === 'site' && link('outside', 'la estación del dron', (
                            <g className="visit__room-pin" transform={`translate(${flightStand.x} ${flightStand.z})`}>
                                <circle r="1.6" />
                                <text y=".5">D</text>
                            </g>
                        ), () => onGardenView('drone'))}
                        {gardens.map((g, i) => (
                            <polygon key={i} className="tree" points={g.map((p) => p[0] + ',' + p[2]).join(' ')} />
                        ))}
                        {link(
                            'entry',
                            'Vestíbulo',
                            <>
                                <rect
                                    x={-portalWidth / 2}
                                    y={courtZ + 6}
                                    width={portalWidth}
                                    height={foyerBackZ - courtZ - 6}
                                />
                                <polygon
                                    points={[
                                        [entranceBays[0], foyerBackZ],
                                        ...entranceBays.map((x) => [x, entranceGlassZ(x)]),
                                        [entranceBays.at(-1), foyerBackZ],
                                    ]
                                        .map((p) => p.join(','))
                                        .join(' ')}
                                />
                                <polygon
                                    stroke="none"
                                    points={[
                                        ...screenArc(rooms[0].start, rooms.at(-1)!.end),
                                        ...arc(courtRadius, rooms.at(-1)!.end, Math.PI * 2 + rooms[0].start, 26),
                                    ]
                                        .map((p) => p[0] + ',' + p[2])
                                        .join(' ')}
                                />
                                <circle className="skylight" cx="0" cy={courtZ} r={courtRadius * 0.49} />
                                {Array.from({ length: 18 }, (_, i) => {
                                    const edge = polar(courtRadius * 0.49, (i * Math.PI) / 9);
                                    return (
                                        <line
                                            key={i}
                                            className="visit__plan-rib"
                                            x1={0}
                                            y1={courtZ}
                                            x2={edge[0]}
                                            y2={edge[2]}
                                        />
                                    );
                                })}
                                <circle className="tree" cx={tree.x} cy={tree.z} r={tree.radius} />
                            </>,
                        )}
                        {link(
                            'sculpture',
                            'Esculturas del patio',
                            <g className="visit__court-studies">
                                <polygon
                                    fill="transparent"
                                    stroke="none"
                                    points={sculptureStands.map((s) => s.position[0] + ',' + s.position[2]).join(' ')}
                                />
                                {sculptureStands.map((s, i) => (
                                    <g key={s.id} transform={`translate(${s.position[0]} ${s.position[2]})`}>
                                        <circle r=".91" />
                                        <text y=".29">S{i + 1}</text>
                                    </g>
                                ))}
                            </g>,
                        )}
                        {rooms.map((r) => {
                            const corners = [...r.bays, ...screenArc(r.start, r.end).reverse()];
                            const marker = lanePoint((r.start + r.end) / 2);
                            const bench = r.benchCenter;
                            return (
                                <g key={r.id} className="visit__map-chapter">
                                    <polygon
                                        onClick={() => onGo(r.id)}
                                        className={
                                            'visit__plan-room visit__plan-room--' +
                                            r.id +
                                            (room === r.id ? ' current' : '')
                                        }
                                        points={corners.map((p) => p[0] + ',' + p[2]).join(' ')}
                                    />
                                    <polyline
                                        pointerEvents="none"
                                        fill="none"
                                        points={r.bays.map((p) => p[0] + ',' + p[2]).join(' ')}
                                    />
                                    <g
                                        pointerEvents="none"
                                        transform={`translate(${bench[0]} ${bench[2]}) rotate(${(-r.benchYaw * 180) / Math.PI})`}
                                    >
                                        <rect
                                            className="bench"
                                            x={-1.16 / metresPerPlanUnit}
                                            y={-0.31 / metresPerPlanUnit}
                                            width={2.32 / metresPerPlanUnit}
                                            height={0.62 / metresPerPlanUnit}
                                            rx=".08"
                                        />
                                    </g>
                                    {link(r.id, r.title, pin(marker[0], marker[2], r.number, room === r.id))}
                                </g>
                            );
                        })}
                        <g pointerEvents="none" fill="none">
                            <polyline
                                className="visit__screen"
                                points={screenArc(screenStart, screenEnd)
                                    .map((p) => p[0] + ',' + p[2])
                                    .join(' ')}
                            />
                            <path
                                className="visit__screen"
                                d={`M${-signatureHalfWidth} ${liftFrontZ} V${signatureZ} H${signatureHalfWidth} V${liftFrontZ}`}
                            />
                            {rooms.map((r) => {
                                const angle = (r.start + r.end) / 2 + 0.17;
                                const [x, , z] = lanePoint(angle);
                                return (
                                    <path
                                        key={r.id}
                                        transform={`translate(${x} ${z}) rotate(${(-angle * 180) / Math.PI})`}
                                        d="M-.65 0 H.65 M.12 -.45 L.65 0 .12 .45"
                                        strokeWidth=".18"
                                    />
                                );
                            })}
                            {rooms.slice(1).map((r) => {
                                const start = polar(screenRadius(r.start), r.start);
                                return (
                                    <line
                                        key={r.id}
                                        strokeDasharray=".22 .35"
                                        x1={start[0]}
                                        y1={start[2]}
                                        x2={r.bays[0][0]}
                                        y2={r.bays[0][2]}
                                    />
                                );
                            })}
                            {[-1, 1].map((side) => {
                                const angle = side > 0 ? rooms[0].start : rooms.at(-1)!.end;
                                const p = polar(courtRadius, angle);
                                const end = side > 0 ? rooms[0].bays[0] : rooms.at(-1)!.bays.at(-1)!;
                                return <line key={side} x1={p[0]} y1={p[2]} x2={end[0]} y2={end[2]} />;
                            })}
                        </g>
                        <a
                            href="#caballete"
                            aria-label="Ir al caballete de Byron"
                            onClick={(event) => {
                                event.preventDefault();
                                onEasel();
                            }}
                        >
                            <circle className="visit__easel-pin" cx={artistEasel.x} cy={artistEasel.z} r=".66" />
                            <path
                                className="visit__easel-symbol"
                                transform={`translate(${artistEasel.x} ${artistEasel.z})`}
                                d="M-.33 .38 0 -.38 .33 .38 M-.38 .18 H.38"
                            />
                        </a>
                        {liftMarker('gallery')}
                        <a
                            href="#retrato"
                            aria-label="Ir al retrato de Byron Gálvez"
                            onClick={(event) => {
                                event.preventDefault();
                                onPortrait();
                            }}
                        >
                            <g transform={`translate(${portraitMount.position[0]} ${portraitMount.position[2]})`}>
                                <rect className="visit__easel-pin" x="-.72" width="1.44" height="1.78" rx=".13" />
                                <path
                                    className="visit__easel-symbol"
                                    d="M-.46 1.45 Q0 .52 .46 1.45 M0 .35 a.27 .27 0 1 0 .001 0"
                                />
                            </g>
                        </a>
                        {[...mounts, ...observationMounts].map((m) => (
                            <circle
                                key={m.id}
                                className={'image' in m ? 'visit__map-still' : 'visit__map-work'}
                                cx={m.position[0]}
                                cy={m.position[2]}
                                r=".18"
                                pointerEvents="none"
                            />
                        ))}
                        {camera && room !== 'archive' && (
                            <g pointerEvents="none">
                                <circle
                                    cx={camera.position.x / metresPerPlanUnit}
                                    cy={camera.position.z / metresPerPlanUnit}
                                    r=".73"
                                    className="you-halo"
                                />
                                <circle
                                    cx={camera.position.x / metresPerPlanUnit}
                                    cy={camera.position.z / metresPerPlanUnit}
                                    r=".36"
                                    className="you"
                                />
                            </g>
                        )}
                    </svg>
                    <figcaption>
                        <i className="visit__legend-dot" />
                        Tu ubicación · {stopForRoom(room).title}
                    </figcaption>
                </figure>
                <div className="visit__map-rooms" aria-label="Destinos de planta baja">
                    {destinations.map((s, i) => (
                        <button
                            key={s.id}
                            onClick={() => onGo(s.id)}
                            aria-current={s.id === room ? 'location' : undefined}
                            aria-label={s.title}
                        >
                            {i < rooms.length && <span aria-hidden="true">{i + 1}</span>}
                            {s.title}
                        </button>
                    ))}
                    <button onClick={() => onGo('outside')}>Plaza de acceso</button>
                    <button onClick={onEasel}>Caballete de Byron</button>
                    <button onClick={onPortrait}>Ir al retrato de Byron Gálvez</button>
                    <button onClick={() => onGardenView('pisal')}>Explanada de El Pisal</button>
                    <button onClick={() => onGardenView('fountain')}>Espejo de agua</button>
                    <button onClick={() => onGardenView('drone')}>Estación del dron · D</button>
                    <button onClick={() => onLift('gallery')}>Ir al ascensor</button>
                </div>
            </div>
            <section className="visit__map-artworks" aria-label="Obras en exposición">
                <h3>Obras en exposición</h3>
                {rooms.map((r) => (
                    <div key={r.id}>
                        <h4>{r.title}</h4>
                        <div className="visit__list">
                            {r.works.map((id) => (
                                <button key={id} onClick={() => onArtwork(id)}>
                                    {artworkLabel(id)}
                                </button>
                            ))}
                        </div>
                    </div>
                ))}
                <div>
                    <h4>Patio central</h4>
                    <div className="visit__list">
                        <button onClick={() => onArtwork(portraitMount.id)}>{artworkLabel(portraitMount.id)}</button>
                    </div>
                </div>
            </section>
        </>
    );
}
