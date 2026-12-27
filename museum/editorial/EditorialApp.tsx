import { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { artworks, artworkById, assetUrl, biographySource, highlights } from './collection';
import { ArchivePhotos } from './ArchivePhotos';
import { artistBio } from './artistArchive';
import type { Artwork } from './collection';
import { MuseumMark, VisitLoading } from './VisitLoading';
import './editorial.css';

const Visit = lazy(() => import('../visit/Visit'));
type Page = 'home' | 'artist' | 'collection' | 'tour';
type Mode = 'free' | 'guided';
const pages: { id: Page; title: string }[] = [
  { id: 'home', title: 'Inicio' }, { id: 'artist', title: 'Biografía' },
  { id: 'collection', title: 'Obras' }, { id: 'tour', title: 'Visita guiada' },
];
const pageHashes: Record<Page, string> = { home: '', artist: 'artista', collection: 'obras', tour: 'recorrido' };
function pageFromHash(): Page {
  return pages.find(({ id }) => pageHashes[id] === window.location.hash.slice(1))?.id ?? 'home';
}
function Arrow({ direction = 'right' }: { direction?: 'left' | 'right' }) {
  return <span className={'ed-arrow ' + (direction === 'left' ? 'ed-arrow--left' : '')} aria-hidden="true" />;
}
function PlayIcon() { return <span className="ed-play" aria-hidden="true">▸</span>; }
function shouldIntroduce() {
  if (pageFromHash() !== 'home' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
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
    <a className="ed-brand" href="#" onClick={(e) => { e.preventDefault(); navigate('home'); }}>
      <MuseumMark />
    </a>
    <button className="ed-menu-toggle" type="button" ref={toggleRef} aria-expanded={expanded} aria-controls="ed-nav" onClick={() => setExpanded(!expanded)}>{expanded ? 'Cerrar' : 'Menú'} <span aria-hidden="true">{expanded ? '×' : '☰'}</span></button>
    <nav id="ed-nav" aria-label="Navegación principal" className={expanded ? 'ed-nav ed-nav--open' : 'ed-nav'} onKeyDown={(e) => { if (e.key === 'Escape') { setExpanded(false); toggleRef.current?.focus(); } }}>
      {pages.map(({ id, title }) => <a key={id} href={'#' + pageHashes[id]} aria-current={page === id ? 'page' : undefined} onClick={(e) => { e.preventDefault(); navigate(id); }}>{title}</a>)}
    </nav>
  </header>;
}

function Home({ onVisit, onTour, onSelect, onCredits }: { onVisit: () => void; onTour: () => void; onSelect: (work: Artwork) => void; onCredits: () => void }) {
  const [index, setIndex] = useState(0);
  const [intro, setIntro] = useState(shouldIntroduce);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!intro) return;
    const id = window.setTimeout(() => { rememberIntro(); setIntro(false); }, 2200);
    return () => window.clearTimeout(id);
  }, [intro]);
  const work = highlights[index];
  function step(move: number) { setIndex((n) => (n + move + highlights.length) % highlights.length); }
  return <main id="ed-main" className={'ed-home' + (intro ? ' ed-home--intro' : '')}>
    <div className="ed-hero-plate" aria-hidden="true"><img key={work.id} src={assetUrl(work.image)} alt="" fetchPriority="high" /></div>
    <div className="ed-hero-wash" aria-hidden="true" />
    <div className="ed-home__body">
      <div className="ed-hero-copy">
        <p className="ed-dates">1941 — 2009</p>
        <h1 ref={title} tabIndex={-1}>Byron<br />Gálvez</h1>
        
        <p className="ed-tagline"></p>
        <div className="ed-hero-actions">
          <button type="button" className="ed-btn ed-btn--ivory" onClick={onVisit}>Explorar museo <Arrow /></button>
          <button type="button" className="ed-btn ed-btn--glass" onClick={onTour}><PlayIcon /> Recorrido guiado</button>
        </div>
      </div>
    </div>
    <footer className="ed-home-foot">
      <button className="ed-text-link ed-credits-link" onClick={onCredits}>Créditos</button>
      <div className="ed-art-caption">
        <button className="ed-caption-name" aria-label={'Ver ficha de ' + work.label} onClick={() => onSelect(work)}>
          <span>Obra en portada</span><em>{work.room}</em>
        </button>
        <div className="ed-folio">
          <button aria-label="Obra anterior en portada" type="button" onClick={() => step(-1)}><Arrow direction="left" /></button>
          <span aria-live="polite">{String(index + 1).padStart(2, '0')} / {String(highlights.length).padStart(2, '0')}</span>
          <button aria-label="Siguiente obra en portada" type="button" onClick={() => step(1)}><Arrow /></button>
        </div>
      </div>
    </footer>
    {intro && <button className="ed-skip-film" onClick={() => { rememberIntro(); setIntro(false); title.current?.focus(); }}>Saltar introducción</button>}
  </main>;
}

