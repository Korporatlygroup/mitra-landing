import type { LucideIcon } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { CSSProperties, ReactNode } from 'react';
import '@/components/opportunities/opportunities.css';
import './detail.css';
import { TypePhoto } from '@/components/opportunities/parts';
import Breadcrumbs, { type Crumb } from '@/components/shared/Breadcrumbs';
import { photoByKey, photoFor, photoSite } from '@/lib/opportunity-photos';
import { programmePhotoKey } from '@/lib/programme-photo-map';
import type { PublicOpportunityType } from '@/lib/public-opportunity';

export interface HeroFact {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}

/**
 * The top of a programme or opportunity page: breadcrumb, what it is and its status, the name and who offers it, the few facts that
 * decide whether to read on, and an illustrative licensed photograph with its credit. Facts are only those the source published.
 */
export default async function DetailHero({
  locale,
  crumbs,
  crumbsLabel,
  kindIcon: KindIcon,
  kindLabel,
  status,
  title,
  provider,
  providerIcon: ProviderIcon,
  providerLabel,
  facts,
  photoType,
  photoPath,
  photoText,
}: {
  locale: string;
  crumbs: Crumb[];
  crumbsLabel: string;
  kindIcon: LucideIcon;
  kindLabel: string;
  status?: ReactNode;
  title: string;
  provider?: string | null;
  providerIcon: LucideIcon;
  providerLabel: string;
  facts: HeroFact[];
  photoType: PublicOpportunityType;
  photoPath: string;
  photoText: string;
}) {
  const t = await getTranslations({ locale, namespace: 'gov.hub.d' });
  const photoKey = programmePhotoKey(photoPath);
  const photo = (photoKey ? photoByKey(photoKey) : null) ?? photoFor(photoType, photoPath, photoText);
  return (
    <>
      <Breadcrumbs label={crumbsLabel} items={crumbs} />
      <header className="gdt-hero gdt-in" data-testid="gdt-hero">
        <figure className="gdt-photo">
          <TypePhoto type={photoType} seed={photoPath} photoKey={photoKey} text={photoText} locale={locale} eager />
          {photo ? <figcaption>{t('photoCaption', { name: photo.photographer, site: photoSite(photo) })}</figcaption> : null}
        </figure>
        <div className="gdt-head">
          <p className="gdt-meta">
            <span className="gdt-kind">
              <KindIcon size={16} strokeWidth={1.9} aria-hidden="true" />
              {kindLabel}
            </span>
            {status}
          </p>
          <h1 className="gdt-title">{title}</h1>
          {provider ? (
            <p className="gdt-agency">
              <ProviderIcon size={16} strokeWidth={1.9} aria-hidden="true" />
              <span className="sr">{providerLabel}: </span>
              {provider}
            </p>
          ) : null}
          {facts.length ? (
            <dl className="gdt-facts">
              {facts.map((f) => (
                <div key={f.label} className="gdt-fact">
                  <dt>
                    <f.icon size={15} strokeWidth={1.9} aria-hidden="true" />
                    {f.label}
                  </dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </header>
    </>
  );
}

/** A titled section of the reading column. `i` staggers the entrance. */
export function GdtSection({ id, title, icon: Icon, i = 0, children }: { id: string; title: string; icon?: LucideIcon; i?: number; children: ReactNode }) {
  return (
    <section className="gdt-sec gdt-in" aria-labelledby={id} style={{ '--i': i + 1 } as CSSProperties}>
      <h2 id={id}>
        {Icon ? (
          <span className="gdt-sec-ico" aria-hidden="true">
            <Icon size={18} strokeWidth={1.9} />
          </span>
        ) : null}
        {title}
      </h2>
      {children}
    </section>
  );
}
