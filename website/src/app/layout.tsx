import type { Metadata } from 'next';
import { DynamicFooter } from '@/components/DynamicFooter';
import { DynamicHeader } from '@/components/DynamicHeader';
import { ThemeProvider } from '@/components/ThemeProvider';
import { getBootstrapData, resolveCmsMediaUrl } from '@/lib/websiteApi';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getBootstrapData();
  const favicon = resolveCmsMediaUrl(settings.favicon_url);
  return {
    title: {
      default: settings.default_seo?.defaultTitle || settings.site_name,
      template: `%s | ${settings.site_name}`
    },
    description: settings.default_seo?.defaultDescription || settings.description,
    icons: favicon ? { icon: favicon, shortcut: favicon, apple: favicon } : undefined
  };
}

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { settings } = await getBootstrapData();

  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen flex flex-col font-sans antialiased bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <ThemeProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-orange-600 focus:text-white focus:text-xs focus:font-bold"
          >
            Skip to main content
          </a>
          <DynamicHeader settings={settings} />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <DynamicFooter settings={settings} />
        </ThemeProvider>
      </body>
    </html>
  );
}
