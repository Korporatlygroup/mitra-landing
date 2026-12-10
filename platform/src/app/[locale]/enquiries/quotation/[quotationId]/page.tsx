import { notFound, redirect } from 'next/navigation';
import { uuidSchema } from '@/lib/schemas';
import { requireSession } from '@/server/session';

/** Quotation notifications (in the app and by e-mail) name the quotation; this opens its conversation. Row-level security hides others. */
export default async function QuotationLinkPage({ params }: { params: Promise<{ locale: string; quotationId: string }> }) {
  const { locale, quotationId } = await params;
  if (!uuidSchema.safeParse(quotationId).success) notFound();
  const session = await requireSession({ locale, requireOrg: true, path: `/enquiries/quotation/${quotationId}` });
  const { data } = await session.supabase.from('quotations').select('enquiry_id').eq('id', quotationId).maybeSingle();
  if (!data) notFound();
  redirect(`/${locale}/enquiries/${data.enquiry_id}`);
}
