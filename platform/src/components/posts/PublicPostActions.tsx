'use client';

import { useLocale, useTranslations } from 'next-intl';
import ShareButton from '@/components/business/ShareButton';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import ReportPost from './ReportPost';

/** Share, Message business and Report under a public post. */
export default function PublicPostActions({ postId, slug, name, accepting, signedIn, next }: { postId: string; slug: string | null; name: string; accepting: boolean; signedIn: boolean; next: string }) {
  const t = useTranslations('postsView');
  const locale = useLocale();
  return (
    <>
      <ShareButton title={name} path={`/${locale}/posts/${postId}`} />
      {slug && accepting ? (
        <Link className="btn btn-secondary btn-sm" href={`/directory/${slug}/message`} prefetch={false} data-testid="post-message">
          <Icon name="message" size={16} />
          {t('message')}
        </Link>
      ) : null}
      <ReportPost postId={postId} signedIn={signedIn} next={next} />
    </>
  );
}
