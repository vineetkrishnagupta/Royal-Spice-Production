import React from 'react';
import { Link } from 'react-router-dom';
import { ChefHat, CheckCircle2, Receipt, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';

interface AuthShellProps {
  mode: 'login' | 'register' | 'forgot' | 'reset';
  title: string;
  subtitle: string;
  badge?: React.ReactNode;
  maxWidth?: 'compact' | 'wide';
  children: React.ReactNode;
}

export function AuthShell({
  mode,
  title,
  subtitle,
  badge,
  maxWidth = 'compact',
  children
}: AuthShellProps) {
  const { publicConfig } = useAuth();
  const appName = publicConfig?.app.name || 'VyaparBite Restaurant POS';
  const showModeTabs = mode === 'login' || mode === 'register';

  const heroTitle =
    mode === 'register'
      ? 'Launch your restaurant POS, KDS & GST billing in minutes.'
      : mode === 'forgot' || mode === 'reset'
      ? 'Fast, secure account recovery for your outlet team.'
      : 'Fast billing, kitchen KOTs & GST control in one workspace.';

  const heroDesc =
    mode === 'register'
      ? 'Set up tables, GST slabs, thermal printers, and staff roles in a clean isolated tenant workspace built for Indian hospitality.'
      : 'Built for high-volume dine-in floors, takeaway counters, late-night shifts, and real-time kitchen displays.';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:grid lg:grid-cols-12">
      {/* Desktop Left Showcase Panel */}
      <aside className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-slate-950 text-white flex-col justify-between p-8 xl:p-11 border-r border-slate-800/90">
        {/* Subtle Ambient Background Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full blur-3xl opacity-25"
          style={{ background: 'rgb(var(--accent-600))' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-indigo-600/15 blur-3xl"
        />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link to="/login" className="inline-flex items-center gap-2.5 group min-w-0">
            <span className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center text-sm font-extrabold shadow-sm shrink-0 group-hover:scale-[1.03] transition-transform">
              VB
            </span>
            <span className="font-bold text-base xl:text-lg tracking-tight text-white truncate">
              {appName}
            </span>
          </Link>
        </div>

        {/* Headline + Live Terminal Visual */}
        <div className="relative z-10 my-auto py-8 space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-800 bg-slate-900/80 text-[11px] font-bold uppercase tracking-wider text-orange-300">
              POS · KDS · GST · CRM
            </span>
            <h2 className="text-2xl xl:text-3xl font-extrabold tracking-tight text-white leading-snug">
              {heroTitle}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md">{heroDesc}</p>
          </div>

          {/* Crisp Mini Product Snapshot */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 backdrop-blur-sm p-4 space-y-3 shadow-xl max-w-md">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-100 truncate">
                  Live Outlet Counter Snapshot
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] font-mono font-semibold text-slate-300 shrink-0">
                IST Business Day
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Active Order #
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-extrabold text-white">ORD-0042</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 font-mono text-[10px] text-slate-300">
                    #148
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Kitchen Ticket
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-extrabold text-white">KOT-0018</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-[10px] font-bold text-emerald-300">
                    Ready
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-300 pt-0.5">
              <span>Table T4 · Dine-In · CGST+SGST 5%</span>
              <span className="font-bold text-emerald-300 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Auto-Synced
              </span>
            </div>
          </div>

          {/* 3 Feature Highlights */}
          <div className="space-y-3 pt-1 max-w-md">
            {[
              {
                icon: <ChefHat className="w-4 h-4 text-orange-400" />,
                title: 'Instant Incremental KOT & KDS',
                desc: 'Station routing, customizable daily reset timing (including 6 PM–3 AM shifts) & live timers.'
              },
              {
                icon: <Receipt className="w-4 h-4 text-orange-400" />,
                title: 'Indian GST & Flexible Billing',
                desc: 'Split, partial & hold payments with 58mm, 80mm thermal slips and formal A4 Tax Invoices.'
              },
              {
                icon: <ShieldCheck className="w-4 h-4 text-orange-400" />,
                title: 'Tenant Isolation & Role Access',
                desc: 'Granular Cashier, Captain, Kitchen & Manager permissions with clean audit logs.'
              }
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg border border-slate-800 bg-slate-900/90 flex items-center justify-center shrink-0 mt-0.5">
                  {item.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">{item.title}</div>
                  <div className="text-xs text-slate-400 leading-relaxed">{item.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Trust Chips */}
        <div className="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-slate-400 border-t border-slate-800/80 pt-4">
          <span>CGST / SGST / IGST Ready</span>
          <span>·</span>
          <span>Multi-Branch Support</span>
          <span>·</span>
          <span>Encrypted Sessions</span>
        </div>
      </aside>

      {/* Right Interactive Auth Surface */}
      <main className="flex-1 lg:col-span-7 flex flex-col justify-center py-8 px-4 sm:px-8 lg:px-12 xl:px-16">
        <div className={`w-full mx-auto ${maxWidth === 'wide' ? 'max-w-[580px]' : 'max-w-[440px]'}`}>
          {/* Mobile / Tablet Compact Header */}
          <div className="lg:hidden flex items-center justify-center gap-2.5 mb-5">
            <Link to="/login" className="inline-flex items-center gap-2 font-bold text-slate-900 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center text-xs font-extrabold shrink-0">
                VB
              </span>
              <span className="text-base font-extrabold tracking-tight truncate">{appName}</span>
            </Link>
          </div>

          {/* Segmented Mode Switcher for Sign In vs Register */}
          {showModeTabs && (
            <div className="mb-4 p-1 rounded-xl bg-slate-100 border border-slate-200/80 grid grid-cols-2 gap-1">
              <Link
                to="/login"
                className={`text-center py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className={`text-center py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </Link>
            </div>
          )}

          {/* Elevated Auth Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 sm:p-8 animate-ui-fade">
            <div className="mb-6">
              {badge && <div className="mb-3">{badge}</div>}
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                {title}
              </h1>
              <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
            </div>

            {children}
          </div>

          <p className="mt-5 text-center text-xs text-slate-500">
            Protected by role-based access control and isolated tenant data security.
          </p>
        </div>
      </main>
    </div>
  );
}
