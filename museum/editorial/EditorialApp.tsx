import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { artworks, artworkById, assetUrl, highlights } from './collection';
import { Artist } from './Artist';
import { AmbientArtwork } from './AmbientArtwork';
import type { Artwork } from './collection';
import { MuseumMark, VisitLoading } from './VisitLoading';
import { dismissDialog, motion, reducedMotion } from '../motion';
import './editorial.css';
import './artist.css';

const loadVisit = () => import('../visit/Visit');
const Visit = lazy(loadVisit);
type Page = 'home' | 'artist' | 'collection' | 'tour';
type Mode = 'free' | 'guided';
const pages: { id: Page; title: string }[] = [
  { id: 'home', title: 'Inicio' }, { id: 'artist', title: 'Biografía' },
  { id: 'collection', title: 'Obras' }, { id: 'tour', title: 'Recorrido guiado' },
];
const pageHashes: Record<Page, string> = { home: '', artist: 'artista', collection: 'obras', tour: 'recorrido' };
function pageFromHash(): Page {
  return pages.find(({ id }) => pageHashes[id] === window.location.hash.slice(1))?.id ?? 'home';
}
function Arrow() {
  return <span className="ed-arrow" aria-hidden="true" />;
}
function PlayIcon() { return <span className="ed-play" aria-hidden="true">▸</span>; }
function shouldIntroduce() {
  if (pageFromHash() !== 'home' || reducedMotion()) return false;
  try { return !sessionStorage.getItem('byron-introduction'); } catch { return true; }
}
function rememberIntro() { try { sessionStorage.setItem('byron-introduction', 'seen'); } catch { /* Private browsing. */ } }

class VisitBoundary extends Component<{ children: ReactNode; onReturn: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div className="ed-recovery"><MuseumMark /><h2>La visita 3D no pudo abrirse</h2><p>Puedes seguir explorando las obras en la colección.</p><button onClick={this.props.onReturn} className="ed-btn ed-btn--ivory">Ver la colección <Arrow /></button></div>;
    return this.props.children;
  }
}

function Header({ page, onNavigate }: { page: Page; onNavigate: (value: Page) => void }) {
  const [expanded, setExpanded] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  function navigate(value: Page) { setExpanded(false); onNavigate(value); }
  return <header className="ed-header">
    <a className="ed-brand" href="#" aria-label="Byron Gálvez · Inicio" onClick={(e) => { e.preventDefault(); navigate('home'); }}>
      <MuseumMark />
    </a>
    <button className="ed-menu-toggle" type="button" ref={toggleRef} aria-expanded={expanded} aria-controls="ed-nav" onClick={() => setExpanded(!expanded)}>{expanded ? 'Cerrar' : 'Menú'} <span aria-hidden="true">{expanded ? '×' : '☰'}</span></button>
    <nav id="ed-nav" aria-label="Navegación principal" className={expanded ? 'ed-nav ed-nav--open' : 'ed-nav'} onKeyDown={(e) => { if (e.key === 'Escape') { setExpanded(false); toggleRef.current?.focus(); } }}>
      {pages.map(({ id, title }) => <a key={id} href={'#' + pageHashes[id]} aria-current={page === id ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(id); }}>{title}</a>)}
    </nav>
  </header>;
}

const lastCoverKey = 'byron-last-cover';
let lastCover: string | null = null;

function chooseCover() {
  let previous = lastCover;
  try { previous = localStorage.getItem(lastCoverKey) ?? previous; } catch { /* Storage is optional. */ }
  const choices = highlights.map((_, i) => i).filter(i => highlights[i].id !== previous);
  return choices[Math.floor(Math.random() * choices.length)] ?? 0;
}

