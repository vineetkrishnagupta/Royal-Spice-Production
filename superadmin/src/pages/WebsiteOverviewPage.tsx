import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Inbox,
  Mail,
  MessageSquareQuote,
  Newspaper,
  Scale,
  Settings2
} from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DashboardSkeleton } from '../components/ui/StateViews';
import { useToast } from '../components/ui/ToastContext';
import { api, ApiError } from '../services/api';

interface OverviewResponse {
  stats: {
    published_pages: number;
    legal_pages: number;
    published_posts: number;
    draft_posts: number;
    open_inquiries: number;
    total_inquiries: number;
    active_subscribers: number;
    testimonials_count: number;
    faqs_count: number;
    media_count: number;
  };
  recentInquiries: Array<{
    id: string;
    inquiry_type: string;
    name: string;
    email: string;
    phone: string | null;
    restaurant_name: string | null;
    subject: string | null;
    status: string;
    created_at: string;
  }>;
  recentPosts: Array<{
    id: string;
    title: string;
    slug: string;
    status: string;
    published_at: string | null;
    updated_at: string;
    category_name: string | null;
  }>;
}

const STATUS_BADGE: Record<string, string> = {
  new: 'bg-orange-100 text-orange-800',
  in_review: 'bg-blue-100 text-blue-800',
  scheduled: 'bg-indigo-100 text-indigo-800',
  resolved: 'bg-emerald-100 text-emerald-800',
  archived: 'bg-slate-100 text-slate-600',
  published: 'bg-emerald-100 text-emerald-800',
  draft: 'bg-amber-100 text-amber-800'
};

export function WebsiteOverviewPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<OverviewResponse | null>(() =>
    api.peek<OverviewResponse>('/super-admin/website/overview')
  );
  const [siteUrl, setSiteUrl] = useState('');
  const [loading, setLoading] = useState(() => !api.peek('/super-admin/website/overview'));

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [ov, settings] = await Promise.all([
          api.get<OverviewResponse>('/super-admin/website/overview'),
          api.get<any>('/super-admin/website/settings')
        ]);
        if (!active) return;
        setData(ov);
        if (settings?.default_seo?.siteUrl) {
          setSiteUrl(settings.default_seo.siteUrl);
        }
      } catch (err) {
        if (active) {
          showToast(err instanceof ApiError ? err.message : 'Failed to load website overview', 'error');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (loading || !data) {
    return (
      <SuperAdminLayout title="Website Overview">
        <DashboardSkeleton cards={4} />
      </SuperAdminLayout>
    );
  }

  const s = data.stats;

  const statCards = [
    {
      label: 'Published Pages',
      value: s.published_pages,
      sub: `${s.legal_pages} legal documents managed`,
      icon: <FileText className="w-5 h-5 text-orange-600" />,
      to: '/website/pages'
    },
    {
      label: 'Blog Articles',
      value: s.published_posts,
      sub: `${s.draft_posts} drafts or scheduled`,
      icon: <Newspaper className="w-5 h-5 text-blue-600" />,
      to: '/website/blog'
    },
    {
      label: 'Open Inquiries',
      value: s.open_inquiries,
      sub: `${s.total_inquiries} total contact & demo requests`,
      icon: <Inbox className="w-5 h-5 text-emerald-600" />,
      to: '/website/leads'
    },
    {
      label: 'Newsletter Subscribers',
      value: s.active_subscribers,
      sub: `${s.media_count} assets in media library`,
      icon: <Mail className="w-5 h-5 text-indigo-600" />,
      to: '/website/leads?tab=subscribers'
    }
  ];

  const quickLinks = [
    { title: 'Brand, Header & Footer', desc: 'Logo, nav menus, dropdowns, CTAs & footer', to: '/website/settings', icon: <Settings2 className="w-4 h-4 text-orange-600" /> },
    { title: 'Homepage Sections (17)', desc: 'Hero, features, previews, stats & CTA copy', to: '/website/settings?tab=home', icon: <Globe className="w-4 h-4 text-orange-600" /> },
    { title: 'Pages, Legal & SEO', desc: 'Edit all main pages, policies & JSON-LD', to: '/website/pages', icon: <Scale className="w-4 h-4 text-orange-600" /> },
    { title: 'Testimonials & FAQs', desc: 'Customer proof cards & help accordion items', to: '/website/content', icon: <MessageSquareQuote className="w-4 h-4 text-orange-600" /> },
    { title: 'Media Library', desc: 'Upload & manage logos, banners & OG images', to: '/website/media', icon: <ImageIcon className="w-4 h-4 text-orange-600" /> },
    { title: 'Public Pricing Plans', desc: 'Configure plan highlights & Popular badge', to: '/plans', icon: <HelpCircle className="w-4 h-4 text-orange-600" /> }
  ];

  return (
    <SuperAdminLayout title="Website Overview">
      <div className="space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
              Dynamic Public Website CMS
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">
              Control every public page, legal policy, blog article, and SEO tag live
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes saved here trigger instant Next.js cache revalidation on your public storefront.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/website/settings"
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Edit Site Settings
            </Link>
            {siteUrl ? (
              <a
                href={siteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 transition"
              >
                <span>Open Public Website</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <Link
                to="/website/settings"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold hover:bg-slate-200 transition"
                title="Set Site URL in Website Settings (SEO tab)"
              >
                <span>Set Website URL</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((c) => (
            <Link
              key={c.label}
              to={c.to}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-orange-300 transition group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {c.label}
                </span>
                <span className="p-2 rounded-xl bg-slate-50 group-hover:bg-orange-50 transition">
                  {c.icon}
                </span>
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">
                {c.value}
              </div>
              <div className="text-xs text-slate-500 mt-1">{c.sub}</div>
            </Link>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {quickLinks.map((q) => (
            <Link
              key={q.title}
              to={q.to}
              className="bg-white rounded-2xl border border-slate-200 p-4 hover:border-orange-300 transition flex items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="p-2 rounded-xl bg-orange-50 shrink-0">{q.icon}</span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{q.title}</div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">{q.desc}</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </Link>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Inquiries & Demo Requests</h3>
                <p className="text-xs text-slate-500">Latest inbound submissions from Contact, Demo & Meeting forms</p>
              </div>
              <Link to="/website/leads" className="text-xs font-semibold text-orange-600 hover:underline">
                View all
              </Link>
            </div>
            {data.recentInquiries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No inquiries received yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recentInquiries.map((inq) => (
                  <div key={inq.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">{inq.name}</span>
                        <span className="text-[11px] uppercase font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          {inq.inquiry_type}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {inq.email} {inq.restaurant_name ? `· ${inq.restaurant_name}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize shrink-0 ${
                        STATUS_BADGE[inq.status] || 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {inq.status.replace('_', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Blog Articles</h3>
                <p className="text-xs text-slate-500">Latest editorial & SEO posts across hospitality topics</p>
              </div>
              <Link to="/website/blog" className="text-xs font-semibold text-orange-600 hover:underline">
                Manage blog
              </Link>
            </div>
            {data.recentPosts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No blog posts yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.recentPosts.map((post) => (
                  <div key={post.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{post.title}</div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        /blog/{post.slug} {post.category_name ? `· ${post.category_name}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize shrink-0 ${
                        STATUS_BADGE[post.status] || 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {post.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </SuperAdminLayout>
  );
}
