import { useState } from 'react';
import { archiveImage, archivePhotos } from './artistArchive';

type Photo = { file: string; title: string; alt: string };

export function ArchivePhotos({ initial = 0, photos = archivePhotos }: { initial?: number; photos?: readonly Photo[] }) {
    const [index, choose] = useState(initial);
    const photo = photos[index];
    return (
        <div className="artist-archive">
            <figure>
                <img src={archiveImage(photo.file)} alt={photo.alt} />
                <figcaption>{photo.title}</figcaption>
            </figure>
            <div role="group" aria-label="Fotografías del artista">
                {photos.map((item, i) => (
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
