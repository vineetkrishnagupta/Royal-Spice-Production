import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { api, ApiError } from '../../services/api';
import { RefundModal } from './RefundModal';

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
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const paidAmt = Number(order?.paid_amount || 0);
  const refundedSoFar = Number(order?.refunded_total || 0);
  const refundableBalance = Math.max(0, Number((paidAmt - refundedSoFar).toFixed(2)));
  const hasRefundablePayment = refundableBalance > 0.009;

  useEffect(() => {
    if (!order) return;
    setReason('');
    setError('');
  }, [order?.id]);

  // Unified modal: orders with refundable payments always use RefundModal
  // (partial refund keeps order active; full refund cancels the order).
  if (order && hasRefundablePayment) {
    return <RefundModal order={order} onClose={onClose} onSuccess={onSuccess} />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || submitting) return;

    const cleanReason = reason.trim();
    if (cleanReason.length < 2) {
      setError('Please enter a cancellation reason (at least 2 characters).');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const updated = await api.post<any>(`/orders/${order.id}/cancel`, { reason: cleanReason });
      showToast('Order cancelled', 'info');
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
      title="Cancel Order"
      subtitle={
        order
          ? `Order ${order.order_number}${order.table_number ? ` · Table ${order.table_number}` : ''}`
          : undefined
      }
      size="sm"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>
            Cancelling marks kitchen items as cancelled, releases the table immediately, and records
            an audit trail entry.
          </span>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">Reason for Cancellation *</label>
          <div className="flex flex-wrap gap-1.5">
            {CANCEL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setReason(preset);
                  if (error) setError('');
                }}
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
          <div>
            <input
              type="text"
              maxLength={300}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Guest walked out"
              aria-invalid={Boolean(error)}
              className={`w-full min-h-[42px] rounded-xl border px-3.5 py-2 text-sm focus:outline-none focus:ring-2 ${
                error
                  ? 'border-red-500 focus:ring-red-500/20 focus:border-red-500'
                  : 'border-slate-300 focus:ring-rose-500/20 focus:border-rose-500'
              }`}
            />
            {error && <p className="mt-1 text-[11px] font-medium text-red-600">{error}</p>}
          </div>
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
            {submitting ? 'Processing...' : 'Confirm Cancellation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
