/**
 * Dark mode wipe (docs/motion.md): the new theme spreads out from the point you clicked, like ink,
 * as a growing circle. Uses the View Transitions API; where it isn't supported, or with reduced
 * motion, the theme just switches.
 */
export function inkWipe(apply: () => void, at?: { x: number; y: number }) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || calm) return apply();
  const x = at?.x ?? window.innerWidth - 40;
  const y = at?.y ?? 40;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const t = doc.startViewTransition(apply);
  void t.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  });
}
