import type { PointerEvent } from 'react';
import type { DroneFlight, FlightInfo } from './DroneFlight';
import './flight.css';

export function FlightPanel({ flight, info, muted, onSound }: {
    flight: DroneFlight; info: FlightInfo; muted: boolean; onSound: () => void;
}) {
    function move(e: PointerEvent<HTMLDivElement>) {
        const pad = e.currentTarget;
        if (!pad.hasPointerCapture(e.pointerId)) return;
        const r = pad.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) / (r.width * 0.33);
        const y = (e.clientY - r.top - r.height / 2) / (r.height * 0.33);
        const length = Math.max(1, Math.hypot(x, y));
        flight.joystick(x / length, -y / length);
        pad.style.setProperty('--slide', x / length * 30 + 'px');
        pad.style.setProperty('--push', y / length * 30 + 'px');
    }
    const auto = info.stage === 'return' || info.stage === 'landing';
    const arming = info.stage === 'arming';
    const status = arming ? `Despegue en ${info.countdown} s` :
        info.stage === 'launch' ? 'Despegando' : info.stage === 'return' ? 'Volviendo a la base'
        : info.stage === 'landing' ? 'Aterrizando' : info.limit ? 'Límite de vuelo' : 'En vuelo';
    return <section className="flight" data-visor={info.visor} aria-label="Pilotar el dron">
        <div className="flight__header">
            <div><small>EL PISAL &nbsp; / &nbsp; {info.visor ? 'VISOR' : 'SEGUIMIENTO'}</small>
                <strong role="status">{status}</strong></div>
            <nav aria-label="Controles de vuelo">
                <button onClick={onSound} aria-pressed={!muted}>{muted ? 'Activar sonido' : 'Silenciar'}</button>
                <button onClick={() => flight.switchCamera()}>{info.visor ? 'Ver dron' : 'Usar visor'}</button>
                {!auto && <button onClick={() => flight.switchSubject()}>{info.framingPilot ? 'Ver museo' : 'Verme'}</button>}
                {!auto && !arming && <button onClick={() => flight.returnHome()}>Aterrizar</button>}
                <button onClick={() => flight.leave()}>{arming ? 'Cancelar despegue' : 'Volver a pie'}</button>
            </nav>
        </div>
        <div className="flight__heading" aria-label="Rumbo">{String(info.heading).padStart(3, '0')}°</div>
        {info.visor && <span className="flight__reticle" aria-hidden="true" />}
        <div className="flight__base">
            <div className="flight__telemetry">
                <span>Altura<b>{info.height.toFixed(1)} m</b></span>
                <span>Velocidad<b>{info.speed.toFixed(1)} m/s</b></span>
                <span>Base<b>{Math.round(info.distance)} m</b></span>
            </div>
            <div className="flight__help">{arming ? 'Encendiendo motores · Esc para cancelar' :
                info.limit ? 'Sube para despejar obstáculos o cambia de dirección' :
                auto ? 'Regreso automático' : <>WASD · Volar &nbsp; Q / E · Altura &nbsp; Arrastra para mirar &nbsp; V · Cámara &nbsp; F · Encuadre &nbsp; R · Aterrizar &nbsp; Esc · Volver</>}</div>
        </div>
        {info.stage === 'fly' && <>
            <div className="flight__stick" aria-label="Desplazar dron" role="group"
                onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
                onPointerMove={move} onLostPointerCapture={e => {
                    flight.joystick(0, 0);
                    e.currentTarget.style.removeProperty('--slide');
                    e.currentTarget.style.removeProperty('--push');
                }}><i /></div>
            <div className="flight__altitude">
                {[true, false].map(up => <button key={String(up)} aria-label={up ? 'Subir' : 'Bajar'}
                    onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); flight.altitude(up, true); }}
                    onLostPointerCapture={() => flight.altitude(up, false)}>{up ? '↑' : '↓'}</button>)}
            </div>
        </>}
    </section>;
}
