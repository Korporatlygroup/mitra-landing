// The list pages stream behind this skeleton. The detail pages ([slug], opportunities/[kind]/[id]) are deliberately outside this group:
// a boundary above them would send the response before a missing record is known, so an unknown address would not be a real 404.
import { getTranslations } from 'next-intl/server';
import { SkeletonCards } from '@/components/shared/Skeleton';

export default async function Loading() {
  const t = await getTranslations('gov');
  return <SkeletonCards label={t('hub.loading')} />;
}
