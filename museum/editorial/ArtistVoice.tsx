import { useEffect, useRef, useState } from 'react';
import { assetUrl } from './collection';
import waveform from './rio-tula.waveform.json';

// Times relative to 01:09.120 of the original interview.
const phrases = [
  [0, 'Mira, yo nací aquí, en ese pueblo, en esa población.'],
  [3.88, 'Y aquí en ese espacio, en ese lugar, aquí crecí, te puedo decir.'],
  [9.42, '¿Por qué? Porque de niño, de chamaco, siempre nuestro centro de diversión era aquí abajo, el río.'],
  [15.70, 'El río Tula, allí aprendí a nadar, allí jugué con mis amigos muchos años, mucho tiempo.'],
  [25.64, 'Y yo siempre hacía una escala en estas rocas, en aquellas rocas que existían en este lugar.'],
  [34.54, 'Me sentaba yo a ver la puesta del sol, a contemplar la puesta del sol.'],
  [40.16, 'Y siempre soñé y dije, un día yo voy a hacer mi casa en este lugar, en este lugar.'],
] as const;

// Each bar is the normalized RMS of one interval of the published clip,
// measured offline in mono at 16 kHz and square-root scaled for quiet passages.
const wavePath = waveform.bars.map((level, index) => {
  const halfHeight = level * 0.22;
  return `M${index * 5 + 2.5} ${24 - halfHeight}v${2 * halfHeight}`;
}).join('');
const waveWidth = waveform.bars.length * 5;

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

export function ArtistVoice({ paused }: { paused: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(waveform.duration);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  const progress = Math.min(100, 100 * position / duration);

  useEffect(() => {
    const player = audio.current;
    if (paused) player?.pause();
    return () => player?.pause();
  }, [paused]);

  async function toggle() {
    const player = audio.current;
    if (!player || paused) return;
    if (!player.paused) {
      player.pause();
      return;
    }
    setFailed(false);
    if (player.error) player.load();
    player.playbackRate = speed;
    try {
      await player.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setFailed(true);
    }
  }

  function seek(seconds: number) {
    const time = Math.max(0, Math.min(duration, seconds));
    if (audio.current) audio.current.currentTime = time;
    setPosition(time);
  }

  return <section className="artist-voice" aria-labelledby="artist-voice-title">
    <audio ref={audio} src={assetUrl('./museum/archivo/rio-tula.mp3')} preload="metadata"
      onLoadedMetadata={({ currentTarget }) => {
        if (Number.isFinite(currentTarget.duration) && currentTarget.duration > 0) setDuration(currentTarget.duration);
        currentTarget.playbackRate = speed;
      }}
      onTimeUpdate={({ currentTarget }) => setPosition(currentTarget.currentTime)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)} onError={() => { setPlaying(false); setFailed(true); }} />
    <div className="artist-voice__header">
      <button type="button" className="artist-voice__play" onClick={toggle}
        aria-label={playing ? 'Pausar la voz de Byron' : 'Reproducir la voz de Byron'}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true">
          <path d={playing ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4.5v15l12-7.5z'} />
        </svg>
      </button>
      <div>
        <h2 id="artist-voice-title">La voz de Byron</h2>
        <p>Archivo sonoro del artista</p>
      </div>
      <span className="artist-voice__time" aria-hidden="true">{clock(position)} <span>/ {clock(duration)}</span></span>
    </div>
    <div className="artist-voice__wave">
      <svg viewBox={`0 0 ${waveWidth} 48`} preserveAspectRatio="none" aria-hidden="true">
        <path d={wavePath} />
        <path d={wavePath} style={{ clipPath: `inset(0 ${100 - progress}% 0 0)` }} />
      </svg>
      <span aria-hidden="true" style={{ left: progress + '%' }} />
      <input type="range" aria-label="Posición de la entrevista" min="0" max={duration} step="0.01"
        value={Math.min(duration, position)} aria-valuetext={`${clock(position)} de ${clock(duration)}`}
        onChange={e => seek(e.currentTarget.valueAsNumber)}
        onKeyDown={e => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            seek(position + (e.key === 'ArrowRight' ? 1 : -1));
          }
        }} />
    </div>
    {failed && <p className="artist-voice__error" role="status">No se pudo reproducir la entrevista. Puedes volver a intentarlo o leer la transcripción.</p>}
    <div className="artist-voice__tools">
      <label>Velocidad ·
        <select aria-label="Velocidad de reproducción" value={speed} onChange={e => {
          const rate = Number(e.target.value);
          setSpeed(rate);
          if (audio.current) audio.current.playbackRate = rate;
        }}>
          {[0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
        </select>
      </label>
      <details>
        <summary>Consultar transcripción</summary>
        <div className="artist-voice__transcript">
          <p>Selecciona una frase para ir a ese momento de la entrevista.</p>
          {phrases.map(([start, phrase], index) => (
            <button key={start} type="button" onClick={() => seek(start)}
              aria-current={position >= start && position < (phrases[index + 1]?.[0] ?? duration) ? 'time' : undefined}>
              <span>{clock(start)}</span>{phrase}
            </button>
          ))}
          <p>Fragmento de la grabación original entre 01:09 y 01:57. La fecha y el nombre de quien realizó la entrevista no están documentados.</p>
        </div>
      </details>
    </div>
    <p className="artist-voice__source">Río Tula · Entrevista con Byron Gálvez facilitada al museo.</p>
  </section>;
}
