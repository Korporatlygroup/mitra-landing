import { getTranslations } from 'next-intl/server';
import { CopyButton, ShareBar } from '@/components/insights/ShareBar';
import { coverUrl, type socialKit } from '@/lib/insights';

/** Publish-ready text for the marketing team to review and post by hand. Nothing is posted automatically. */
export default async function SocialKit({ locale, kit, cover }: { locale: string; kit: ReturnType<typeof socialKit>; cover: string }) {
  const t = await getTranslations({ locale, namespace: 'news2.hubAdmin' });
  const h = await getTranslations({ locale, namespace: 'news2.hub' });
  const image = coverUrl(cover);
  const rows = [
    { key: 'url', label: t('kitUrl'), value: kit.url },
    { key: 'title', label: t('kitTitle'), value: kit.title },
    { key: 'summary', label: t('socialSummary'), value: kit.short },
    { key: 'linkedin', label: 'LinkedIn', value: kit.captions.linkedin },
    { key: 'facebook', label: 'Facebook', value: kit.captions.facebook },
    { key: 'instagram', label: 'Instagram', value: kit.captions.instagram },
    { key: 'hashtags', label: t('kitHashtags'), value: kit.hashtags },
    { key: 'campaign', label: t('kitCampaign'), value: Object.values(kit.links).join('\n') },
  ];
  return (
    <section style={{ maxWidth: '46rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 style={{ marginBottom: 0 }}>{t('kit')}</h2>
      <p className="hint">{t('kitHint')}</p>
      {rows.map((r) => (
        <div key={r.key} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong>{r.label}</strong>
          <span style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{r.value}</span>
          <span>
            <CopyButton text={r.value} label={`${h('copy')}: ${r.label}`} copied={h('copied')} />
          </span>
        </div>
      ))}
      <ShareBar url={kit.links.linkedin} title={kit.title} labels={{ share: h('share'), copy: h('copyLink'), copied: h('copied') }} />
      {image ? (
        <a className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }} href={image} target="_blank" rel="noopener">
          {t('kitImage')}
        </a>
      ) : null}
    </section>
  );
}
