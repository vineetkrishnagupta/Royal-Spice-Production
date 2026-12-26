import React from 'react';
import { Skeleton } from './StateViews';

export function SummaryKpiCard({
  label,
  value,
  subtext,
  icon
}: {
  label: string;
  value: React.ReactNode;
  subtext: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-sm min-w-0">
      <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-400">
        <span className="truncate">{label}</span>
        <span className="shrink-0">{icon}</span>
      </div>
      <div className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-1 sm:mt-1.5 tabular-nums truncate">
        {value}
      </div>
      <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug line-clamp-2 sm:line-clamp-none">
        {subtext}
      </div>
    </div>
  );
}

export function SummaryKpiSkeletonGrid() {
  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-sm space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-4 rounded" />
          </div>
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-3 w-36" />
        </div>
      ))}
    </div>
  );
}
