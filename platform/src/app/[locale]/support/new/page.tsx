import { getTranslations } from 'next-intl/server';
import PageHeader from '@/components/shared/PageHeader';
import SupportForm from '@/components/support/SupportForm';
import { pageTitle } from '@/lib/metadata';
import { SUPPORT_AREAS, SUPPORT_KINDS, type SupportArea, type SupportKind } from '@/lib/support';
import { requireSession } from '@/server/session';
import { getWorkspace } from '@/server/workspace';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props) {
  return pageTitle((await params).locale, 'support.title');
}

export default async function NewTicketPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const kind = SUPPORT_KINDS.includes(sp.type as SupportKind) ? (sp.type as SupportKind) : 'problem';
  const area = SUPPORT_AREAS.includes(sp.area as SupportArea) ? (sp.area as SupportArea) : '';
  // A reference from the error page: digits and letters only.
  const errorRef = typeof sp.error === 'string' && /^[A-Za-z0-9@_-]{1,60}$/.test(sp.error) ? sp.error : null;
  // Someone who cannot finish two-step sign-in must still be able to say so, so this page does not ask for it.
  await requireSession({ locale, path: `/support/new?type=${kind}${area ? `&area=${area}` : ''}`, requireMfaIfNeeded: false });
  const t = await getTranslations({ locale, namespace: 'support' });
  const ws = await getWorkspace();
  return (
    <div className="sup">
      <PageHeader title={t(`actions.${kind === 'complaint' ? 'question' : kind}`)} breadcrumbs={{ label: t('title'), items: [{ href: '/support', label: t('title') }, { label: t(`actions.${kind === 'complaint' ? 'question' : kind}`) }] }} />
      <SupportForm kind={kind} area={area} orgId={ws?.org?.id ?? null} release={process.env.NEXT_PUBLIC_RELEASE ?? 'local'} errorRef={errorRef} />
    </div>
  );
}
