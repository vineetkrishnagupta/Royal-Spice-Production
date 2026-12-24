import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen, Calendar, ChevronRight, Search, Tag } from 'lucide-react';
import { CmsImage } from '@/components/CmsImage';
import { buildPageMetadata } from '@/lib/seo';
import { getBlogList } from '@/lib/websiteApi';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getBlogList({ page: 1, limit: 1 });
  return buildPageMetadata({
    settings,
    pathname: '/blog',
    fallbackTitle: `Hospitality Blog & Product Guides | ${settings.site_name}`,
    fallbackDescription:
      'Operational playbooks on GST restaurant invoicing, incremental KOTs, dining room turnaround, and staff management.'
  });
}

export default async function BlogIndexPage({
  searchParams
}: {
  searchParams: Promise<{ category?: string; tag?: string; search?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page || 1) || 1);
  const category = sp.category?.trim() || '';
  const tag = sp.tag?.trim() || '';
  const search = sp.search?.trim() || '';

  const data = await getBlogList({ page, limit: 9, category, tag, search });
  const totalPages = Math.max(1, Math.ceil(data.total / data.limit));

  return (
    <div className="bg-white dark:bg-slate-950">
      <section className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
            <Link href="/" className="hover:text-orange-600 font-medium">
              Home
            </Link>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="font-semibold text-slate-800 dark:text-slate-200">Blog</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex px-3 py-1 rounded-full bg-orange-100 dark:bg-orange-950/70 text-orange-700 dark:text-orange-300 text-xs font-bold uppercase tracking-wider">
                Hospitality Journal
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Insights, GST Playbooks & POS Guides
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
                Practical operational strategies for busy Indian restaurants, cafes, bakeries, and multi-outlet dining teams.
              </p>
            </div>

            <form action="/blog" method="get" className="flex gap-2 w-full lg:w-80">
              {category && <input type="hidden" name="category" value={category} />}
              {tag && <input type="hidden" name="tag" value={tag} />}
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  name="search"
                  defaultValue={search}
                  placeholder="Search articles..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
              >
                Search
              </button>
            </form>
          </div>

          {data.categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Link
                href="/blog"
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                  !category && !tag
                    ? 'bg-orange-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                All Topics
              </Link>
              {data.categories.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/blog?category=${encodeURIComponent(cat.slug)}`}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                    category === cat.slug
                      ? 'bg-orange-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {cat.name}
                  {typeof cat.post_count === 'number' ? ` (${cat.post_count})` : ''}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          {data.items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-3">
              <BookOpen className="w-10 h-10 text-slate-400 mx-auto" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">No articles match these filters</h2>
              <p className="text-sm text-slate-500">Try clearing your search or choosing another topic.</p>
              <Link href="/blog" className="inline-flex px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold">
                View All Articles
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.items.map((post) => (
                <Link
                  key={post.id}
                  href={`/blog/${post.slug}`}
                  className="group rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 overflow-hidden flex flex-col justify-between hover:border-orange-300 dark:hover:border-orange-800 transition shadow-sm"
                >
                  <div>
                    {post.featured_image_url && (
                      <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <CmsImage
                          src={post.featured_image_url}
                          alt={post.featured_image_alt || post.title}
                          width={640}
                          height={360}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition"
                        />
                      </div>
                    )}
                    <div className="p-6 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-orange-600 dark:text-orange-400">
                          {post.category_name || 'Operations'}
                        </span>
                        <span className="text-slate-500">{post.reading_time_minutes} min read</span>
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-orange-600 transition leading-snug">
                        {post.title}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                        {post.excerpt}
                      </p>
                    </div>
                  </div>
                  <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      {post.published_at
                        ? new Date(post.published_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })
                        : 'Featured'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200 group-hover:text-orange-600">
                      Read <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}

          {data.tags.length > 0 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 mr-2">
                <Tag className="w-3.5 h-3.5" /> Tags:
              </span>
              {data.tags.map((t) => (
                <Link
                  key={t.id}
                  href={`/blog?tag=${encodeURIComponent(t.slug)}`}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                    tag === t.slug
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-orange-300'
                  }`}
                >
                  #{t.name}
                </Link>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex justify-center gap-2">
              {Array.from({ length: totalPages }).map((_, idx) => {
                const p = idx + 1;
                return (
                  <Link
                    key={p}
                    href={`/blog?page=${p}${category ? `&category=${encodeURIComponent(category)}` : ''}${
                      search ? `&search=${encodeURIComponent(search)}` : ''
                    }`}
                    className={`w-9 h-9 rounded-xl text-xs font-bold flex items-center justify-center border ${
                      p === page
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {p}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
