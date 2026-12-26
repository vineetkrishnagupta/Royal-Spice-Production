import React, { useEffect, useMemo, useState } from 'react';
import { Check, Lock, Minus, Plus, RotateCcw, StickyNote } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { resolveAssetUrl } from '../../services/api';
import { formatInr } from '../../utils/format';

export interface PosAddItemPayload {
  menuItemId: string;
  variantId?: string | null;
  modifierOptionIds?: string[];
  quantity: number;
  customUnitPrice?: number | null;
  itemNotes?: string | null;
}

interface PosItemModalProps {
  item: any;
  canChangePrice: boolean;
  showQuickNotesBar?: boolean;
  onClose: () => void;
  onAdd: (payload: PosAddItemPayload, previewMeta: {
    itemName: string;
    variantName: string | null;
    unitPrice: number;
    modifiersUnitTotal: number;
    selectedModifiers: Array<{ id: string; modifier_name: string; option_name: string; price_delta: number }>;
    taxRatePercent: number;
    taxInclusive: boolean;
    kitchenStation: string;
  }) => void;
}

const QUICK_QTY_OPTIONS = [1, 2, 3, 4, 5];
const QUICK_KITCHEN_NOTES = [
  'Less Spicy',
  'No Onion/Garlic',
  'Jain Prep',
  'Extra Gravy',
  'Pack Separate'
];

function cleanRateInput(val: number | string | null | undefined): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

