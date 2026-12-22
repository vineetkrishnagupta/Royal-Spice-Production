import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { todayDateInputIst } from '../../utils/format';

export interface DateRangeValue {
  from: string;
  to: string;
}

export interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  allowAllTime?: boolean;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  placeholder?: string;
  ariaLabel?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];

function parseIsoParts(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return { y, m, d };
}

function toIsoDate(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function shiftIsoDays(iso: string, deltaDays: number): string {
  const parts = parseIsoParts(iso);
  if (!parts) return iso;
  const dt = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + deltaDays));
  return toIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function addMonthsToYm(ym: { y: number; m: number }, delta: number): { y: number; m: number } {
  const dt = new Date(Date.UTC(ym.y, ym.m - 1 + delta, 1));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1 };
}

function getMonthGrid(y: number, m: number): Array<string | null> {
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(toIsoDate(y, m, day));
  }
  return cells;
}

function formatReadableShort(iso: string): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  return `${MONTHS_SHORT[p.m - 1]} ${p.d}, ${p.y}`;
}

function formatSlashUs(iso: string): string {
  const p = parseIsoParts(iso);
  if (!p) return '';
  return `${String(p.m).padStart(2, '0')} / ${String(p.d).padStart(2, '0')} / ${p.y}`;
}

function parseSlashDate(text: string): string | null {
  const match = /^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const m = Number(match[1]);
  const d = Number(match[2]);
  const y = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return toIsoDate(y, m, d);
}

type PresetId =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'all_time';

function computePresetRange(preset: PresetId, today: string): DateRangeValue {
  if (preset === 'all_time') return { from: '', to: '' };
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'yesterday') {
    const y = shiftIsoDays(today, -1);
    return { from: y, to: y };
  }

  const p = parseIsoParts(today)!;
  const todayUtc = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const weekday = todayUtc.getUTCDay(); // 0 = Sun

  if (preset === 'this_week') {
    const start = shiftIsoDays(today, -weekday);
    const end = shiftIsoDays(start, 6);
    return { from: start, to: end };
  }
  if (preset === 'last_week') {
    const thisWeekStart = shiftIsoDays(today, -weekday);
    const start = shiftIsoDays(thisWeekStart, -7);
    const end = shiftIsoDays(start, 6);
    return { from: start, to: end };
  }
  if (preset === 'this_month') {
    const lastDay = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
    return { from: toIsoDate(p.y, p.m, 1), to: toIsoDate(p.y, p.m, lastDay) };
  }
  if (preset === 'last_month') {
    const prev = addMonthsToYm({ y: p.y, m: p.m }, -1);
    const lastDay = new Date(Date.UTC(prev.y, prev.m, 0)).getUTCDate();
    return { from: toIsoDate(prev.y, prev.m, 1), to: toIsoDate(prev.y, prev.m, lastDay) };
  }
  if (preset === 'this_year') {
    return { from: toIsoDate(p.y, 1, 1), to: toIsoDate(p.y, 12, 31) };
  }
  // last_year
  return { from: toIsoDate(p.y - 1, 1, 1), to: toIsoDate(p.y - 1, 12, 31) };
}

