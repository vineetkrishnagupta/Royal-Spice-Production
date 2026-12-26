import type { MetadataRoute } from 'next';
import { getSitemapData } from '@/lib/websiteApi';

export const revalidate = 120;

const CORE_ROUTES = [
  '/',
  '/about',
  '/features',
  '/products',
  '/solutions',
  '/pricing',
  '/contact',
  '/faq',
  '/blog',
  '/documentation',
  '/help-center',
  '/support',
  '/request-demo',
  '/book-meeting',
  '/privacy-policy',
  '/terms-and-conditions',
  '/cookie-policy',
  '/refund-cancellation-policy',
  '/disclaimer',
  '/shipping-delivery-policy',
  '/acceptable-use-policy',
  '/data-processing-policy'
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getSitemapData();
  const baseUrl = (data.siteUrl || '').replace(/\/+$/, '');
  if (!baseUrl) {
    return [];
  }
  const now = new Date();
  const map = new Map<string, MetadataRoute.Sitemap[number]>();

  for (const path of CORE_ROUTES) {
    map.set(path, {
      url: `${baseUrl}${path === '/' ? '' : path}`,
      lastModified: now,
      changeFrequency: path === '/' || path === '/blog' ? 'daily' : 'weekly',
      priority: path === '/' ? 1.0 : 0.8
    });
  }

  for (const p of data.pages) {
    const routePath = p.slug === 'home' ? '/' : `/${p.slug}`;
    map.set(routePath, {
      url: `${baseUrl}${routePath === '/' ? '' : routePath}`,
      lastModified: p.updated_at ? new Date(p.updated_at) : now,
      changeFrequency: p.page_type === 'legal' ? 'monthly' : 'weekly',
      priority: p.slug === 'home' ? 1.0 : p.page_type === 'legal' ? 0.5 : 0.85
    });
  }

  for (const post of data.posts) {
    const postPath = `/blog/${post.slug}`;
    map.set(postPath, {
      url: `${baseUrl}${postPath}`,
      lastModified: post.updated_at ? new Date(post.updated_at) : now,
      changeFrequency: 'weekly',
      priority: 0.75
    });
  }

  return Array.from(map.values());
}
