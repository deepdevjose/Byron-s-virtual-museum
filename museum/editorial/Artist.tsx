import { reducedMotion } from '../motion';
import { ArchivePhotos } from './ArchivePhotos';
import { ArtistPhoto } from './ArtistPhoto';
import { ArtistVoice } from './ArtistVoice';
import { useArtworkMotion } from './useArtworkDepth';
import { biographySource } from './collection';

const sources = [
  ['Secretaría de Cultura de la Ciudad de México', 'Ficha del artista', biographySource],
  ['Sistema de Información Cultural', 'Infancia y formación de Byron Gálvez', 'https://sic.cultura.gob.mx/ficha.php?table=artista&table_id=5370'],
  ['Archivo de Byron Gálvez', 'Vida y exposiciones', 'https://www.byrongalvez.com/es/life/'],
  ['La Jornada', 'Bellas Artes y el mural de Pachuca', 'https://www.jornada.com.mx/2009/10/28/opinion/a04n3cul'],
  ['Sistema de Información Cultural', 'Parque Cultural David Ben Gurión', 'https://sic.cultura.gob.mx/ficha.php?disciplina=&table=centro_cultural&table_id=3870'],
  ['Universidad Autónoma del Estado de Hidalgo', 'Exposición en el Museo Casa Grande', 'https://www.uaeh.edu.mx/noticias/267'],
  ['Gobierno de Hidalgo', 'Protección de El Pisal, artículos 73 y 74 (PDF)', 'https://cdn.hidalgo.gob.mx/gobierno/images/parque/reglamento_parque_cultural_hidalguense.pdf#page=21'],
];

function LifeAndWork({ parallax }: { parallax: boolean }) {
  return <section className="artist-life" aria-labelledby="artist-life-title">
    <div className="artist-life__intro">
      <h2 id="artist-life-title" tabIndex={-1}>Vida y trayectoria</h2>
      <figure>
        <ArtistPhoto parallax={parallax} file="en-el-taller" width="1254" height="1254" loading="lazy"
          alt="Byron Gálvez, de perfil, trabaja sobre una composición de gran formato." />
        <figcaption>El artista en su taller</figcaption>
      </figure>
    </div>
    <div className="artist-life__text">
      <ol>
        <li>
          <span>1941</span>
          <h3>Orígenes</h3>
          <p>Byron Gálvez nació en Mixquiahuala, Hidalgo. Su padre, comerciante y campesino, era aficionado a la literatura y tocaba el violín en una banda de jazz. En el río Tula, Byron aprendió a nadar y jugó durante años con sus amigos.</p>
        </li>
        <li>
          <span>1958 — 1964</span>
          <h3>Formación artística</h3>
          <p>A los dieciséis años dejó Mixquiahuala para estudiar en la Ciudad de México. En la Academia de San Carlos tuvo entre sus maestros a Luis Nishizawa y Antonio Rodríguez Luna. Durante el posgrado en pintura participó en la fundación del taller de escultura en metal de la Escuela Nacional de Artes Plásticas de la UNAM.</p>
        </li>
        <li>
          <span>1964 — 1996</span>
          <h3>Pintura y escultura</h3>
          <p>En 1964 presentó su primera exposición individual. La figura femenina, que exploró en la pintura y en el bronce, ocupó el centro de <cite>Aspectos de un tema: Mujer</cite>, en el Museo de Arte Moderno en 1982. En 1996, el Museo del Palacio de Bellas Artes reunió tres décadas de su obra en <cite>Semblanza de 30 años</cite>.</p>
        </li>
        <li>
          <span>2001 — 2005</span>
          <h3>El Pisal</h3>
          <p>En Pachuca, Gálvez diseñó el Parque Cultural David Ben Gurión y su mural peatonal, <cite>Homenaje a la Mujer del Mundo</cite>. Para recorrer El Pisal se camina sobre la obra. Cerca de siete millones de piezas de 45 colores forman un mosaico de 400 metros de largo por 80 de ancho.</p>
        </li>
        <li>
          <span>Desde 2009</span>
          <h3>Legado artístico</h3>
          <p>Tras la muerte de Gálvez en 2009, el Museo Casa Grande de la Universidad Autónoma del Estado de Hidalgo reunió pinturas y esculturas en <cite>De la Academia a la Eternidad</cite>, en 2013. En Pachuca, el reglamento del parque protege El Pisal como parte del patrimonio cultural de Hidalgo.</p>
        </li>
      </ol>
      <details className="artist-sources">
        <summary>Fuentes documentales</summary>
        <ul>{sources.map(([publisher, title, url]) => <li key={url}>
          <a href={url} target="_blank" rel="noreferrer">{title}</a>
          <span>{publisher}</span>
        </li>)}</ul>
      </details>
    </div>
  </section>;
}

export function Artist({ onCollection, paused }: { onCollection: () => void; paused: boolean }) {
  const motion = useArtworkMotion();
  const parallax = !paused && motion === 'auto';

  function showLife() {
    const heading = document.getElementById('artist-life-title');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth' });
  }

  return <main className="artist-bio">
    <section className="artist-profile" aria-labelledby="artist-name">
      <ArchivePhotos parallax={parallax} captionAction={
        <button type="button" className="artist-jump" onClick={showLife}>
          Vida y trayectoria <span className="ed-arrow" aria-hidden="true" />
        </button>
      } />
      <div className="artist-profile__copy">
        <div className="artist-profile__heading">
          <p className="ed-small">El artista</p>
          <h1 id="artist-name">Byron <span>Gálvez</span></h1>
        </div>
        <p className="artist-profile__dates">Mixquiahuala, Hidalgo<br />1941 — 2009</p>
        <div className="artist-profile__lead">
          <p>Pintor, escultor y grabador mexicano.</p>
          <p>De niño, Byron se sentaba entre las rocas del río Tula a contemplar la puesta del sol. En esta entrevista recuerda cómo soñaba con construir allí su casa.</p>
        </div>
        <ArtistVoice paused={paused} />
        <button type="button" className="ed-btn ed-btn--ivory" onClick={onCollection}>
          Descubrir su obra <span className="ed-arrow" aria-hidden="true" />
        </button>
      </div>
    </section>
    <LifeAndWork parallax={parallax} />
  </main>;
}
