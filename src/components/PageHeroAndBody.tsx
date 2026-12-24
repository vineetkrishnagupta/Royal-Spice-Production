import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { WebsitePage, WebsiteSettings } from '@/lib/types';
import { buildPageJsonLd } from '@/lib/seo';
import { CmsImage } from './CmsImage';

export function PageHeroAndBody({
  settings,
  page,
  pathname,
  breadcrumbLabel,
  rightSlot
}: {
  settings: WebsiteSettings;
  page: WebsitePage;
  pathname: string;
  breadcrumbLabel?: string;
  rightSlot?: React.ReactNode;
}) {
  const jsonLd = buildPageJsonLd({ settings, page, pathname });
  const sections = Array.isArray(page.sections_json) ? page.sections_json : [];

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <section className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Link href="/" className="hover:text-orange-600 font-medium">
              Home
            </Link>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-slate-800 dark:text-slate-200 font-semibold">
              {breadcrumbLabel || page.title}
            </span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className={`${page.hero_image_url ? 'lg:col-span-7' : 'lg:col-span-10'} space-y-4`}>
              {page.hero_eyebrow && (
                <div className="inline-flex px-3 py-1 rounded-full bg-orange-100 dark:bg-orange-950/70 text-orange-700 dark:text-orange-300 text-xs font-bold uppercase tracking-wider">
                  {page.hero_eyebrow}
                </div>
              )}
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                {page.title}
              </h1>
              {(page.hero_subtitle || page.summary) && (
                <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                  {page.hero_subtitle || page.summary}
                </p>
              )}
            </div>

            {page.hero_image_url && (
              <div className="lg:col-span-5">
                <CmsImage
                  src={page.hero_image_url}
                  alt={page.title}
                  width={640}
                  height={420}
                  className="w-full h-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-md object-cover"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {rightSlot ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-5 space-y-6">
                {page.content_html && (
                  <div
                    className="cms-prose text-sm sm:text-base"
                    dangerouslySetInnerHTML={{ __html: page.content_html }}
                  />
                )}
              </div>
              <div className="lg:col-span-7">{rightSlot}</div>
            </div>
          ) : (
            <div className="max-w-4xl">
              {page.content_html && (
                <div
                  className="cms-prose text-sm sm:text-base"
                  dangerouslySetInnerHTML={{ __html: page.content_html }}
                />
              )}
            </div>
          )}

          {sections.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-4">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id || idx}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 p-6 space-y-3"
                >
                  {sec.tag && (
                    <span className="inline-flex px-2.5 py-0.5 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 text-xs font-bold">
                      {sec.tag}
                    </span>
                  )}
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">{sec.heading}</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {sec.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </article>
  );
}
