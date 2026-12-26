import type { MetadataRoute } from 'next';
import { getBootstrapData, getSitemapData } from '@/lib/websiteApi';

export const revalidate = 120;

export default async function robots(): Promise<MetadataRoute.Robots> {
  const [{ settings }, sitemapInfo] = await Promise.all([
    getBootstrapData(),
    getSitemapData()
  ]);

  const allowIndex = settings.default_seo?.robotsIndex !== false;
  const siteUrl = (sitemapInfo.siteUrl || '').replace(/\/+$/, '');

  return {
    rules: [
      {
        userAgent: '*',
        allow: allowIndex ? '/' : undefined,
        disallow: allowIndex ? ['/api/'] : ['/']
      }
    ],
    ...(siteUrl ? { sitemap: `${siteUrl}/sitemap.xml`, host: siteUrl } : {})
  };
}
