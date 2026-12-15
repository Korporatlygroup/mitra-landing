'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import 'driver.js/dist/driver.css';
import Dialog from '@/components/ui/Dialog';
import { saveGuideProgressAction } from '@/server/guide-actions';

interface Step { route: string | null; target: string | null; title: string; body: string }
interface Tour { key: string; version: number; orgId: string | null; steps: Step[] }
interface Labels { welcomeTitle: string; welcomeBody: string; start: string; explore: string; close: string; next: string; prev: string; done: string; progress: string }

const STORE = 'inok_tour';
const SEEN = 'inok_welcome_seen';
export const START_EVENT = 'inok:start-tour';

const waitFor = (selector: string, ms: number) =>
  new Promise<Element | null>((resolve) => {
    const t0 = Date.now();
    const tick = () => {
      const el = document.querySelector(selector);
      if (el) return resolve(el);
      if (Date.now() - t0 > ms) return resolve(null);
      setTimeout(tick, 150);
    };
    tick();
  });

/**
 * Welcome dialog and product tours (Driver.js, loaded only when a tour starts). Guidance never blocks: every step can be closed, nothing is
 * submitted, a missing target is skipped, and any failure is swallowed. Progress is kept in sessionStorage across pages and saved to the
 * database (guide_progress) as a convenience.
 */
export default function GuideProvider({ locale, welcomeSeen, hasOrg, tour, welcomeVersion, labels }: { locale: string; welcomeSeen: boolean; hasOrg: boolean; tour: Tour | null; welcomeVersion: number; labels: Labels }) {
  const router = useRouter();
  const pathname = usePathname();
  const [welcome, setWelcome] = useState(false);
  const [live, setLive] = useState('');
  const running = useRef(false);
  const destroy = useRef<(() => void) | null>(null);
  const home = `/${locale}`;

  const save = useCallback((guide: string, org: string | null, version: number, status: 'dismissed' | 'started' | 'skipped' | 'completed', step: number) => {
    void saveGuideProgressAction({ guide, org, version, status, step }).catch(() => undefined);
  }, []);

  const pathOf = useCallback((s: Step | undefined) => (s?.route ? (s.route === '/' ? home : `${home}${s.route}`) : null), [home]);

  const run = useCallback(
    async (index: number, dir: 1 | -1 = 1, missed = 0): Promise<void> => {
      if (!tour || running.current) return;
      try {
        const step = tour.steps[index];
        if (!step) return;
        if (document.querySelector('dialog[open]')) return; // never over a dialog
        const target = step.target ? await waitFor(step.target, 5000) : null;
        if (step.target && !target) {
          // Missing element: skip it (two in a row end the tour quietly).
          if (missed >= 1 || !tour.steps[index + dir]) return endTour('skipped', index);
          return go(index + dir, dir, missed + 1);
        }
        const { driver } = await import('driver.js');
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const n = tour.steps.length;
        const last = index === n - 1;
        running.current = true;
        sessionStorage.setItem(STORE, JSON.stringify({ key: tour.key, step: index }));
        save(tour.key, tour.orgId, tour.version, 'started', index);
        const progress = labels.progress.replace('{current}', String(index + 1)).replace('{total}', String(n));
        setLive(`${progress}: ${step.title}`);
        const d = driver({
          animate: !reduce,
          smoothScroll: !reduce,
          allowClose: true,
          overlayClickBehavior: 'close',
          disableActiveInteraction: true,
          stagePadding: 6,
          popoverClass: 'inok-tour',
          // One real step between two placeholders, so Back and Next are both enabled whatever the position in the tour.
          steps: [
            { popover: { title: '' } },
            {
              element: target ?? undefined,
              popover: {
                title: step.title,
                description: `${step.body}<p class="inok-tour-progress">${progress}</p>`,
                side: 'bottom',
                align: 'start',
                showButtons: index > 0 ? ['previous', 'next', 'close'] : ['next', 'close'],
                nextBtnText: last ? labels.done : labels.next,
                doneBtnText: last ? labels.done : labels.next,
                prevBtnText: labels.prev,
                closeBtnLabel: labels.close,
                onNextClick: () => { d.destroy(); running.current = false; if (last) endTour('completed', index); else go(index + 1, 1); },
                onDoneClick: () => { d.destroy(); running.current = false; if (last) endTour('completed', index); else go(index + 1, 1); },
                onPrevClick: () => { d.destroy(); running.current = false; go(index - 1, -1); },
                onCloseClick: () => { d.destroy(); running.current = false; endTour('skipped', index); },
              },
            },
            { popover: { title: '' } },
          ],
        });
        destroy.current = () => { try { d.destroy(); } catch { /* ignore */ } running.current = false; };
        d.drive(1);
      } catch {
        running.current = false; // guidance must never break the page
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tour, labels, save],
  );

  function endTour(status: 'skipped' | 'completed', index: number) {
    sessionStorage.removeItem(STORE);
    if (tour) save(tour.key, tour.orgId, tour.version, status, index);
    setLive('');
  }

  function go(index: number, dir: 1 | -1, missed = 0) {
    if (!tour || index < 0 || index >= tour.steps.length) return;
    const p = pathOf(tour.steps[index]);
    sessionStorage.setItem(STORE, JSON.stringify({ key: tour.key, step: index }));
    if (p && p !== window.location.pathname) router.push(p);
    else void run(index, dir, missed);
  }

  // Resume after a page change; show the welcome dialog once, on Home only.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const raw = sessionStorage.getItem(STORE);
      if (raw && tour) {
        const a = JSON.parse(raw) as { key: string; step: number };
        const step = tour.steps[a.step];
        if (a.key === tour.key && step && (pathOf(step) === null || pathOf(step) === pathname)) timer = setTimeout(() => void run(a.step), 0);
        return;
      }
      // Browser-only state (sessionStorage) is read after hydration, so this is the one place the dialog is opened.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (!welcomeSeen && pathname === home && !sessionStorage.getItem(SEEN)) setWelcome(true);
    } catch { /* storage unavailable: no guidance */ }
    return () => { clearTimeout(timer); destroy.current?.(); };
  }, [pathname, tour, welcomeSeen, home, run, pathOf]);

  useEffect(() => {
    const start = () => { destroy.current?.(); go(0, 1); };
    window.addEventListener(START_EVENT, start);
    return () => window.removeEventListener(START_EVENT, start);
  });

  const answer = (begin: boolean) => {
    setWelcome(false);
    try { sessionStorage.setItem(SEEN, '1'); } catch { /* ignore */ }
    save('welcome', null, welcomeVersion, begin ? 'completed' : 'dismissed', 0);
    if (begin && hasOrg && tour) go(0, 1);
  };

  return (
    <>
      <div className="sr" role="status" aria-live="polite">{live}</div>
      <Dialog open={welcome} onClose={() => answer(false)} title={labels.welcomeTitle} closeLabel={labels.close}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => answer(false)}>{labels.explore}</button><button type="button" className="btn btn-primary" onClick={() => answer(true)}>{labels.start}</button></>}>
        <p>{labels.welcomeBody}</p>
      </Dialog>
    </>
  );
}