export function DateRangePicker({
  value,
  onChange,
  allowAllTime = false,
  align = 'left',
  size = 'sm',
  placeholder = 'Select date range',
  ariaLabel = 'Filter by date range'
}: DateRangePickerProps) {
  const today = useMemo(() => todayDateInputIst(), []);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({ top: 80, left: 16, width: 680, maxHeight: 480 });
  const [draft, setDraft] = useState<DateRangeValue>(value);
  const [pickingEnd, setPickingEnd] = useState(false);
  const [hoverIso, setHoverIso] = useState<string | null>(null);
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');

  const initialYm = useMemo(() => {
    const p = parseIsoParts(value.from || today) || parseIsoParts(today)!;
    return { y: p.y, m: p.m };
  }, [value.from, today]);
  const [viewYm, setViewYm] = useState<{ y: number; m: number }>(initialYm);

  const presets = useMemo(() => {
    const items: Array<{ id: PresetId; label: string }> = [
      { id: 'today', label: 'Today' },
      { id: 'yesterday', label: 'Yesterday' },
      { id: 'this_week', label: 'This week' },
      { id: 'last_week', label: 'Last week' },
      { id: 'this_month', label: 'This month' },
      { id: 'last_month', label: 'Last month' },
      { id: 'this_year', label: 'This year' },
      { id: 'last_year', label: 'Last year' }
    ];
    if (allowAllTime) items.push({ id: 'all_time', label: 'All time' });
    return items;
  }, [allowAllTime]);

  useEffect(() => {
    if (!open) return;
    setDraft(value);
    setPickingEnd(false);
    setHoverIso(null);
    setFromText(value.from ? formatSlashUs(value.from) : '');
    setToText(value.to ? formatSlashUs(value.to) : '');
    const anchorParts = parseIsoParts(value.from || value.to || today) || parseIsoParts(today)!;
    setViewYm({ y: anchorParts.y, m: anchorParts.m });
  }, [open, value, today]);

  const updatePopoverPosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const desiredWidth = vw >= 768 ? Math.min(680, vw - 24) : Math.min(360, vw - 20);
    const preferredLeft = align === 'right' ? rect.right - desiredWidth : rect.left;
    const left = Math.max(12, Math.min(vw - desiredWidth - 12, preferredLeft));

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const estHeight = popoverRef.current?.offsetHeight || 400;
    const placeBelow = spaceBelow >= Math.min(estHeight, 380) || spaceBelow >= spaceAbove;

    if (placeBelow) {
      setPopoverPos({
        top: Math.max(12, rect.bottom + 8),
        left,
        width: desiredWidth,
        maxHeight: Math.max(240, spaceBelow)
      });
    } else {
      setPopoverPos({
        bottom: Math.max(12, vh - rect.top + 8),
        left,
        width: desiredWidth,
        maxHeight: Math.max(240, spaceAbove)
      });
    }
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onViewportChange = () => updatePopoverPosition();
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, updatePopoverPosition]);

  const activePreset = useMemo(() => {
    for (const p of presets) {
      const r = computePresetRange(p.id, today);
      if (r.from === draft.from && r.to === draft.to) return p.id;
    }
    return null;
  }, [presets, today, draft]);

  const committedLabel = useMemo(() => {
    if (!value.from && !value.to) {
      return allowAllTime ? 'All time' : placeholder;
    }
    if (value.from && value.to) {
      if (value.from === value.to) {
        return value.from === today
          ? `Today · ${formatReadableShort(value.from)}`
          : formatReadableShort(value.from);
      }
      return `${formatReadableShort(value.from)} – ${formatReadableShort(value.to)}`;
    }
    if (value.from) return `From ${formatReadableShort(value.from)}`;
    return `Until ${formatReadableShort(value.to)}`;
  }, [value, allowAllTime, placeholder, today]);

  const leftYm = viewYm;
  const rightYm = useMemo(() => addMonthsToYm(viewYm, 1), [viewYm]);

  const handleSelectPreset = (id: PresetId) => {
    const r = computePresetRange(id, today);
    setDraft(r);
    setPickingEnd(false);
    setHoverIso(null);
    setFromText(r.from ? formatSlashUs(r.from) : '');
    setToText(r.to ? formatSlashUs(r.to) : '');
    if (r.from) {
      const p = parseIsoParts(r.from);
      if (p) setViewYm({ y: p.y, m: p.m });
    }
  };

  const handleDayClick = (iso: string) => {
    if (!pickingEnd || !draft.from) {
      setDraft({ from: iso, to: iso });
      setPickingEnd(true);
      setFromText(formatSlashUs(iso));
      setToText(formatSlashUs(iso));
      return;
    }
    const [start, end] = iso < draft.from ? [iso, draft.from] : [draft.from, iso];
    setDraft({ from: start, to: end });
    setPickingEnd(false);
    setHoverIso(null);
    setFromText(formatSlashUs(start));
    setToText(formatSlashUs(end));
  };

  const previewRange = useMemo<DateRangeValue>(() => {
    if (pickingEnd && draft.from && hoverIso) {
      return hoverIso < draft.from
        ? { from: hoverIso, to: draft.from }
        : { from: draft.from, to: hoverIso };
    }
    return draft;
  }, [pickingEnd, draft, hoverIso]);

  const handleApply = () => {
    if (!draft.from && !draft.to) {
      onChange({ from: '', to: '' });
      setOpen(false);
      return;
    }
    const start = draft.from || draft.to;
    const end = draft.to || draft.from;
    const normalized = start <= end ? { from: start, to: end } : { from: end, to: start };
    onChange(normalized);
    setOpen(false);
  };

  const renderMonth = (ym: { y: number; m: number }, isSecondMonth = false) => {
    const cells = getMonthGrid(ym.y, ym.m);
    const hasBoth = Boolean(previewRange.from && previewRange.to);

    return (
      <div className={`w-full min-w-[238px] ${isSecondMonth ? 'hidden md:block' : ''}`}>
        <div className="grid grid-cols-7 gap-y-1 text-center text-[11px] font-semibold text-slate-500 mb-1.5">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="h-7 flex items-center justify-center">
              {wd}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {cells.map((iso, idx) => {
            if (!iso) return <div key={`empty-${idx}`} className="h-9" />;
            const isStart = hasBoth && iso === previewRange.from;
            const isEnd = hasBoth && iso === previewRange.to;
            const isSingleSame = isStart && isEnd;
            const isBetween =
              hasBoth && iso > previewRange.from && iso < previewRange.to;
            const isToday = iso === today;
            const dayNum = Number(iso.slice(8, 10));

            const bandClass =
              hasBoth && !isSingleSame
                ? isStart
                  ? 'bg-gradient-to-r from-transparent via-orange-50 to-orange-50 rounded-l-full'
                  : isEnd
                  ? 'bg-gradient-to-l from-transparent via-orange-50 to-orange-50 rounded-r-full'
                  : isBetween
                  ? 'bg-orange-50'
                  : ''
                : '';

            return (
              <div
                key={iso}
                className={`h-9 flex items-center justify-center relative ${bandClass}`}
              >
                <button
                  type="button"
                  onMouseEnter={() => {
                    if (pickingEnd) setHoverIso(iso);
                  }}
                  onClick={() => handleDayClick(iso)}
                  className={`relative w-8 h-8 rounded-full text-xs flex flex-col items-center justify-center transition-colors ${
                    isStart || isEnd
                      ? 'bg-orange-600 text-white font-bold shadow-sm'
                      : isBetween
                      ? 'text-orange-900 font-semibold hover:bg-orange-100'
                      : isToday
                      ? 'bg-slate-100 text-slate-900 font-bold hover:bg-slate-200'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="leading-none">{dayNum}</span>
                  {isToday && (
                    <span
                      className={`w-1 h-1 rounded-full mt-0.5 ${
                        isStart || isEnd ? 'bg-white' : 'bg-orange-600'
                      }`}
                    />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const triggerHeight = size === 'sm' ? 'min-h-[38px] px-3 py-1.5 text-xs sm:text-sm' : 'min-h-[42px] px-3.5 py-2 text-sm';

  const popoverNode = open ? (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Select date range"
      style={{
        position: 'fixed',
        top: popoverPos.top,
        bottom: popoverPos.bottom,
        left: popoverPos.left,
        width: popoverPos.width,
        maxHeight: popoverPos.maxHeight
      }}
      className="animate-ui-pop z-[70] rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-y-auto overflow-x-hidden"
    >
      <div className="flex flex-col sm:flex-row">
        {/* UntitledUI Left Preset Rail */}
        <div className="sm:w-40 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 p-2 sm:p-2.5 flex sm:flex-col gap-1 overflow-x-auto bg-white">
          {presets.map((p) => {
            const isActive = activePreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPreset(p.id)}
                className={`shrink-0 text-left px-3 py-1.5 rounded-lg text-xs sm:text-[13px] transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-100 text-slate-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Calendars + Footer Bar */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="p-3.5 sm:p-4 space-y-3">
            {/* Month Navigation Header */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setViewYm((ym) => addMonthsToYm(ym, -1))}
                aria-label="Previous month"
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 text-center">
                <div className="text-sm font-bold text-slate-900">
                  {MONTHS[leftYm.m - 1]} {leftYm.y}
                </div>
                <div className="hidden md:block text-sm font-bold text-slate-900">
                  {MONTHS[rightYm.m - 1]} {rightYm.y}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setViewYm((ym) => addMonthsToYm(ym, 1))}
                aria-label="Next month"
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Single (mobile) / Dual (desktop) Month Grids */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {renderMonth(leftYm, false)}
              {renderMonth(rightYm, true)}
            </div>
          </div>

          {/* Bottom Range Input Pills + Cancel / Apply */}
          <div className="px-3.5 sm:px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/50">
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="text"
                value={fromText}
                placeholder="MM / DD / YYYY"
                onChange={(e) => {
                  const val = e.target.value;
                  setFromText(val);
                  const parsed = parseSlashDate(val);
                  if (parsed) {
                    setDraft((prev) => ({
                      from: parsed,
                      to: prev.to && prev.to >= parsed ? prev.to : parsed
                    }));
                    const p = parseIsoParts(parsed);
                    if (p) setViewYm({ y: p.y, m: p.m });
                  }
                }}
                className="w-[116px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-800 focus:border-orange-500 focus:outline-none"
              />
              <span className="text-slate-400 font-semibold">–</span>
              <input
                type="text"
                value={toText}
                placeholder="MM / DD / YYYY"
                onChange={(e) => {
                  const val = e.target.value;
                  setToText(val);
                  const parsed = parseSlashDate(val);
                  if (parsed) {
                    setDraft((prev) => ({
                      from: prev.from && prev.from <= parsed ? prev.from : parsed,
                      to: parsed
                    }));
                  }
                }}
                className="w-[116px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-center text-xs font-medium text-slate-800 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="px-4 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 shadow-sm"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-2 rounded-xl border bg-white font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap ${triggerHeight} ${
          open ? 'border-orange-500 ring-2 ring-orange-500/15' : 'border-slate-300'
        }`}
      >
        <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
        <span>{committedLabel}</span>
      </button>

      {typeof document !== 'undefined' && popoverNode ? createPortal(popoverNode, document.body) : popoverNode}
    </div>
  );
}