function Artist({ onCollection }: { onCollection: () => void }) {
  const portrait = artworkById.get('byron-galvez')!;
  return <main id="ed-main" className="ed-secondary ed-split">
    <ArchivePhotos />
    <div className="ed-prose"><p className="ed-small">El artista</p><h1>Byron Gálvez</h1>
      <p className="ed-lede">Mixquiahuala, Hidalgo<br />1941 — 2009</p>
      <p>{artistBio}</p>
      <p>En la colección del museo, la figura humana reaparece entre planos de color, instrumentos musicales y formas de bronce.</p>
      <a className="ed-text-link" href={biographySource} target="_blank" rel="noreferrer">Fuente biográfica · Secretaría de Cultura de la Ciudad de México</a>
      {portrait.audio && <details className="ed-artist-audio"><summary>Escuchar audio del artista</summary><audio controls preload="none" src={assetUrl(portrait.audio)} /></details>}
      <button className="ed-btn ed-btn--ivory" onClick={onCollection}>Ver las obras <Arrow /></button></div>
  </main>;
}

function Tour({ onStart }: { onStart: () => void }) {
  return <main id="ed-main" className="ed-secondary ed-split ed-tour">
    <figure className="ed-tour-picture"><img src={assetUrl(artworkById.get('byron-galvez')!.image)} alt="Byron Gálvez" /></figure>
    <div className="ed-prose"><p className="ed-small">Visita guiada</p><h1>Recorrido<br />curatorial</h1>
      <p className="ed-lede">Un pasillo rodea el patio del olivo. La historia empieza a la derecha y vuelve al patio por la izquierda.</p>
      <ol className="ed-stops">
        <li><strong>Desde la plaza</strong><span>El caballete de Byron y las tres esculturas del patio</span></li>
        <li><strong>Música y Abstracción</strong><span>Del ritmo de los instrumentos a las formas del color</span></li>
        <li><strong>Mujeres y Luces</strong><span>Del gesto de una mujer al resplandor de una vela</span></li>
      </ol>
      <button className="ed-btn ed-btn--ivory" onClick={onStart}><PlayIcon /> Comenzar recorrido</button></div>
      <button className="ed-btn ed-btn--ivory-main" onClick={onStart}><PlayIcon /> Comenzar recorrido</button>
  </main>;
}

