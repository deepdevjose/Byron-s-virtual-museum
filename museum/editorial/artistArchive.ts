export const archivePhotos = [
    { file: 'retrato', title: 'Retrato de Byron Gálvez', alt: 'Byron Gálvez con suéter claro ante un fondo rojo.' },
] as const;
const archiveDirectory = import.meta.env.BASE_URL + 'museum/archivo/';
export const archiveImage = (file: string) => archiveDirectory + file + '.webp';
export const archiveDepth = (file: string) => file === 'retrato' || file === 'en-el-taller'
    ? archiveDirectory + file + '.depth.png' : '';
export const artistBio =
    'Pintor, escultor y grabador de Mixquiahuala, Hidalgo. Estudió en la Academia de San Carlos y participó en la fundación del taller de escultura en metal de la Escuela Nacional de Artes Plásticas.';
