import { getFormatter, getTranslations } from 'next-intl/server';
import { headers } from 'next/headers';
import { notFound, permanentRedirect } from 'next/navigation';
import ArticleView, { loadArticle } from '@/components/insights/ArticleView';
import { articlePath, coverUrl, siteOrigin } from '@/lib/insights';

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const found = await loadArticle((await params).id);
  if (!found) return {};
  const { n } = found;
  const url = `${siteOrigin()}${articlePath(n)}`;
  const description = (n.social_summary || n.summary).slice(0, 200);
  const image = coverUrl(n.cover_path) ?? `${siteOrigin()}/brand/inok-mark.png`;
  return {
    title: n.title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: { type: 'article', url, title: n.title, description, siteName: 'INOK', images: [image], publishedTime: n.published_at, modifiedTime: n.updated_at },
    twitter: { card: n.cover_path ? 'summary_large_image' : 'summary', title: n.title, description, images: [image] },
  };
}

export default async function NewsPostPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const found = await loadArticle(id);
  if (!found) notFound();
  const { n } = found;
  // Old links used the record id.
  if (id !== n.slug) permanentRedirect(`/${locale}/news/${n.slug}`);
  await Promise.all([getTranslations({ locale }), getFormatter({ locale })]);
  const url = `${siteOrigin()}${articlePath(n)}`;
  const cover = coverUrl(n.cover_path);
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: n.title,
    description: n.summary,
    inLanguage: n.language,
    datePublished: n.published_at,
    dateModified: n.updated_at,
    mainEntityOfPage: url,
    ...(cover ? { image: [cover] } : {}),
    author: { '@type': 'Organization', name: 'INOK' },
    publisher: { '@type': 'Organization', name: 'INOK', url: siteOrigin() },
    ...(n.source_url ? { citation: n.source_url } : {}),
  };
  return (
    <>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
      <ArticleView locale={locale} found={found} />
    </>
  );
}