function Collection({ onSelect }: { onSelect: (work: Artwork) => void }) {
  const [filter, setFilter] = useState('');
  const results = filter ? artworks.filter(x => x.room === filter) : artworks;
  return <main id="ed-main" className="ed-secondary ed-collection">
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

function Dialog({ titleId, onClose, children, compact = false }: { titleId: string; onClose: () => void; children: ReactNode; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el?.showModal();
    return () => { el?.close(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} className={'ed-dialog' + (compact ? ' ed-dialog--compact' : '')} aria-labelledby={titleId}
    onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="ed-dialog-content"><button className="ed-close" type="button" aria-label="Cerrar" onClick={onClose} autoFocus>×</button>{children}</div>
  </dialog>;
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
  const [mode, setMode] = useState<Mode | null>(null);
  const [work, setWork] = useState<Artwork | null>(null);
  const [credits, setCredits] = useState(false);
  const returnTo = useRef<HTMLElement | null>(null);
  useEffect(() => {
    function changed() { setPage(pageFromHash()); setMode(null); setWork(null); setCredits(false); }
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  useEffect(() => {
    document.title = mode ? 'Visita · Museo Virtual Byron Gálvez' : (page === 'home' ? '' : pages.find(x => x.id === page)!.title + ' · ') + 'Museo Virtual Byron Gálvez';
  }, [mode, page]);
  function navigate(next: Page) {
    setMode(null); setPage(next);
    const address = pageHashes[next] ? '#' + pageHashes[next] : location.pathname + location.search;
    if (location.hash.slice(1) !== pageHashes[next]) history.pushState(null, '', address);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => { const main = document.getElementById('ed-main'); if (main) { main.tabIndex = -1; main.focus({ preventScroll: true }); } });
  }
  function start(next: Mode) {
    performance.clearMarks("museum:enter");
    performance.mark("museum:enter");
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMode(next); setWork(null);
  }
  const openArtwork = useCallback((id: string) => {
    const found = artworkById.get(id);
    if (found) setWork(found);
  }, []);
  const leave = useCallback(() => {
    setMode(null);
    requestAnimationFrame(() => {
      const label = returnTo.current?.textContent;
      const target = Array.from(document.querySelectorAll<HTMLButtonElement>('.ed-btn')).find(item => item.textContent === label);
      target?.focus({ preventScroll: true });
    });
  }, []);
  return <>
    {mode ? <VisitBoundary onReturn={() => navigate('collection')}><Suspense fallback={<VisitLoading stage="Abriendo la visita…" />}>
      <Visit mode={mode} onExit={leave} onArtwork={openArtwork} paused={Boolean(work)} />
    </Suspense></VisitBoundary> :
    <div className={'ed-shell ' + (page === 'home' ? 'ed-front' : 'ed-inner')}>
      <a className="ed-skip" href="#ed-main" onClick={(e) => { e.preventDefault(); const main = document.getElementById('ed-main'); if (main) { main.tabIndex = -1; main.focus(); } }}>Saltar al contenido</a>
      <Header page={page} onNavigate={navigate} />
      {page === 'home' && <Home onVisit={() => start('free')} onTour={() => navigate('tour')} onSelect={setWork} onCredits={() => setCredits(true)} />}
      {page === 'artist' && <Artist onCollection={() => navigate('collection')} />}
      {page === 'collection' && <Collection onSelect={setWork} />}
      {page === 'tour' && <Tour onStart={() => start('guided')} />}
      {page !== 'home' && <footer className="ed-inner-footer"><span>Museo Virtual Byron Gálvez</span><button onClick={() => setCredits(true)} className="ed-text-link">Créditos</button></footer>}
    </div>}
    {work && <Detail key={work.id} work={work} onClose={() => setWork(null)} />}
    {credits && <Dialog titleId="ed-credits-title" compact onClose={() => setCredits(false)}>
      <div className="ed-prose ed-credits"><MuseumMark /><h2 id="ed-credits-title">Créditos</h2>
        <p>Modelos de visitantes, gatos y perros por <a href="https://vinish.dev/free-3d-models/" target="_blank" rel="noreferrer">vinish.dev</a>, bajo <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Adaptación para la vista en primera persona y la interacción del museo.</p>
        <dl><dt>Obra artística</dt><dd>Byron Gálvez</dd><dt>Dirección tecnológica, investigación y desarrollo 3D</dt><dd className="ed-credit-author"><img src={assetUrl('./src/assets/credits/jose.png')} alt="" width="54" height="54" /><span>José Manuel Cortés Cerón<br /><a className="ed-text-link" href="https://josepo-s-portfolio.pages.dev/" target="_blank" rel="noreferrer">Portfolio</a> · <a className="ed-text-link" href="https://www.instagram.com/deepdevjose" target="_blank" rel="noreferrer">@deepdevjose</a></span></dd></dl>
        <p>Las obras, las imágenes y los materiales audiovisuales pertenecen a sus respectivos titulares.</p>
      </div>
    </Dialog>}
  </>;
}
