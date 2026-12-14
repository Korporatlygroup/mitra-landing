'use client';

import { useTranslations } from 'next-intl';
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { switchOrgAction } from '@/app/[locale]/orgs/actions';
import AccountMenu from '@/components/AccountMenu';
import LocaleSwitcher from '@/components/LocaleSwitcher';
import Icon from '@/components/ui/Icon';
import Logo from '@/components/ui/Logo';
import { usePopover } from '@/components/ui/Overlay';
import { Link, usePathname } from '@/i18n/navigation';
import TabsNav from '@/components/shared/TabsNav';
import { currentKey, workTabKey, type CreateEntry, type NavGroup, type NavTab, type WorkTab } from '@/lib/nav';

export interface BellItem {
  id: string;
  label: string;
  /** What to do next. */
  sub: string;
  unread: boolean;
  when: string;
  href: string | null;
}
export interface ChromeLabels {
  create: string;
  createTitle: string;
  switchTitle: string;
  switchHint: string;
  current: string;
  bell: string;
  unread: string;
  seeAll: string;
  closeMenu: string;
  searchPlaceholder: string;
  addOrg: string;
  allOrgs: string;
  skip: string;
  newTag: string;
}
export interface ChromeProps {
  locale: string;
  /** Where the logo goes: the person's app home, or the console for staff. */
  homeHref: string;
  mainSiteUrl: string;
  initials: string;
  userName: string;
  userEmail: string;
  orgName: string | null;
  orgInitials: string;
  orgSub: string;
  orgs: { id: string; name: string; sub: string }[];
  activeOrgId: string | null;
  groups: NavGroup[];
  tabs: NavTab[];
  /** Sections of "Work", shown as tabs above the pages that belong to it. */
  work: WorkTab[];
  workLabel: string;
  create: CreateEntry[];
  unread: number;
  bell: BellItem[];
  labels: ChromeLabels;
  /** Collapsed state read from the cookie on the server, so the first paint already matches the person's choice (no flash, no reset on navigation). */
  initialCollapsed?: boolean;
  children: ReactNode;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
const PHONE = '(max-width: 899px)';

/** A disclosure: a button that shows a panel below it; Esc or a click outside closes it and focus goes back to the button. */
function Disclosure({ className, label, buttonClass, button, panelClass, children }: { className?: string; label?: string; buttonClass: string; button: ReactNode; panelClass: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const close = () => setOpen(false);
  const ref = usePopover(open, close);
  return (
    <div className={`pop-anchor${className ? ` ${className}` : ''}`} ref={ref}>
      <button type="button" className={buttonClass} aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((v) => !v)}>
        {button}
      </button>
      {open ? (
        <div id={id} className={panelClass}>
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

export default function WorkspaceChrome(p: ChromeProps) {
  const t = useTranslations();
  const path = usePathname();
  const L = p.labels;
  const [collapsed, setCollapsed] = useState(Boolean(p.initialCollapsed));
  const [mobileOpen, setMobileOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  // Close the phone drawer after navigating.
  const [seenPath, setSeenPath] = useState(path);
  if (seenPath !== path) {
    setSeenPath(path);
    setMobileOpen(false);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Phone drawer: modal while open (focus moves in, Tab stays inside, Esc closes, the rest of the page is inert, focus returns to the trigger).
  useEffect(() => {
    if (!mobileOpen) return;
    const trigger = document.activeElement as HTMLElement | null;
    const menuBtn = menuBtnRef.current;
    const node = sideRef.current;
    node?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMobileOpen(false);
        return;
      }
      if (e.key !== 'Tab' || !node) return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const a = items[0]!;
      const z = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    const mq = window.matchMedia(PHONE);
    const onResize = () => {
      if (!mq.matches) setMobileOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    mq.addEventListener('change', onResize);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      mq.removeEventListener('change', onResize);
      document.body.style.overflow = prev;
      (trigger && document.contains(trigger) ? trigger : menuBtn)?.focus();
    };
  }, [mobileOpen]);

  const toggle = () => {
    setCollapsed((c) => {
      // A cookie (not browser storage) so the server renders the same state on the next page: the menu changes only when the person clicks the toggle.
      document.cookie = `inok_sb=${c ? '0' : '1'}; path=/; max-age=31536000; samesite=lax`;
      return !c;
    });
  };
  const allItems = p.groups.flatMap((g) => g.items);
  const onKey = currentKey(path, allItems);
  const onTab = currentKey(path, p.tabs);
  const onWork = workTabKey(path, p.work);

  // The onboarding wizard has its own focused header: no menu, no top bar.
  if (/^\/orgs\/[^/]+\/business\/onboarding(\/|$)/.test(path)) return <>{p.children}</>;

  const orgSwitcher = (where: 'top' | 'drawer') =>
    p.orgName ? (
      <Disclosure
        className={where === 'top' ? 'org-top' : 'org-drawer'}
        buttonClass={where === 'top' ? 'org-btn org-btn-top' : 'org-btn-drawer'}
        panelClass={where === 'top' ? 'org-menu org-menu-top' : 'org-menu org-menu-drawer'}
        button={
          <>
            <span className="sr">{L.switchTitle}: </span>
            <span className="org-init" aria-hidden="true">
              {p.orgInitials}
            </span>
            <span className="orgtxt">
              <strong>{p.orgName}</strong>
              <small>{p.orgSub}</small>
            </span>
            <Icon name="chevron" size={16} />
          </>
        }
      >
        {(close) => (
          <>
            <p className="pop-title">{L.switchTitle}</p>
            <p className="pop-hint">{L.switchHint}</p>
            <ul className="pop-list">
              {p.orgs.map((o) => (
                <li key={o.id}>
                  <form action={switchOrgAction}>
                    <input type="hidden" name="orgId" value={o.id} />
                    <input type="hidden" name="locale" value={p.locale} />
                    <input type="hidden" name="from" value={path} />
                    <button type="submit" className="pi" aria-current={o.id === p.activeOrgId ? 'true' : undefined}>
                      <span className="org-init" aria-hidden="true">
                        {o.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="pi-txt">
                        <strong>{o.name}</strong>
                        <span className="mut">{o.id === p.activeOrgId ? `${o.sub} · ${L.current}` : o.sub}</span>
                      </span>
                      {o.id === p.activeOrgId ? <Icon name="check" size={18} /> : null}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
            <div className="pop-foot">
              <Link href="/orgs/new" className="pi" onClick={close}>
                <Icon name="plus" size={18} />
                <span>{L.addOrg}</span>
              </Link>
              <Link href="/orgs" className="pi" onClick={close}>
                <Icon name="grid" size={18} />
                <span>{L.allOrgs}</span>
              </Link>
            </div>
          </>
        )}
      </Disclosure>
    ) : (
      <Link href="/orgs/new" className={where === 'top' ? 'org-btn org-btn-top org-top' : 'org-btn-drawer org-drawer'}>
        <span className="org-init" aria-hidden="true">
          <Icon name="plus" size={18} />
        </span>
        <span className="orgtxt">
          <strong>{t('orgs.create')}</strong>
        </span>
      </Link>
    );

  return (
    <div className="ws-shell">
      <a className="skip-link ws-skip" href="#ws-content">
        {L.skip}
      </a>
      <header className="ws-top" inert={mobileOpen || undefined}>
        <div className="ws-top-inner">
          <button ref={menuBtnRef} type="button" className="ib ws-menu-btn" aria-label={t('ws.openMenu')} aria-expanded={mobileOpen} aria-controls="ws-side" onClick={() => setMobileOpen(true)}>
            <Icon name="menu" size={22} />
          </button>
          <button type="button" className="ib collapse-btn" aria-label={t('ws.collapse')} aria-pressed={collapsed} aria-controls="ws-side" onClick={toggle}>
            <Icon name="panel" size={22} />
          </button>
          <Logo locale={p.locale} small href={p.homeHref} />
          <form role="search" className="ws-search" action={`/${p.locale}/search`} method="get">
            <Icon name="search" size={18} />
            <label className="sr" htmlFor="ws-q">
              {t('ws.search')}
            </label>
            <input id="ws-q" ref={searchRef} type="search" name="q" maxLength={80} placeholder={L.searchPlaceholder} />
            <span className="kbd" aria-hidden="true">
              /
            </span>
          </form>
          <div className="ws-top-actions">
            {orgSwitcher('top')}
            {p.create.length > 0 ? (
              <Disclosure
                buttonClass="btn btn-gold btn-sm ws-create"
                panelClass="pop pop-create"
                button={
                  <>
                    <Icon name="plus" size={18} stroke={2.2} />
                    <span className="ws-create-lab">{L.create}</span>
                  </>
                }
              >
                {(close) => (
                  <>
                    <p className="pop-title">{L.createTitle}</p>
                    <ul className="pop-list">
                      {p.create.map((c) => (
                        <li key={c.key}>
                          <Link href={c.href} className="pi" onClick={close}>
                            <span className="pi-ico" aria-hidden="true">
                              <Icon name={c.icon} size={18} />
                            </span>
                            <span className="pi-txt">
                              <strong>{c.title}</strong>
                              <span className="mut">{c.sub}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Disclosure>
            ) : null}
            <Disclosure
              buttonClass="ib bell-btn"
              label={L.bell}
              panelClass="pop pop-bell"
              button={
                <>
                  <Icon name="bell" size={22} />
                  {p.unread > 0 ? (
                    <span className="bell-count" aria-hidden="true">
                      {p.unread > 9 ? '9+' : p.unread}
                    </span>
                  ) : null}
                </>
              }
            >
              {(close) => (
                <>
                  <div className="pop-head">
                    <strong>{t('ws.notifications')}</strong>
                    <span className="mut">{L.unread}</span>
                  </div>
                  <ul className="pop-list">
                    {p.bell.map((b) => {
                      const body = (
                        <>
                          <span className={`bell-dot-i${b.unread ? ' on' : ''}`} aria-hidden="true" />
                          <span className="pi-txt">
                            <strong>
                              {b.unread ? <span className="sr">{L.newTag}: </span> : null}
                              {b.label}
                            </strong>
                            <span className="mut">{b.sub}</span>
                            <span className="pi-when">{b.when}</span>
                          </span>
                        </>
                      );
                      return (
                        <li key={b.id}>
                          {b.href ? (
                            <Link href={b.href} className="pi" onClick={close}>
                              {body}
                            </Link>
                          ) : (
                            <div className="pi">{body}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <Link href="/notifications" className="pi pop-all" onClick={close}>
                    {L.seeAll}
                  </Link>
                </>
              )}
            </Disclosure>
            <AccountMenu initials={p.initials} name={p.userName} email={p.userEmail} variant="workspace" mainSiteUrl={p.mainSiteUrl} language={<Suspense fallback={null}><LocaleSwitcher /></Suspense>} />
          </div>
        </div>
      </header>

      <div className="ws-body">
        {mobileOpen ? <button type="button" className="scrim" aria-label={L.closeMenu} tabIndex={-1} onClick={() => setMobileOpen(false)} /> : null}
        <aside
          id="ws-side"
          ref={sideRef}
          className={`ws-side${collapsed ? ' mini' : ''}${mobileOpen ? ' open' : ''}`}
          role={mobileOpen ? 'dialog' : undefined}
          aria-modal={mobileOpen || undefined}
          aria-label={mobileOpen ? t('ws.workspace') : undefined}
        >
          <div className="ws-drawer-head">
            <Logo locale={p.locale} small href={p.homeHref} />
            <button type="button" className="ib" aria-label={L.closeMenu} data-autofocus onClick={() => setMobileOpen(false)}>
              <Icon name="x" size={22} />
            </button>
          </div>
          <div className="ws-drawer-org">{orgSwitcher('drawer')}</div>
          <nav aria-label={t('ws.workspace')} className="ws-nav">
            {p.groups.map((g) => (
              <div key={g.key} className="sgrp">
                <p className="sg" id={`sg-${g.key}`}>
                  {g.label}
                </p>
                <ul aria-labelledby={`sg-${g.key}`}>
                  {g.items.map((i) => (
                    <li key={i.key}>
                      <Link
                        href={i.href}
                        className="sl"
                        aria-current={onKey === i.key ? 'page' : undefined}
                        title={collapsed ? i.label : undefined}
                        aria-label={collapsed ? (i.count ? `${i.label} (${i.count})` : i.label) : undefined}
                      >
                        <Icon name={i.icon} size={20} />
                        <span className="lab">{i.label}</span>
                        {i.count ? <span className="cnt">{i.count > 99 ? '99+' : i.count}</span> : null}
                        {i.count && collapsed ? <span className="cnt-dot" aria-hidden="true" /> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {/* The way out to the website, named so it cannot be taken for the dashboard's "Home". */}
            <div className="sgrp">
              <a href={p.mainSiteUrl} className="sl" title={collapsed ? t('common.mainSite') : undefined} aria-label={collapsed ? t('common.mainSite') : undefined}>
                <Icon name="globe" size={20} />
                <span className="lab">{t('common.mainSite')}</span>
              </a>
            </div>
          </nav>
        </aside>

        <div className="ws-main" id="ws-content" tabIndex={-1} inert={mobileOpen || undefined}>
          {onWork ? (
            <div className="work-tabs">
              <TabsNav label={p.workLabel} items={p.work.map((w) => ({ href: w.href, label: w.label, count: w.count, active: w.key === onWork }))} />
            </div>
          ) : null}
          {p.children}
        </div>
      </div>

      <nav className="tabbar" aria-label={t('ws.tabs')} inert={mobileOpen || undefined}>
        {p.tabs.map((i) => (
          <Link key={i.key} href={i.href} aria-current={onTab === i.key ? 'page' : undefined}>
            <Icon name={i.icon} size={20} />
            <span>{i.label}</span>
          </Link>
        ))}
        <button type="button" aria-expanded={mobileOpen} aria-controls="ws-side" onClick={() => setMobileOpen(true)}>
          <Icon name="menu" size={20} />
          <span>{t('ws.tabMore')}</span>
        </button>
      </nav>
    </div>
  );
}
