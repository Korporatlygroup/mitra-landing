'use client';

import { useEffect } from 'react';

/** Reveals `[data-reveal]` elements inside `.mem` once as they scroll into view (below-the-fold ones only; anything visible at load stays as rendered). */
export default function MemMotion() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    document.querySelectorAll<HTMLElement>('.mem [data-reveal]').forEach((el) => {
      if (el.getBoundingClientRect().top < innerHeight) return;
      el.classList.add('is-pre');
      io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return null;
}
