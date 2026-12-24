import {
  FALLBACK_FAQS,
  FALLBACK_PLANS,
  FALLBACK_SETTINGS,
  FALLBACK_TESTIMONIALS,
  makeFallbackPage
} from './defaults';
import {
  BlogCategory,
  BlogPost,
  BlogTag,
  FaqItem,
  PublicPlan,
  TestimonialItem,
  WebsitePage,
  WebsiteSettings
} from './types';

export const API_PUBLIC_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000'
).replace(/\/+$/, '');

const API_INTERNAL_BASE = (
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  'http://localhost:4000'
).replace(/\/+$/, '');

export function resolveCmsMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return `${API_PUBLIC_BASE}${url}`;
  return url;
}

export function isLocalLoopbackMediaUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url);
}

export function resolvePosAppUrl(pathOrUrl: string | null | undefined, posAppBase?: string): string {
  const base = (
    posAppBase ||
    process.env.NEXT_PUBLIC_POS_APP_URL ||
    'http://localhost:5173'
  ).replace(/\/+$/, '');
  const target = (pathOrUrl || '/').trim();
  if (/^https?:\/\//i.test(target)) return target;
  if (target === '/login' || target === '/register' || target.startsWith('/app')) {
    return `${base}${target}`;
  }
  return target;
}

async function fetchWebsiteApi<T>(path: string, tags: string[] = ['website-cms']): Promise<T | null> {
  try {
    const res = await fetch(`${API_INTERNAL_BASE}/api/v1/public/website${path}`, {
      next: { revalidate: 60, tags }
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.success) return null;
    return json.data as T;
  } catch {
    return null;
  }
}

export async function getBootstrapData(): Promise<{
  settings: WebsiteSettings;
  plans: PublicPlan[];
  pages: Array<{ slug: string; title: string; page_type: string; summary: string | null }>;
}> {
  const data = await fetchWebsiteApi<{
    settings: WebsiteSettings | null;
    plans: PublicPlan[];
    pages: Array<{ slug: string; title: string; page_type: string; summary: string | null }>;
  }>('/bootstrap', ['website-cms']);

  return {
    settings: data?.settings || FALLBACK_SETTINGS,
    plans: data?.plans?.length ? data.plans : FALLBACK_PLANS,
    pages: data?.pages || []
  };
}

export async function getHomeData(): Promise<{
  settings: WebsiteSettings;
  homePage: WebsitePage;
  plans: PublicPlan[];
  testimonials: TestimonialItem[];
  faqs: FaqItem[];
  featuredPosts: BlogPost[];
}> {
  const data = await fetchWebsiteApi<{
    settings: WebsiteSettings | null;
    homePage: WebsitePage | null;
    plans: PublicPlan[];
    testimonials: TestimonialItem[];
    faqs: FaqItem[];
    featuredPosts: BlogPost[];
  }>('/home', ['website-cms', 'website-home']);

  return {
    settings: data?.settings || FALLBACK_SETTINGS,
    homePage: data?.homePage || makeFallbackPage('home'),
    plans: data?.plans?.length ? data.plans : FALLBACK_PLANS,
    testimonials: data?.testimonials?.length ? data.testimonials : FALLBACK_TESTIMONIALS,
    faqs: data?.faqs?.length ? data.faqs : FALLBACK_FAQS,
    featuredPosts: data?.featuredPosts || []
  };
}

export async function getPageBySlug(
  slug: string,
  options?: { allowFallbackForCore?: boolean }
): Promise<{
  settings: WebsiteSettings;
  page: WebsitePage | null;
  faqs: FaqItem[];
  testimonials: TestimonialItem[];
  plans: PublicPlan[];
}> {
  const cleanSlug = slug.trim().toLowerCase();
  const data = await fetchWebsiteApi<{
    settings: WebsiteSettings | null;
    page: WebsitePage;
    faqs: FaqItem[];
    testimonials: TestimonialItem[];
    plans: PublicPlan[];
  }>(`/pages/${encodeURIComponent(cleanSlug)}`, ['website-cms', `page-${cleanSlug}`]);

  if (!data?.page) {
    if (options?.allowFallbackForCore) {
      return {
        settings: FALLBACK_SETTINGS,
        page: makeFallbackPage(cleanSlug),
        faqs: cleanSlug === 'faq' || cleanSlug === 'pricing' ? FALLBACK_FAQS : [],
        testimonials:
          cleanSlug === 'about' || cleanSlug === 'solutions' ? FALLBACK_TESTIMONIALS : [],
        plans: cleanSlug === 'pricing' ? FALLBACK_PLANS : []
      };
    }
    const boot = await getBootstrapData();
    return {
      settings: boot.settings,
      page: null,
      faqs: [],
      testimonials: [],
      plans: []
    };
  }

  return {
    settings: data.settings || FALLBACK_SETTINGS,
    page: data.page,
    faqs: data.faqs || [],
    testimonials: data.testimonials || [],
    plans: data.plans || []
  };
}

export async function getBlogList(params: {
  page?: number;
  limit?: number;
  category?: string;
  tag?: string;
  search?: string;
}): Promise<{
  settings: WebsiteSettings;
  categories: BlogCategory[];
  tags: BlogTag[];
  items: BlogPost[];
  total: number;
  page: number;
  limit: number;
}> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.category) qs.set('category', params.category);
  if (params.tag) qs.set('tag', params.tag);
  if (params.search) qs.set('search', params.search);

  const data = await fetchWebsiteApi<{
    settings: WebsiteSettings | null;
    categories: BlogCategory[];
    tags: BlogTag[];
    items: BlogPost[];
    total: number;
    page: number;
    limit: number;
  }>(`/blog${qs.toString() ? `?${qs.toString()}` : ''}`, ['website-cms', 'website-blog']);

  return {
    settings: data?.settings || FALLBACK_SETTINGS,
    categories: data?.categories || [],
    tags: data?.tags || [],
    items: data?.items || [],
    total: data?.total || 0,
    page: data?.page || 1,
    limit: data?.limit || 9
  };
}

export async function getBlogPostBySlug(slug: string): Promise<{
  settings: WebsiteSettings;
  post: BlogPost | null;
  relatedPosts: BlogPost[];
}> {
  const data = await fetchWebsiteApi<{
    settings: WebsiteSettings | null;
    post: BlogPost;
    relatedPosts: BlogPost[];
  }>(`/blog/${encodeURIComponent(slug.toLowerCase())}`, ['website-cms', 'website-blog']);

  if (!data?.post) {
    const boot = await getBootstrapData();
    return { settings: boot.settings, post: null, relatedPosts: [] };
  }

  return {
    settings: data.settings || FALLBACK_SETTINGS,
    post: data.post,
    relatedPosts: data.relatedPosts || []
  };
}

export async function getSitemapData(): Promise<{
  siteUrl: string;
  pages: Array<{ slug: string; page_type: string; updated_at: string }>;
  posts: Array<{ slug: string; updated_at: string }>;
}> {
  const data = await fetchWebsiteApi<{
    defaultSeo?: { siteUrl?: string };
    pages: Array<{ slug: string; page_type: string; updated_at: string }>;
    posts: Array<{ slug: string; updated_at: string }>;
  }>('/sitemap-data', ['website-cms', 'website-blog']);

  return {
    siteUrl: (
      data?.defaultSeo?.siteUrl ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      'http://localhost:3000'
    ).replace(/\/+$/, ''),
    pages: data?.pages || [],
    posts: data?.posts || []
  };
}
