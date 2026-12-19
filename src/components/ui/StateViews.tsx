import React from 'react';
import { Inbox, Loader2 } from 'lucide-react';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-slate-200/80 ${className}`} />;
}

export function TableSkeleton({ columns = 5, rows = 6 }: { columns?: number; rows?: number }) {
  const colCount = Math.max(2, Math.min(8, columns));
  const widths = ['w-36', 'w-24', 'w-28', 'w-20', 'w-16', 'w-24', 'w-20', 'w-16'];

  return (
    <div aria-busy="true" aria-label="Loading table" className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead className="bg-slate-50/90 border-b border-slate-200">
          <tr>
            {Array.from({ length: colCount }).map((_, idx) => (
              <th key={idx} className="px-3 sm:px-4 py-3 text-left">
                <Skeleton className="h-3 w-20 rounded" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {Array.from({ length: rows }).map((_, rIdx) => (
            <tr key={rIdx} className="even:bg-slate-50/40">
              {Array.from({ length: colCount }).map((__, cIdx) => (
                <td key={cIdx} className="px-3 sm:px-4 py-3.5">
                  <div className="space-y-1.5">
                    <Skeleton
                      className={`h-3.5 ${widths[(rIdx + cIdx) % widths.length]}`}
                    />
                    {cIdx === 0 && <Skeleton className="h-2.5 w-20 bg-slate-200/60" />}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DashboardSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading overview" className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: cards }).map((_, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-5 w-5 rounded-md" />
            </div>
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-3 w-36 bg-slate-200/60" />
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <Skeleton className="h-5 w-44" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-12" />
              <Skeleton className="h-3 w-20 bg-slate-200/60" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FormSkeleton({
  fields = 6,
  includeTable = false
}: {
  fields?: number;
  includeTable?: boolean;
}) {
  return (
    <div aria-busy="true" aria-label="Loading settings" className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
        <Skeleton className="h-5 w-44" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: fields }).map((_, idx) => (
            <div key={idx} className="space-y-2">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Skeleton className="h-10 w-40 rounded-xl" />
        </div>
      </div>

      {includeTable && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/60">
            <Skeleton className="h-5 w-44" />
          </div>
          <TableSkeleton columns={5} rows={5} />
        </div>
      )}
    </div>
  );
}

export function AppShellSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading console" className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex bg-slate-50">
      <aside className="hidden lg:flex w-64 bg-slate-950 flex-col justify-between p-4 shrink-0">
        <div className="space-y-4">
          <Skeleton className="h-10 w-full rounded-xl bg-slate-800" />
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-full rounded-xl bg-slate-800/80" />
            ))}
          </div>
        </div>
        <Skeleton className="h-12 w-full rounded-xl bg-slate-800" />
      </aside>
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-3 sm:px-6 py-3.5 flex items-center justify-between">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-6 w-32 rounded-full hidden sm:block" />
        </header>
        <div className="flex-1 p-3 sm:p-6 max-w-7xl w-full mx-auto">
          <DashboardSkeleton />
        </div>
      </div>
    </div>
  );
}

export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-slate-500 gap-3">
      <Loader2 className="w-7 h-7 animate-spin text-orange-600" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center border border-dashed border-slate-300 rounded-2xl bg-white">
      <Inbox className="w-10 h-10 text-slate-400 mb-3" />
      <h4 className="text-base font-semibold text-slate-800">{title}</h4>
      {description && <p className="text-sm text-slate-500 mt-1 max-w-md">{description}</p>}
    </div>
  );
}
