import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { PublicPlan } from '@/lib/types';
import { resolvePosAppUrl } from '@/lib/websiteApi';

export function PricingGrid({
  plans,
  posAppUrl
}: {
  plans: PublicPlan[];
  posAppUrl: string;
}) {
  if (!plans || plans.length === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
      {plans.map((plan) => {
        const bullets =
          plan.marketingFeatures && plan.marketingFeatures.length > 0
            ? plan.marketingFeatures
            : [
                `Up to ${plan.limits.users} staff accounts`,
                `Up to ${plan.limits.branches} outlet branch${plan.limits.branches > 1 ? 'es' : ''}`,
                `Up to ${plan.limits.tables} dining tables`,
                `${plan.limits.monthlyOrders.toLocaleString('en-IN')} monthly orders`
              ];

        return (
          <div
            key={plan.id}
            className={`relative rounded-3xl p-6 sm:p-8 flex flex-col justify-between transition ${
              plan.isPopular
                ? 'border-2 border-orange-500 bg-white dark:bg-slate-900 shadow-xl ring-4 ring-orange-500/10'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 shadow-sm'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {plan.code}
                </span>
                {plan.isPopular && (
                  <span className="px-3 py-0.5 rounded-full bg-orange-600 text-white text-[11px] font-bold">
                    Most Popular
                  </span>
                )}
              </div>

              <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">{plan.name}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 min-h-[32px]">
                {plan.tagline || plan.description}
              </p>

              <div className="my-6 pb-6 border-b border-slate-100 dark:border-slate-800 flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {plan.priceInr === 0 ? 'Free' : `₹${plan.priceInr.toLocaleString('en-IN')}`}
                </span>
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  {plan.priceInr === 0
                    ? `for ${plan.durationDays} days`
                    : `/ ${plan.billingCycle}`}
                </span>
              </div>

              <ul className="space-y-3 text-sm text-slate-700 dark:text-slate-300 mb-8">
                {bullets.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="w-3 h-3" />
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <a
                href={resolvePosAppUrl(`/register?plan=${encodeURIComponent(plan.code)}`, posAppUrl)}
                className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold transition ${
                  plan.isPopular
                    ? 'bg-orange-600 hover:bg-orange-700 text-white shadow-sm'
                    : 'bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white'
                }`}
              >
                <span>{plan.ctaLabel || 'Get Started'}</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <Link
                href="/request-demo"
                className="block w-full text-center py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-orange-600"
              >
                Or request guided outlet walkthrough
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
