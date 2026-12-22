'use client';

import { useGSAP } from '@gsap/react';
import { gsap } from 'gsap';
import { useRef, type ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';

gsap.registerPlugin(useGSAP);

/**
 * Tiles rise into place one after another when a page opens. Wrap a grid; every direct child (or
 * anything marked data-stagger) animates in, in reading order.
 */
export function Stagger({ children, className, delay = 0.05 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const calm = useCalm();
  useGSAP(
    () => {
      if (!ref.current || calm) return;
      const marked = ref.current.querySelectorAll('[data-stagger]');
      const items = marked.length ? marked : ref.current.children;
      gsap.from(items, {
        opacity: 0,
        y: 12,
        scale: 0.98,
        // docs/motion.md: crisp (slow token, 320 ms) and 50 ms apart.
        duration: 0.32,
        ease: 'power3.out',
        stagger: delay,
        clearProps: 'transform',
      });
    },
    { scope: ref, dependencies: [calm] },
  );
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
