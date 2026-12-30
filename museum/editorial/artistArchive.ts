export const archivePhotos = [
    { file: 'retrato', title: 'Retrato de Byron Gálvez', alt: 'Byron Gálvez con suéter claro ante un fondo rojo.' },
] as const;
export const archiveImage = (file: string) => import.meta.env.BASE_URL + 'museum/archivo/' + file + '.webp';
export const artistBio =
    'Pintor, escultor y grabador de Mixquiahuala, Hidalgo. Estudió en la Academia de San Carlos y participó en la fundación del taller de escultura en metal de la Escuela Nacional de Artes Plásticas.';