export function PosItemModal({
  item,
  canChangePrice,
  showQuickNotesBar = true,
  onClose,
  onAdd
}: PosItemModalProps) {
  const [chosenVariantId, setChosenVariantId] = useState<string>('');
  const [chosenModifierOptionIds, setChosenModifierOptionIds] = useState<string[]>([]);
  const [qtyStr, setQtyStr] = useState<string>('1');
  const [priceStr, setPriceStr] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    if (!item) return;
    const defVar = item.variants?.find((v: any) => v.is_default) || item.variants?.[0] || null;
    setChosenVariantId(defVar?.id || '');
    setChosenModifierOptionIds([]);
    setQtyStr('1');
    setPriceStr(cleanRateInput(defVar?.price ?? item.base_price ?? item.price ?? 0));
    setNotes('');
  }, [item]);

  const selectedVariant = useMemo(
    () => (item?.variants || []).find((v: any) => v.id === chosenVariantId) || null,
    [item, chosenVariantId]
  );

  const catalogUnitRate = Number(
    selectedVariant?.price ?? item?.base_price ?? item?.price ?? 0
  );

  const selectedModifiers = useMemo(() => {
    if (!item?.modifiers) return [];
    const list: Array<{ id: string; modifier_name: string; option_name: string; price_delta: number }> = [];
    for (const mod of item.modifiers) {
      for (const opt of mod.options || []) {
        if (chosenModifierOptionIds.includes(opt.id)) {
          list.push({
            id: opt.id,
            modifier_name: mod.name,
            option_name: opt.name,
            price_delta: Number(opt.price_delta || 0)
          });
        }
      }
    }
    return list;
  }, [item, chosenModifierOptionIds]);

  const modifiersUnitTotal = useMemo(
    () => selectedModifiers.reduce((sum, m) => sum + m.price_delta, 0),
    [selectedModifiers]
  );

  const qty = Math.min(200, Math.max(1, Math.floor(Number(qtyStr) || 1)));
  const parsedPrice = Number(priceStr);
  const effectiveUnitRate =
    canChangePrice && priceStr.trim() !== '' && Number.isFinite(parsedPrice) && parsedPrice >= 0
      ? parsedPrice
      : catalogUnitRate;

  const isPriceOverridden = canChangePrice && Math.abs(effectiveUnitRate - catalogUnitRate) > 0.009;
  const unitWithMods = effectiveUnitRate + modifiersUnitTotal;
  const lineTotalPreview = unitWithMods * qty;
  const imgUrl = resolveAssetUrl(item?.image_url);

  const toggleNoteChip = (chip: string) => {
    const parts = notes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.some((p) => p.toLowerCase() === chip.toLowerCase());
    const next = exists
      ? parts.filter((p) => p.toLowerCase() !== chip.toLowerCase())
      : [...parts, chip];
    setNotes(next.join(', '));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;

    onAdd(
      {
        menuItemId: item.id,
        variantId: chosenVariantId || null,
        modifierOptionIds: chosenModifierOptionIds,
        quantity: qty,
        customUnitPrice: isPriceOverridden ? Number(effectiveUnitRate.toFixed(2)) : null,
        itemNotes: notes.trim() || null
      },
      {
        itemName: item.name,
        variantName: selectedVariant?.name || null,
        unitPrice: Number(effectiveUnitRate.toFixed(2)),
        modifiersUnitTotal: Number(modifiersUnitTotal.toFixed(2)),
        selectedModifiers,
        taxRatePercent: Number(item.tax_rate_percent ?? 0),
        taxInclusive: Boolean(item.tax_inclusive),
        kitchenStation: item.kitchen_station || 'Main Kitchen'
      }
    );
  };

  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={onClose}
      size="md"
      title={item?.name || 'Customize Menu Item'}
      titleBadge={
        item ? (
          <span
            className={`w-3.5 h-3.5 border-2 rounded-sm shrink-0 flex items-center justify-center ${
              item.food_type === 'veg'
                ? 'border-emerald-600 text-emerald-600'
                : item.food_type === 'non_veg'
                ? 'border-red-600 text-red-600'
                : 'border-amber-600 text-amber-600'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
          </span>
        ) : undefined
      }
      headerMedia={
        imgUrl ? (
          <div className="w-12 h-12 aspect-square rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm">
            <img src={imgUrl} alt={item?.name || 'Menu item'} className="w-full h-full object-cover" />
          </div>
        ) : undefined
      }
      subtitle={
        item ? (
          <>
            <span className="truncate">
              {item.category_name || 'Menu Item'}
              {item.sku ? ` · SKU ${item.sku}` : ''} · Menu {formatInr(catalogUnitRate)}
            </span>
            {Number(item.tax_rate_percent || 0) > 0 && (
              <>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`inline-flex items-center px-1.5 py-[1px] rounded-full text-[9.5px] leading-tight font-semibold border whitespace-nowrap ${
                    item.tax_inclusive
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-blue-50 border-blue-200 text-blue-800'
                  }`}
                >
                  {Number(item.tax_rate_percent)}% {item.tax_inclusive ? 'Incl. GST' : 'Excl. GST'}
                </span>
              </>
            )}
          </>
        ) : undefined
      }
    >
      {item && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {item.description && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed">
              {item.description}
            </p>
          )}

          {/* Variants / Size Selection */}
          {item.variants?.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Select Size / Variant
              </div>
              <div className="grid grid-cols-2 gap-2">
                {item.variants.map((v: any) => {
                  const active = chosenVariantId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setChosenVariantId(v.id);
                        setPriceStr(cleanRateInput(v.price));
                      }}
                      className={`min-h-[52px] p-3 rounded-xl border-2 text-left transition-all flex items-center justify-between gap-2 ${
                        active
                          ? 'border-orange-600 bg-orange-50 text-orange-950 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{v.name}</div>
                        <div className="text-xs text-slate-500 tabular-nums font-semibold">
                          {formatInr(v.price)}
                        </div>
                      </div>
                      {active && <Check className="w-4 h-4 text-orange-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Addons / Modifiers */}
          {item.modifiers?.map((mod: any) => (
            <div key={mod.id} className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {mod.name}{' '}
                <span className="font-normal normal-case text-slate-400">
                  ({mod.selection_type === 'single' ? 'Choose one' : 'Add extras'})
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(mod.options || []).map((opt: any) => {
                  const selected = chosenModifierOptionIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (mod.selection_type === 'single') {
                          const siblingIds = mod.options.map((o: any) => o.id);
                          setChosenModifierOptionIds((prev) => [
                            ...prev.filter((id) => !siblingIds.includes(id)),
                            ...(selected ? [] : [opt.id])
                          ]);
                        } else {
                          setChosenModifierOptionIds((prev) =>
                            selected ? prev.filter((id) => id !== opt.id) : [...prev, opt.id]
                          );
                        }
                      }}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold transition-all inline-flex items-center gap-1.5 ${
                        selected
                          ? 'border-orange-600 bg-orange-50 text-orange-950 shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{opt.name}</span>
                      {Number(opt.price_delta) > 0 && (
                        <span className="text-[11px] text-orange-700 tabular-nums">
                          +₹{Number(opt.price_delta)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Quantity & Unit Rate (Price Change) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
            {/* Quantity Controls */}
            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700">Quantity</label>
                <span className="text-[11px] font-medium text-slate-400">Max 200</span>
              </div>
              <div className="flex items-center rounded-xl border border-slate-300 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQtyStr(String(Math.max(1, qty - 1)))}
                  className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200 shrink-0"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={qtyStr}
                  onChange={(e) => setQtyStr(e.target.value)}
                  onBlur={() => setQtyStr(String(qty))}
                  className="w-full min-w-0 h-11 text-center text-base font-extrabold tabular-nums text-slate-900 bg-transparent focus:outline-none"
                  aria-label="Item quantity"
                />
                <button
                  type="button"
                  onClick={() => setQtyStr(String(Math.min(200, qty + 1)))}
                  className="w-11 h-11 flex items-center justify-center text-slate-700 hover:bg-slate-100 active:bg-slate-200 shrink-0"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_QTY_OPTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQtyStr(String(q))}
                    className={`flex-1 min-w-[34px] py-1 rounded-lg border text-xs font-bold tabular-nums transition-colors ${
                      qty === q
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {/* Unit Rate / Price Override */}
            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 inline-flex items-center gap-1">
                  <span>Unit Price (₹)</span>
                  {!canChangePrice && <Lock className="w-3 h-3 text-slate-400" />}
                </label>
                {isPriceOverridden ? (
                  <button
                    type="button"
                    onClick={() => setPriceStr(cleanRateInput(catalogUnitRate))}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 hover:underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset ({formatInr(catalogUnitRate)})
                  </button>
                ) : (
                  <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                    Menu: {formatInr(catalogUnitRate)}
                  </span>
                )}
              </div>

              <div
                className={`flex items-center rounded-xl border overflow-hidden ${
                  canChangePrice
                    ? 'border-slate-300 bg-white focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/10'
                    : 'border-slate-200 bg-slate-100 opacity-75'
                }`}
              >
                <span className="pl-3 text-slate-400 font-bold text-sm shrink-0">₹</span>
                <input
                  type="number"
                  min={0}
                  max={999999}
                  step="0.01"
                  disabled={!canChangePrice}
                  value={priceStr}
                  onChange={(e) => setPriceStr(e.target.value)}
                  className="w-full min-w-0 h-11 px-2 text-base font-extrabold tabular-nums text-slate-900 bg-transparent focus:outline-none"
                  aria-label="Custom unit price"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] min-h-[24px]">
                {isPriceOverridden ? (
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold tabular-nums">
                    Custom Rate ({effectiveUnitRate > catalogUnitRate ? '+' : ''}
                    {formatInr(effectiveUnitRate - catalogUnitRate)})
                  </span>
                ) : canChangePrice ? (
                  <span className="text-slate-400">Tap price to customize rate</span>
                ) : (
                  <span className="text-slate-400">Price override disabled</span>
                )}
                {modifiersUnitTotal > 0 && (
                  <span className="font-bold text-orange-700 tabular-nums">
                    +{formatInr(modifiersUnitTotal)} addons
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Kitchen Note */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">Special Kitchen Note</label>
            {showQuickNotesBar && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_KITCHEN_NOTES.map((chip) => {
                  const active = notes
                    .toLowerCase()
                    .split(',')
                    .some((p) => p.trim() === chip.toLowerCase());
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleNoteChip(chip)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {chip}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="relative">
              <StickyNote className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Less oil, no onion, serve hot..."
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
              />
            </div>
          </div>

          {/* Footer CTA */}
          <div className="flex items-center gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-orange-600 text-white font-bold text-sm hover:bg-orange-700 active:scale-[0.98] transition-all tabular-nums shadow-sm"
            >
              Add {qty} to Order · {formatInr(lineTotalPreview)}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
