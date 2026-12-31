import { useEffect, useRef, useState } from 'react';

export function useArtworkMotion() {
  const [mode, setMode] = useState<'off' | 'manual' | 'auto'>('off');
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMode(document.hidden ? 'off' : motion.matches ? 'manual' : 'auto');
    document.addEventListener('visibilitychange', update);
    motion.addEventListener('change', update);
    update();
    return () => {
      document.removeEventListener('visibilitychange', update);
      motion.removeEventListener('change', update);
    };
  }, []);
  return mode;
}

// The native poster stays visible through loading, unsupported WebGL and context loss.
export function useArtworkDepth(image: string, depth: string, enabled: boolean, scrollTarget?: string) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = host.current;
    if (!target || !enabled || !image || !depth || !window.isSecureContext || !window.customElements) return;
    let cancelled = false;
    void import('img-auto-parallax').then(({ defineImgAutoParallax }) => {
      if (cancelled) return;
      defineImgAutoParallax();
      const layer = document.createElement('img-auto-parallax');
      layer.renderer = 'webgl';
      layer.srcDepth = depth;
      layer.trigger = scrollTarget ? 'hover scroll' : 'hover';
      layer.triggerTarget = 'document';
      if (scrollTarget) {
        // The hand-authored maps hold the entire face at this nearness.
        layer.focusDepth = 176 / 255;
        layer.triggerScrollTarget = scrollTarget;
        layer.multiplier = { scroll: { x: 0, y: 1 } };
      } else {
        layer.idle = window.matchMedia('(hover: none)').matches ? 'sway' : 'none';
      }
      layer.strength = 0.016;
      layer.smoothing = 240;
      layer.zoom = 'none';
      layer.alt = '';
      layer.src = image;
      target.append(layer);
    }).catch(() => {
      // Offline or incompatible browsers can still display the poster and film.
    });
    return () => {
      cancelled = true;
      target.replaceChildren();
    };
  }, [image, depth, enabled, scrollTarget]);

  return host;
}
