import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeroAndBody } from '@/components/PageHeroAndBody';
import { buildPageMetadata } from '@/lib/seo';
import { getPageBySlug } from '@/lib/websiteApi';

export const revalidate = 60;

const KNOWN_LEGAL_SLUGS = new Set([
  'privacy-policy',
  'terms-and-conditions',
  'cookie-policy',
  'refund-cancellation-policy',
  'refund-policy',
  'disclaimer',
  'shipping-delivery-policy',
  'shipping-policy',
  'acceptable-use-policy',
  'data-processing-policy'
]);

export function generateStaticParams() {
  return Array.from(KNOWN_LEGAL_SLUGS).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const clean = slug.toLowerCase();
  const { settings, page } = await getPageBySlug(clean, {
    allowFallbackForCore: KNOWN_LEGAL_SLUGS.has(clean)
  });

  if (!page) {
    return { title: `Not Found | ${settings.site_name}` };
  }

  return buildPageMetadata({
    settings,
    page,
    pathname: `/${clean}`
  });
}

export default async function DynamicCmsPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const clean = slug.toLowerCase();
  const { settings, page } = await getPageBySlug(clean, {
    allowFallbackForCore: KNOWN_LEGAL_SLUGS.has(clean)
  });

  if (!page || clean === 'home') {
    notFound();
  }

  return <PageHeroAndBody settings={settings} page={page} pathname={`/${clean}`} />;
}
