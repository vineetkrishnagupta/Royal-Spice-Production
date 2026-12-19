import React, { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { api, ApiError, generateIdempotencyKey } from '../../services/api';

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

interface RefundModalProps {
  invoice: any;
  onClose: () => void;
  onSuccess: () => void;
}

export function RefundModal({ invoice, onClose, onSuccess }: RefundModalProps) {
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    amount: '',
    refundMethod: 'cash' as 'cash' | 'upi' | 'card' | 'other',
    reason: ''
  });

  useEffect(() => {
    if (!invoice) return;
    const refundable = Math.max(0, Number(invoice.paid_amount) - Number(invoice.refunded_total || 0));
    setForm({ amount: String(refundable), refundMethod: 'cash', reason: '' });
  }, [invoice]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice || submitting) return;
    setSubmitting(true);
    const idemp = generateIdempotencyKey();
    try {
      await api.post(
        '/billing/refunds',
        {
          invoiceId: invoice.id,
          idempotencyKey: idemp,
          amount: Number(form.amount),
          refundMethod: form.refundMethod,
          reason: form.reason
        },
        { 'Idempotency-Key': idemp }
      );
      showToast('Refund recorded', 'success');
      onClose();
      onSuccess();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Refund failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(invoice)}
      onClose={onClose}
      title={`Issue Refund — ${invoice?.invoice_number || ''}`}
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Refund Amount (₹)</label>
          <input
            type="number"
            required
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Refund Method</label>
          <select
            value={form.refundMethod}
            onChange={(e) => setForm({ ...form, refundMethod: e.target.value as any })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="card">Card</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Reason *</label>
          <input
            type="text"
            required
            minLength={2}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            placeholder="e.g. Wrong order billed"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-xl bg-red-600 text-white font-semibold text-sm hover:bg-red-700 disabled:opacity-50"
        >
          {submitting ? 'Processing...' : 'Process Refund'}
        </button>
      </form>
    </Modal>
  );
}