function Home({ onVisit, onTour, onCredits, paused }: {
  onVisit: () => void; onTour: () => void; onCredits: (trigger: HTMLButtonElement) => void; paused: boolean;
}) {
  const [index, setIndex] = useState(chooseCover);
  const [incoming, setIncoming] = useState<number | null>(null);
  const [dissolving, setDissolving] = useState(false);
  const queuedCover = useRef<number | null>(null);
  const [intro, setIntro] = useState(shouldIntroduce);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const settle = () => {
      if (!preference.matches) return;
      setIntro(false);
      if (dissolving && incoming !== null) {
        setIndex(incoming);
        setIncoming(null);
        setDissolving(false);
      }
    };
    preference.addEventListener('change', settle);
    return () => preference.removeEventListener('change', settle);
  }, [dissolving, incoming]);
  const selected = dissolving && incoming !== null ? incoming : index;
  const work = highlights[selected];
  useEffect(() => {
    // Finish the current dissolve before honouring another press of the arrow.
    if (incoming !== null || queuedCover.current === null) return;
    if (queuedCover.current !== index) setIncoming(queuedCover.current);
    queuedCover.current = null;
  }, [index, incoming]);
  useEffect(() => {
    lastCover = work.id;
    try { localStorage.setItem(lastCoverKey, work.id); } catch { /* Keep the in-memory choice. */ }
  }, [work.id]);
  function nextCover() {
    if (intro) { rememberIntro(); setIntro(false); }
    const next = ((queuedCover.current ?? incoming ?? index) + 1) % highlights.length;
    if (dissolving) queuedCover.current = next;
    else setIncoming(next === index ? null : next);
  }
  function finishCover() {
    if (incoming !== null) setIndex(incoming);
    setIncoming(null);
    setDissolving(false);
  }
  return <main className={'ed-home' + (intro ? ' ed-home--intro' : '')} data-paused={paused}>
    {[index, incoming].map(i => i === null ? null :
      <div className="ed-cover-layer" key={highlights[i].id}
        data-phase={i === index ? 'current' : dissolving ? 'dissolve' : 'waiting'}
        inert={i !== selected}
        onAnimationEnd={e => {
          if (e.target === e.currentTarget && i === incoming && dissolving) finishCover();
          if (intro && e.target instanceof HTMLElement && e.target.classList.contains('ed-hero-plate')) {
            rememberIntro();
            setIntro(false);
          }
        }}>
        <AmbientArtwork work={highlights[i]} paused={paused || (i === incoming && !dissolving)}
          onPosterReady={i === incoming ? ok => {
            if (!ok) setIncoming(null);
            else if (reducedMotion()) finishCover();
            else setDissolving(true);
          } : undefined} />
      </div>)}
    <div className="ed-hero-wash" aria-hidden="true" />
    <div className="ed-home__body">
      <div className="ed-hero-copy">
        <p className="ed-dates">1941 — 2009</p>
        <h1 ref={title} tabIndex={-1}>Byron<br />Gálvez</h1>
        <p className="ed-tagline">Museo virtual interactivo</p>
        <div className="ed-hero-actions">
          <button type="button" className="ed-btn ed-btn--ivory" onClick={onVisit}>Explorar 3D <Arrow /></button>
          <button type="button" className="ed-btn ed-btn--glass" onClick={onTour}><PlayIcon /> Recorrido guiado</button>
        </div>
      </div>
    </div>
    <footer className="ed-home-foot">
      <button className="ed-text-link ed-credits-link" onClick={e => onCredits(e.currentTarget)}>Créditos</button>
      <button className="ed-next-cover" type="button" aria-label="Siguiente obra en portada"
        aria-describedby="ed-cover-position" onClick={nextCover}>
        <span className="ed-cover-hint" aria-hidden="true">Siguiente obra</span>
        <span className="ed-cover-position" aria-hidden="true">
          <span>{String(selected + 1).padStart(2, '0')}</span>
          <span className="ed-cover-slash">/</span>
          <span>{String(highlights.length).padStart(2, '0')}</span>
        </span>
        <Arrow />
      </button>
      <span id="ed-cover-position" className="ed-sr-only" role="status" aria-atomic="true">
        Obra {selected + 1} de {highlights.length}
      </span>
    </footer>
    {intro && <button className="ed-skip-film" onClick={() => { rememberIntro(); setIntro(false); title.current?.focus(); }}>Saltar introducción</button>}
  </main>;
}

