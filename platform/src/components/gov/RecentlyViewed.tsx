'use client';

import { History } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { useLocalList } from '@/lib/local-store';

type Seen = { slug: string; name: string };
const KEY = 'inok:recent-programmes';

/** Remembers the programmes this member opened on this device (localStorage only, the latest five). Nothing leaves the browser. */
const isSeen = (x: unknown): x is Seen => typeof (x as Seen)?.slug === 'string' && typeof (x as Seen)?.name === 'string';

export function RememberProgramme({ slug, name }: Seen) {
  const [, setList] = useLocalList(KEY, isSeen);
  useEffect(() => {
    try {
      const list = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
      const prev: Seen[] = Array.isArray(list) ? list.filter(isSeen) : [];
      setList([{ slug, name }, ...prev.filter((x) => x.slug !== slug)].slice(0, 5));
    } catch { /* storage unavailable: nothing to remember */ }
  }, [slug, name, setList]);
  return null;
}

export function RecentList({ locale, title }: { locale: string; title: string }) {
  const [list] = useLocalList(KEY, isSeen);
  const items = list.slice(0, 5);
  if (!items.length) return null;
  return (
    <nav className="gdt-recent" aria-label={title}>
      <span className="gdt-recent-title"><History size={14} aria-hidden="true" /> {title}</span>
      <ul>
        {items.map((x) => (
          <li key={x.slug}><Link href={`/${locale}/business-help/${x.slug}`}>{x.name}</Link></li>
        ))}
      </ul>
    </nav>
  );
}
