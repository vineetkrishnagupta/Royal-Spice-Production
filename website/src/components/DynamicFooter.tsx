'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Globe,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  Phone,
  Send,
  Twitter,
  Youtube
} from 'lucide-react';
import { WebsiteSettings } from '@/lib/types';
import { API_PUBLIC_BASE } from '@/lib/websiteApi';
import { CmsImage } from './CmsImage';

const LEGAL_LINKS = [
  { label: 'Privacy Policy', href: '/privacy-policy' },
  { label: 'Terms & Conditions', href: '/terms-and-conditions' },
  { label: 'Cookie Policy', href: '/cookie-policy' },
  { label: 'Refund & Cancellation', href: '/refund-cancellation-policy' },
  { label: 'Disclaimer', href: '/disclaimer' },
  { label: 'Shipping & Delivery', href: '/shipping-delivery-policy' },
  { label: 'Acceptable Use Policy', href: '/acceptable-use-policy' },
  { label: 'Data Processing Policy', href: '/data-processing-policy' }
];

function SocialIcon({ platform }: { platform: string }) {
  switch (platform) {
    case 'youtube':
      return <Youtube className="w-4 h-4" />;
    case 'linkedin':
      return <Linkedin className="w-4 h-4" />;
    case 'instagram':
      return <Instagram className="w-4 h-4" />;
    case 'twitter':
      return <Twitter className="w-4 h-4" />;
    default:
      return <Globe className="w-4 h-4" />;
  }
}

export function DynamicFooter({ settings }: { settings: WebsiteSettings }) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const footer = settings.footer_config || { showNewsletter: true, columns: [] };
  const socialLinks = (settings.social_links || []).filter((s) => s.isEnabled !== false);
  const initials = settings.site_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_PUBLIC_BASE}/api/v1/public/website/newsletter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), source: 'footer' })
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setFeedback({ type: 'err', text: json?.error?.message || 'Unable to subscribe right now.' });
      } else {
        setEmail('');
        setFeedback({ type: 'ok', text: 'Subscribed! Check your inbox for product updates.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error while subscribing. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="bg-slate-950 text-slate-300 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">
        {footer.showNewsletter !== false && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h3 className="text-lg font-bold text-white">
                {footer.newsletterTitle || 'Hospitality & Product Updates'}
              </h3>
              <p className="text-sm text-slate-400 mt-1">
                {footer.newsletterDescription ||
                  'Practical playbooks on GST invoicing, KOT workflows, and restaurant releases.'}
              </p>
            </div>
            <form onSubmit={handleSubscribe} className="w-full lg:w-auto lg:min-w-[380px] space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your work email"
                  aria-label="Newsletter email address"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Joining...' : 'Subscribe'}</span>
                </button>
              </div>
              {feedback && (
                <div
                  className={`text-xs flex items-center gap-1.5 ${
                    feedback.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {feedback.type === 'ok' && <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{feedback.text}</span>
                </div>
              )}
            </form>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5 font-extrabold text-lg text-white">
              {settings.logo_url ? (
                <CmsImage
                  src={settings.logo_url}
                  alt={settings.site_name}
                  width={36}
                  height={36}
                  className="w-9 h-9 rounded-xl object-contain"
                />
              ) : (
                <span className="w-9 h-9 rounded-xl bg-orange-600 text-white text-xs font-extrabold flex items-center justify-center">
                  {initials || 'VB'}
                </span>
              )}
              <span>{settings.site_name}</span>
            </Link>
            <p className="text-sm text-slate-400 leading-relaxed">{settings.description}</p>

            <div className="space-y-2 text-xs text-slate-400 pt-1">
              <div className="flex items-start gap-2">
                <Mail className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                <span>{settings.primary_email}</span>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                <span>
                  {settings.phone}
                  {settings.whatsapp_number ? ` · WhatsApp: ${settings.whatsapp_number}` : ''}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                <span>{settings.address}</span>
              </div>
              {settings.gst_number && (
                <div className="text-[11px] font-mono text-slate-500 pt-1">
                  GSTIN: {settings.gst_number}
                </div>
              )}
            </div>

            {socialLinks.length > 0 && (
              <div className="flex items-center gap-2 pt-2">
                {socialLinks.map((soc) => (
                  <a
                    key={soc.id}
                    href={soc.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={soc.label}
                    className="w-9 h-9 rounded-xl border border-slate-800 bg-slate-900 hover:border-orange-500 hover:text-orange-400 flex items-center justify-center transition"
                  >
                    <SocialIcon platform={soc.platform} />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-3 gap-6">
            {(footer.columns || []).map((col) => (
              <div key={col.id} className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  {col.title}
                </h4>
                <ul className="space-y-2 text-sm">
                  {(col.links || []).map((lnk) => (
                    <li key={lnk.id}>
                      <Link href={lnk.url} className="text-slate-400 hover:text-white transition">
                        {lnk.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Legal & Trust</h4>
            <ul className="grid grid-cols-1 gap-2 text-xs">
              {LEGAL_LINKS.map((lnk) => (
                <li key={lnk.href}>
                  <Link href={lnk.href} className="text-slate-400 hover:text-white transition">
                    {lnk.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            © {new Date().getFullYear()} {settings.company_name}. {settings.copyright_text}
          </div>
          <div className="flex items-center gap-4">
            <Link href="/sitemap.xml" className="hover:text-slate-300">
              Sitemap
            </Link>
            <Link href="/support" className="hover:text-slate-300">
              Support
            </Link>
            <Link href="/contact" className="hover:text-slate-300">
              Contact
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
