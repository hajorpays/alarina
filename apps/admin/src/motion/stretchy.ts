import { gsap } from 'gsap';

interface Edges {
  /** Leading/trailing edges along the axis, in px from the container start. */
  a: number;
  b: number;
}

/**
 * The stretchy highlight: when the selection moves, the edge facing the new item leaves first and
 * the far edge catches up a moment later, so the pill stretches toward its target and then snaps
 * back to size. One instance per pill element.
 */
export function createStretchy(pill: HTMLElement, axis: 'y' | 'x', calm: () => boolean) {
  const st: Edges = { a: 0, b: 0 };
  let ready = false;

  const paint = () => {
    if (axis === 'y') gsap.set(pill, { top: st.a, height: Math.max(0, st.b - st.a) });
    else gsap.set(pill, { left: st.a, width: Math.max(0, st.b - st.a) });
  };

  return {
    moveTo(target: HTMLElement | null) {
      if (!target) {
        gsap.to(pill, { opacity: 0, duration: 0.2 });
        return;
      }
      const start = axis === 'y' ? target.offsetTop : target.offsetLeft;
      const size = axis === 'y' ? target.offsetHeight : target.offsetWidth;
      const to: Edges = { a: start, b: start + size };
      gsap.killTweensOf(st);
      gsap.to(pill, { opacity: 1, duration: 0.2 });

      if (!ready || calm()) {
        st.a = to.a;
        st.b = to.b;
        ready = true;
        paint();
        return;
      }
      const forward = to.a > st.a;
      const [lead, trail] = forward ? (['b', 'a'] as const) : (['a', 'b'] as const);
      // The leading edge goes first, the trailing edge catches up.
      gsap.to(st, { [lead]: to[lead], duration: 0.36, ease: 'power3.out', onUpdate: paint });
      gsap.to(st, { [trail]: to[trail], duration: 0.45, delay: 0.09, ease: 'power3.inOut', onUpdate: paint });
    },
    kill() {
      gsap.killTweensOf(st);
      gsap.killTweensOf(pill);
    },
  };
}
