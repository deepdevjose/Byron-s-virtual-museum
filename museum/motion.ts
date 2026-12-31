// All interface durations are in milliseconds. The route and media clocks
// (walk speed, narration, time between films) are independent of UI motion.
export const motion = {
  link: 150,
  button: 200,
  press: 100,
  menu: 250,
  modal: 380,
  close: 250,
  section: 450,
  portrait: 700,
  bioDates: 350,
  bioText: 400,
  bioPlayer: 300,
  visit: 1000,
  artwork: 1200,
  lightMin: 6000,
  lightMax: 10000,
} as const;

export function installMotion() {
  for (const [key, ms] of Object.entries(motion)) {
    document.documentElement.style.setProperty('--motion-' + key, ms + 'ms');
  }
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Leave the dialog in the top layer, with its focus trap and backdrop, until
// the exit finishes. The caller restores focus and clears the dialog content.
export function dismissDialog(el: HTMLDialogElement | null, finish: () => void) {
  if (!el?.open || reducedMotion()) return finish();
  if (el.dataset.closing) return;
  el.dataset.closing = 'true';
  const complete = () => {
    if (!el.isConnected || !el.open || !el.dataset.closing) return;
    el.close();
    delete el.dataset.closing;
    finish();
  };
  const exit = el.getAnimations?.().find(animation =>
    'animationName' in animation && animation.animationName === 'museum-dialog-out');
  if (exit) void exit.finished.then(complete, complete);
  else complete();
}
