'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { signOutAction } from '@/app/[locale]/account/actions';
import { Link } from '@/i18n/navigation';
import Icon, { type IconName } from './ui/Icon';
import { usePopover } from './ui/Overlay';
import UserAvatar from './ui/UserAvatar';

interface Props {
  initials: string;
  /** The person's own id when they have a profile picture. */
  avatarUserId?: string | null;
  name?: string;
  email?: string;
  language?: ReactNode;
  /** 'workspace': the side menu already lists the pages, so the menu keeps to the account. 'public': no side menu there, so it also lists the pages. */
  variant?: 'public' | 'workspace';
  /** The public website, offered as a clear way out of the app. */
  mainSiteUrl: string;
}

/** Avatar button that opens the account menu (arrow keys, Home and End move between entries; Esc closes and returns to the button). */
export default function AccountMenu({ initials, avatarUserId, name, email, language, variant = 'public', mainSiteUrl }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const ref = usePopover(open, () => setOpen(false));
  const entries = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? (at + 1) % all.length : e.key === 'ArrowUp' ? (at - 1 + all.length) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    all[to]?.focus();
  };
  const item = (href: string, icon: IconName, label: string) => (
    <Link role="menuitem" className="pi" href={href} onClick={() => setOpen(false)}>
      <Icon name={icon} size={18} />
      <span>{label}</span>
    </Link>
  );
  return (
    <div className="pop-anchor" ref={ref}>
      <button type="button" className="ib acct-btn" aria-label={t('ws.accountMenu')} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)}>
        {avatarUserId ? <UserAvatar userId={avatarUserId} name={name || initials} has size={38} /> : <span className="av" data-i={initials} aria-hidden="true" />}
      </button>
      {open ? (
        <div className="pop pop-account">
          {name ? (
            <div className="pop-head pop-who">
              <strong>{name}</strong>
              {email && email !== name ? <span className="mut">{email}</span> : null}
            </div>
          ) : null}
          {language ? <div className="pop-lang">{language}</div> : null}
          <div ref={menu} role="menu" aria-label={t('ws.accountMenu')} tabIndex={-1} onKeyDown={onKeyDown}>
            {item('/account', 'settings', t('ws.menu.settings'))}
            {variant === 'public' ? (
              <>
                {item('/requests', 'board', t('nav.requests'))}
                {item('/catalogue/saved', 'box', t('p5buyer.nav.saved'))}
                {item('/catalogue/requests', 'list', t('p5buyer.nav.requests'))}
                {item('/sourcing', 'search', t('p6.nav'))}
              </>
            ) : null}
            {item('/orgs', 'store', t('nav.organisations'))}
            {variant === 'public' ? item('/notifications', 'bell', t('nav.notifications')) : item('/complaints', 'help', t('ws.menu.helpComplaints'))}
            <a role="menuitem" className="pi" href={mainSiteUrl}>
              <Icon name="globe" size={18} />
              <span>{t('common.mainSite')}</span>
            </a>
            <form action={signOutAction}>
              <input type="hidden" name="locale" value={locale} />
              <button type="submit" role="menuitem" className="pi">
                <Icon name="logout" size={18} />
                <span>{t('nav.signOut')}</span>
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
