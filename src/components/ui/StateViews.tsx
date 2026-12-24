import React from 'react';
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`ui-shimmer rounded-lg ${className}`} />;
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

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard" className="space-y-5">
      {/* Row 1: 4 Live Operational Strip Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-sm flex items-center justify-between gap-3"
          >
            <div className="space-y-2 flex-1 min-w-0">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-3 w-32 bg-slate-200/60" />
            </div>
            <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
          </div>
        ))}
      </div>

      {/* Row 2: 6 Financial & Order KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-4 w-4 rounded" />
            </div>
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-3 w-28 bg-slate-200/60" />
          </div>
        ))}
      </div>

      {/* Row 3: Live Pulse Action Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-sm flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 w-32 hidden sm:block" />
        </div>
        <Skeleton className="h-8 w-32 rounded-xl shrink-0" />
      </div>

      {/* Row 4: Asymmetric Charts Row (Sales Trend + Order Channel Donut) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-48 bg-slate-200/60" />
            </div>
            <Skeleton className="h-7 w-28 rounded-xl" />
          </div>
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-40 bg-slate-200/60" />
          </div>
          <div className="flex justify-center py-2">
            <Skeleton className="w-32 h-32 rounded-full" />
          </div>
          <Skeleton className="h-9 w-full rounded-xl" />
        </div>
      </div>

      {/* Row 5: Payment Donut + Categories + GST / Staff */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-44 bg-slate-200/60" />
            <div className="space-y-2.5 pt-2">
              {Array.from({ length: 4 }).map((__, r) => (
                <Skeleton key={r} className="h-8 w-full rounded-xl" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SubscriptionSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading subscription" className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-56 bg-slate-200/60" />
        </div>
        <div className="space-y-1.5 sm:text-right">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-16 bg-slate-200/60" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-6 w-20" />
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/60">
          <Skeleton className="h-5 w-48" />
        </div>
        <TableSkeleton columns={5} rows={4} />
      </div>
    </div>
  );
}

export function ReportsHubSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading reports hub" className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-3 w-72 bg-slate-200/60" />
        </div>
        <Skeleton className="h-9 w-60 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 9 }).map((_, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Skeleton className="w-9 h-9 rounded-xl" />
                <Skeleton className="h-4 w-24" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-full bg-slate-200/60" />
              <Skeleton className="h-3 w-3/4 bg-slate-200/60" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ReportsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading report" className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3 w-32 bg-slate-200/60" />
          </div>
        ))}
      </div>

      <div className="inline-flex items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 shadow-sm">
        <Skeleton className="h-8 w-28 rounded-lg" />
        <Skeleton className="h-8 w-36 rounded-lg" />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/60">
          <Skeleton className="h-5 w-44" />
        </div>
        <TableSkeleton columns={6} rows={6} />
      </div>
    </div>
  );
}

