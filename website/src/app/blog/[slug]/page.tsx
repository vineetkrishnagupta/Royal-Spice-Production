import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Calendar, ChevronRight, Clock, User } from 'lucide-react';
import { CmsImage } from '@/components/CmsImage';
import { buildBlogPostMetadata } from '@/lib/seo';
import { getBlogPostBySlug } from '@/lib/websiteApi';

export const revalidate = 60;

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { settings, post } = await getBlogPostBySlug(slug);
  if (!post) {
    return { title: `Article Not Found | ${settings.site_name}` };
  }
  return buildBlogPostMetadata({ settings, post });
}

export default async function BlogDetailPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { settings, post, relatedPosts } = await getBlogPostBySlug(slug);

  if (!post) {
    notFound();
  }

  const siteUrl = (
    settings.default_seo?.siteUrl ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    ''
  ).replace(/\/+$/, '');

  const jsonLd =
    post.schema_json && typeof post.schema_json === 'object'
      ? post.schema_json
      : {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: post.title,
          description: post.meta_description || post.excerpt,
          datePublished: post.published_at || undefined,
          author: { '@type': 'Person', name: post.author_name },
          publisher: { '@type': 'Organization', name: settings.company_name },
          url: siteUrl ? `${siteUrl}/blog/${post.slug}` : `/blog/${post.slug}`
        };

  return (
    <article className="bg-white dark:bg-slate-950">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <header className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 py-12 sm:py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-5">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link href="/" className="hover:text-orange-600 font-medium">
              Home
            </Link>
            <ChevronRight className="w-3.5 h-3.5" />
            <Link href="/blog" className="hover:text-orange-600 font-medium">
              Blog
            </Link>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
              {post.title}
            </span>
          </nav>

          {post.category_name && (
            <span className="inline-flex px-3 py-1 rounded-full bg-orange-100 dark:bg-orange-950/70 text-orange-700 dark:text-orange-300 text-xs font-bold uppercase tracking-wider">
              {post.category_name}
            </span>
          )}

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
            {post.title}
          </h1>

          {post.excerpt && (
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              {post.excerpt}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-5 pt-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <User className="w-4 h-4 text-orange-600" />
              {post.author_name}
              {post.author_role ? ` · ${post.author_role}` : ''}
            </span>
            {post.published_at && (
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                {new Date(post.published_at).toLocaleDateString('en-IN', { dateStyle: 'long' })}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              {post.reading_time_minutes} min read
            </span>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        {post.featured_image_url && (
          <div className="rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-md">
            <CmsImage
              src={post.featured_image_url}
              alt={post.featured_image_alt || post.title}
              width={1200}
              height={675}
              className="w-full h-auto object-cover"
            />
          </div>
        )}

        {post.content_html && (
          <div
            className="cms-prose text-base leading-relaxed"
            dangerouslySetInnerHTML={{ __html: post.content_html }}
          />
        )}

        {Array.isArray(post.tags) && post.tags.length > 0 && (
          <div className="pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
            {post.tags.map((t) => (
              <Link
                key={t}
                href={`/blog?tag=${encodeURIComponent(t)}`}
                className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-orange-100 hover:text-orange-700"
              >
                #{t}
              </Link>
            ))}
          </div>
        )}

        <div className="pt-4">
          <Link
            href="/blog"
            className="inline-flex items-center gap-2 text-sm font-semibold text-orange-600 hover:underline"
          >
            <ArrowLeft className="w-4 h-4" /> Back to all articles
          </Link>
        </div>
      </div>

      {relatedPosts.length > 0 && (
        <section className="py-12 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Related Guides</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {relatedPosts.map((rel) => (
                <Link
                  key={rel.id}
                  href={`/blog/${rel.slug}`}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-5 space-y-2 hover:border-orange-300 transition"
                >
                  <div className="text-xs font-semibold text-orange-600">
                    {rel.category_name || 'Operations'}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{rel.title}</h3>
                  <p className="text-xs text-slate-500 line-clamp-2">{rel.excerpt}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </article>
  );
}
