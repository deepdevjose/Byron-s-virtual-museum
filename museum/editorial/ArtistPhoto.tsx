import { useState, type ComponentPropsWithoutRef } from 'react';
import { archiveImage, archiveDepth } from './artistArchive';
import { useArtworkDepth } from './useArtworkDepth';

type PhotoProps = Omit<ComponentPropsWithoutRef<'img'>, 'src'> & {
  file: string;
  parallax?: boolean;
};

export function ArtistPhoto({ file, parallax, ...image }: PhotoProps) {
  const [poster, setPoster] = useState('');
  const depth = useArtworkDepth(poster, archiveDepth(file), Boolean(parallax),
    file === 'retrato' ? '.artist-profile' : '.artist-life');
  const src = archiveImage(file);

  // The 3D archive uses the plain photo. In Biography, keep the accessible
  // original in place even when the WebGL layer is paused or unavailable.
  if (parallax === undefined) return <img {...image} src={src} />;
  return <div className="artist-photo" data-loaded={poster ? 'true' : undefined}>
    <img {...image} src={src} onLoad={event => {
      setPoster(event.currentTarget.currentSrc);
      image.onLoad?.(event);
    }} />
    <div ref={depth} className="artist-photo__depth" aria-hidden="true" />
  </div>;
}
