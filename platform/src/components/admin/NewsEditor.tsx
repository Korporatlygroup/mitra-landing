'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useFormStatus } from 'react-dom';
import { saveNewsPostAction } from '@/app/[locale]/admin/news/actions';
import ConditionBuilder from '@/components/admin/ConditionBuilder';
import ImagePicker from '@/components/admin/ImagePicker';
import type { ConditionSet } from '@/lib/conditions';
import { FormMessage, useRestoringAction } from '@/components/ActionForm';
import { coverUrl, illustrationUrl } from '@/lib/insights';
import type { NewsCategory } from '@/server/services/news';

export interface EditorPost {
  id: string | null;
  version: number | null;
  title: string;
  summary: string;
  body: string;
  category: NewsCategory;
  language: 'en' | 'ta' | 'ms';
  deadline_on: string;
  publish_at: string;
  source_url: string;
  publisher: string;
  source_published_on: string;
  retrieved_on: string;
  sectors: string[];
  states: string[];
  tags?: string[];
  status: 'draft' | 'in_review' | 'published' | 'archived' | 'new';
  keywords?: string[];
  markets?: string[];
  featured?: boolean;
  social_summary?: string;
  business_slug?: string;
  consent_confirmed?: boolean;
  cover_path?: string;
  programme_ids?: string[];
  conditions?: ConditionSet | null;
  notify_matches?: boolean;
  cover_alt?: string;
  cover_caption?: string;
  cover_credit?: string;
  video_url?: string;
  event_starts_on?: string;
  event_ends_on?: string;
  event_venue?: string;
  event_organiser?: string;
  event_fee?: string;
  event_url?: string;
}

function Btn({ intent, kind, children }: { intent: string; kind: 'primary' | 'secondary' | 'danger'; children: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="intent" value={intent} className={`btn btn-${kind}`} disabled={pending} aria-busy={pending}>
      {children}
    </button>
  );
}

