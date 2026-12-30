import { archivePhotos } from '../editorial/artistArchive';

// The portrait opens the easel downstairs. The other prints also hang upstairs.
export const visitArchivePhotos = [
    archivePhotos[0],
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
