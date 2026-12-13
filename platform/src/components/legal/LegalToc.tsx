'use client';

import { useEffect, useState } from 'react';

/** Table of contents: sticky list on desktop with the current section highlighted, collapsed list on small screens. */
export default function LegalToc({ items, label }: { items: { id: string; title: string }[]; label: string }) {
  const [active, setActive] = useState<string | undefined>(items[0]?.id);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const update = () => {
      let current: string | undefined = items[0]?.id;
      for (const s of items) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= 140) current = s.id;
      }
      // The last sections may never reach the top of the window.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = items.at(-1)?.id;
      setActive(current);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [items]);

  const list = (
    <ol>
      {items.map((s, i) => (
        <li key={s.id}>
          <a href={`#${s.id}`} aria-current={active === s.id ? 'true' : undefined} onClick={() => setOpen(false)}>
            <span className="legal-num">{i + 1}.</span>
            <span>{s.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <details className="legal-toc legal-toc-small" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>{label}</summary>
        <nav aria-label={label}>{list}</nav>
      </details>
      <nav className="legal-toc legal-toc-wide" aria-label={label}>
        <p className="legal-side-title">{label}</p>
        {list}
      </nav>
    </>
  );
}
