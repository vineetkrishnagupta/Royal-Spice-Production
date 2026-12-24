import type { Metadata } from 'next';
import { Mail, MapPin, Phone, Star } from 'lucide-react';
import { FaqAccordion } from './InteractiveSections';
import { InquiryMode, LeadForm } from './LeadForm';
import { PageHeroAndBody } from './PageHeroAndBody';
import { PricingGrid } from './PricingGrid';
import { buildPageMetadata } from '@/lib/seo';
import { getPageBySlug } from '@/lib/websiteApi';

export async function generateCorePageMetadata(slug: string, pathname: string): Promise<Metadata> {
  const { settings, page } = await getPageBySlug(slug, { allowFallbackForCore: true });
  return buildPageMetadata({
    settings,
    page,
    pathname
  });
}

export async function CmsCorePageTemplate({
  slug,
  pathname,
  mode
}: {
  slug: string;
  pathname: string;
  mode?: 'pricing' | 'faq' | 'about' | 'solutions' | InquiryMode;
}) {
  const { settings, page, faqs, testimonials, plans } = await getPageBySlug(slug, {
    allowFallbackForCore: true
  });

  if (!page) return null;

  const isLeadMode =
    mode === 'contact' || mode === 'demo' || mode === 'meeting' || mode === 'support';

  const rightSlot = isLeadMode ? (
    <div className="space-y-6">
      <LeadForm
        mode={mode}
        sourcePage={pathname}
        title={
          mode === 'demo'
            ? 'Schedule Your Live Product Walkthrough'
            : mode === 'meeting'
            ? 'Reserve a Consultation Slot'
            : mode === 'support'
            ? 'Open a Support Ticket'
            : 'Send Us a Message'
        }
        subtitle="Fill in your restaurant details and our team will respond promptly."
      />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="flex items-start gap-2">
          <Mail className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-slate-900 dark:text-white">Email</div>
            <div className="text-slate-600 dark:text-slate-400">
              {mode === 'support' ? settings.support_email : settings.primary_email}
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Phone className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-slate-900 dark:text-white">Phone</div>
            <div className="text-slate-600 dark:text-slate-400">{settings.phone}</div>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <MapPin className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-slate-900 dark:text-white">Office</div>
            <div className="text-slate-600 dark:text-slate-400">{settings.address}</div>
          </div>
        </div>
      </div>
    </div>
  ) : undefined;

  return (
    <div>
      <PageHeroAndBody
        settings={settings}
        page={page}
        pathname={pathname}
        rightSlot={rightSlot}
      />

      {mode === 'pricing' && (
        <section className="pb-16 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
            <PricingGrid plans={plans} posAppUrl={settings.pos_app_url} />
            {faqs.length > 0 && (
              <div className="space-y-8 pt-6">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-center text-slate-900 dark:text-white">
                  Billing & Subscription Questions
                </h2>
                <FaqAccordion faqs={faqs} />
              </div>
            )}
          </div>
        </section>
      )}

      {mode === 'faq' && faqs.length > 0 && (
        <section className="pb-16 bg-white dark:bg-slate-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <FaqAccordion faqs={faqs} />
          </div>
        </section>
      )}

      {(mode === 'about' || mode === 'solutions') && testimonials.length > 0 && (
        <section className="py-14 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-200/70 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              What Restaurant Teams Say
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.slice(0, 3).map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-5 space-y-3"
                >
                  <div className="flex gap-0.5 text-amber-500">
                    {Array.from({ length: t.rating }).map((_, idx) => (
                      <Star key={idx} className="w-4 h-4 fill-amber-400" />
                    ))}
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300">“{t.quote}”</p>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {t.author_name} · <span className="font-normal text-slate-500">{t.company_name}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
