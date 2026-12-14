import { Link } from '@/i18n/navigation';

/**
 * The INOK shop-and-arrow mark (public/brand/inok-mark.png) next to the INOK word. `inverted` is the admin version (the mark sits on a white tile).
 * A full http(s) `href` (the public website) is a plain link named by `label`; anything else is an in-app, locale-aware link.
 */
export default function Logo({ locale, inverted, small, href = '/', label }: { locale: string; inverted?: boolean; small?: boolean; href?: string; label?: string }) {
  const h = small ? 40 : 42;
  const className = `logo${inverted ? ' logo-inv' : ''}${small ? ' logo-sm' : ''}`;
  const body = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo-img" src="/brand/inok-mark.png" alt="" width={Math.round(h * 0.95)} height={h} decoding="async" />
      <span className="logo-word">INOK</span>
    </>
  );
  if (/^https?:\/\//i.test(href)) {
    return (
      <a href={href} className={className} aria-label={label} title={label}>
        {body}
      </a>
    );
  }
  return (
    <Link href={href} locale={locale} className={className}>
      {body}
    </Link>
  );
}
