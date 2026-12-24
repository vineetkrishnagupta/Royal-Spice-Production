import React, { useEffect, useMemo, useState } from 'react';
import { Percent, IndianRupee, Tag, Trash2, AlertCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { api, ApiError } from '../../services/api';
import { formatInr } from '../../utils/format';

const PERCENT_PRESETS = [5, 10, 15, 20, 25];
const FIXED_PRESETS = [50, 100, 200, 500];
const QUICK_REASONS = [
  'Regular Guest',
  'VIP',
  'Birthday / Special',
  'Staff / Family',
  'Service Recovery',
  'Promo Offer'
];

interface DiscountModalProps {
  order: any;
  isOpen: boolean;
  isOwner?: boolean;
  maxDiscountPercent?: number;
  maxDiscountAmount?: number | null;
  onClose: () => void;
  onApplied: (updatedOrder: any) => void;
  onDraftDiscount?: (payload: {
    discountType: 'none' | 'percent' | 'fixed';
    discountValue: number;
    discountReason: string | null;
  }) => void | Promise<void>;
}

export function DiscountModal({
  order,
  isOpen,
  isOwner = false,
  maxDiscountPercent = 100,
  maxDiscountAmount = null,
  onClose,
  onApplied,
  onDraftDiscount
}: DiscountModalProps) {
  const { showToast } = useToast();
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    const isFixed = order.discount_type === 'fixed';
    setDiscountType(isFixed ? 'fixed' : 'percent');
    const numVal = Number(order.discount_value || 0);
    setDiscountValue(numVal > 0 ? String(numVal) : '');
    setDiscountReason(order.discount_reason || '');
  }, [isOpen, order]);

  const subtotal = Math.max(
    0,
    Number(order?.subtotal || 0) - Number(order?.item_discount_total || 0)
  );

  const preview = useMemo(() => {
    const val = Number(discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      return { discountAmt: 0, netSubtotal: subtotal, exceedsBase: false, exceedsLimit: false };
    }
    const rawAmt = discountType === 'percent' ? (subtotal * val) / 100 : val;
    const discountAmt = Math.min(subtotal, Math.max(0, rawAmt));
    const exceedsBase = discountType === 'percent' ? val > 100 : val > subtotal;
    const exceedsLimit =
      !isOwner &&
      ((discountType === 'percent' && val > maxDiscountPercent) ||
        (maxDiscountAmount !== null && rawAmt > maxDiscountAmount));
    return {
      discountAmt,
      netSubtotal: Math.max(0, subtotal - discountAmt),
      exceedsBase,
      exceedsLimit
    };
  }, [discountType, discountValue, isOwner, maxDiscountAmount, maxDiscountPercent, subtotal]);

  const submitDiscount = async (
    type: 'none' | 'percent' | 'fixed',
    value: number,
    reason: string | null
  ) => {
    if (!order || submitting) return;
    setSubmitting(true);
    try {
      if (onDraftDiscount && (!order?.id || order._isTempDraft || order._optimistic)) {
        await onDraftDiscount({
          discountType: type,
          discountValue: value,
          discountReason: reason
        });
        onClose();
        showToast(type === 'none' ? 'Discount removed' : 'Bill discount updated on draft', 'success');
        return;
      }
      const updated = await api.patch<any>(`/orders/${order.id}/discount`, {
        discountType: type,
        discountValue: value,
        discountReason: reason
      });
      onApplied(updated);
      onClose();
      showToast(type === 'none' ? 'Discount removed' : 'Bill discount applied', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Discount rejected', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numVal = Number(discountValue || 0);
    if (!Number.isFinite(numVal) || numVal <= 0) {
      showToast('Enter a discount value greater than 0, or click Remove Discount', 'error');
      return;
    }
    submitDiscount(discountType, numVal, discountReason.trim() || null);
  };

  const hasActiveDiscount = order && order.discount_type && order.discount_type !== 'none' && Number(order.discount_amount || 0) > 0;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Apply Bill Discount">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Mode Segmented Control */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setDiscountType('percent');
              setDiscountValue('');
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              discountType === 'percent'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Percent className="w-3.5 h-3.5" />
            <span>Percentage (%)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDiscountType('fixed');
              setDiscountValue('');
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              discountType === 'fixed'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Flat Amount (₹)</span>
          </button>
        </div>

        {/* Value Input + Quick Presets */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700">
              {discountType === 'percent' ? 'Discount Percentage (%)' : 'Flat Discount Amount (₹)'}
            </label>
            {!isOwner && (
              <span className="text-[11px] font-medium text-slate-500">
                Role limit: {maxDiscountPercent}%
                {maxDiscountAmount !== null ? ` · max ${formatInr(maxDiscountAmount)}` : ''}
              </span>
            )}
          </div>

          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
              {discountType === 'percent' ? '%' : '₹'}
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              autoFocus
              placeholder={discountType === 'percent' ? 'e.g. 10' : 'e.g. 100'}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className="w-full rounded-xl border border-slate-300 pl-8 pr-4 py-2.5 text-base font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 tabular-nums"
            />
          </div>

          {/* Preset Chips */}
          <div className="flex flex-wrap gap-1.5">
            {(discountType === 'percent' ? PERCENT_PRESETS : FIXED_PRESETS).map((preset) => {
              const active = Number(discountValue) === preset;
              const disabled =
                !isOwner &&
                ((discountType === 'percent' && preset > maxDiscountPercent) ||
                  (discountType === 'fixed' && maxDiscountAmount !== null && preset > maxDiscountAmount));
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  onClick={() => setDiscountValue(String(preset))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors tabular-nums disabled:opacity-35 ${
                    active
                      ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700'
                  }`}
                >
                  {discountType === 'percent' ? `${preset}%` : `₹${preset}`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Reason Chips & Input */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">Reason (Optional)</label>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((reason) => {
              const selected = discountReason.trim().toLowerCase() === reason.toLowerCase();
              return (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setDiscountReason(selected ? '' : reason)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    selected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {reason}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            maxLength={250}
            value={discountReason}
            onChange={(e) => setDiscountReason(e.target.value)}
            placeholder="Or type a custom discount reason..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
        </div>

        {/* Live Discount Breakdown Preview */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 text-xs tabular-nums">
          <div className="flex justify-between text-slate-600">
            <span>Eligible Subtotal</span>
            <span className="font-semibold text-slate-800">{formatInr(subtotal)}</span>
          </div>
          <div className="flex justify-between text-emerald-700 font-bold">
            <span>Estimated Discount</span>
            <span>-{formatInr(preview.discountAmt)}</span>
          </div>
          <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
            <span>Subtotal After Discount</span>
            <span>{formatInr(preview.netSubtotal)}</span>
          </div>
          <div className="text-[11px] text-slate-400">
            GST & round-off recalculate on the server when applied.
          </div>

          {(preview.exceedsBase || preview.exceedsLimit) && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-600 pt-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {preview.exceedsLimit
                  ? 'Value exceeds your role discount limit.'
                  : 'Discount cannot exceed eligible order subtotal.'}
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {hasActiveDiscount ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => submitDiscount('none', 0, null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove Discount
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={submitting || preview.exceedsBase || preview.exceedsLimit}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-orange-600 text-white font-bold text-sm hover:bg-orange-700 disabled:opacity-50 ml-auto"
          >
            <Tag className="w-4 h-4" />
            {submitting ? 'Applying...' : 'Apply Discount'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
