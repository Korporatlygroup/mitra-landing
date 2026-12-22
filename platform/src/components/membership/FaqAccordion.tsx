'use client';

import { useEffect, useId, useRef, useState } from 'react';

interface Group { id: string; title: string; items: { id: string; q: string; a: string }[] }

/**
 * Accessible accordion (shadcn/ui Accordion pattern, single + collapsible): header buttons with aria-expanded/aria-controls,
 * arrow/Home/End keys move focus, animated plus/minus, panel height+opacity transition. Questions reveal with a stagger when
 * the section scrolls into view. All motion is CSS and switched off by prefers-reduced-motion.
 */
export default function FaqAccordion({ groups }: { groups: Group[] }) {
  const base = useId();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const move = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const btns = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('button.faq-trigger') ?? []);
    const i = btns.indexOf(e.currentTarget);
    const next = e.key === 'ArrowDown' ? btns[(i + 1) % btns.length] : e.key === 'ArrowUp' ? btns[(i - 1 + btns.length) % btns.length] : e.key === 'Home' ? btns[0] : e.key === 'End' ? btns[btns.length - 1] : null;
    if (next) { e.preventDefault(); next.focus(); }
  };
  let n = 0;
  return (
    <div className="faq-acc" ref={root} data-seen={seen ? 'true' : 'false'}>
      {groups.map((g) => (
        <section key={g.id} className="faq-group" aria-labelledby={`${base}-${g.id}`}>
          <h3 id={`${base}-${g.id}`} className="faq-gh">{g.title}</h3>
          {g.items.map((it) => {
            const isOpen = open === it.id;
            const delay = Math.min(n++, 14) * 45;
            return (
              <div key={it.id} className="faq-item" data-state={isOpen ? 'open' : 'closed'} style={{ transitionDelay: seen ? `${delay}ms` : '0ms' }}>
                <h4>
                  <button type="button" className="faq-trigger" id={`${base}-${it.id}-t`} aria-expanded={isOpen} aria-controls={`${base}-${it.id}-p`} onKeyDown={move} onClick={() => setOpen(isOpen ? null : it.id)}>
                    <span>{it.q}</span>
                    <span className="faq-pm" aria-hidden="true"><i /><i /></span>
                  </button>
                </h4>
                <div className="faq-panel" id={`${base}-${it.id}-p`} role="region" aria-labelledby={`${base}-${it.id}-t`} inert={!isOpen}>
                  <div><p>{it.a}</p></div>
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
