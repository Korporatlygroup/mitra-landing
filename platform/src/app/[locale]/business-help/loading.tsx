import { getTranslations } from 'next-intl/server';
import { SkeletonCards } from '@/components/shared/Skeleton';

export default async function Loading() {
  const t = await getTranslations('gov');
  return <SkeletonCards label={t('hub.loading')} />;
}
