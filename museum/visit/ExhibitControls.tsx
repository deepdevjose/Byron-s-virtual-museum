import { visitArchivePhotos } from '../world/visitArchivePhotos';
import { artworkLabel } from '../editorial/collection';
import { portraitMount, rooms, type HallId } from '../world/groundPlan';
import { galleryTexts } from '../world/galleryFinishes';

export function actionTitle(id: string) {
    if (id === 'drone-visor') return 'Ponerse el visor y volar';
    if (id === 'drone-remote') return 'Tomar el control del dron';
    if (id === 'easel') return 'Hojear las fotografías de Byron';
    if (id === 'court') return 'Descubrir el patio del olivo';
    if (id === portraitMount.id) return 'Ver retrato de Byron Gálvez';
    if (id.startsWith('seat-')) return 'Sentarse en la banca';
    if (id.startsWith('archive-photo-')) return 'Ver fotografía de Byron Gálvez';
    if (id.startsWith('room-')) return 'Leer la cartela · ' + rooms.find(r => 'room-' + r.id === id)?.title;
    return 'Ver ' + artworkLabel(id).toLowerCase();
}

export function EaselControls({ index, busy, worldControls, onTurn, onBio, onLeave }: {
    index: number; busy: boolean; worldControls?: boolean; onTurn: (step: -1 | 1) => void; onBio: () => void; onLeave: () => void;
}) {
    const photo = visitArchivePhotos[index];
    return <section className="visit__easel" aria-label="Caballete fotográfico de Byron Gálvez">
        <div className="visit__easel-caption" aria-live="polite" aria-atomic="true">
            <small>Archivo de Byron Gálvez <span>{index + 1} / {visitArchivePhotos.length}</span></small>
            <h2>{photo.title}</h2>
            <span className="visit__sr">{photo.alt}</span>
        </div>
        {!worldControls && <div className="visit__easel-actions">
            <button aria-label="Fotografía anterior" aria-disabled={busy} onClick={() => onTurn(-1)}>←</button>
            <button aria-label="Fotografía siguiente" aria-disabled={busy} onClick={() => onTurn(1)}>→</button>
            <button disabled={busy} onClick={onBio}>Sobre Byron</button>
            <button disabled={busy} onClick={onLeave}>Dejar el caballete</button>
        </div>}
    </section>;
}

export function RoomGuide({ id, onArtwork, onEnter }: { id: HallId; onArtwork: (id: string) => void; onEnter: () => void }) {
    const room = rooms.find(r => r.id === id)!;
    return <>
        <h2>{room.title}</h2><p>{galleryTexts[id]}</p>
        <h3>Obras del capítulo</h3>
        <div className="visit__list">{room.works.map(work =>
            <button key={work} onClick={() => onArtwork(work)}>{artworkLabel(work)}</button>
        )}</div>
        <button className="visit__enter-room" onClick={onEnter}>Ir a este capítulo</button>
    </>;
}
