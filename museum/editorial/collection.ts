import catalogue from '../../src/data/artworks.json';

export interface Artwork {
  id: string;
  title: string;
  artist: string;
  technique: string;
  image: string;
  audio?: string;
  video?: string;
  room: string;
  curatorialText: string;
  formalReading: string;
  symbolicReading: string;
  visualKeywords: string[];
}

export const artworks: Artwork[] = catalogue;
export const artworkById = new Map(artworks.map((work) => [work.id, work]));
export const highlights = ['veladoras', 'luz', 'amanecer'].map((id) => artworkById.get(id)!);
export function assetUrl(path: string) {
  return path.startsWith('./') ? import.meta.env.BASE_URL + path.slice(2) : path;
}

export const biographySource = 'https://repospatrimonio.cultura.cdmx.gob.mx/autores-artistas/byron-galvez-avilez/';