/** Editor for one news post: text, category, language, deadline, who it is for, and publish / schedule / draft / archive. */
export default function NewsEditor({ post, categories, states, sectorLabels, programmes, markets, canPublish }: { post: EditorPost; categories: { value: NewsCategory; label: string }[]; states: string[]; sectorLabels: { slug: string; label: string }[]; programmes: { id: string; name: string }[]; markets: { value: string; label: string }[]; canPublish: boolean }) {
  const hub = useTranslations('news2.hubAdmin');
  const t = useTranslations('news2.admin');
  const topic = useTranslations('news2');
  const c = useTranslations('common');
  const locale = useLocale();
  const [state, action, formRef] = useRestoringAction(saveNewsPostAction);
  return (
    <form ref={formRef} action={action} className="form form-wide" style={{ maxWidth: '46rem' }}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={post.id ?? ''} />
      <input type="hidden" name="version" value={post.version ?? ''} />
      <div className="field">
        <label htmlFor="np-title">{t('fTitle')}</label>
        <input id="np-title" name="title" type="text" required minLength={3} maxLength={160} defaultValue={post.title} />
      </div>
      <div className="field">
        <label htmlFor="np-summary">{t('fSummary')}</label>
        <textarea id="np-summary" name="summary" rows={2} required minLength={10} maxLength={400} defaultValue={post.summary} />
      </div>
      <div className="field">
        <label htmlFor="np-body">{t('fBody')}</label>
        <textarea id="np-body" name="body" rows={14} required minLength={10} maxLength={20000} defaultValue={post.body} aria-describedby="np-body-hint" />
        <p className="hint" id="np-body-hint">{hub('bodyHint')}</p>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <div className="field" style={{ flex: '1 1 200px' }}>
          <label htmlFor="np-cat">{t('fCategory')}</label>
          <select id="np-cat" name="category" defaultValue={post.category}>
            {categories.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: '1 1 200px' }}>
          <label htmlFor="np-lang">{t('fLanguage')}</label>
          <select id="np-lang" name="language" defaultValue={post.language}>
            <option value="en">{c('langEnFull')}</option>
            <option value="ta">{c('langTaFull')}</option>
            <option value="ms">{c('langMsFull')}</option>
          </select>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <div className="field" style={{ flex: '1 1 200px' }}>
          <label htmlFor="np-deadline">{t('fDeadline')}</label>
          <input id="np-deadline" name="deadline_on" type="date" defaultValue={post.deadline_on} />
        </div>
        <div className="field" style={{ flex: '1 1 240px' }}>
          <label htmlFor="np-pub">{t('fPublishAt')}</label>
          <input id="np-pub" name="publish_at" type="datetime-local" defaultValue={post.publish_at} />
        </div>
      </div>
      <ImagePicker id="np-cover" name="cover" label={hub('cover')} hint={hub('coverHint')} crop />
      <figure style={{ margin: 0, maxWidth: '24rem' }} data-testid="np-cover-current">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={coverUrl(post.cover_path) ?? illustrationUrl(post.category)} alt={post.cover_path ? (post.cover_alt ?? '') : ''} width={1600} height={900} style={{ width: '100%', height: 'auto', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 12 }} />
        <figcaption className="hint">{post.cover_path ? [hub('currentCover'), post.cover_credit].filter(Boolean).join(' · ') : hub('noCover')}</figcaption>
      </figure>
      {post.cover_path ? (
        <label className="radio">
          <input type="checkbox" name="remove_cover" value="1" />
          {hub('removeCover')}
        </label>
      ) : null}
      {(
        [
          ['cover_alt', 200, hub('coverAlt')],
          ['cover_caption', 200, hub('coverCaption')],
          ['cover_credit', 160, hub('coverCredit')],
        ] as const
      ).map(([name, max, label]) => (
        <div className="field" key={name}>
          <label htmlFor={`np-${name}`}>{label}</label>
          <input id={`np-${name}`} name={name} type="text" maxLength={max} defaultValue={post[name]} />
        </div>
      ))}
      <div className="field">
        <label htmlFor="np-video">{hub('video')}</label>
        <input id="np-video" name="video_url" type="url" maxLength={200} placeholder="https://www.youtube.com/watch?v=" defaultValue={post.video_url} />
      </div>
      <details open={post.category === 'trade_fairs' || post.category === 'training' || Boolean(post.event_starts_on)}>
        <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontWeight: 700 }}>{hub('eventTitle')}</summary>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: '1 1 200px' }}>
            <label htmlFor="np-estart">{hub('eventStart')}</label>
            <input id="np-estart" name="event_starts_on" type="date" defaultValue={post.event_starts_on} />
          </div>
          <div className="field" style={{ flex: '1 1 200px' }}>
            <label htmlFor="np-eend">{hub('eventEnd')}</label>
            <input id="np-eend" name="event_ends_on" type="date" defaultValue={post.event_ends_on} />
          </div>
        </div>
        {(
          [
            ['event_venue', 200, hub('venue'), 'text'],
            ['event_organiser', 120, hub('organiser'), 'text'],
            ['event_fee', 80, hub('fee'), 'text'],
            ['event_url', 500, hub('eventUrl'), 'url'],
          ] as const
        ).map(([name, max, label, type]) => (
          <div className="field" key={name}>
            <label htmlFor={`np-${name}`}>{label}</label>
            <input id={`np-${name}`} name={name} type={type} maxLength={max} defaultValue={post[name]} />
          </div>
        ))}
      </details>
      <div className="field">
        <label htmlFor="np-keywords">{hub('keywords')}</label>
        <input id="np-keywords" name="keywords" type="text" maxLength={400} defaultValue={(post.keywords ?? []).join(', ')} aria-describedby="np-keywords-hint" />
        <p className="hint" id="np-keywords-hint">{hub('keywordsHint')}</p>
      </div>
      <div className="field">
        <label htmlFor="np-social">{hub('socialSummary')}</label>
        <textarea id="np-social" name="social_summary" rows={2} maxLength={280} defaultValue={post.social_summary} />
      </div>
      <label className="radio">
        <input type="checkbox" name="featured" value="1" defaultChecked={post.featured} />
        {hub('featured')}
      </label>
      <fieldset>
        <legend>{hub('programmes')}</legend>
        <p className="hint">{hub('programmesHint')}</p>
        {programmes.length === 0 ? <p className="hint">{hub('noProgrammes')}</p> : null}
        <div style={{ maxHeight: '14rem', overflowY: 'auto' }}>
          {programmes.map((g) => (
            <label key={g.id} className="radio" style={{ cursor: 'pointer' }}>
              <input type="checkbox" name="programme_ids" value={g.id} defaultChecked={post.programme_ids?.includes(g.id)} />
              {g.name}
            </label>
          ))}
        </div>
      </fieldset>
      <ConditionBuilder initial={post.conditions ?? null} />
      <label className="radio">
        <input type="checkbox" name="notify_matches" value="1" defaultChecked={post.notify_matches} />
        {hub('notifyMatches')}
      </label>
      <fieldset>
        <legend>{hub('story')}</legend>
        <div className="field">
          <label htmlFor="np-business">{hub('businessSlug')}</label>
          <input id="np-business" name="business_slug" type="text" maxLength={100} pattern="[a-z0-9\-]{2,100}" defaultValue={post.business_slug} />
        </div>
        <label className="radio">
          <input type="checkbox" name="consent_confirmed" value="1" defaultChecked={post.consent_confirmed} />
          {hub('consent')}
        </label>
      </fieldset>
      <fieldset>
        <legend>{hub('markets')}</legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(11rem, 1fr))', gap: 4 }}>
          {markets.map((m) => (
            <label key={m.value} className="radio" style={{ cursor: 'pointer' }}>
              <input type="checkbox" name="markets" value={m.value} defaultChecked={post.markets?.includes(m.value)} />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('fSourceTitle')}</legend>
        <p className="hint">{t('fSourceHint')}</p>
        <div className="field">
          <label htmlFor="np-publisher">{t('fPublisher')}</label>
          <input id="np-publisher" name="publisher" type="text" maxLength={120} defaultValue={post.publisher} />
        </div>
        <div className="field">
          <label htmlFor="np-srcurl">{t('fSourceUrl')}</label>
          <input id="np-srcurl" name="source_url" type="url" maxLength={500} placeholder="https://" defaultValue={post.source_url} />
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div className="field" style={{ flex: '1 1 200px' }}>
            <label htmlFor="np-srcdate">{t('fSourceDate')}</label>
            <input id="np-srcdate" name="source_published_on" type="date" defaultValue={post.source_published_on} />
          </div>
          <div className="field" style={{ flex: '1 1 200px' }}>
            <label htmlFor="np-retrieved">{t('fRetrievedOn')}</label>
            <input id="np-retrieved" name="retrieved_on" type="date" defaultValue={post.retrieved_on} />
          </div>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('fTags')}</legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(14rem, 1fr))', gap: 4 }}>
          {(['equipment', 'financing', 'trade_fairs', 'ai_adoption', 'international'] as const).map((k) => (
            <label key={k} className="radio" style={{ cursor: 'pointer' }}>
              <input type="checkbox" name="tags" value={k} defaultChecked={post.tags?.includes(k)} />
              {topic(({ equipment: 'topicEquipment', financing: 'topicFinancing', trade_fairs: 'topicTradeFairs', ai_adoption: 'topicAi', international: 'topicInternational' } as const)[k])}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('fSectors')}</legend>
        <p className="hint">{t('allHint')}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(14rem, 1fr))', gap: 4 }}>
          {sectorLabels.map((s) => (
            <label key={s.slug} className="radio" style={{ cursor: 'pointer' }}>
              <input type="checkbox" name="sectors" value={s.slug} defaultChecked={post.sectors.includes(s.slug)} />
              {s.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('fStates')}</legend>
        <p className="hint">{t('allHint')}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(11rem, 1fr))', gap: 4 }}>
          {states.map((s) => (
            <label key={s} className="radio" style={{ cursor: 'pointer' }}>
              <input type="checkbox" name="states" value={s} defaultChecked={post.states.includes(s)} />
              {s}
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage state={state} />
      <div className="btn-row">
        <Btn intent="save" kind="secondary">
          {t('save')}
        </Btn>
        {post.status !== 'published' ? (
          <Btn intent="review" kind={canPublish ? 'secondary' : 'primary'}>
            {hub('sendForReview')}
          </Btn>
        ) : null}
        {canPublish ? (
          <Btn intent="publish" kind="primary">
            {t('publish')}
          </Btn>
        ) : null}
        {post.status === 'published' && canPublish ? (
          <Btn intent="draft" kind="secondary">
            {t('unpublish')}
          </Btn>
        ) : null}
        {post.id && post.status !== 'archived' && (canPublish || post.status !== 'published') ? (
          <Btn intent="archive" kind="danger">
            {t('archive')}
          </Btn>
        ) : null}
      </div>
    </form>
  );
}
