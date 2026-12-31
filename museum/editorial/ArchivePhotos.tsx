import { useState, type ReactNode } from 'react';
import { archiveImage, archivePhotos } from './artistArchive';
import { ArtistPhoto } from './ArtistPhoto';

type Photo = { file: string; title: string; alt: string };

type ArchivePhotosProps = { initial?: number; photos?: readonly Photo[]; captionAction?: ReactNode; parallax?: boolean };

export function ArchivePhotos({ initial = 0, photos = archivePhotos, captionAction, parallax }: ArchivePhotosProps) {
    const [index, choose] = useState(initial);
    const photo = photos[index];
    return (
        <div className="artist-archive">
            <figure>
                <ArtistPhoto
                    key={photo.file}
                    parallax={parallax}
                    file={photo.file}
                    alt={photo.alt}
                    fetchPriority={photos.length === 1 ? 'high' : 'auto'}
                />
                <figcaption>{photo.title}{captionAction}</figcaption>
            </figure>
            {photos.length > 1 && <div role="group" aria-label="Fotografías del artista">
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
            </div>}
        </div>
    );
}
