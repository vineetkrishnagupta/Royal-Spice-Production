import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <section className="py-24 px-4 sm:px-6 lg:px-8 text-center max-w-2xl mx-auto space-y-6">
      <div className="w-14 h-14 rounded-2xl bg-orange-100 dark:bg-orange-950/60 text-orange-600 flex items-center justify-center mx-auto">
        <Compass className="w-7 h-7" />
      </div>
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-orange-600">404 · Page Not Found</div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          We couldn’t find that page
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
          The URL may have been moved, unpublished in Super Admin, or typed incorrectly.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>
        <Link
          href="/features"
          className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          Explore Features
        </Link>
        <Link
          href="/support"
          className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          Contact Support
        </Link>
      </div>
    </section>
  );
}
