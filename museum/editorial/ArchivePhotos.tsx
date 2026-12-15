import { useState } from 'react';
import { archiveImage, archivePhotos } from './artistArchive';

export function ArchivePhotos({ initial = 0 }: { initial?: number }) {
    const [index, choose] = useState(initial);
    const photo = archivePhotos[index];
    return (
        <div className="artist-archive">
            <figure>
                <img src={archiveImage(photo.file)} alt={photo.alt} />
                <figcaption>{photo.title}</figcaption>
            </figure>
            <div role="group" aria-label="Fotografías del artista">
                {archivePhotos.map((item, i) => (
                    <button
                        key={item.file}
                        type="button"
                        aria-label={item.title}
                        aria-pressed={index === i}
                        onClick={() => choose(i)}
                    >
                        <img src={archiveImage(item.file)} alt="" loading="lazy" />
                    </button>
                ))}
            </div>
        </div>
    );
}
