import React, { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useToast } from '../ui/ToastContext';
import { api, ApiError, generateIdempotencyKey } from '../../services/api';
import { formatInr } from '../../utils/format';

export const ORDER_STATUS_STYLE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  placed: 'bg-blue-100 text-blue-800',
  preparing: 'bg-amber-100 text-amber-800',
  ready: 'bg-teal-100 text-teal-800',
  served: 'bg-indigo-100 text-indigo-800',
  billed: 'bg-purple-100 text-purple-800',
  partially_paid: 'bg-orange-100 text-orange-800',
  paid: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-700'
};

const REFUND_PRESETS = [
  'Wrong order billed',
  'Item cancelled',
  'Quality issue',
  'Overcharged',
  'Duplicate payment'
];

const CANCEL_REFUND_PRESETS = [
  'Guest changed mind',
  'Duplicate order',
  'Wrong table',
  'Out of stock',
  'Guest walked out'
];

interface RefundModalProps {
  invoice?: any;
  /** When opened from Cancel Order on an order with collected payments */
  order?: any;
  onClose: () => void;
  onSuccess: (updated?: any) => void;
}

export function RefundModal({ invoice, order, onClose, onSuccess }: RefundModalProps) {
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    amount: '',
    refundMethod: 'cash' as 'cash' | 'upi' | 'card' | 'other',
    referenceNumber: '',
    reason: ''
  });
  const [errors, setErrors] = useState<{ amount?: string; reason?: string }>({});

  const isOrderCancelMode = Boolean(!invoice && order);
  const target = invoice || order;

  const grandTotal = Number(target?.grand_total || 0);
  const paidAmount = Number(target?.paid_amount || 0);
  const refundedSoFar = Number(target?.refunded_total || 0);
  const refundableBalance = Math.max(0, Number((paidAmount - refundedSoFar).toFixed(2)));
  const parsedAmount = Number(form.amount);
  const hasValidAmount =
    form.amount.trim() !== '' &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= refundableBalance + 0.009;
  const isFullRefundSelected =
    refundableBalance > 0 && hasValidAmount && parsedAmount >= refundableBalance - 0.009;
  const willCancelOrder = isOrderCancelMode
    ? isFullRefundSelected
    : invoice?.order_status === 'paid' && isFullRefundSelected;

  useEffect(() => {
    if (!target) return;
    const paid = Number(target.paid_amount || 0);
    const refunded = Number(target.refunded_total || 0);
    const refundable = Math.max(0, Number((paid - refunded).toFixed(2)));
    setForm({
      amount: refundable > 0 ? refundable.toFixed(2) : '',
      refundMethod: 'cash',
      referenceNumber: '',
      reason: ''
    });
    setErrors({});
  }, [invoice?.id, order?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || submitting) return;

    const nextErrors: { amount?: string; reason?: string } = {};
    if (form.amount.trim() === '' || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      nextErrors.amount = 'Enter a refund amount greater than ₹0.';
    } else if (parsedAmount > refundableBalance + 0.009) {
      nextErrors.amount = `Amount cannot exceed ${formatInr(refundableBalance)}.`;
    }

    const cleanReason = form.reason.trim();
    if (cleanReason.length < 2) {
      nextErrors.reason = 'Please enter a reason (at least 2 characters).';
    }

    if (nextErrors.amount || nextErrors.reason) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      if (isOrderCancelMode) {
        const updatedOrder = await api.post<any>(`/orders/${order.id}/cancel`, {
          reason: cleanReason,
          refundAmount: Number(parsedAmount.toFixed(2)),
          refundMethod: form.refundMethod,
          refundReference: form.referenceNumber.trim() || null
        });
        const cancelled = updatedOrder?.status === 'cancelled';
        showToast(
          cancelled
            ? `Full refund of ${formatInr(parsedAmount)} issued & order cancelled`
            : `Partial refund of ${formatInr(parsedAmount)} issued (order stays active)`,
          cancelled ? 'info' : 'success'
        );
        onClose();
        onSuccess(updatedOrder);
      } else {
        const idemp = generateIdempotencyKey();
        const updatedInv = await api.post<any>(
          '/billing/refunds',
          {
            invoiceId: invoice.id,
            idempotencyKey: idemp,
            amount: Number(parsedAmount.toFixed(2)),
            refundMethod: form.refundMethod,
            reason: cleanReason,
            referenceNumber: form.referenceNumber.trim() || null
          },
          { 'Idempotency-Key': idemp }
        );
        const autoCancelled =
          invoice?.order_status !== 'cancelled' && updatedInv?.order_status === 'cancelled';
        showToast(
          autoCancelled
            ? `Full refund of ${formatInr(parsedAmount)} recorded & order cancelled`
            : `Refund of ${formatInr(parsedAmount)} recorded`,
          'success'
        );
        onClose();
        onSuccess(updatedInv);
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Refund failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const subtitleParts = [
    target?.order_number ? `Order ${target.order_number}` : null,
    isOrderCancelMode && order?.table_number ? `Table ${order.table_number}` : null,
    grandTotal > 0 ? `Grand Total ${formatInr(grandTotal)}` : null
  ].filter(Boolean);

  const modalTitle = willCancelOrder
    ? 'Cancel Order & Issue Refund'
    : invoice?.invoice_number
    ? `Issue Refund — ${invoice.invoice_number}`
    : 'Issue Refund';

  const presets = isOrderCancelMode ? CANCEL_REFUND_PRESETS : REFUND_PRESETS;

  return (
    <Modal
      isOpen={Boolean(target)}
      onClose={onClose}
      title={modalTitle}
      subtitle={subtitleParts.length > 0 ? subtitleParts.join(' · ') : undefined}
      size="md"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Refundable Summary */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Refundable Balance
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                {refundableBalance > 0
                  ? willCancelOrder
                    ? 'Full Refund'
                    : hasValidAmount
                    ? 'Partial Refund'
                    : 'Refund'
                  : 'No Balance'}
              </span>
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
              {formatInr(refundableBalance)}
            </div>
          </div>

          <div className="flex flex-col items-end gap-0.5 text-xs tabular-nums">
            <span className="text-slate-500">
              Paid: <strong className="text-emerald-700">{formatInr(paidAmount)}</strong>
            </span>
            {refundedSoFar > 0 && (
              <span className="text-slate-500">
                Refunded: <strong className="text-rose-700">{formatInr(refundedSoFar)}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Amount, Method & Reference */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Refund Amount (₹) *
                </label>
                {refundableBalance > 0 && (
                  <div className="flex items-center gap-1">
                    {refundableBalance > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setForm({ ...form, amount: (refundableBalance / 2).toFixed(2) });
                          setErrors((prev) => ({ ...prev, amount: undefined }));
                        }}
                        className="px-1.5 py-0.5 rounded text-[10px] font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 transition-colors"
                      >
                        50%
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, amount: refundableBalance.toFixed(2) });
                        setErrors((prev) => ({ ...prev, amount: undefined }));
                      }}
                      className="px-1.5 py-0.5 rounded text-[10px] font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      Full
                    </button>
                  </div>
                )}
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                  ₹
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => {
                    setForm({ ...form, amount: e.target.value });
                    if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
                  }}
                  placeholder="0.00"
                  aria-invalid={Boolean(errors.amount)}
                  className={`w-full min-h-[42px] rounded-xl border bg-white pl-7 pr-3 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                    errors.amount
                      ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
                      : 'border-slate-300 focus:border-red-500 focus:ring-red-500/20'
                  }`}
                />
              </div>
              {errors.amount && (
                <p className="mt-1 text-[11px] font-medium text-red-600">{errors.amount}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Refund Method
              </label>
              <Select
                value={form.refundMethod}
                onChange={(val) => setForm({ ...form, refundMethod: val as any })}
                ariaLabel="Refund Method"
                options={[
                  { value: 'cash', label: 'Cash' },
                  { value: 'upi', label: 'UPI / QR' },
                  { value: 'card', label: 'Card' },
                  { value: 'other', label: 'Other' }
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reference / UTR <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              maxLength={120}
              value={form.referenceNumber}
              onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
              placeholder="Transaction ID / UTR / Cash note"
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
            />
          </div>
        </div>

        {/* Reason */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">Reason *</label>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setForm({ ...form, reason: preset });
                  if (errors.reason) setErrors((prev) => ({ ...prev, reason: undefined }));
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  form.reason === preset
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <div>
            <input
              type="text"
              maxLength={300}
              value={form.reason}
              onChange={(e) => {
                setForm({ ...form, reason: e.target.value });
                if (errors.reason) setErrors((prev) => ({ ...prev, reason: undefined }));
              }}
              placeholder={isOrderCancelMode ? 'e.g. Guest walked out' : 'e.g. Wrong order billed'}
              aria-invalid={Boolean(errors.reason)}
              className={`w-full min-h-[42px] rounded-xl border bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 ${
                errors.reason
                  ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-300 focus:border-red-500 focus:ring-red-500/20'
              }`}
            />
            {errors.reason && (
              <p className="mt-1 text-[11px] font-medium text-red-600">{errors.reason}</p>
            )}
          </div>
        </div>

        {/* Dynamic Status Notice: Full refund cancels order vs Partial refund keeps order active */}
        {willCancelOrder ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              Full refund will automatically mark this order as <strong>Cancelled</strong>, cancel
              pending kitchen items, and release any occupied table.
            </span>
          </div>
        ) : hasValidAmount && !isFullRefundSelected ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              <strong>Partial refund only:</strong> This order will stay active and will{' '}
              <strong>NOT</strong> be cancelled. Full refund is required to cancel.
            </span>
          </div>
        ) : null}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isOrderCancelMode ? 'Keep Order' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting || refundableBalance <= 0}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 shadow-sm disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            <span>
              {submitting
                ? 'Processing...'
                : willCancelOrder && hasValidAmount
                ? `Cancel & Refund ${formatInr(parsedAmount)}`
                : hasValidAmount
                ? `Refund ${formatInr(parsedAmount)}`
                : 'Process Refund'}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