export function OrderDetailsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading order details" className="space-y-4 sm:space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-24 rounded-xl shrink-0" />
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <Skeleton className="h-3 w-56 bg-slate-200/60" />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-9 w-9 rounded-xl" />
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-32 rounded-xl" />
            <Skeleton className="h-9 w-24 rounded-xl" />
          </div>
        </div>
        <div className="border-t border-slate-200 bg-slate-50/70 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="space-y-1.5">
                <Skeleton className="h-2.5 w-16" />
                <Skeleton className="h-4 w-20" />
              </div>
              <Skeleton className="h-3 w-14" />
            </div>
          ))}
        </div>
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 shadow-sm">
        <Skeleton className="h-8 w-28 rounded-lg" />
        <Skeleton className="h-8 w-36 rounded-lg" />
        <Skeleton className="h-8 w-44 rounded-lg" />
        <Skeleton className="h-8 w-32 rounded-lg" />
        <Skeleton className="h-8 w-28 rounded-lg" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/60 flex justify-between">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-4 w-20" />
            </div>
            <TableSkeleton columns={5} rows={4} />
          </div>
        </div>
        <div className="lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3">
            <Skeleton className="h-4 w-36" />
            <div className="space-y-2 pt-2">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-6 w-full pt-2" />
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <Skeleton className="h-14 rounded-xl" />
              <Skeleton className="h-14 rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CardGridSkeleton({
  count = 6,
  columnsClass = 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4'
}: {
  count?: number;
  columnsClass?: string;
}) {
  return (
    <div aria-busy="true" aria-label="Loading cards" className={`grid ${columnsClass}`}>
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="space-y-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-3 w-36 bg-slate-200/60" />
            </div>
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <div className="space-y-2.5">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3.5 w-2/3 bg-slate-200/60" />
          </div>
          <div className="pt-2 border-t border-slate-100 flex gap-2">
            <Skeleton className="h-10 flex-1 rounded-xl" />
            <Skeleton className="h-10 w-10 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PosTerminalSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading POS workspace" className="grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-5 items-start">
      <div className="lg:col-span-7 xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-6 w-36 rounded-xl" />
          </div>
          <div className="flex gap-3">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-20 bg-slate-200/60" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl border-2 border-slate-200 bg-white p-3.5 sm:p-4 flex flex-col justify-between min-h-[120px] sm:min-h-[136px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-2">
                    <Skeleton className="h-7 w-12" />
                    <Skeleton className="h-3 w-16 bg-slate-200/60" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <div className="pt-2.5 border-t border-slate-100 flex justify-between items-center">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-12" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2">
          <div className="space-y-1">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-20 bg-slate-200/60" />
          </div>
          <div className="flex gap-1.5">
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-24 rounded-xl" />
          </div>
        </div>
        <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/40">
          <Skeleton className="h-8 w-full rounded-xl" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-24 bg-slate-200/60" />
              </div>
              <Skeleton className="h-5 w-14" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PosMenuGridSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading menu" className="flex-1 flex flex-col xl:flex-row min-h-0 overflow-hidden">
      <aside className="xl:w-48 shrink-0 border-b xl:border-b-0 xl:border-r border-slate-200 bg-slate-50/60 p-2.5 sm:p-3">
        <div className="hidden xl:flex items-center justify-between px-2 pb-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-5" />
        </div>
        <div className="flex xl:flex-col gap-1.5 overflow-x-auto">
          {Array.from({ length: 7 }).map((_, idx) => (
            <Skeleton key={idx} className="h-9 w-24 xl:w-full rounded-xl shrink-0" />
          ))}
        </div>
      </aside>
      <div className="flex-1 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="hidden xl:block h-3 w-36 bg-slate-200/60" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 bg-white p-3 flex flex-col justify-between min-h-[118px]"
            >
              <div className="space-y-2">
                <div className="flex justify-between gap-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3.5 w-3.5 rounded-sm shrink-0" />
                </div>
                <Skeleton className="h-3 w-16 bg-slate-200/60" />
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                <Skeleton className="h-4 w-14" />
                <Skeleton className="h-5 w-12 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PosTicketSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading order ticket" className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 min-h-[180px]">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 flex items-start justify-between gap-2.5"
          >
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-24 bg-slate-200/60" />
            </div>
            <div className="flex flex-col items-end gap-2">
              <Skeleton className="h-4 w-14" />
              <Skeleton className="h-7 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3 shrink-0">
        <div className="space-y-1.5">
          <div className="flex justify-between">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-14" />
          </div>
          <div className="flex justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-14" />
          </div>
          <div className="flex justify-between pt-2 border-t border-slate-200">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-20" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function FormSkeleton({
  fields = 6,
  includeTable = false,
  hasTabs = 0,
  hasHeaderMedia = true
}: {
  fields?: number;
  includeTable?: boolean;
  hasTabs?: number;
  hasHeaderMedia?: boolean;
}) {
  return (
    <div aria-busy="true" aria-label="Loading form" className="space-y-6">
      {hasTabs > 0 && (
        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-white border border-slate-200 p-1 shadow-sm">
          {Array.from({ length: hasTabs }).map((_, idx) => (
            <Skeleton key={idx} className="h-8 w-24 rounded-lg" />
          ))}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">
        {hasHeaderMedia && (
          <div className="flex items-center gap-4 pb-5 border-b border-slate-100">
            <Skeleton className="w-16 h-16 rounded-2xl shrink-0" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-48 bg-slate-200/60" />
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: fields }).map((_, idx) => (
            <div key={idx} className="space-y-2">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Skeleton className="h-10 w-36 rounded-xl" />
        </div>
      </div>

      {includeTable && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/60">
            <Skeleton className="h-5 w-44" />
          </div>
          <TableSkeleton columns={4} rows={4} />
        </div>
      )}
    </div>
  );
}

export function OnboardingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading setup wizard" className="max-w-6xl mx-auto space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-5 w-60" />
            <Skeleton className="h-3.5 w-80 bg-slate-200/60" />
          </div>
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-11 w-full rounded-xl" />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/60 flex items-center gap-3">
            <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-64 bg-slate-200/60" />
            </div>
          </div>
          <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
            ))}
          </div>
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/40 flex justify-between">
            <Skeleton className="h-10 w-24 rounded-xl" />
            <Skeleton className="h-10 w-36 rounded-xl" />
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <Skeleton className="h-4 w-40" />
          <div className="space-y-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-11 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RouteContentSkeleton({ pathname = '/app/dashboard' }: { pathname?: string }) {
  const path = pathname.split('?')[0];
  if (path === '/app/pos') return <PosTerminalSkeleton />;
  if (path === '/app/kitchen') {
    return (
      <CardGridSkeleton
        count={8}
        columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-4"
      />
    );
  }
  if (path === '/app/tables') {
    return (
      <CardGridSkeleton
        count={10}
        columnsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4"
      />
    );
  }
  if (path.startsWith('/app/orders/')) return <OrderDetailsSkeleton />;
  if (path === '/app/reports') {
    const hasSelectedReport =
      pathname.includes('report=') ||
      (typeof window !== 'undefined' && window.location.search.includes('report='));
    return hasSelectedReport ? <ReportsSkeleton /> : <ReportsHubSkeleton />;
  }
  if (path === '/app/subscription') return <SubscriptionSkeleton />;
  if (path === '/app/settings') return <FormSkeleton fields={8} hasTabs={5} hasHeaderMedia />;
  if (path === '/app/onboarding') return <OnboardingSkeleton />;
  if (path === '/app/menu/new' || (path.startsWith('/app/menu/') && path.endsWith('/edit'))) {
    return <FormSkeleton fields={6} hasHeaderMedia />;
  }
  if (['/app/orders', '/app/menu', '/app/customers', '/app/staff'].includes(path)) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-9 w-56 rounded-xl" />
        </div>
        <TableSkeleton columns={6} rows={6} />
      </div>
    );
  }
  return <DashboardSkeleton />;
}

