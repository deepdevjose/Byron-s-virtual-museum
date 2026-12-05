import { useId, useState } from 'react';
import type { PerspectiveCamera } from 'three';
import { artworkById } from '../editorial/collection';
import { artworkStops, roomAt } from '../world';
import { stops, type Place } from './navigation';

export const floorNames = ['Planta baja', 'Planta alta'] as const;
const stopById = new Map(stops.map((stop) => [stop.id, stop]));
export function stopForRoom(room: Place) {
    return stopById.get(room) ?? stops[0];
}

type Props = {
    camera?: PerspectiveCamera;
    room: Place;
    onGo: (place: Place) => void;
    onArtwork: (id: string) => void;
};

export function FloorPlan({ camera, room, onGo, onArtwork }: Props) {
    const id = useId();
    const visitor = stopForRoom(room);
    const [floor, setFloor] = useState<0 | 1>(visitor.floor);
    const rooms = stops.filter((stop) => stop.floor === floor);
    const stairs = stops.find((s) => s.id === 'stair');
    const secondaryStair = floor === 1 && stairs?.floor === 0 ? stairs : undefined;
    const shapes = secondaryStair ? [...rooms, secondaryStair] : rooms;
    const displayVisitor = camera && visitor.floor === floor;
    const artworks = Object.entries(artworkStops).map(([workId, pose]) => {
        const [x, eyeY, z] = pose.position;
        return {
            id: workId,
            name: artworkById.get(workId)?.title ?? workId,
            place: roomAt(x, z, eyeY),
            target: pose.target,
        };
    });
    const minX =
        Math.min(...shapes.map(({ plan }) => plan.x - plan.width / 2), displayVisitor ? camera.position.x : Infinity) -
        2;
    const maxX =
        Math.max(...shapes.map(({ plan }) => plan.x + plan.width / 2), displayVisitor ? camera.position.x : -Infinity) +
        2;
    const minZ =
        Math.min(...shapes.map(({ plan }) => plan.z - plan.depth / 2), displayVisitor ? camera.position.z : Infinity) -
        2;
    const maxZ =
        Math.max(...shapes.map(({ plan }) => plan.z + plan.depth / 2), displayVisitor ? camera.position.z : -Infinity) +
        2;

    return (
        <>
            <div className="visit__floor-switch" role="group" aria-label="Seleccionar planta">
                {floorNames.map((name, index) => (
                    <button
                        key={name}
                        type="button"
                        aria-pressed={floor === index}
                        onClick={() => setFloor(index as 0 | 1)}
                    >
                        {name}
                    </button>
                ))}
            </div>
            <div className="visit__map-layout">
                <figure className="visit__map-figure">
                    <svg
                        className="visit__plan"
                        viewBox={[minX, minZ, maxX - minX, maxZ - minZ].join(' ')}
                        aria-label={'Plano de ' + floorNames[floor].toLowerCase()}
                    >
                        <defs>
                            <pattern id={id} width="1.5" height="1.5" patternUnits="userSpaceOnUse">
                                <path d="M0 1.5V0h1.5" fill="none" stroke="#c4aa86" strokeWidth=".055" />
                            </pattern>
                        </defs>
                        {shapes.map(({ id: place, title, plan }, index) => {
                            const box = {
                                x: plan.x - plan.width / 2,
                                y: plan.z - plan.depth / 2,
                                width: plan.width,
                                height: plan.depth,
                            };
                            const isAtrium = place === 'entry';
                            const radius = Math.min(plan.width, plan.depth) / 2;
                            return (
                                <a
                                    key={place}
                                    href={'#' + place}
                                    aria-label={'Ir a ' + title}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        onGo(place);
                                    }}
                                >
                                    {isAtrium ? (
                                        <>
                                            <circle cx={plan.x} cy={plan.z} r={radius} />
                                            <circle className="skylight" cx={plan.x} cy={plan.z} r={radius / 2} />
                                            <circle className="tree" cx={-1.55} cy={-0.25} r={1.6} />
                                        </>
                                    ) : (
                                        <>
                                            <rect {...box} className={place === 'outside' ? 'forecourt' : undefined} />
                                            <rect {...box} fill={'url(#' + id + ')'} />
                                        </>
                                    )}
                                    {place === 'stair' &&
                                        Array.from({ length: 7 }, (_, i) => {
                                            const y = box.y + (box.height * (i + 1)) / 8;
                                            return (
                                                <line
                                                    key={i}
                                                    x1={box.x}
                                                    y1={y}
                                                    x2={box.x + box.width}
                                                    y2={y}
                                                    stroke="#d3bea1"
                                                    strokeWidth=".1"
                                                />
                                            );
                                        })}
                                    <g
                                        transform={'translate(' + plan.x + ' ' + plan.z + ')'}
                                        className={'visit__room-pin' + (visitor.id === place ? ' active' : '')}
                                    >
                                        <circle r=".94" />
                                        <text y=".38">{place === secondaryStair?.id ? '↕' : index + 1}</text>
                                    </g>
                                </a>
                            );
                        })}
                        {artworks
                            .filter(({ place }) => rooms.some((stop) => place === stop.id))
                            .map(({ id, target }) => (
                                <circle
                                    key={id}
                                    className="visit__map-work"
                                    cx={target[0]}
                                    cy={target[2]}
                                    r=".18"
                                    pointerEvents="none"
                                />
                            ))}
                        {displayVisitor && (
                            <g pointerEvents="none">
                                <circle cx={camera.position.x} cy={camera.position.z} r=".73" className="you-halo" />
                                <circle cx={camera.position.x} cy={camera.position.z} r=".36" className="you" />
                            </g>
                        )}
                    </svg>
                    <figcaption>
                        <i className="visit__legend-dot" /> Tu ubicación · {visitor.title}
                    </figcaption>
                </figure>
                <div className="visit__map-rooms" aria-label={'Destinos de ' + floorNames[floor].toLowerCase()}>
                    {rooms.map((stop, i) => (
                        <button
                            key={stop.id}
                            type="button"
                            onClick={() => onGo(stop.id)}
                            aria-current={stop.id === room ? 'location' : undefined}
                            aria-label={stop.title}
                        >
                            <span aria-hidden="true">{i + 1}</span>
                            {stop.title}
                        </button>
                    ))}
                </div>
            </div>
            <section className="visit__map-artworks" aria-label="Obras en exposición">
                <h3>Obras en exposición</h3>
                {rooms.map((stop) => {
                    const works = artworks.filter(({ place }) => place === stop.id);
                    if (!works.length) return null;
                    return (
                        <div key={stop.id}>
                            <h4>{stop.title}</h4>
                            <div className="visit__list">
                                {works.map(({ id, name }) => (
                                    <button key={id} type="button" onClick={() => onArtwork(id)}>
                                        {name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </section>
        </>
    );
}
