import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChefHat,
  CreditCard,
  LayoutGrid,
  Plug,
  Receipt,
  Star,
  Users
} from 'lucide-react';
import { BlogPost, FaqItem, PublicPlan, TestimonialItem, WebsiteSettings } from '@/lib/types';
import { resolvePosAppUrl } from '@/lib/websiteApi';
import { CmsImage } from './CmsImage';
import { DashboardPreviewTabs, FaqAccordion } from './InteractiveSections';
import { PricingGrid } from './PricingGrid';

function FeatureIcon({ name }: { name?: string }) {
  switch (name) {
    case 'chef-hat':
      return <ChefHat className="w-5 h-5 text-orange-600" />;
    case 'layout-grid':
      return <LayoutGrid className="w-5 h-5 text-orange-600" />;
    case 'credit-card':
      return <CreditCard className="w-5 h-5 text-orange-600" />;
    case 'users':
      return <Users className="w-5 h-5 text-orange-600" />;
    case 'bar-chart':
      return <BarChart3 className="w-5 h-5 text-orange-600" />;
    default:
      return <Receipt className="w-5 h-5 text-orange-600" />;
  }
}

export function HomeSections({
  settings,
  plans,
  testimonials,
  faqs,
  featuredPosts
}: {
  settings: WebsiteSettings;
  plans: PublicPlan[];
  testimonials: TestimonialItem[];
  faqs: FaqItem[];
  featuredPosts: BlogPost[];
}) {
  const hs = settings.home_sections || {};
  const hero = hs.hero || {};
  const preview = hs.dashboardPreview || { tabs: [] };
  const trusted = hs.trustedLogos || { brands: [] };
  const features = hs.features || { items: [] };
  const benefits = hs.benefits || { items: [] };
  const how = hs.howItWorks || { steps: [] };
  const screenshots = hs.screenshots || { cards: [] };
  const integrations = hs.integrations || { items: [] };
  const stats = Array.isArray(hs.stats) ? hs.stats : [];
  const cta = hs.ctaBanner || {};

  return (
    <div className="space-y-0">
      {/* Section 3: Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-orange-50/70 via-white to-white dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 pt-16 pb-20 sm:pt-24 sm:pb-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-8">
          {hero.eyebrow && (
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-orange-200 dark:border-orange-900/70 bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 text-xs font-bold tracking-wide">
              {hero.eyebrow}
            </div>
          )}

          <h1 className="max-w-4xl mx-auto text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
            {hero.headline || settings.tagline}
          </h1>

          <p className="max-w-2xl mx-auto text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            {hero.subheadline || settings.description}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
            <a
              href={resolvePosAppUrl(hero.primaryCtaUrl || '/register', settings.pos_app_url)}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm sm:text-base font-semibold shadow-lg shadow-orange-600/20 transition"
            >
              <span>{hero.primaryCtaLabel || 'Start Free Trial'}</span>
              <ArrowRight className="w-4 h-4" />
            </a>
            <Link
              href={hero.secondaryCtaUrl || '/request-demo'}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm sm:text-base font-semibold transition"
            >
              {hero.secondaryCtaLabel || 'Request Live Demo'}
            </Link>
          </div>

          {Array.isArray(hero.highlights) && hero.highlights.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {hero.highlights.map((item: string, idx: number) => (
                <div key={idx} className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section 4: Product Dashboard Preview */}
      <DashboardPreviewTabs
        eyebrow={preview.eyebrow}
        title={preview.title}
        subtitle={preview.subtitle}
        tabs={preview.tabs || []}
      />

      {/* Section 5: Trusted By / Client Logos */}
      {Array.isArray(trusted.brands) && trusted.brands.length > 0 && (
        <section className="py-12 border-b border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <p className="text-center text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {trusted.label}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {trusted.brands.map((brand: any, idx: number) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-4 py-3 text-center"
                >
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                    {brand.name}
                  </div>
                  {brand.city && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{brand.city}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 6: Key Features */}
      <section className="py-16 sm:py-24 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-2xl space-y-3">
            {features.eyebrow && (
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                {features.eyebrow}
              </div>
            )}
            <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {features.title}
            </h2>
            {features.subtitle && (
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
                {features.subtitle}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {(features.items || []).map((feat: any, idx: number) => (
              <div
                key={idx}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/70 p-6 sm:p-7 space-y-4 hover:border-orange-300 dark:hover:border-orange-800 transition"
              >
                <div className="w-11 h-11 rounded-2xl bg-orange-100 dark:bg-orange-950/70 flex items-center justify-center">
                  <FeatureIcon name={feat.icon} />
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{feat.title}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {feat.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 7: Product Benefits */}
      {Array.isArray(benefits.items) && benefits.items.length > 0 && (
        <section className="py-16 bg-slate-950 text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-400">
                {benefits.eyebrow}
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{benefits.title}</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {benefits.items.map((item: any, idx: number) => (
                <div
                  key={idx}
                  className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 sm:p-7 space-y-3"
                >
                  <div className="text-3xl font-extrabold text-orange-400">{item.metric}</div>
                  <div className="text-lg font-bold text-white">{item.label}</div>
                  <p className="text-sm text-slate-400 leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 8: How It Works */}
      {Array.isArray(how.steps) && how.steps.length > 0 && (
        <section className="py-16 sm:py-20 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                {how.eyebrow}
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {how.title}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {how.steps.map((st: any, idx: number) => (
                <div
                  key={idx}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 p-6 space-y-3"
                >
                  <span className="inline-flex w-10 h-10 rounded-xl bg-orange-600 text-white font-mono text-sm font-bold items-center justify-center">
                    {st.step}
                  </span>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{st.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {st.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 9: Product Screenshots */}
      {Array.isArray(screenshots.cards) && screenshots.cards.length > 0 && (
        <section className="py-16 bg-slate-50/70 dark:bg-slate-900/40 border-y border-slate-200/70 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                {screenshots.eyebrow}
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {screenshots.title}
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {screenshots.cards.map((card: any, idx: number) => (
                <div
                  key={idx}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-6 space-y-3 shadow-sm"
                >
                  <span className="inline-flex px-3 py-1 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 text-xs font-bold">
                    {card.tag}
                  </span>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{card.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {card.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 10: Integrations */}
      {Array.isArray(integrations.items) && integrations.items.length > 0 && (
        <section className="py-16 sm:py-20 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                {integrations.eyebrow}
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {integrations.title}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {integrations.items.map((item: any, idx: number) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start gap-3.5"
                >
                  <span className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-orange-600 shrink-0">
                    <Plug className="w-5 h-5" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{item.name}</div>
                    <div className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 mt-0.5">
                      {item.category}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 11: Statistics / Achievements */}
      {stats.length > 0 && (
        <section className="py-14 bg-orange-600 text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 lg:grid-cols-4 gap-8 text-center">
            {stats.map((st: any, idx: number) => (
              <div key={idx} className="space-y-1">
                <div className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
                  {st.value}
                </div>
                <div className="text-xs sm:text-sm font-medium text-orange-100">{st.label}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 12: Testimonials */}
      {testimonials.length > 0 && (
        <section className="py-16 sm:py-20 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                {hs.testimonialsHeader?.eyebrow || 'Customer Stories'}
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {hs.testimonialsHeader?.title || 'Trusted by hospitality teams across India'}
              </h2>
              {hs.testimonialsHeader?.subtitle && (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {hs.testimonialsHeader.subtitle}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-6 flex flex-col justify-between space-y-4 shadow-sm"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-0.5 text-amber-500">
                      {Array.from({ length: t.rating }).map((_, idx) => (
                        <Star key={idx} className="w-4 h-4 fill-amber-400" />
                      ))}
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      “{t.quote}”
                    </p>
                  </div>
                  <div className="flex items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    {t.avatar_url ? (
                      <CmsImage
                        src={t.avatar_url}
                        alt={t.author_name}
                        width={40}
                        height={40}
                        className="w-10 h-10 rounded-full object-cover"
                      />
                    ) : (
                      <span className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-950 text-orange-700 dark:text-orange-300 text-xs font-bold flex items-center justify-center">
                        {t.author_name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {t.author_name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.author_role}, {t.company_name}
                        {t.city ? ` · ${t.city}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 13: Pricing Plans (live from subscription_plans) */}
      <section className="py-16 sm:py-24 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
              {hs.pricingHeader?.eyebrow || 'Transparent Pricing'}
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
              {hs.pricingHeader?.title || 'Predictable plans tailored to your outlet'}
            </h2>
            {hs.pricingHeader?.subtitle && (
              <p className="text-sm text-slate-600 dark:text-slate-400">{hs.pricingHeader.subtitle}</p>
            )}
          </div>

          <PricingGrid plans={plans} posAppUrl={settings.pos_app_url} />
        </div>
      </section>

      {/* Featured Blog Articles Preview */}
      {featuredPosts.length > 0 && (
        <section className="py-16 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-200/70 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                  Hospitality Insights
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mt-1">
                  Latest guides for modern restaurant teams
                </h2>
              </div>
              <Link
                href="/blog"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-600 hover:underline"
              >
                <span>Read all articles</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {featuredPosts.map((post) => (
                <Link
                  key={post.id}
                  href={`/blog/${post.slug}`}
                  className="group rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-6 space-y-3 hover:border-orange-300 transition shadow-sm"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-orange-600 dark:text-orange-400">
                      {post.category_name || 'Hospitality'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5" /> {post.reading_time_minutes} min
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-orange-600 transition">
                    {post.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                    {post.excerpt}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 14: FAQ */}
      {faqs.length > 0 && (
        <section className="py-16 sm:py-20 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                {hs.faqHeader?.eyebrow || 'FAQ'}
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                {hs.faqHeader?.title || 'Frequently Asked Questions'}
              </h2>
            </div>
            <FaqAccordion faqs={faqs} />
          </div>
        </section>
      )}

      {/* Section 15: Bottom CTA Banner */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 bg-white dark:bg-slate-950">
        <div className="max-w-5xl mx-auto rounded-3xl bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 p-8 sm:p-12 text-center text-white space-y-5 shadow-xl">
          {cta.eyebrow && (
            <div className="text-xs font-bold uppercase tracking-wider text-orange-400">
              {cta.eyebrow}
            </div>
          )}
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight">{cta.title}</h2>
          {cta.subtitle && <p className="max-w-2xl mx-auto text-sm sm:text-base text-slate-300">{cta.subtitle}</p>}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href={resolvePosAppUrl(cta.primaryUrl || '/register', settings.pos_app_url)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition"
            >
              <span>{cta.primaryLabel || 'Get Started Free'}</span>
              <ArrowRight className="w-4 h-4" />
            </a>
            <Link
              href={cta.secondaryUrl || '/book-meeting'}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-700 hover:bg-slate-800 text-white text-sm font-semibold transition"
            >
              {cta.secondaryLabel || 'Book a Meeting'}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
