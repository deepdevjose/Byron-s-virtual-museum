import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { assetUrl, type CoverArtwork } from './collection';
import { motion as timing } from '../motion';
import { useArtworkDepth, useArtworkMotion } from './useArtworkDepth';

const RECENTER_MS = timing.section * 2;
const nextDelay = () => 25_000 + Math.random() * 45_000;

// A moving opening in a neutral shadow reveals the painting's own colours.
// Animate only the overlay's transform and opacity, leaving the image untouched.
function useAmbientLight(enabled: boolean, paused: boolean) {
  const light = useRef<HTMLDivElement>(null);
  const lightPass = useRef<Animation | null>(null);
  useEffect(() => {
    const layer = light.current;
    if (!enabled || !layer?.animate) return;
    let pass: Animation;
    const drift = () => {
      const x = (Math.random() < 0.5 ? -1 : 1) * (8 + 5 * Math.random());
      const y = () => 22 * Math.random() - 11;
      const strength = 0.6 + 0.35 * Math.random();
      pass = layer.animate([
        { transform: `translate(${x}%, ${y()}%)`, opacity: 0 },
        { opacity: strength, offset: 0.25 },
        { opacity: strength, offset: 0.75 },
        { transform: `translate(${-x}%, ${y()}%)`, opacity: 0 },
      ], { duration: timing.lightMin + (timing.lightMax - timing.lightMin) * Math.random(), easing: 'ease-in-out' });
      lightPass.current = pass;
      pass.onfinish = drift;
    };
    drift();
    return () => {
      pass.onfinish = null;
      pass.cancel();
      lightPass.current = null;
    };
  }, [enabled]);
  useEffect(() => {
    if (paused) lightPass.current?.pause();
    else lightPass.current?.play();
  }, [enabled, paused]);
  return light;
}

