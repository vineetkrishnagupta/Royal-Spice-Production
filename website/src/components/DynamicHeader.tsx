'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowRight,
  ChevronDown,
  Menu,
  Monitor,
  Moon,
  Sparkles,
  Sun,
  X
} from 'lucide-react';
import { WebsiteSettings } from '@/lib/types';
import { resolvePosAppUrl } from '@/lib/websiteApi';
import { CmsImage } from './CmsImage';
import { useWebsiteTheme } from './ThemeProvider';

export function DynamicHeader({ settings }: { settings: WebsiteSettings }) {
  const pathname = usePathname();
  const { preference, resolvedTheme, cycleTheme } = useWebsiteTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  const navItems = (settings.header_nav || []).filter((item) => item.isEnabled !== false);
  const ctas = settings.header_ctas || {};

  const initials = settings.site_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const lightStyle =
    resolvedTheme === 'light'
      ? {
          backgroundColor: settings.header_bg_color || '#ffffff',
          color: settings.header_text_color || '#0f172a'
        }
      : undefined;

  return (
    <>
      {settings.announcement_enabled && settings.announcement_text && (
        <div className="bg-slate-950 text-slate-100 text-xs py-2 px-4 border-b border-slate-800">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-2 text-center">
            <Sparkles className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span className="font-medium text-slate-200">{settings.announcement_text}</span>
            {settings.announcement_link_text && settings.announcement_link_url && (
              <Link
                href={settings.announcement_link_url}
                className="inline-flex items-center gap-1 font-semibold text-orange-400 hover:text-orange-300 underline-offset-2 hover:underline"
              >
                <span>{settings.announcement_link_text}</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            )}
          </div>
        </div>
      )}

      <header
        style={lightStyle}
        className={`${
          settings.header_sticky !== false ? 'sticky top-0' : 'relative'
        } z-40 border-b border-slate-200/80 dark:border-slate-800 dark:bg-slate-950/95 backdrop-blur-md transition-colors`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-extrabold tracking-tight text-base sm:text-lg min-w-0 shrink-0"
          >
            {settings.logo_url ? (
              <CmsImage
                src={settings.logo_url}
                alt={`${settings.site_name} logo`}
                width={36}
                height={36}
                className="w-9 h-9 rounded-xl object-contain shrink-0"
              />
            ) : (
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white text-xs font-extrabold flex items-center justify-center shadow-sm shrink-0">
                {initials || 'VB'}
              </span>
            )}
            <span className="truncate dark:text-white">{settings.site_name}</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const hasChildren = Array.isArray(item.children) && item.children.length > 0;
              const isActive = pathname === item.url;
              if (!hasChildren) {
                return (
                  <Link
                    key={item.id}
                    href={item.url}
                    target={item.openInNewTab ? '_blank' : undefined}
                    rel={item.openInNewTab ? 'noreferrer' : undefined}
                    className={`px-3.5 py-2 rounded-xl text-sm font-medium transition ${
                      isActive
                        ? 'text-orange-600 dark:text-orange-400 bg-orange-50/70 dark:bg-orange-950/40 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              }

              const isOpen = openDropdown === item.id;
              return (
                <div
                  key={item.id}
                  className="relative"
                  onMouseEnter={() => setOpenDropdown(item.id)}
                  onMouseLeave={() => setOpenDropdown(null)}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenDropdown(isOpen ? null : item.id)}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 transition"
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {isOpen && (
                    <div className="absolute left-0 top-full pt-2 w-80 z-50">
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-2 space-y-1">
                        {item.children!.map((sub) => (
                          <Link
                            key={sub.id}
                            href={sub.url}
                            onClick={() => setOpenDropdown(null)}
                            className="block rounded-xl px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition"
                          >
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {sub.label}
                            </div>
                            {sub.description && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {sub.description}
                              </div>
                            )}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Switch color theme (current: ${preference})`}
              title={`Theme: ${preference} (click to cycle)`}
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              {preference === 'dark' ? (
                <Moon className="w-4 h-4 text-indigo-400" />
              ) : preference === 'system' ? (
                <Monitor className="w-4 h-4 text-orange-500" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
            </button>

            {ctas.showLogin !== false && (
              <a
                href={resolvePosAppUrl(ctas.loginUrl || '/login', settings.pos_app_url)}
                className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                {ctas.loginLabel || 'Login'}
              </a>
            )}

            {ctas.showPrimary !== false && (
              <a
                href={resolvePosAppUrl(ctas.primaryUrl || '/register', settings.pos_app_url)}
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-sm transition"
              >
                <span>{ctas.primaryLabel || 'Get Started'}</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle mobile menu"
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-3">
            <div className="space-y-1">
              {navItems.map((item) => (
                <div key={item.id} className="space-y-1">
                  <Link
                    href={item.url}
                    onClick={() => setMobileOpen(false)}
                    className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {item.label}
                  </Link>
                  {Array.isArray(item.children) && item.children.length > 0 && (
                    <div className="pl-4 space-y-1 border-l border-slate-200 dark:border-slate-800 ml-3">
                      {item.children.map((sub) => (
                        <Link
                          key={sub.id}
                          href={sub.url}
                          onClick={() => setMobileOpen(false)}
                          className="block px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-orange-600"
                        >
                          {sub.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <a
                href={resolvePosAppUrl(ctas.loginUrl || '/login', settings.pos_app_url)}
                className="w-full text-center px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100"
              >
                {ctas.loginLabel || 'Login'}
              </a>
              <a
                href={resolvePosAppUrl(ctas.primaryUrl || '/register', settings.pos_app_url)}
                className="w-full text-center px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold"
              >
                {ctas.primaryLabel || 'Get Started'}
              </a>
            </div>
          </div>
        )}
      </header>
    </>
  );
}
