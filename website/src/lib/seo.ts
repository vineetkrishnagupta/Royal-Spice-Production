import type { Metadata } from 'next';
import { BlogPost, WebsitePage, WebsiteSettings } from './types';
import { resolveCmsMediaUrl } from './websiteApi';

export function buildPageMetadata({
  settings,
  page,
  pathname,
  fallbackTitle,
  fallbackDescription
}: {
  settings: WebsiteSettings;
  page?: WebsitePage | null;
  pathname: string;
  fallbackTitle?: string;
  fallbackDescription?: string;
}): Metadata {
  const siteUrl = (
    settings.default_seo?.siteUrl ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ''
  ).replace(/\/+$/, '');

  const title =
    page?.seo_title ||
    page?.title ||
    fallbackTitle ||
    settings.default_seo?.defaultTitle ||
    settings.site_name;

  const description =
    page?.meta_description ||
    page?.hero_subtitle ||
    page?.summary ||
    fallbackDescription ||
    settings.default_seo?.defaultDescription ||
    settings.description;

  const canonical =
    page?.canonical_url ||
    (siteUrl ? `${siteUrl}${pathname === '/' ? '' : pathname}` : undefined);

  const ogImage = resolveCmsMediaUrl(
    page?.og_image_url || settings.default_seo?.defaultOgImage || settings.logo_url || ''
  );

  const twitterImage = resolveCmsMediaUrl(
    page?.twitter_image_url || page?.og_image_url || settings.default_seo?.defaultOgImage || ''
  );

  const robotsIndex =
    settings.default_seo?.robotsIndex !== false && (page?.robots_index ?? true);
  const robotsFollow = page?.robots_follow ?? true;

  return {
    title,
    description,
    keywords: page?.meta_keywords ? page.meta_keywords.split(',').map((k) => k.trim()) : undefined,
    ...(canonical ? { alternates: { canonical } } : {}),
    robots: {
      index: robotsIndex,
      follow: robotsFollow
    },
    openGraph: {
      type: 'website',
      ...(canonical ? { url: canonical } : {}),
      siteName: settings.site_name,
      title: page?.og_title || title,
      description: page?.og_description || description,
      images: ogImage ? [{ url: ogImage }] : undefined
    },
    twitter: {
      card: twitterImage || ogImage ? 'summary_large_image' : 'summary',
      site: settings.default_seo?.twitterHandle || undefined,
      title: page?.twitter_title || page?.og_title || title,
      description: page?.twitter_description || page?.og_description || description,
      images: twitterImage ? [twitterImage] : ogImage ? [ogImage] : undefined
    }
  };
}

export function buildBlogPostMetadata({
  settings,
  post
}: {
  settings: WebsiteSettings;
  post: BlogPost;
}): Metadata {
  const siteUrl = (
    settings.default_seo?.siteUrl ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ''
  ).replace(/\/+$/, '');
  const title = post.seo_title || post.title;
  const description = post.meta_description || post.excerpt || settings.description;
  const canonical =
    post.canonical_url || (siteUrl ? `${siteUrl}/blog/${post.slug}` : undefined);
  const ogImage = resolveCmsMediaUrl(
    post.og_image_url || post.featured_image_url || settings.default_seo?.defaultOgImage || ''
  );

  return {
    title: `${title} | ${settings.site_name}`,
    description,
    keywords: post.meta_keywords ? post.meta_keywords.split(',').map((k) => k.trim()) : undefined,
    ...(canonical ? { alternates: { canonical } } : {}),
    robots: {
      index: settings.default_seo?.robotsIndex !== false && (post.robots_index ?? true),
      follow: true
    },
    openGraph: {
      type: 'article',
      ...(canonical ? { url: canonical } : {}),
      siteName: settings.site_name,
      title: post.og_title || title,
      description: post.og_description || description,
      publishedTime: post.published_at || undefined,
      authors: [post.author_name],
      images: ogImage ? [{ url: ogImage }] : undefined
    },
    twitter: {
      card: ogImage ? 'summary_large_image' : 'summary',
      site: settings.default_seo?.twitterHandle || undefined,
      title: post.twitter_title || post.og_title || title,
      description: post.twitter_description || post.og_description || description,
      images: ogImage ? [ogImage] : undefined
    }
  };
}

export function buildPageJsonLd({
  settings,
  page,
  pathname
}: {
  settings: WebsiteSettings;
  page?: WebsitePage | null;
  pathname: string;
}) {
  if (page?.schema_json && typeof page.schema_json === 'object') {
    return page.schema_json;
  }
  const siteUrl = (
    settings.default_seo?.siteUrl ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ''
  ).replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': pathname === '/' ? 'SoftwareApplication' : 'WebPage',
    name: page?.seo_title || page?.title || settings.site_name,
    description: page?.meta_description || page?.summary || settings.description,
    url: siteUrl ? `${siteUrl}${pathname === '/' ? '' : pathname}` : pathname,
    ...(pathname === '/'
      ? {
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web',
          publisher: {
            '@type': 'Organization',
            name: settings.company_name,
            email: settings.primary_email,
            telephone: settings.phone
          }
        }
      : {})
  };
}
