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
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
        <span>{label}</span>
        {icon}
      </div>
      <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">{value}</div>
      <div className="text-xs text-slate-500 mt-0.5 leading-snug">{subtext}</div>
    </div>
  );
}

export function SummaryKpiSkeletonGrid() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm space-y-2.5"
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
