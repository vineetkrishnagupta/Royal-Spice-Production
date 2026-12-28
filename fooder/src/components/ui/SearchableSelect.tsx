import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';

export interface SearchableSelectProps {
  value: string;
  onChange: (nextValue: string) => void;
  options: string[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  clearable?: boolean;
  error?: string;
  ariaLabel?: string;
  id?: string;
  size?: 'sm' | 'md';
}

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  searchPlaceholder = 'Search...',
  emptyText = 'No matching options',
  disabled = false,
  allowCustom = false,
  clearable = false,
  error,
  ariaLabel,
  id,
  size = 'md'
}: SearchableSelectProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);

  const normalizedOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of options) {
      const clean = raw.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    }
    if (value && value.trim() && !seen.has(value.trim().toLowerCase())) {
      list.unshift(value.trim());
    }
    return list;
  }, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return normalizedOptions;
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const opt of normalizedOptions) {
      const lower = opt.toLowerCase();
      if (lower.startsWith(q)) startsWith.push(opt);
      else if (lower.includes(q)) contains.push(opt);
    }
    return [...startsWith, ...contains];
  }, [normalizedOptions, query]);

  const trimmedQuery = query.trim();
  const hasExactMatch = filtered.some((o) => o.toLowerCase() === trimmedQuery.toLowerCase());
  const showCustomOption = Boolean(allowCustom && trimmedQuery.length >= 2 && !hasExactMatch);
  const totalSelectable = filtered.length + (showCustomOption ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    setHighlightIdx(0);
    const raf = window.requestAnimationFrame(() => searchInputRef.current?.focus());
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  const selectValue = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalSelectable > 0) setHighlightIdx((i) => (i + 1) % totalSelectable);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalSelectable > 0) setHighlightIdx((i) => (i - 1 + totalSelectable) % totalSelectable);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightIdx < filtered.length) {
        selectValue(filtered[highlightIdx]);
      } else if (showCustomOption && highlightIdx === filtered.length) {
        selectValue(trimmedQuery);
      }
    }
  };

  const paddingClass = size === 'sm' ? 'px-3 py-2 text-sm' : 'px-3.5 py-2.5 text-sm';

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={Boolean(error)}
        onClick={() => {
          if (!disabled) setOpen((o) => !o);
        }}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border bg-white text-left transition-colors focus:outline-none ${paddingClass} ${
          error
            ? 'border-red-400 focus:border-red-500 ring-1 ring-red-200'
            : open
            ? 'border-orange-500 ring-2 ring-orange-500/20'
            : 'border-slate-300 hover:border-slate-400 focus-visible:border-orange-500 focus-visible:ring-2 focus-visible:ring-orange-500/20'
        } ${disabled ? 'opacity-60 cursor-not-allowed bg-slate-50' : 'cursor-pointer'}`}
      >
        <span className={`truncate ${value ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>
          {value || placeholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {clearable && value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180 text-orange-600' : ''}`}
          />
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          className="animate-ui-pop absolute left-0 right-0 mt-1.5 z-50 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden"
        >
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-7 py-1.5 text-xs sm:text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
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

          <div className="max-h-60 overflow-y-auto p-1 space-y-0.5">
            {filtered.length === 0 && !showCustomOption ? (
              <div className="px-3 py-4 text-center text-xs text-slate-400">{emptyText}</div>
            ) : (
              <>
                {filtered.map((opt, idx) => {
                  const selected = value.trim().toLowerCase() === opt.toLowerCase();
                  const highlighted = idx === highlightIdx;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => selectValue(opt)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm text-left transition-colors ${
                        selected
                          ? 'bg-orange-50 text-orange-800 font-semibold'
                          : highlighted
                          ? 'bg-slate-100 text-slate-900'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">{opt}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-orange-600 shrink-0" />}
                    </button>
                  );
                })}
                {showCustomOption && (
                  <button
                    type="button"
                    onMouseEnter={() => setHighlightIdx(filtered.length)}
                    onClick={() => selectValue(trimmedQuery)}
                    className={`w-full flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm text-left font-medium ${
                      highlightIdx === filtered.length
                        ? 'bg-orange-50 text-orange-800'
                        : 'text-orange-700 hover:bg-orange-50/60'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Use &ldquo;{trimmedQuery}&rdquo;</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
