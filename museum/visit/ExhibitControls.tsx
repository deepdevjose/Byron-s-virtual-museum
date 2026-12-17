import { archivePhotos } from '../editorial/artistArchive';
import { artworkById } from '../editorial/collection';
import { rooms, type HallId } from '../world/groundPlan';

export function actionTitle(id: string) {
    if (id === 'easel') return 'Hojear las fotografías de Byron';
    if (id === 'court') return 'Descubrir el patio del olivo';
    if (id.startsWith('seat-')) return 'Sentarse en la banca';
    if (id.startsWith('archive-photo-')) return 'Ver fotografía de Byron Gálvez';
    if (id.startsWith('room-')) return 'Leer la cartela · ' + rooms.find(r => 'room-' + r.id === id)?.title;
    return 'Ver obra · ' + artworkById.get(id)?.title;
}

export function EaselControls({ index, busy, onTurn, onBio, onLeave }: {
    index: number; busy: boolean; onTurn: (step: -1 | 1) => void; onBio: () => void; onLeave: () => void;
}) {
    const photo = archivePhotos[index];
    return <section className="visit__easel" aria-label="Caballete fotográfico de Byron Gálvez">
        <div className="visit__easel-caption" aria-live="polite" aria-atomic="true">
            <small>Archivo de Byron Gálvez <span>{index + 1} / {archivePhotos.length}</span></small>
            <h2>{photo.title}</h2>
            <span className="visit__sr">{photo.alt}</span>
        </div>
        <div className="visit__easel-actions">
            <button aria-label="Fotografía anterior" aria-disabled={busy} onClick={() => onTurn(-1)}>←</button>
            <button aria-label="Fotografía siguiente" aria-disabled={busy} onClick={() => onTurn(1)}>→</button>
            <button onClick={onBio}>Sobre Byron</button>
            <button onClick={onLeave}>Dejar el caballete</button>
        </div>
    </section>;
}

const galleryTexts: Record<HallId, string> = {
    material: 'Sigue los contornos de las copas y las frutas. ¿En qué momento dejan de parecer objetos y empiezan a leerse como formas de color?',
    gallery: 'Compara los rostros y las manos de estas figuras. Fíjate en cuánto puede sugerir Byron Gálvez con un solo contorno.',
    light: 'Busca dónde aparece la luz en cada cuadro. En unos nace de una vela, en otros, del encuentro entre dos colores.',
    sculpture: 'Rodea cada estudio para ver cómo cambia la silueta. Puedes abrir la ficha de la obra para compararla con la fotografía de la escultura.',
    publicArt: 'La escala cambia cuando el suelo se vuelve soporte. Busca el mosaico en esta sala y vuelve a verlo desde la explanada.',
    legacy: 'Los instrumentos y las figuras reaparecen a lo largo de esta sala. Sigue las líneas que enlazan una figura con otra.',
};
export function RoomGuide({ id, onArtwork, onEnter }: { id: HallId; onArtwork: (id: string) => void; onEnter: () => void }) {
    const room = rooms.find(r => r.id === id)!;
    return <>
        <h2>{room.title}</h2><p>{galleryTexts[id]}</p>
        <h3>Obras de la sala</h3>
        <div className="visit__list">{room.works.map(work =>
            <button key={work} onClick={() => onArtwork(work)}>{artworkById.get(work)?.title}</button>
        )}</div>
        <button className="visit__enter-room" onClick={onEnter}>Entrar a la sala</button>
    </>;
}
