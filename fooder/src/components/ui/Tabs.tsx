import React from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  count?: number;
  icon?: React.ReactNode;
}

interface TabsProps<T extends string> {
  tabs: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  rightSlot?: React.ReactNode;
  size?: 'sm' | 'md';
  variant?: 'pill' | 'underline';
  compactOnMobile?: boolean;
  className?: string;
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  rightSlot,
  size = 'md',
  variant = 'pill',
  compactOnMobile = false,
  className = ''
}: TabsProps<T>) {
  const isUnderline = variant === 'underline';

  const tabList = (
    <div
      role="tablist"
      className={
        isUnderline
          ? `flex flex-nowrap overflow-x-auto sm:flex-wrap sm:overflow-visible items-center gap-1 border-b border-slate-200 max-w-full ${rightSlot ? '' : 'w-full'}`
          : 'inline-flex flex-nowrap overflow-x-auto sm:flex-wrap sm:overflow-visible items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 shadow-sm max-w-full'
      }
    >
      {tabs.map((t) => {
        const active = value === t.id;
        const hideOnMobile = compactOnMobile && Boolean(t.icon);
        const labelNode = t.shortLabel ? (
          <>
            <span className="hidden xl:inline">{t.label}</span>
            <span className={hideOnMobile ? 'hidden sm:inline xl:hidden' : 'xl:hidden'}>
              {t.shortLabel}
            </span>
          </>
        ) : (
          <span className={hideOnMobile ? 'hidden sm:inline' : ''}>{t.label}</span>
        );
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            title={t.label}
            aria-label={t.label}
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={
              isUnderline
                ? `relative -mb-px shrink-0 inline-flex items-center gap-1.5 font-semibold whitespace-nowrap border-b-2 transition-all active:scale-[0.99] ${
                    size === 'sm' ? 'px-2.5 sm:px-3 py-2 text-xs sm:text-[13px]' : 'px-3 sm:px-4 py-2.5 text-xs sm:text-sm'
                  } ${
                    active
                      ? 'border-orange-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                  }`
                : `shrink-0 inline-flex items-center gap-1.5 font-semibold whitespace-nowrap rounded-lg transition-all active:scale-[0.98] ${
                    size === 'sm' ? 'px-2.5 sm:px-3 py-1.5 text-xs' : 'px-3 sm:px-3.5 py-2 text-xs sm:text-sm'
                  } ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`
            }
          >
            {isUnderline ? <span className={active ? 'text-orange-600' : 'text-slate-400'}>{t.icon}</span> : t.icon}
            {labelNode}
            {typeof t.count === 'number' && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                  isUnderline
                    ? active
                      ? 'bg-orange-50 text-orange-700'
                      : 'bg-slate-100 text-slate-600'
                    : active
                    ? 'bg-white/15 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  if (!rightSlot) {
    return className ? <div className={className}>{tabList}</div> : tabList;
  }

  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 sm:gap-3 ${className}`}>
      {tabList}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5 sm:gap-2">{rightSlot}</div>
    </div>
  );
}
