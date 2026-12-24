import type { Metadata } from 'next';
import { HomeSections } from '@/components/HomeSections';
import { buildPageJsonLd, buildPageMetadata } from '@/lib/seo';
import { getHomeData } from '@/lib/websiteApi';

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { settings, homePage } = await getHomeData();
  return buildPageMetadata({
    settings,
    page: homePage,
    pathname: '/'
  });
}

export default async function HomePage() {
  const { settings, homePage, plans, testimonials, faqs, featuredPosts } = await getHomeData();
  const jsonLd = buildPageJsonLd({ settings, page: homePage, pathname: '/' });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HomeSections
        settings={settings}
        plans={plans}
        testimonials={testimonials}
        faqs={faqs}
        featuredPosts={featuredPosts}
      />
    </>
  );
}
