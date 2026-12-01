import { useId } from 'react';
import type { PerspectiveCamera } from 'three';
import type { Place } from './navigation';

export function FloorPlan({ camera, onGo }: { camera?: PerspectiveCamera; onGo: (place: Place) => void }) {
    const id = useId();
    const grid = id + '-tiles',
        hatch = id + '-cut';
    const jump = (event: React.MouseEvent, place: Place) => {
        event.preventDefault();
        onGo(place);
    };
    return (
        <svg className="visit__plan" viewBox="-13 -21.5 26 32" aria-label="Plano de la planta baja">
            <defs>
                <pattern id={grid} width="1.2" height="1.2" patternUnits="userSpaceOnUse">
                    <path d="M0 1.2V0h1.2" fill="none" stroke="#ac9272" strokeWidth=".04" />
                </pattern>
                <pattern id={hatch} width=".3" height=".3" patternUnits="userSpaceOnUse">
                    <path d="M0 .3L.3 0" stroke="#ae9671" strokeWidth=".09" />
                </pattern>
            </defs>
            <a href="#sala" aria-label="Ir a La figura humana" onClick={(e) => jump(e, 'gallery')}>
                <path d="M-5.2 -19.55h10.4v12.3H-5.2z" fill={'url(#' + hatch + ')'} />
                <rect x="-4.75" y="-19" width="9.5" height="11.5" />
                <rect x="-4.75" y="-19" width="9.5" height="11.5" fill={'url(#' + grid + ')'} />
                <path className="works" d="M-1.32 -18.85H1.32 M-4.6 -15.5v2.5 M4.6 -15.4v2.6" />
                <rect className="bench" x="-.37" y="-15.7" width=".74" height="2.45" />
                <text x="0" y="-10.7">
                    Sala I
                </text>
            </a>
            <a href="#vestibulo" aria-label="Ir al vestíbulo" onClick={(e) => jump(e, 'entry')}>
                <circle cx="0" cy="0" r="8.45" fill={'url(#' + hatch + ')'} />
                <circle cx="0" cy="0" r="8" />
                <circle cx="0" cy="0" r="7.95" fill={'url(#' + grid + ')'} />
                <circle className="skylight" cx="0" cy="0" r="4.2" />
                <circle cx="-1.55" cy="-.25" r="1.6" className="tree" />
                <path className="works" d="M-7.5 -2.6l-.35 1.9 M7.45 -2.8l-.7 -1.75" />
                <text x="0" y="5.3">
                    Vestíbulo
                </text>
            </a>
            <path d="M-1.78 -8.6h3.56v1.52h-3.56z" className="door" />
            <g transform="translate(9,-17)" className="compass">
                <path d="M0 -1.2l-.36 1.1L0 -.32l.36.22z" />
                <text y="1.5">N</text>
            </g>
            <g pointerEvents="none">
                <circle cx={camera?.position.x} cy={camera?.position.z} r=".82" className="you-halo" />
                <circle cx={camera?.position.x} cy={camera?.position.z} className="you" r=".36" />
            </g>
        </svg>
    );
}
