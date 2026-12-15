import { signatureUrl } from '../branding';
import './editorial.css';

export function MuseumMark() {
  return <img className="bg-mark" src={signatureUrl} alt="" width="100" height="39" />;
}

export function VisitLoading({ stage, progress }: { stage: string; progress?: number }) {
  const fraction = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress!)) : undefined;
  return <section className="ed-loading" aria-label="Preparando la visita">
    <div className="ed-loading__shaft" aria-hidden="true" />
    <div className="ed-loading__inner">
      <MuseumMark />
      <h2>Preparando el museo</h2>
      <p role="status">{stage}</p>
      <div className="ed-meter">
        <progress aria-label="Progreso de la visita" max={1} value={fraction} />
        {fraction !== undefined && <span>{Math.round(fraction * 100)} %</span>}
      </div>
    </div>
  </section>;
}
