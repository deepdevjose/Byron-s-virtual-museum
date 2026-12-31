import catalogue from '../../src/data/artworks.json';
import { portraitMount, rooms } from '../world/groundPlan';

export interface Artwork {
  id: string;
  label: string;
  description: string;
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

// Identify the hanging, without presenting archive filenames or working titles
// as titles by the artist. Some records offer a second reading of the same image.
const sequence = [
  ...rooms.flatMap(room => room.works.map(id => ({ id, room: room.title }))),
  { id: portraitMount.id, room: 'Patio central' },
];
const byImage = new Map(sequence.map(({ id, room }, index) => {
  const image = catalogue.find(work => work.id === id)!.image;
  return [image, { id, room, number: index + 1 }];
}));
export const artworks: Artwork[] = catalogue.map(record => {
  const { id, room, number } = byImage.get(record.image)!;
  const label = id === portraitMount.id ? 'Retrato de Byron Gálvez' :
    'Obra ' + String(number).padStart(2, '0') + (record.id === id ? '' : ' · Otra lectura');
  return { ...record, room, label, number };
}).sort((a, b) => a.number - b.number);
export const artworkById = new Map(artworks.map((work) => [work.id, work]));
export function artworkLabel(id: string) {
  return artworkById.get(id)?.label ?? 'Obra';
}
// The cover has its own playback settings, independent of the gallery and the 3D visit.
export const highlights = [
  { id: 'amanecer', width: 1500, height: 1105, animated: false },
  { id: 'musicos', width: 1000, height: 895, animated: true },
  { id: 'vela', width: 1000, height: 871, animated: true },
].map(({ id, width, height, animated }) => {
  const work = artworkById.get(id)!;
  return { id, width, height, image: work.image, video: animated ? work.video : undefined };
});
export type CoverArtwork = typeof highlights[number];
export function assetUrl(path: string) {
  return path.startsWith('./') ? import.meta.env.BASE_URL + path.slice(2) : path;
}

export const biographySource = 'https://repospatrimonio.cultura.cdmx.gob.mx/autores-artistas/byron-galvez-avilez/';
