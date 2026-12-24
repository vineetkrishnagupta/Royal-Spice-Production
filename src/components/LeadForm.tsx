'use client';

import React, { useState } from 'react';
import { Calendar, CheckCircle2, Clock, Loader2, Send } from 'lucide-react';
import { API_PUBLIC_BASE } from '@/lib/websiteApi';

export type InquiryMode = 'contact' | 'demo' | 'meeting' | 'support';

interface LeadFormProps {
  mode: InquiryMode;
  sourcePage: string;
  title?: string;
  subtitle?: string;
}

const MODE_LABELS: Record<InquiryMode, { cta: string; subjectPlaceholder: string }> = {
  contact: {
    cta: 'Send Inquiry',
    subjectPlaceholder: 'Pricing, multi-outlet migration, GST billing...'
  },
  demo: {
    cta: 'Book Live Demo',
    subjectPlaceholder: 'Walkthrough for fine-dining, cafe, or bakery workflow'
  },
  meeting: {
    cta: 'Confirm Meeting Slot',
    subjectPlaceholder: 'Rollout planning or hardware consultation'
  },
  support: {
    cta: 'Submit Support Request',
    subjectPlaceholder: 'Thermal printer setup, menu CSV, or account assistance'
  }
};

export function LeadForm({ mode, sourcePage, title, subtitle }: LeadFormProps) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    restaurantName: '',
    city: '',
    subject: '',
    message: '',
    preferredDate: '',
    preferredTime: '11:00 AM IST',
    teamSize: '1 Outlet'
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch(`${API_PUBLIC_BASE}/api/v1/public/website/inquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryType: mode,
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          restaurantName: form.restaurantName.trim() || null,
          city: form.city.trim() || null,
          subject: form.subject.trim() || null,
          message: form.message.trim(),
          preferredDate: mode === 'demo' || mode === 'meeting' ? form.preferredDate || null : null,
          preferredTime: mode === 'demo' || mode === 'meeting' ? form.preferredTime || null : null,
          teamSize: mode === 'demo' || mode === 'meeting' ? form.teamSize || null : null,
          sourcePage
        })
      });

      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(json?.error?.message || 'Unable to submit request. Check your details and try again.');
        return;
      }

      setSuccessMsg(json.data?.message || 'Thank you! Our team has logged your request.');
      setForm({
        name: '',
        email: '',
        phone: '',
        restaurantName: '',
        city: '',
        subject: '',
        message: '',
        preferredDate: '',
        preferredTime: '11:00 AM IST',
        teamSize: '1 Outlet'
      });
    } catch {
      setError('Network error submitting form. Please verify your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
      {title && <h2 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h2>}
      {subtitle && (
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 mb-6">{subtitle}</p>
      )}

      {successMsg && (
        <div className="mb-6 rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex items-start gap-3 text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-semibold">Request Confirmed</div>
            <div className="mt-0.5 opacity-90">{successMsg}</div>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-6 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Full Name *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Ananya Sharma"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Work Email *
            </label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@restaurant.in"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Phone / WhatsApp
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 98765 43210"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Restaurant / Cafe Name
            </label>
            <input
              type="text"
              value={form.restaurantName}
              onChange={(e) => setForm({ ...form, restaurantName: e.target.value })}
              placeholder="Royal Spice Kitchen"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              City
            </label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Bengaluru / Mumbai / Delhi"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {(mode === 'demo' || mode === 'meeting') && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Outlets Count
              </label>
              <select
                value={form.teamSize}
                onChange={(e) => setForm({ ...form, teamSize: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="1 Outlet">1 Outlet</option>
                <option value="2–5 Outlets">2–5 Outlets</option>
                <option value="6–15 Outlets">6–15 Outlets</option>
                <option value="15+ Outlets">15+ Outlets</option>
              </select>
            </div>
          )}

          {(mode === 'demo' || mode === 'meeting') && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-orange-600" /> Preferred Date
                  </span>
                </label>
                <input
                  type="date"
                  value={form.preferredDate}
                  onChange={(e) => setForm({ ...form, preferredDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-orange-600" /> Preferred Time Window
                  </span>
                </label>
                <select
                  value={form.preferredTime}
                  onChange={(e) => setForm({ ...form, preferredTime: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="10:30 AM IST">10:30 AM – 12:30 PM IST</option>
                  <option value="02:30 PM IST">02:30 PM – 04:30 PM IST</option>
                  <option value="05:00 PM IST">05:00 PM – 07:00 PM IST</option>
                </select>
              </div>
            </>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Subject
          </label>
          <input
            type="text"
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })}
            placeholder={MODE_LABELS[mode].subjectPlaceholder}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Details / Questions *
          </label>
          <textarea
            rows={4}
            required
            minLength={4}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            placeholder="Share your counter setup, dining capacity, printer requirements, or questions..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-60"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>{submitting ? 'Submitting...' : MODE_LABELS[mode].cta}</span>
        </button>
      </form>
    </div>
  );
}
