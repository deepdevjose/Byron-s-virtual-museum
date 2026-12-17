import { metresPerPlanUnit } from '../world/scale';
import { useState } from 'react';
import type { PerspectiveCamera } from 'three';
import { artworkById } from '../editorial/collection';
import {
    rearWalkStart,
    backArcadeZ,
    arcadeColumns,
    sculptureX,
    mosaicDepth,
    mosaicNearZ,
    mosaicWidth,
    poolDepth,
    poolWidth,
    poolZ,
    walkEndZ,
} from '../world/gardenPlan';
import {
    archiveRoom,
    sculptureStands,
    artistEasel,
    liftFrontX,
    liftHalfSpan,
    liftZ,
    arc,
    courtZ,
    doorAngle,
    entranceBays,
    entranceGlassZ,
    foyerBackZ,
    gardens,
    polar,
    innerRadius,
    outerBays,
    rooms,
    mounts,
    tree,
    portalWidth,
    type LiftFloor,
    type Place,
} from '../world/groundPlan';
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
    onGo: (place: Place) => void;
    onGardenView: (view: 'pisal' | 'fountain') => void;
    onLift: (floor: LiftFloor) => void;
    onEasel: () => void;
    onArtwork: (id: string) => void;
};
export function FloorPlan({ camera, room, onGo, onGardenView, onLift, onEasel, onArtwork }: Props) {
    const [upper, setUpper] = useState(room === 'archive');
    const floors = (
        <div className="visit__floors" role="group" aria-label="Plantas del museo">
            <button aria-pressed={!upper} onClick={() => setUpper(false)}>
                Planta baja
            </button>
            <button aria-pressed={upper} onClick={() => setUpper(true)}>
                Planta alta
            </button>
        </div>
    );
    if (upper) {
        const r = archiveRoom;
        return (
            <>
                {floors}
                <h3>Archivo fotográfico</h3>
                <svg className="visit__plan" viewBox="-12 -30 14 9" aria-label="Plano de planta alta">
                    <rect x={r.left} y={r.back} width={r.right - r.left} height={r.front - r.back} />
                    {[1, 2, 3].map((i) => (
                        <line
                            key={i}
                            className="works"
                            x1={r.left + 2.03 + (i - 1) * 3.35 - 1.33 / metresPerPlanUnit}
                            x2={r.left + 2.03 + (i - 1) * 3.35 + 1.33 / metresPerPlanUnit}
                            y1={r.back + 0.16}
                            y2={r.back + 0.16}
                        />
                    ))}
                    {liftMarker('archive')}
                    {room === 'archive' && camera && (
                        <circle
                            className="you"
                            r=".18"
                            cx={camera.position.x / metresPerPlanUnit}
                            cy={camera.position.z / metresPerPlanUnit}
                        />
                    )}
                </svg>
                <button onClick={() => onGo('archive')}>Ir al archivo fotográfico</button>
            </>
        );
    }
    const destinations = [{ id: 'entry' as const, title: 'Vestíbulo' }, ...rooms];
    function pin(x: number, z: number, n: number, active: boolean) {
        return (
            <g transform={`translate(${x} ${z})`} className={'visit__room-pin' + (active ? ' active' : '')}>
                <circle r=".94" />
                <text y=".38">{n}</text>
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
        return <a href="#ascensor" aria-label={'Ir al ascensor de planta ' + (floor === 'archive' ? 'alta' : 'baja')}
            onClick={(event) => { event.preventDefault(); onLift(floor); }}>
            <rect className="visit__shaft" x={liftFrontX} y={liftZ - liftHalfSpan}
                width={archiveRoom.right - liftFrontX} height={2 * liftHalfSpan} />
            <text x={floor === 'archive' ? -2.45 : liftFrontX / 2} y={liftZ + 0.22}>
                {floor === 'archive' ? 'Ascensor' : '↕'}
            </text>
        </a>;
    }
    return (
        <>
            {floors}
            <div className="visit__map-layout">
                <figure className="visit__map-figure">
                    <svg
                        className="visit__plan"
                        viewBox={camera && room === 'outside' ? `-21 -35 42 ${walkEndZ + 37}` : '-19 -35 38 44'}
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
                                <circle cx="0" cy={courtZ} r={innerRadius} />
                                <circle className="skylight" cx="0" cy={courtZ} r={innerRadius * 0.49} />
                                {Array.from({ length: 18 }, (_, i) => {
                                    const edge = polar(innerRadius * 0.49, (i * Math.PI) / 9);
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
                                {pin(0, courtZ + 4.8, 1, room === 'entry')}
                            </>,
                        )}
                        {rooms.map((r, i) => {
                            const corners = [...outerBays(r), ...arc(innerRadius, r.end, r.start, 16)];
                            const radius = 12.15;
                            return link(
                                r.id,
                                r.title,
                                <>
                                    <polygon
                                        className={'visit__plan-room' + (room === r.id ? ' current' : '')}
                                        points={corners.map((p) => p[0] + ',' + p[2]).join(' ')}
                                    />
                                    <polyline
                                        className="visit__plan-opening"
                                        points={arc(innerRadius, r.angle - doorAngle, r.angle + doorAngle, 8)
                                            .map((p) => p[0] + ',' + p[2])
                                            .join(' ')}
                                    />
                                    {r.id === 'sculpture' ? (
                                        sculptureStands.map((s) => (
                                            <circle
                                                key={s.id}
                                                className="bench"
                                                cx={s.position[0]}
                                                cy={s.position[2]}
                                                r={0.6 / metresPerPlanUnit}
                                            />
                                        ))
                                    ) : (
                                        <g
                                            transform={`translate(${polar(13.6, r.angle)[0]} ${polar(13.6, r.angle)[2]}) rotate(${(-r.angle * 180) / Math.PI})`}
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
                                    )}
                                    {pin(
                                        radius * Math.sin(r.angle),
                                        courtZ + radius * Math.cos(r.angle),
                                        i + 2,
                                        room === r.id,
                                    )}
                                </>,
                            );
                        })}
                        <a href="#caballete" aria-label="Ir al caballete de Byron" onClick={(event) => { event.preventDefault(); onEasel(); }}>
                            <circle className="visit__easel-pin" cx={artistEasel.x} cy={artistEasel.z} r=".66" />
                            <path className="visit__easel-symbol" transform={`translate(${artistEasel.x} ${artistEasel.z})`} d="M-.33 .38 0 -.38 .33 .38 M-.38 .18 H.38" />
                        </a>
                        {liftMarker('sculpture')}
                        {mounts.map((m) => (
                            <circle
                                key={m.id}
                                className="visit__map-work"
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
                            <span aria-hidden="true">{i + 1}</span>
                            {s.title}
                        </button>
                    ))}
                    <button onClick={() => onGo('outside')}>Plaza de acceso</button>
                    <button onClick={onEasel}>Caballete de Byron</button>
                    <button onClick={() => onGardenView('pisal')}>Explanada de El Pisal</button>
                    <button onClick={() => onGardenView('fountain')}>Espejo de agua</button>
                    <button onClick={() => onLift('sculpture')}>Ir al ascensor</button>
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
                                    {artworkById.get(id)?.title}
                                </button>
                            ))}
                        </div>
                    </div>
                ))}
            </section>
        </>
    );
}
