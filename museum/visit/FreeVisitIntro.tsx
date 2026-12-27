import { useEffect, useRef } from 'react';
import { VisitorPreview } from './VisitorPreview';
import { visitorModels, type VisitorAvatar } from '../world/characterAssets';

export type VisitorChoice = VisitorAvatar;
export const visitorChoices = Object.entries(visitorModels) as [VisitorChoice, { label: string }][];
export type TutorialStage = 'capture' | 'look' | 'move' | 'done';
export const movementKeys = ['KeyA', 'KeyD', 'KeyW', 'KeyS'] as const;
const visitorKey = 'byron.visit.visitor';
const tutorialKey = 'byron.visit.tutorial';

function preference(key: string, next?: string) {
    try {
        if (next) localStorage.setItem(key, next);
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

export function savedVisitor(): VisitorChoice | null {
    const choice = preference(visitorKey);
    return choice && Object.hasOwn(visitorModels, choice) ? choice as VisitorChoice : null;
}

export function rememberVisitor(choice: VisitorChoice) {
    preference(visitorKey, choice);
}

export function tutorialDone(markDone = false) {
    return preference(tutorialKey, markDone ? 'done' : undefined) === 'done';
}

type MediaPreference = 'sound' | 'video';

export function savedMedia(kind: MediaPreference) {
    const value = preference('byron.visit.' + kind);
    return value === 'on' || value === 'off' ? value : null;
}

export function rememberMedia(kind: MediaPreference, allowed: boolean) {
    preference('byron.visit.' + kind, allowed ? 'on' : 'off');
}

function IntroTitle({ children }: { children: string }) {
    const title = useRef<HTMLHeadingElement>(null);
    useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
    return <h2 ref={title} tabIndex={-1}>{children}</h2>;
}

export function MediaChoice({ onConfirm }: { onConfirm: (sound: boolean, video: boolean) => void }) {
    return <section className="visit__intro-panel" aria-label="Sonido y video de la visita">
        <IntroTitle>Sonido y video</IntroTitle>
        <form onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            onConfirm(data.has('sound'), data.has('video'));
        }}>
            <label className="visit__permission">
                <input name="sound" type="checkbox" defaultChecked={savedMedia('sound') !== 'off'} />
                <span><strong>Escuchar el museo</strong><small>Música de las salas, pasos y sonidos del jardín.</small></span>
            </label>
            <label className="visit__permission">
                <input name="video" type="checkbox" defaultChecked={savedMedia('video') !== 'off'} />
                <span><strong>Reproducir videos de las obras</strong><small>Mira un cuadro animado durante un segundo para verlo en movimiento.</small></span>
            </label>
            <button type="submit">Confirmar preferencias</button>
        </form>
    </section>;
}

export function VisitorPicker({ choice, onChoice, onConfirm }: {
    choice: VisitorChoice;
    onChoice: (id: VisitorChoice) => void;
    onConfirm: () => void;
}) {
    return <section className="visit__intro-panel visit__visitor-picker" aria-label="Personaje de la visita">
        <VisitorPreview choice={choice} />
        <div className="visit__visitor-options">
            <IntroTitle>Elige tu personaje</IntroTitle>
            <fieldset>
                <legend className="visit__sr">Personaje</legend>
                {visitorChoices.map(([id, { label }]) => <label key={id}>
                    <input type="radio" name="visitor" checked={choice === id} onChange={() => onChoice(id)} /> {label}
                </label>)}
            </fieldset>
            <button type="button" onClick={onConfirm}>Usar este personaje</button>
        </div>
    </section>;
}

export function VisitTutorial({ step, pressed, locked, touch }: {
    step: Exclude<TutorialStage, 'done'>;
    pressed: ReadonlySet<string>;
    locked: boolean;
    touch: boolean;
}) {
    return <section className="visit__tutorial" aria-label="Práctica de controles" aria-live="polite">
        {step === 'capture' ? <>
            <h2>Entra a la vista 3D</h2>
            <p>Haz clic dentro del museo para fijar el ratón. Pulsa Esc para soltarlo.</p>
        </> : step === 'look' ? <>
            <h2>Mira a tu alrededor</h2>
            <p>{touch ? 'Arrastra un dedo sobre la vista.' : locked ? 'Mueve el ratón para girar la vista.' : 'Arrastra sobre la vista para girar.'}</p>
        </> : <>
            <h2>Da unos pasos</h2>
            {touch ? <p>Desliza el control de la esquina inferior izquierda.</p> : <>
                <p>Prueba cada una de estas teclas.</p>
                <div className="visit__tutorial-keys">
                    {movementKeys.map((key) => <kbd key={key} data-pressed={pressed.has(key)}>{key.slice(-1)}{pressed.has(key) && <span className="visit__sr"> completada</span>}</kbd>)}
                </div>
            </>}
        </>}
    </section>;
}