// Keep the still underneath the film, including while the first frame decodes.
// A new work gets its own timer and never inherits the previous work's playback.
export function AmbientArtwork({ work, paused, onPosterReady }: {
  work: CoverArtwork; paused: boolean; onPosterReady?: (loaded: boolean) => void;
}) {
  const film = useRef<HTMLVideoElement>(null);
  const playOnClick = useRef<(() => boolean) | null>(null);
  const holdFilm = useRef<((hold: boolean) => void) | null>(null);
  const held = useRef(paused);
  const releaseDepth = useRef<number | undefined>(undefined);
  const [poster, setPoster] = useState('');
  const [playing, setPlaying] = useState(false);
  const motion = useArtworkMotion();
  const visible = motion !== 'off' && Boolean(poster);
  const active = visible && !paused;
  const still = assetUrl('./museum/world/' + work.id + '.webp');
  const original = encodeURI(assetUrl(work.image));
  const source = work.video && assetUrl(work.video);
  const movingStill = visible && motion === 'auto' && !playing;
  const depth = useArtworkDepth(poster, assetUrl('./museum/world/' + work.id + '.depth.png'), movingStill && !paused);
  const light = useAmbientLight(movingStill, paused);

  useEffect(() => {
    held.current = paused;
    holdFilm.current?.(paused);
  }, [paused]);

  useEffect(() => () => window.clearTimeout(releaseDepth.current), [active, motion, playing]);

  function animateCover() {
    if (!active) return;
    const started = playOnClick.current?.();
    if (started || motion !== 'auto') return;
    // A brush gesture for the still-only cover and while a requested film downloads.
    const layer = depth.current?.querySelector('img-auto-parallax');
    if (layer?.state === 'ready') {
      window.clearTimeout(releaseDepth.current);
      layer.setPointer(-0.95, 0.55);
      releaseDepth.current = window.setTimeout(() => layer.setPointer(null), timing.section + timing.button);
    } else {
      light.current?.animate?.([{ offset: 0.5, opacity: 0 }],
        { duration: RECENTER_MS, easing: 'ease-in-out' });
    }
  }

  useEffect(() => {
    const video = film.current;
    if (!visible || !video || !source) return;

    const events = new AbortController();
    const options = { signal: events.signal };
    let remaining = nextDelay();
    let deadline = performance.now() + remaining;
    let resumePlayback = false;
    let clip: string | undefined;
    let downloading = false;
    let requested = false;
    let timer: number | undefined;
    let request = 0;

    const stop = () => {
      window.clearTimeout(timer);
      request++;
      video.pause();
      setPlaying(false);
      depth.current?.querySelector('img-auto-parallax')?.setPointer(null);
    };

    const play = (resume = false) => {
      if (events.signal.aborted || document.hidden || !clip) return;
      if (held.current) { resumePlayback = true; return; }
      if (!video.paused) {
        video.currentTime = 0;
        return;
      }
      window.clearTimeout(timer);
      window.clearTimeout(releaseDepth.current);
      depth.current?.querySelector('img-auto-parallax')?.setPointer(0, 0);
      if (!resume) video.currentTime = 0;
      const current = ++request;
      video.defaultMuted = video.muted = true;
      timer = window.setTimeout(schedule, 12_000);
      void video.play().catch(() => {
        if (current === request) schedule();
      });
    };

    function schedule(delay = nextDelay()) {
      stop();
      if (motion !== 'auto') return;
      remaining = Math.max(0, delay);
      if (held.current) return;
      deadline = performance.now() + remaining;
      timer = window.setTimeout(() => {
        if (events.signal.aborted || document.hidden) return;
        depth.current?.querySelector('img-auto-parallax')?.setPointer(0, 0);
        timer = window.setTimeout(() => play(), RECENTER_MS);
      }, Math.max(0, remaining - RECENTER_MS));
    }

    // Credits suspend the clock without discarding the decoded frame or blob.
    holdFilm.current = hold => {
      if (hold) {
        remaining = Math.max(0, deadline - performance.now());
        window.clearTimeout(timer);
        request++;
        resumePlayback = !video.paused;
        video.pause();
      } else {
        deadline = performance.now() + remaining;
        if (resumePlayback) play(true);
        else if (clip) schedule(remaining);
        resumePlayback = false;
      }
    };
    video.addEventListener('playing', () => {
      window.clearTimeout(timer);
      if (!video.paused && !document.hidden) setPlaying(true);
    }, options);
    video.addEventListener('waiting', () => {
      if (video.paused) return;
      setPlaying(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(schedule, 12_000);
    }, options);
    video.addEventListener('ended', () => schedule(), options);
    video.addEventListener('error', () => {
      stop();
      if (clip) URL.revokeObjectURL(clip);
      clip = undefined;
      video.removeAttribute('src');
    }, options);

    // Only a complete local blob can reach the player. Keep parallax live even
    // when the download takes longer than the first random interval.
    const download = async () => {
      if (downloading) return;
      downloading = true;
      try {
        const response = await fetch(source, { ...options, priority: requested ? 'auto' : 'low' });
        if (response.status !== 200) {
          await response.body?.cancel();
          return;
        }
        const file = await response.blob();
        if (events.signal.aborted || !file.size) return;
        clip = URL.createObjectURL(file);
        video.src = clip;
        if (requested) play();
        else if (!held.current) schedule(deadline - performance.now());
      } catch {
        // Keep the still interactive. A later click can retry a failed download.
      } finally {
        downloading = false;
      }
    };
    playOnClick.current = () => {
      if (clip) {
        play();
        return true;
      }
      requested = true;
      void download();
      return false;
    };
    if (motion === 'auto') void download();

    return () => {
      playOnClick.current = null;
      holdFilm.current = null;
      events.abort();
      stop();
      if (clip) {
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(clip);
      }
    };
  }, [visible, depth, motion, source]);

  return <div className="ed-hero-plate"
    style={{ '--ed-art-ratio': work.width / work.height } as CSSProperties}>
    <img src={still} srcSet={still + ' 720w, ' + original + ' ' + work.width + 'w'}
      sizes="(orientation: portrait) 100vw, 64vw" alt="" fetchPriority="high"
      onLoad={event => {
        setPoster(event.currentTarget.currentSrc);
        onPosterReady?.(true);
      }}
      onError={event => {
        const image = event.currentTarget;
        if (!image.hasAttribute('srcset')) { onPosterReady?.(false); return; }
        const failed = image.currentSrc;
        image.removeAttribute('srcset');
        image.src = failed === new URL(original, document.baseURI).href ? still : original;
      }} />
    <div className="ed-hero-depth" ref={depth} aria-hidden="true" />
    <div className="ed-hero-light" ref={light} aria-hidden="true" />
    {source && <video ref={film} muted playsInline preload="auto" tabIndex={-1} aria-hidden="true"
      data-playing={playing ? 'true' : undefined} disablePictureInPicture disableRemotePlayback />}
    <button className="ed-hero-trigger" type="button" aria-label={playing ? 'Reiniciar animación de la obra' : 'Animar obra de portada'}
      disabled={!active || (!source && motion === 'manual')} onClick={animateCover} />
  </div>;
}