export function AppShellSkeleton({ pathname = '/app/dashboard' }: { pathname?: string }) {
  const path = pathname.split('?')[0];
  const hideSidebar = path === '/app/pos' || path === '/app/kitchen';

  return (
    <div aria-busy="true" aria-label="Loading application" className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex bg-slate-50">
      {!hideSidebar && (
        <aside className="hidden lg:flex w-64 bg-[#030305] border-r border-white/[0.08] flex-col justify-between p-2.5 shrink-0">
          <div className="space-y-2.5">
            <Skeleton className="h-9 w-full rounded-xl bg-white/[0.08]" />
            <div className="rounded-2xl border border-white/[0.1] bg-[#08080a] p-3 space-y-1.5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <Skeleton key={idx} className="h-9 w-full rounded-xl bg-white/[0.07]" />
              ))}
            </div>
          </div>
          <div className="space-y-2 pt-2">
            <Skeleton className="h-16 w-full rounded-xl bg-white/[0.07]" />
            <Skeleton className="h-10 w-full rounded-xl bg-white/[0.05]" />
          </div>
        </aside>
      )}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-3">
          <div className="space-y-1.5 py-0.5">
            <Skeleton className="h-4 w-40 sm:w-48" />
            <Skeleton className="h-3 w-48 sm:w-64" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-xl hidden sm:block" />
            <Skeleton className="h-9 w-9 rounded-xl" />
            <Skeleton className="h-9 w-16 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
        </header>
        <div className={`flex-1 overflow-hidden w-full ${hideSidebar ? 'p-2.5 sm:p-4' : 'p-3 sm:p-5 lg:p-6'}`}>
          <RouteContentSkeleton pathname={path} />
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

export function EmptyState({
  title,
  description,
  action
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center border border-dashed border-slate-300 rounded-2xl bg-white">
      <Inbox className="w-10 h-10 text-slate-400 mb-3" />
      <h4 className="text-base font-semibold text-slate-800">{title}</h4>
      {description && <p className="text-sm text-slate-500 mt-1 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1 rounded-lg bg-red-600 text-white font-medium text-xs hover:bg-red-700 shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}
