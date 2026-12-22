import React from 'react';
import { Link } from 'react-router-dom';
import { ChefHat, Receipt, ShieldCheck, Printer, BarChart3, Check } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { formatInr } from '../../utils/format';

export function LandingPage() {
  const { session, publicConfig, isInitializing } = useAuth();
  const appName = publicConfig?.app.name || 'VyaparBite Restaurant POS';

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Navbar */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-orange-600 flex items-center justify-center text-white text-xs sm:text-sm font-extrabold shrink-0">
              VB
            </span>
            <span className="text-base sm:text-xl font-bold tracking-tight truncate">{appName}</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {isInitializing ? (
              <div className="h-9 w-28 sm:w-36 rounded-xl ui-shimmer" aria-label="Loading account status" />
            ) : session ? (
              <Link
                to="/app/dashboard"
                className="px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 shadow-sm whitespace-nowrap"
                >
                  <span className="sm:hidden">Register</span>
                  <span className="hidden sm:inline">Register Restaurant</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-gradient-to-b from-orange-50/70 to-white py-16 sm:py-24 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto text-center">
          <span className="inline-block px-3.5 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-semibold tracking-wide uppercase mb-4">
            Built for Indian Restaurants, Cafes, Bakeries & Takeaway Counters
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-tight">
            Fast GST Billing, Kitchen KOT & Table Management in One Simple POS
          </h1>
          <p className="mt-5 text-base sm:text-lg text-slate-600 max-w-2xl mx-auto">
            Manage dine-in, takeaway, and delivery orders with multi-slab GST (CGST+SGST / IGST),
            real-time Kitchen Display, 58mm & 80mm thermal receipt printing, and role-based staff control.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3 sm:gap-4 max-w-md sm:max-w-none mx-auto">
            <Link
              to="/register"
              className="px-6 py-3.5 rounded-xl bg-orange-600 text-white font-semibold hover:bg-orange-700 shadow-md text-base text-center"
            >
              Start Free Trial
            </Link>
            <Link
              to="/login"
              className="px-6 py-3.5 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50 text-base text-center"
            >
              Sign In to POS
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-14 px-4 sm:px-6 max-w-7xl mx-auto w-full">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              icon: <Receipt className="w-6 h-6 text-orange-600" />,
              title: 'Indian GST & Decimal-Safe Billing',
              desc: 'Configurable 0%, 5%, 12%, 18%, 28% GST slabs, tax-inclusive or exclusive pricing, CGST+SGST or IGST breakup, service charge, and split payments (Cash, UPI, Card).'
            },
            {
              icon: <ChefHat className="w-6 h-6 text-orange-600" />,
              title: 'Incremental KOT & Kitchen Display',
              desc: 'Send dine-in, takeaway, or delivery items straight to kitchen stations, print incremental KOTs for add-on items, and update prep status on touch-friendly KDS screens.'
            },
            {
              icon: <Printer className="w-6 h-6 text-orange-600" />,
              title: '58mm, 80mm & A4 Print Templates',
              desc: 'Separate print-ready layouts for Customer Tax Invoices, KOT Tickets, and Order Tokens with restaurant logo, GSTIN, FSSAI number, and reprint watermarks.'
            },
            {
              icon: <BarChart3 className="w-6 h-6 text-orange-600" />,
              title: 'Sales, Tax & Cashier Reports',
              desc: 'Track daily gross & net sales, average order value, item/category velocity, GST summaries, discounts, refunds, and export clean CSV reports.'
            },
            {
              icon: <ShieldCheck className="w-6 h-6 text-orange-600" />,
              title: 'Strict Multi-Tenant Isolation',
              desc: 'Each restaurant operates in its own isolated tenant scope with role-based permissions for Owners, Managers, Cashiers, Captains, and Kitchen Staff.'
            }
          ].map((f) => (
            <div key={f.title} className="p-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="w-11 h-11 rounded-xl bg-orange-50 flex items-center justify-center mb-4">
                {f.icon}
              </div>
              <h3 className="font-bold text-lg text-slate-900">{f.title}</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Plans */}
      {publicConfig && publicConfig.plans.length > 0 && (
        <section className="py-14 px-4 sm:px-6 bg-slate-50 border-t border-slate-200">
          <div className="max-w-6xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-bold text-center text-slate-900 mb-2">
              Simple SaaS Plans
            </h2>
            <p className="text-center text-slate-600 text-sm mb-10">
              Start on a free trial and upgrade as your outlet grows.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {publicConfig.plans.map((plan) => (
                <div
                  key={plan.id}
                  className={`rounded-2xl p-6 bg-white border flex flex-col ${
                    plan.code === 'pro' ? 'border-orange-500 ring-2 ring-orange-100 shadow-md' : 'border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
                    {plan.isDefaultTrial && (
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Default Trial
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{plan.description}</p>
                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-slate-900">
                      {plan.priceInr === 0 ? 'Free' : formatInr(plan.priceInr)}
                    </span>
                    {plan.priceInr > 0 && (
                      <span className="text-xs text-slate-500">/ {plan.billingCycle}</span>
                    )}
                  </div>
                  <ul className="mt-6 space-y-2.5 text-sm text-slate-700 flex-1">
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600" />
                      Up to {plan.limits.users} staff accounts
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600" />
                      Up to {plan.limits.branches} branch{plan.limits.branches > 1 ? 'es' : ''}
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600" />
                      Up to {plan.limits.tables} dining tables
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-600" />
                      {plan.limits.monthlyOrders.toLocaleString('en-IN')} monthly orders
                    </li>
                  </ul>
                  <Link
                    to={`/register?plan=${encodeURIComponent(plan.code)}`}
                    className="mt-6 block text-center px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                  >
                    Get Started
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <footer className="mt-auto py-6 px-4 text-center text-xs text-slate-500 border-t border-slate-200">
        {appName} · Multi-Tenant Indian Restaurant POS SaaS · Currency: INR · Timezone: Asia/Kolkata
      </footer>
    </div>
  );
}
