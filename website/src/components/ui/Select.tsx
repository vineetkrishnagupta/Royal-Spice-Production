'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  supportingText?: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  size?: 'xs' | 'sm' | 'md';
  error?: string | boolean;
  ariaLabel?: string;
  id?: string;
  className?: string;
  buttonClassName?: string;
  minMenuWidth?: number;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  disabled = false,
  searchable,
  searchPlaceholder = 'Search...',
  emptyText = 'No options found',
  size = 'md',
  error,
  ariaLabel,
  id,
  className = '',
  buttonClassName = '',
  minMenuWidth = 140
}: SelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({
    position: 'fixed',
    top: -9999,
    left: -9999
  });

  const strValue = value === null || value === undefined ? '' : String(value);
  const selectedOption = useMemo(
    () => options.find((o) => o.value === strValue),
    [options, strValue]
  );

  const enableSearch = searchable ?? options.length >= 12;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !enableSearch) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.supportingText && opt.supportingText.toLowerCase().includes(q)) ||
        opt.value.toLowerCase().includes(q)
    );
  }, [options, query, enableSearch]);

  const updateMenuPosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 6;
    const spaceBelow = vh - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
    const width = Math.min(vw - 16, Math.max(rect.width, minMenuWidth));
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));

    if (openUpward) {
      setMenuStyle({
        position: 'fixed',
        bottom: Math.max(8, vh - rect.top + gap),
        left,
        width,
        maxHeight: Math.max(140, Math.min(300, spaceAbove - 8))
      });
    } else {
      setMenuStyle({
        position: 'fixed',
        top: rect.bottom + gap,
        left,
        width,
        maxHeight: Math.max(140, Math.min(300, spaceBelow - 8))
      });
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
  }, [open, filteredOptions.length, enableSearch]);

  useEffect(() => {
    if (!open) return;
    const currentIdx = filteredOptions.findIndex((o) => o.value === strValue && !o.disabled);
    setHighlightIdx(currentIdx >= 0 ? currentIdx : 0);

    if (enableSearch) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
        setQuery('');
      }
    };

    const onViewportChange = () => updateMenuPosition();

    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open]);

  const handleSelect = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setQuery('');
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length > 0) setHighlightIdx((i) => (i + 1) % filteredOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        setHighlightIdx((i) => (i - 1 + filteredOptions.length) % filteredOptions.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filteredOptions[highlightIdx];
      if (chosen && !chosen.disabled) handleSelect(chosen);
    }
  };

  const sizeClass =
    size === 'xs'
      ? 'min-h-[32px] px-2.5 py-1 text-xs rounded-lg'
      : size === 'sm'
      ? 'min-h-[38px] px-3 py-1.5 text-xs sm:text-sm rounded-xl'
      : 'min-h-[42px] px-3.5 py-2.5 text-sm rounded-xl';

  return (
    <div className={`relative ${className}`} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={Boolean(error)}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => {
            if (prev) setQuery('');
            return !prev;
          });
        }}
        className={`w-full flex items-center justify-between gap-2 border bg-white dark:bg-slate-950 text-left transition-colors focus:outline-none ${sizeClass} ${
          error
            ? 'border-red-400 focus:border-red-500 ring-1 ring-red-200'
            : open
            ? 'border-orange-500 ring-2 ring-orange-500/15'
            : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600'
        } ${disabled ? 'opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-900' : 'cursor-pointer'} ${buttonClassName}`}
      >
        <span className="truncate text-slate-900 dark:text-slate-100 font-medium">
          {selectedOption ? selectedOption.label : <span className="text-slate-400">{placeholder}</span>}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-orange-600' : ''
          }`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={menuStyle}
            onKeyDown={handleKeyDown}
            className="z-[120] flex flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-xl shadow-slate-900/10 overflow-hidden"
          >
            {enableSearch && (
              <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlightIdx(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-1 space-y-0.5">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">{emptyText}</div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const selected = opt.value === strValue;
                  const highlighted = idx === highlightIdx;
                  return (
                    <button
                      key={`${opt.value}-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      disabled={opt.disabled}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightIdx(idx);
                      }}
                      onClick={() => handleSelect(opt)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm text-left transition-colors ${
                        opt.disabled
                          ? 'text-slate-400 cursor-not-allowed opacity-60'
                          : selected
                          ? 'bg-orange-50 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300 font-semibold'
                          : highlighted
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {selected && <Check className="w-4 h-4 text-orange-600 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