function Tour({ onStart }: { onStart: () => void }) {
  return <main className="ed-secondary ed-split ed-tour">
    <figure className="ed-tour-picture"><img src={assetUrl(artworkById.get('byron-galvez')!.image)} alt="Byron Gálvez" /></figure>
    <div className="ed-prose"><p className="ed-small">Recorrido guiado</p><h1>Recorrido<br />curatorial</h1>
      <p className="ed-lede">Un pasillo rodea el patio del olivo. La historia empieza a la derecha y vuelve al patio por la izquierda.</p>
      <ol className="ed-stops">
        <li><strong>Desde la plaza</strong><span>El caballete de Byron y las tres esculturas del patio</span></li>
        <li><strong>Música y Abstracción</strong><span>Del ritmo de los instrumentos a las formas del color</span></li>
        <li><strong>Mujeres y Luces</strong><span>Del gesto de una mujer al resplandor de una vela</span></li>
      </ol>
      <button className="ed-btn ed-btn--ivory" onClick={onStart}><PlayIcon /> Comenzar recorrido</button></div>
  </main>;
}

function Collection({ onSelect }: { onSelect: (work: Artwork) => void }) {
  const [filter, setFilter] = useState('');
  const results = filter ? artworks.filter(x => x.room === filter) : artworks;
  return <main className="ed-secondary ed-collection">
    <div className="ed-collection-head"><div><p className="ed-small">Catálogo del museo</p><h1>La colección</h1></div>
      <label>Filtrar por sala<select value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="">Todas las salas</option>{Array.from(new Set(artworks.map(x => x.room))).map(room => <option key={room}>{room}</option>)}
      </select></label></div>
    <p className="ed-count" aria-live="polite">{results.length} {results.length === 1 ? 'ficha' : 'fichas'}</p>
    <div className="ed-grid">{results.map((work, i) => <button key={work.id} className="ed-work" onClick={() => onSelect(work)}>
      <span className="ed-work-image"><img src={assetUrl(work.image)} alt="" loading={i >= 3 ? 'lazy' : 'eager'} /></span>
      <span className="ed-work-title">{work.label}</span><span className="ed-work-room">{work.room}</span></button>)}</div>
  </main>;
}

