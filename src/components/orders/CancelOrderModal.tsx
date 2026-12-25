import React, { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useToast } from '../ui/ToastContext';
import { api, ApiError } from '../../services/api';
import { formatInr } from '../../utils/format';

const CANCEL_PRESETS = [
  'Guest changed mind',
  'Duplicate order',
  'Wrong table',
  'Out of stock',
  'Guest walked out'
];

interface CancelOrderModalProps {
  order: any | null;
  onClose: () => void;
  onSuccess: (updatedOrder: any) => void;
}

export function CancelOrderModal({ order, onClose, onSuccess }: CancelOrderModalProps) {
  const { showToast } = useToast();
  const [reason, setReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'upi' | 'card' | 'other'>('cash');
  const [refundReference, setRefundReference] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const paidAmt = Number(order?.paid_amount || 0);
  const refundedSoFar = Number(order?.refunded_total || 0);
  const refundableBalance = Math.max(0, Number((paidAmt - refundedSoFar).toFixed(2)));
  const hasRefundablePayment = refundableBalance > 0.009;

  useEffect(() => {
    if (!order) return;
    setReason('');
    setRefundAmount(hasRefundablePayment ? refundableBalance.toFixed(2) : '');
    setRefundMethod('cash');
    setRefundReference('');
  }, [order?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || submitting) return;

    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      showToast('Please enter a cancellation reason', 'error');
      return;
    }

    const payload: Record<string, unknown> = { reason: cleanReason };
    if (hasRefundablePayment) {
      const parsedRefund = Number(refundAmount);
      if (!Number.isFinite(parsedRefund) || parsedRefund < 0) {
        showToast('Enter a valid refund amount', 'error');
        return;
      }
      if (parsedRefund > refundableBalance + 0.01) {
        showToast(`Refund cannot exceed ${formatInr(refundableBalance)}`, 'error');
        return;
      }
      payload.refundAmount = parsedRefund;
      payload.refundMethod = refundMethod;
      if (refundReference.trim()) {
        payload.refundReference = refundReference.trim();
      }
    }

    setSubmitting(true);
    try {
      const updated = await api.post<any>(`/orders/${order.id}/cancel`, payload);
      const issuedAmt = hasRefundablePayment ? Number(refundAmount || 0) : 0;
      showToast(
        issuedAmt > 0
          ? `Order cancelled & ${formatInr(issuedAmt)} refund issued`
          : 'Order cancelled',
        'info'
      );
      onClose();
      onSuccess(updated);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not cancel order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(order)}
      onClose={onClose}
      title={hasRefundablePayment ? 'Cancel Order & Issue Refund' : 'Cancel Order'}
      subtitle={
        order
          ? `Order ${order.order_number}${order.table_number ? ` · Table ${order.table_number}` : ''}`
          : undefined
      }
      size={hasRefundablePayment ? 'md' : 'sm'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>
            {hasRefundablePayment
              ? 'This order already has collected payments. Cancelling will record the refund, mark kitchen items as cancelled, and release any occupied table.'
              : 'Cancelling marks kitchen items as cancelled, releases the table immediately, and records an audit trail entry.'}
          </span>
        </div>

        {hasRefundablePayment && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                <span>Refund Settlement</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 tabular-nums text-[11px]">
                <span className="text-slate-500">
                  Paid: <strong className="text-emerald-700">{formatInr(paidAmt)}</strong>
                </span>
                {refundedSoFar > 0 && (
                  <span className="text-slate-500">
                    Refunded: <strong className="text-rose-700">{formatInr(refundedSoFar)}</strong>
                  </span>
                )}
                <span className="text-slate-500">
                  Max: <strong className="text-slate-900">{formatInr(refundableBalance)}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Refund Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max={refundableBalance}
                  required
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Refund Method
                </label>
                <Select
                  value={refundMethod}
                  onChange={(val) => setRefundMethod(val as 'cash' | 'upi' | 'card' | 'other')}
                  ariaLabel="Refund Method"
                  options={[
                    { value: 'cash', label: 'Cash' },
                    { value: 'upi', label: 'UPI / QR' },
                    { value: 'card', label: 'Card' },
                    { value: 'other', label: 'Other' }
                  ]}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reference / UTR <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={refundReference}
                  onChange={(e) => setRefundReference(e.target.value)}
                  placeholder="Transaction ID / UTR / Cash note"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">Reason for Cancellation *</label>
          <div className="flex flex-wrap gap-1.5">
            {CANCEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  reason === preset
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            minLength={2}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Guest walked out"
            className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Keep Order
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 shadow-sm disabled:opacity-50"
          >
            {submitting
              ? 'Processing...'
              : hasRefundablePayment && Number(refundAmount || 0) > 0
              ? `Cancel & Refund ${formatInr(refundAmount)}`
              : 'Confirm Cancellation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
