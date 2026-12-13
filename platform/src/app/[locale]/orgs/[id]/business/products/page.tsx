import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import ProductsView from '@/components/workspace/ProductsView';
import { categoryGroups } from '@/lib/category-ui';
import { pageTitle } from '@/lib/metadata';
import { requireBusinessContext } from '@/server/business-context';
import { listOrgProducts } from '@/server/services/biz-products';
import { listCategories, listCategoryGroups } from '@/server/services/verification';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'biz2.products.title');
}

export default async function ProductsPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requireBusinessContext(locale, id, '/products');
  const t = await getTranslations({ locale });
  if (!ctx.canEdit) {
    return (
      <>
        <PageHeader title={t('biz2.products.title')} />
        <p className="message message-error" role="alert">
          {t('biz2.products.noAccess')}
        </p>
      </>
    );
  }
  const db = ctx.session.supabase;
  const [products, categories, groups] = await Promise.all([listOrgProducts(db, id), listCategories(db), listCategoryGroups(db)]);
  return (
    <div className="wide biz-products">
      <Suspense fallback={null}>
        <ProductsView orgId={id} groups={categoryGroups(locale, groups, categories)} products={products} importHref={null} canEdit={ctx.canEdit} />
      </Suspense>
    </div>
  );
}
