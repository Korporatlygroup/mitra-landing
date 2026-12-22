// Language selector behaviour + remembered choice. Bahasa Melayu is the default (served at "/"); a returning visitor who chose another
// language is sent from "/" to it. An explicit language URL is never redirected.
const COOKIE = 'inok_lang';
const KNOWN = ['ms', 'en', 'ta', 'zh-Hans'];
const saved = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`))?.[1];
if (saved && saved !== 'ms' && KNOWN.includes(saved) && location.pathname === '/') location.replace(`/${saved}/${location.search}${location.hash}`);

const root = document.querySelector<HTMLElement>('[data-langfab]');
if (root) {
  const btn = root.querySelector<HTMLButtonElement>('.langfab__btn')!;
  const menu = root.querySelector<HTMLElement>('.langfab__menu')!;
  const items = () => [...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
  const set = (open: boolean) => {
    menu.dataset.state = open ? 'open' : 'closed';
    menu.toggleAttribute('inert', !open);
    btn.setAttribute('aria-expanded', String(open));
    if (open) (items().find((i) => i.getAttribute('aria-checked') === 'true') ?? items()[0])?.focus();
  };
  btn.addEventListener('click', () => set(menu.dataset.state !== 'open'));
  document.addEventListener('mousedown', (e) => { if (!root.contains(e.target as Node)) set(false); });
  document.addEventListener('keydown', (e) => {
    if (menu.dataset.state !== 'open') return;
    if (e.key === 'Escape') { set(false); btn.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const l = items();
      const i = l.indexOf(document.activeElement as HTMLElement);
      l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus();
    }
  });
  menu.addEventListener('click', (e) => {
    const code = (e.target as HTMLElement).closest<HTMLElement>('[data-lang]')?.dataset.lang;
    if (code) document.cookie = `${COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
  });
}
