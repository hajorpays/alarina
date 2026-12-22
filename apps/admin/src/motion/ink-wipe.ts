/**
 * Dark mode wipe (docs/motion.md): the new theme spreads out from the point you clicked, like ink,
 * as a growing circle. Uses the View Transitions API; where it isn't supported, or with reduced
 * motion, the theme just switches.
 */
export function inkWipe(apply: () => void, at?: { x: number; y: number }) {
  // `apply` must change the page synchronously: the new snapshot is taken as soon as it returns.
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
      { duration: 560, easing: 'cubic-bezier(0.55, 0.1, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  });
}

/**
 * Puts a theme on the page straight away (the class and color-scheme next-themes would set a
 * moment later), so the wipe's snapshot shows the new theme. Then tells next-themes, which
 * stores it and settles on the same thing.
 */
export function switchTheme(next: string, setTheme: (t: string) => void, at?: { x: number; y: number }) {
  inkWipe(() => {
    const resolved = next === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : next;
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(resolved);
    root.style.colorScheme = resolved;
    setTheme(next);
  }, at);
}
