'use client';

import React, { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  Monitor,
  Receipt,
  UtensilsCrossed
} from 'lucide-react';
import { FaqItem } from '@/lib/types';

export function DashboardPreviewTabs({
  eyebrow,
  title,
  subtitle,
  tabs
}: {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  tabs: Array<{ id: string; label: string; heading: string; summary: string }>;
}) {
  const safeTabs = tabs?.length ? tabs : [];
  const [activeId, setActiveId] = useState(safeTabs[0]?.id || 'pos');
  const activeTab = safeTabs.find((t) => t.id === activeId) || safeTabs[0];

  if (!activeTab) return null;

  return (
    <section className="py-16 sm:py-20 bg-slate-50/70 dark:bg-slate-900/40 border-y border-slate-200/70 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="max-w-3xl mx-auto text-center space-y-3">
          {eyebrow && (
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 text-xs font-bold uppercase tracking-wider">
              {eyebrow}
            </div>
          )}
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {safeTabs.map((t) => {
            const selected = t.id === activeTab.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveId(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${
                  selected
                    ? 'bg-slate-900 dark:bg-orange-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                {t.id === 'kds' ? (
                  <ChefHat className="w-4 h-4" />
                ) : t.id === 'analytics' ? (
                  <BarChart3 className="w-4 h-4" />
                ) : (
                  <Monitor className="w-4 h-4" />
                )}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xl overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-900 text-slate-200 flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span className="ml-2 text-xs font-mono text-slate-400">
                RestoKit Pos Workspace · {activeTab.label}
              </span>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
              Live Sync Active
            </span>
          </div>

          <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                {activeTab.label}
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug">
                {activeTab.heading}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {activeTab.summary}
              </p>
              <div className="pt-2 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Deterministic decimal-safe backend math & GST slabs</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Keyboard shortcuts (F2 Search · F9 KOT · F10 Pay)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Light & dark mode optimized for evening service</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              {activeTab.id === 'kds' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-slate-50 dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800">
                  {[
                    {
                      kot: 'KOT #14 · T-04',
                      station: 'Tandoor Station',
                      age: '3 min ago',
                      status: 'Preparing',
                      items: ['2x Garlic Naan', '1x Paneer Tikka Platter']
                    },
                    {
                      kot: 'KOT #15 · Takeaway',
                      station: 'Main Kitchen',
                      age: '1 min ago',
                      status: 'New Ticket',
                      items: ['1x Butter Chicken (Boneless)', '2x Jeera Rice']
                    }
                  ].map((ticket) => (
                    <div
                      key={ticket.kot}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 space-y-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {ticket.kot}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">
                          {ticket.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ticket.station} · {ticket.age}
                      </div>
                      <ul className="space-y-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                        {ticket.items.map((it) => (
                          <li key={it} className="flex items-center gap-1.5">
                            <UtensilsCrossed className="w-3 h-3 text-orange-500" />
                            <span>{it}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : activeTab.id === 'analytics' ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { k: 'Net Sales (IST Day)', v: '₹48,920' },
                      { k: 'CGST + SGST (5%)', v: '₹2,446' },
                      { k: 'Avg Ticket Size', v: '₹685' }
                    ].map((m) => (
                      <div
                        key={m.k}
                        className="rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3"
                      >
                        <div className="text-[11px] text-slate-500">{m.k}</div>
                        <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                          {m.v}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="h-32 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex items-end gap-2">
                    {[42, 65, 52, 88, 76, 94, 81].map((h, i) => (
                      <div key={i} className="flex-1 flex flex-col items-center gap-1">
                        <div
                          style={{ height: `${h}%` }}
                          className="w-full rounded-t-md bg-gradient-to-t from-orange-600 to-amber-400"
                        />
                        <span className="text-[10px] text-slate-400">D{i + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-2">
                    {[
                      { name: 'Butter Chicken', price: '₹360', tag: 'Main Course' },
                      { name: 'Tandoori Roti (Butter)', price: '₹35', tag: 'Breads' },
                      { name: 'Paneer Lababdar', price: '₹310', tag: 'Veg Chef Special' },
                      { name: 'Masala Chaas', price: '₹75', tag: 'Beverages' }
                    ].map((dish) => (
                      <div
                        key={dish.name}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 flex items-center justify-between"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {dish.name}
                          </div>
                          <div className="text-[11px] text-slate-500">{dish.tag}</div>
                        </div>
                        <span className="text-xs font-extrabold text-orange-600">{dish.price}</span>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>Table T-04 · Dine-In</span>
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px]">
                          KOT Synced
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                        <span>Subtotal</span>
                        <span>₹745.00</span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex justify-between">
                        <span>CGST (2.5%) + SGST (2.5%)</span>
                        <span>₹37.25</span>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                        <span>Payable</span>
                        <span>₹782.00</span>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <span className="text-center py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold">
                        Send KOT
                      </span>
                      <span className="text-center py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1">
                        <Receipt className="w-3.5 h-3.5" /> Bill & Pay
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function FaqAccordion({ faqs }: { faqs: FaqItem[] }) {
  const [openId, setOpenId] = useState<string | null>(faqs[0]?.id || null);

  if (!faqs || faqs.length === 0) return null;

  return (
    <div className="space-y-3 max-w-3xl mx-auto">
      {faqs.map((faq) => {
        const isOpen = openId === faq.id;
        return (
          <div
            key={faq.id}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition"
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenId(isOpen ? null : faq.id)}
              className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition"
            >
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                  {faq.category}
                </span>
                <div className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {faq.question}
                </div>
              </div>
              <ChevronDown
                className={`w-5 h-5 text-slate-400 shrink-0 transition-transform ${
                  isOpen ? 'rotate-180 text-orange-600' : ''
                }`}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-4 pt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800/80">
                {faq.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
