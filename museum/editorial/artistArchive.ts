export const archivePhotos = [
    { file: 'retrato', title: 'Retrato de Byron Gálvez', alt: 'Byron Gálvez con suéter claro ante un fondo rojo.' },
    {
        file: 'mesa-de-trabajo',
        title: 'En la mesa de trabajo',
        alt: 'Byron Gálvez inclinado sobre su mesa, en una fotografía en blanco y negro.',
    },
    {
        file: 'en-el-taller',
        title: 'El trazo en el taller',
        alt: 'El artista trabaja de perfil sobre una composición de gran formato.',
    },
    {
        file: 'encuentro',
        title: 'Un encuentro al aire libre',
        alt: 'Byron Gálvez y una mujer comparten una mesa en un jardín.',
    },
] as const;
export const archiveImage = (file: string) => import.meta.env.BASE_URL + 'museum/archivo/' + file + '.webp';
export const artistBio =
    'Pintor, escultor y grabador de Mixquiahuala, Hidalgo. Estudió en la Academia de San Carlos y participó en la fundación del taller de escultura en metal de la Escuela Nacional de Artes Plásticas.';