function Dialog({ titleId, onClose, children, compact = false, opener }: {
  titleId: string; onClose: () => void; children: ReactNode; compact?: boolean; opener?: HTMLElement;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    const trigger = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    el?.showModal();
    return () => { el?.close(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, [opener]);
  const close = () => dismissDialog(dialog.current, onClose);
  return <dialog ref={dialog} className={'ed-dialog' + (compact ? ' ed-dialog--compact' : '')} aria-labelledby={titleId}
    onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div className="ed-dialog-content"><button className="ed-close" type="button" aria-label="Cerrar" onClick={close} autoFocus>×</button>{children}</div>
  </dialog>;
}

function Credits({ opener, onClose }: { opener: HTMLButtonElement; onClose: () => void }) {
  return <Dialog titleId="ed-credits-title" compact opener={opener} onClose={onClose}>
    <div className="ed-credits">
      <h2 className="ed-sr-only" id="ed-credits-title">Créditos</h2>
      <MuseumMark />
      <section className="ed-credit-artist">
        <h3>Obra artística</h3>
        <p>Byron Gálvez</p>
        <span>1941 — 2009</span>
      </section>
      <section>
        <h3>Creación del museo virtual</h3>
        <div className="ed-credit-author">
          <img src={assetUrl('./src/assets/credits/jose.png')} alt="" width="46" height="46" />
          <div>
            <p>José Manuel Cortes Cerón</p>
            <p className="ed-credit-role">Diseño y arquitectura del museo, dirección tecnológica, investigación y desarrollo 3D.</p>
            <a href="https://josepo-s-portfolio.pages.dev/" target="_blank" rel="noreferrer">Portfolio</a>
            <a href="https://www.instagram.com/deepdevjose" target="_blank" rel="noreferrer">@deepdevjose</a>
          </div>
        </div>
      </section>
      <section className="ed-credit-resources">
        <h3>Recursos digitales y licencias</h3>
        <details>
          <summary>Consultar atribuciones y licencias</summary>
          <div>
            <p>De <a href="https://vinish.dev/free-3d-models/" target="_blank" rel="noreferrer">vinish.dev</a> se utilizaron modelos de visitantes, gatos y perros, algunas plantas y árboles, el dron, su estación de carga, el control remoto, el visor y las bocinas. Se adaptaron sus posiciones, poses y animaciones para la visita bajo la licencia <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
            <p>Cielo de <a href="https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky" target="_blank" rel="noreferrer">Kloofendal</a> por Greg Zaal, con edición de Jarod Guest. Poly Haven, CC0.</p>
            <p><a href="https://commons.wikimedia.org/wiki/File:Purring_cat.oga" target="_blank" rel="noreferrer">Ronroneo</a> de Mysid, de dominio público, y <a href="https://freesound.org/people/kwahmah_02/sounds/277058/" target="_blank" rel="noreferrer">ladrido</a> de kwahmah_02, CC0. Ambos se adaptaron para audio espacial.</p>
          </div>
        </details>
      </section>
      <p className="ed-credit-notice">Las obras, imágenes y materiales audiovisuales pertenecen a sus respectivos titulares.</p>
    </div>
  </Dialog>;
}

function Detail({ work, onClose }: { work: Artwork; onClose: () => void }) {
  const [view, setView] = useState<'image' | 'zoom' | 'video'>('image');
  const [mediaFailed, setMediaFailed] = useState(false);
  return <Dialog titleId="ed-detail-title" onClose={onClose}>
    <div className="ed-detail">
      <div tabIndex={view === 'zoom' ? 0 : undefined} aria-label={view === 'zoom' ? 'Imagen ampliada de ' + work.label : undefined} role={view === 'zoom' ? 'region' : undefined} className={'ed-detail-image' + (view === 'zoom' ? ' ed-detail-image--zoom' : '')}>
        {view === 'video' && work.video && !mediaFailed ? <video src={assetUrl(work.video)} controls playsInline autoPlay onError={() => setMediaFailed(true)} /> :
          <img src={assetUrl(work.image)} alt={work.description} />}
      </div>
      <div className="ed-detail-copy">
        <p className="ed-small">{work.room}</p><h2 id="ed-detail-title">{work.label}</h2>
        <p className="ed-artist-line">{work.artist}</p><p className="ed-technique">{work.technique}</p>
        <p className="ed-curatorial">{work.curatorialText}</p>
        <details><summary>Lectura formal</summary><p>{work.formalReading}</p></details>
        <details><summary>Lectura simbólica</summary><p>{work.symbolicReading}</p></details>
        <div className="ed-detail-actions">
          <button type="button" className="ed-btn ed-btn--glass" aria-pressed={view === 'zoom'} onClick={() => setView(view === 'zoom' ? 'image' : 'zoom')}>{view === 'zoom' ? 'Ver obra completa' : 'Ampliar imagen'}</button>
          {work.video && <button type="button" className="ed-btn ed-btn--glass" aria-pressed={view === 'video'} onClick={() => { setMediaFailed(false); setView(view === 'video' ? 'image' : 'video'); }}>{view === 'video' ? 'Volver a la imagen' : 'Ver animación'}</button>}
        </div>
        {mediaFailed && view === 'video' && <p role="status">La animación no está disponible. Puedes seguir viendo la imagen.</p>}
        {work.audio && <audio aria-label={'Audio de ' + work.label} controls preload="none" src={assetUrl(work.audio)} />}
      </div>
    </div>
  </Dialog>;
}

export default function EditorialApp() {
  const [page, setPage] = useState<Page>(pageFromHash);
  const [previous, setPrevious] = useState<Page | null>(null);
  const [entering, setEntering] = useState<Mode | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [work, setWork] = useState<Artwork | null>(null);
  const [credits, setCredits] = useState<HTMLButtonElement | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const changePage = useCallback((next: Page) => {
    if (page !== next) {
      setPrevious(mode || entering || reducedMotion() ? null : page);
      setPage(next);
    }
    setEntering(null);
    setMode(null);
    setWork(null);
    setCredits(null);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => document.getElementById('ed-main')?.focus({ preventScroll: true }));
  }, [page, mode, entering]);

  useEffect(() => {
    const changed = () => changePage(pageFromHash());
    window.addEventListener('hashchange', changed);
    window.addEventListener('popstate', changed);
    return () => {
      window.removeEventListener('hashchange', changed);
      window.removeEventListener('popstate', changed);
    };
  }, [changePage]);
  useEffect(() => {
    if (!previous) return;
    const timer = window.setTimeout(() => setPrevious(null), motion.section);
    return () => window.clearTimeout(timer);
  }, [previous, page]);
  useEffect(() => {
    if (!entering) return;
    const timer = window.setTimeout(() => {
      setMode(entering);
      setEntering(null);
    }, motion.visit / 2);
    return () => window.clearTimeout(timer);
  }, [entering]);
  useEffect(() => {
    document.title = mode ? 'Visita · Museo Virtual Byron Gálvez' : (page === 'home' ? '' : pages.find(x => x.id === page)!.title + ' · ') + 'Museo Virtual Byron Gálvez';
  }, [mode, page]);

  function navigate(next: Page) {
    const address = pageHashes[next] ? '#' + pageHashes[next] : location.pathname + location.search;
    if (location.hash.slice(1) !== pageHashes[next]) history.pushState(null, '', address);
    changePage(next);
  }
  function start(next: Mode) {
    if (entering) return;
    performance.clearMarks('museum:enter');
    performance.mark('museum:enter');
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setWork(null);
    // Fetch the 3D module during the fade. Suspense handles slow connections and errors.
    void loadVisit().catch(() => {});
    if (reducedMotion()) setMode(next);
    else setEntering(next);
  }
  const leave = useCallback(() => {
    setMode(null);
    requestAnimationFrame(() => {
      const label = returnTo.current?.textContent;
      const selector = returnTo.current?.tagName === 'A' ? '.ed-nav a' : '.ed-btn';
      const target = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(item => item.textContent === label);
      (target?.getClientRects().length ? target : document.getElementById('ed-main'))?.focus({ preventScroll: true });
    });
  }, []);

  return <>
    {mode ? <VisitBoundary onReturn={() => navigate('collection')}><Suspense fallback={<VisitLoading stage="Abriendo la visita…" />}>
      <Visit mode={mode} onExit={leave} paused={Boolean(work)}
        returnLabel={page === 'tour' ? 'Volver al recorrido' : 'Volver a la portada'} />
    </Suspense></VisitBoundary> :
    <div className={'ed-shell ' + (page === 'home' ? 'ed-front' : 'ed-inner')} data-entering={entering} inert={Boolean(entering)}>
      <a className="ed-skip" href="#ed-main" onClick={(e) => { e.preventDefault(); document.getElementById('ed-main')?.focus(); }}>Saltar al contenido</a>
      <Header page={page} onNavigate={next => next === 'tour' && page === 'home' ? start('guided') : navigate(next)} />
      {[previous, page].map(section => section && (
        <div key={section} id={section === page ? 'ed-main' : undefined} tabIndex={-1}
          className="ed-page" data-page={section} inert={section !== page}
          data-transition={section !== page ? 'out' : previous ? 'in' : undefined}>
          {section === 'home' && <Home onVisit={() => start('free')} onTour={() => start('guided')}
            onCredits={setCredits} paused={Boolean(work || credits)} />}
          {section === 'artist' && <Artist paused={section !== page || Boolean(credits)}
            onCollection={() => navigate('collection')} />}
          {section === 'collection' && <Collection onSelect={setWork} />}
          {section === 'tour' && <Tour onStart={() => start('guided')} />}
          {section !== 'home' && <footer className="ed-inner-footer"><span>Museo Virtual Byron Gálvez</span>
            <button onClick={e => setCredits(e.currentTarget)} className="ed-text-link">Créditos</button>
          </footer>}
        </div>
      ))}
    </div>}
    {work && <Detail key={work.id} work={work} onClose={() => setWork(null)} />}
    {credits && <Credits opener={credits} onClose={() => setCredits(null)} />}
  </>;
}
