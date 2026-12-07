import type { PerspectiveCamera } from 'three';
import { artworkById } from '../editorial/collection';
import { mosaicDepth, mosaicNearZ, mosaicWidth, poolDepth, poolWidth, poolZ, walkEndZ } from '../world/gardenPlan';
import {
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
    type Place,
} from '../world/groundPlan';
import { stops } from './navigation';

const stopById = new Map(stops.map((stop) => [stop.id, stop]));
export function stopForRoom(room: Place) {
    return stopById.get(room)!;
}

type Props = {
    camera?: PerspectiveCamera;
    room: Place;
    onGo: (place: Place) => void;
    onArtwork: (id: string) => void;
};
export function FloorPlan({ camera, room, onGo, onArtwork }: Props) {
    const destinations = [{ id: 'entry' as const, title: 'Vestíbulo' }, ...rooms];
    function pin(x: number, z: number, n: number, active: boolean) {
        return (
            <g transform={`translate(${x} ${z})`} className={'visit__room-pin' + (active ? ' active' : '')}>
                <circle r=".94" />
                <text y=".38">{n}</text>
            </g>
        );
    }
    function link(id: Place, title: string, children: React.ReactNode) {
        return (
            <a
                key={id}
                href={'#' + id}
                aria-label={'Ir a ' + title}
                onClick={(e) => {
                    e.preventDefault();
                    onGo(id);
                }}
            >
                {children}
            </a>
        );
    }
    return (
        <>
            <p className="visit__map-level">Planta baja</p>
            <div className="visit__map-layout">
                <figure className="visit__map-figure">
                    <svg
                        className="visit__plan"
                        viewBox={camera && room === 'outside' ? `-19 -35 38 ${walkEndZ + 37}` : '-19 -35 38 44'}
                        aria-label="Plano de planta baja"
                    >
                        {link(
                            'outside',
                            'Plaza de acceso',
                            <g className="forecourt">
                                <rect x="-9" y="8" width="18" height={walkEndZ - 8 + 0.5} className="forecourt" />
                                <rect
                                    x={-mosaicWidth / 2}
                                    y={mosaicNearZ}
                                    width={mosaicWidth}
                                    height={mosaicDepth}
                                    className="visit__mosaic"
                                />
                                <rect
                                    x={-poolWidth / 2}
                                    y={poolZ - poolDepth / 2}
                                    width={poolWidth}
                                    height={poolDepth}
                                    className="skylight"
                                />
                            </g>,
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
                                    <g
                                        transform={`translate(${polar(13.6, r.angle)[0]} ${polar(13.6, r.angle)[2]}) rotate(${(-r.angle * 180) / Math.PI})`}
                                    >
                                        <rect className="bench" x="-1.16" y="-.31" width="2.32" height=".62" rx=".08" />
                                    </g>
                                    {pin(
                                        radius * Math.sin(r.angle),
                                        courtZ + radius * Math.cos(r.angle),
                                        i + 2,
                                        room === r.id,
                                    )}
                                </>,
                            );
                        })}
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
                        {camera && (
                            <g pointerEvents="none">
                                <circle cx={camera.position.x} cy={camera.position.z} r=".73" className="you-halo" />
                                <circle cx={camera.position.x} cy={camera.position.z} r=".36" className="you" />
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
