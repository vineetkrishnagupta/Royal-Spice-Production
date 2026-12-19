import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Plus,
  Printer,
  Smartphone,
  Split,
  Trash2,
  Wallet,
  Zap
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { api, ApiError, generateIdempotencyKey } from '../../services/api';
import { formatInr } from '../../utils/format';

export interface PaymentSplitLine {
  paymentMethod: 'cash' | 'upi' | 'card' | 'other';
  amount: string;
  referenceNumber: string;
}

const PAYMENT_METHODS: Array<{
  value: 'upi' | 'cash' | 'card' | 'other';
  label: string;
  icon: React.ReactNode;
  smallIcon: React.ReactNode;
}> = [
  {
    value: 'upi',
    label: 'UPI / QR',
    icon: <Smartphone className="w-4 h-4 shrink-0" />,
    smallIcon: <Smartphone className="w-3.5 h-3.5 shrink-0" />
  },
  {
    value: 'cash',
    label: 'Cash',
    icon: <Banknote className="w-4 h-4 shrink-0" />,
    smallIcon: <Banknote className="w-3.5 h-3.5 shrink-0" />
  },
  {
    value: 'card',
    label: 'Card',
    icon: <CreditCard className="w-4 h-4 shrink-0" />,
    smallIcon: <CreditCard className="w-3.5 h-3.5 shrink-0" />
  },
  {
    value: 'other',
    label: 'Other',
    icon: <Wallet className="w-4 h-4 shrink-0" />,
    smallIcon: <Wallet className="w-3.5 h-3.5 shrink-0" />
  }
];

const CASH_NOTES = [100, 200, 500, 1000, 2000];

function getReferencePlaceholder(method: 'cash' | 'upi' | 'card' | 'other') {
  if (method === 'upi') return 'UPI Ref / UTR (optional)';
  if (method === 'card') return 'Card Auth / Last 4 (optional)';
  if (method === 'cash') return 'Cash remark (optional)';
  return 'Reference note (optional)';
}

interface RecordPaymentModalProps {
  invoice: any;
  enableSplitPayments?: boolean;
  onClose: () => void;
  onPreviewBill?: (invoice: any) => void;
  onSuccess: (settledInvoice: any, shouldPrint?: boolean) => void | Promise<void>;
}

export function RecordPaymentModal({
  invoice,
  enableSplitPayments = true,
  onClose,
  onPreviewBill,
  onSuccess
}: RecordPaymentModalProps) {
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [idempKey, setIdempKey] = useState('');

  // Single fast touch payment vs split mode
  const [isSplitMode, setIsSplitMode] = useState(false);
  const [singleMethod, setSingleMethod] = useState<'cash' | 'upi' | 'card' | 'other'>('upi');
  const [singleAmount, setSingleAmount] = useState('');
  const [singleRef, setSingleRef] = useState('');

  const [splitLines, setSplitLines] = useState<PaymentSplitLine[]>([
    { paymentMethod: 'upi', amount: '', referenceNumber: '' },
    { paymentMethod: 'cash', amount: '', referenceNumber: '' }
  ]);

  const grandTotal = Number(invoice?.grand_total ?? 0);
  const dueAmount = Number(invoice?.due_amount ?? invoice?.grand_total ?? 0);
  const alreadyPaid = Math.max(0, grandTotal - dueAmount);

  useEffect(() => {
    if (!invoice) return;
    const due = Number(invoice.due_amount ?? invoice.grand_total ?? 0);
    setIdempKey(generateIdempotencyKey());
    setIsSplitMode(false);
    setSingleMethod('upi');
    setSingleAmount(due > 0 ? due.toFixed(2) : '');
    setSingleRef('');
    setSplitLines([
      { paymentMethod: 'upi', amount: due > 0 ? due.toFixed(2) : '', referenceNumber: '' },
      { paymentMethod: 'cash', amount: '', referenceNumber: '' }
    ]);
  }, [invoice]);

  const cashMetrics = useMemo(() => {
    const tendered = Number(singleAmount);
    if (!Number.isFinite(tendered) || tendered <= 0) {
      return { tendered: 0, settledAmount: 0, changeToReturn: 0 };
    }
    if (singleMethod === 'cash' && tendered > dueAmount) {
      return {
        tendered,
        settledAmount: Math.max(0, dueAmount),
        changeToReturn: Math.max(0, tendered - dueAmount)
      };
    }
    return {
      tendered,
      settledAmount: tendered,
      changeToReturn: 0
    };
  }, [dueAmount, singleAmount, singleMethod]);

  const splitTotal = useMemo(
    () => splitLines.reduce((sum, l) => sum + (Number(l.amount) > 0 ? Number(l.amount) : 0), 0),
    [splitLines]
  );
  const splitDiff = dueAmount - splitTotal;

  const handleSubmit = async (shouldPrint: boolean) => {
    if (!invoice || submitting) return;

    const payloadPayments = isSplitMode
      ? splitLines
          .filter((l) => Number(l.amount) > 0)
          .map((l) => ({
            paymentMethod: l.paymentMethod,
            amount: Number(l.amount),
            referenceNumber: l.referenceNumber.trim() || null
          }))
      : cashMetrics.settledAmount > 0
      ? [
          {
            paymentMethod: singleMethod,
            amount: Number(cashMetrics.settledAmount.toFixed(2)),
            referenceNumber: singleRef.trim() || null
          }
        ]
      : [];

    if (payloadPayments.length === 0) {
      showToast('Enter a valid payment amount', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const settledInv = await api.post<any>(
        '/billing/payments',
        {
          invoiceId: invoice.id,
          idempotencyKey: idempKey,
          payments: payloadPayments
        },
        { 'Idempotency-Key': idempKey }
      );
      showToast(
        cashMetrics.changeToReturn > 0
          ? `Payment complete! Return ${formatInr(cashMetrics.changeToReturn)} change.`
          : settledInv.status === 'paid'
          ? 'Payment recorded! Invoice settled.'
          : 'Partial payment recorded.',
        'success'
      );
      onClose();
      await onSuccess(settledInv, shouldPrint);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Payment failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(invoice)}
      onClose={onClose}
      title={`Settle Bill — ${invoice?.invoice_number || ''}`}
      subtitle={`Grand Total ${formatInr(grandTotal)}${alreadyPaid > 0.01 ? ` · Paid ${formatInr(alreadyPaid)}` : ''}`}
      size={isSplitMode ? 'lg' : 'md'}
    >
      {invoice && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(true);
          }}
          className="space-y-4"
        >
          {/* Due Summary Card */}
          <div className="rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100/90 border border-slate-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Due Balance
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                  {alreadyPaid > 0.01 ? 'Partially Paid' : 'Pending Payment'}
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-black text-slate-900 tabular-nums mt-0.5 tracking-tight">
                {formatInr(dueAmount)}
              </div>
            </div>

            {onPreviewBill && (
              <button
                type="button"
                onClick={() => onPreviewBill(invoice)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-sm transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <Printer className="w-4 h-4 text-slate-500" />
                <span>Preview Bill</span>
              </button>
            )}
          </div>

          {/* Mode Segmented Switcher */}
          {enableSplitPayments && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setIsSplitMode(false)}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all focus:outline-none ${
                  !isSplitMode
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>Single Payment</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSplitMode(true)}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all focus:outline-none ${
                  isSplitMode
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Split className="w-3.5 h-3.5 shrink-0" />
                <span>Split Payment</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                    isSplitMode ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {splitLines.length}
                </span>
              </button>
            </div>
          )}

          {!isSplitMode ? (
            <div className="space-y-4">
              {/* Large Touch Payment Method Tiles */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Select Payment Method
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PAYMENT_METHODS.map((pm) => {
                    const active = singleMethod === pm.value;
                    return (
                      <button
                        key={pm.value}
                        type="button"
                        onClick={() => {
                          setSingleMethod(pm.value);
                          if (!singleAmount || Number(singleAmount) <= 0) {
                            setSingleAmount(dueAmount.toFixed(2));
                          }
                        }}
                        className={`min-h-[52px] px-3 py-2.5 rounded-xl border-2 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] focus:outline-none ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {pm.icon}
                        <span>{pm.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cash Quick Notes & Return Change Calculator */}
              {singleMethod === 'cash' && (
                <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span>Quick Cash Received</span>
                    <button
                      type="button"
                      onClick={() => setSingleAmount(dueAmount.toFixed(2))}
                      className="text-orange-600 hover:underline"
                    >
                      Exact ({formatInr(dueAmount)})
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSingleAmount(dueAmount.toFixed(2))}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                        Math.abs(Number(singleAmount) - dueAmount) < 0.01
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Exact
                    </button>
                    {CASH_NOTES.map((note) => (
                      <button
                        key={note}
                        type="button"
                        onClick={() => setSingleAmount(String(note))}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-bold tabular-nums transition-colors ${
                          Number(singleAmount) === note
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        ₹{note}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Amount & Reference Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {singleMethod === 'cash' ? 'Cash Tendered' : 'Payment Amount'}
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/10 overflow-hidden">
                    <span className="pl-3.5 text-slate-400 font-bold text-sm shrink-0">₹</span>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      value={singleAmount}
                      onChange={(e) => setSingleAmount(e.target.value)}
                      className="w-full min-w-0 min-h-[44px] bg-transparent px-2.5 py-2 text-base font-extrabold text-slate-900 tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {singleMethod === 'upi'
                      ? 'UPI Ref / UTR (Optional)'
                      : singleMethod === 'card'
                      ? 'Card Auth Code (Optional)'
                      : 'Reference Note (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={singleRef}
                    onChange={(e) => setSingleRef(e.target.value)}
                    placeholder={singleMethod === 'cash' ? 'Optional remark' : 'UTR / Auth code'}
                    className="w-full min-w-0 min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                  />
                </div>
              </div>

              {/* Change / Settlement Preview */}
              {singleMethod === 'cash' && cashMetrics.changeToReturn > 0 ? (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-bold text-emerald-900">
                    Settling {formatInr(cashMetrics.settledAmount)}
                  </span>
                  <span className="font-extrabold text-emerald-700 tabular-nums">
                    Return Change: {formatInr(cashMetrics.changeToReturn)}
                  </span>
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>
                    Settling: <strong className="text-slate-900">{formatInr(cashMetrics.settledAmount)}</strong>
                  </span>
                  <span>
                    Remaining due:{' '}
                    <strong
                      className={
                        Math.max(0, dueAmount - cashMetrics.settledAmount) < 0.01
                          ? 'text-emerald-700'
                          : 'text-slate-900'
                      }
                    >
                      {formatInr(Math.max(0, dueAmount - cashMetrics.settledAmount))}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          ) : (
            /* Split Payment Touch Editor */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Split Across Payment Methods ({splitLines.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSplitLines((prev) => [
                      ...prev,
                      {
                        paymentMethod: 'cash',
                        amount: Math.max(0, dueAmount - splitTotal).toFixed(2),
                        referenceNumber: ''
                      }
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold transition-colors shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Method</span>
                </button>
              </div>

              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-0.5">
                {splitLines.map((line, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-extrabold tabular-nums">
                          #{idx + 1}
                        </span>
                        {PAYMENT_METHODS.map((pm) => {
                          const active = line.paymentMethod === pm.value;
                          return (
                            <button
                              key={pm.value}
                              type="button"
                              onClick={() => {
                                const copy = [...splitLines];
                                copy[idx] = { ...copy[idx], paymentMethod: pm.value };
                                setSplitLines(copy);
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                                active
                                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                  : 'bg-slate-50/70 text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {pm.smallIcon}
                              <span>{pm.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {splitLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSplitLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          title="Remove payment method"
                          aria-label={`Remove payment row ${idx + 1}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5 min-w-0">
                        <div className="flex items-center w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50/60 focus-within:bg-white focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/10 overflow-hidden">
                          <span className="pl-3 text-slate-400 font-bold text-sm shrink-0">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={line.amount}
                            onChange={(e) => {
                              const copy = [...splitLines];
                              copy[idx] = { ...copy[idx], amount: e.target.value };
                              setSplitLines(copy);
                            }}
                            className="w-full min-w-0 bg-transparent px-2 py-2 text-sm font-extrabold text-slate-900 tabular-nums focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const otherSum = splitLines.reduce(
                                (s, l, i) => s + (i !== idx && Number(l.amount) > 0 ? Number(l.amount) : 0),
                                0
                              );
                              const rem = Math.max(0, dueAmount - otherSum);
                              const copy = [...splitLines];
                              copy[idx] = { ...copy[idx], amount: rem.toFixed(2) };
                              setSplitLines(copy);
                            }}
                            title="Auto-fill remaining due balance"
                            className="px-2.5 py-1.5 mr-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-900 hover:text-white text-[11px] font-bold text-slate-700 shrink-0 transition-colors"
                          >
                            Fill
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-7 min-w-0">
                        <input
                          type="text"
                          placeholder={getReferencePlaceholder(line.paymentMethod)}
                          value={line.referenceNumber}
                          onChange={(e) => {
                            const copy = [...splitLines];
                            copy[idx] = { ...copy[idx], referenceNumber: e.target.value };
                            setSplitLines(copy);
                          }}
                          className="w-full min-w-0 min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
                <span>
                  Split Total: <strong className="text-slate-900">{formatInr(splitTotal)}</strong>
                </span>
                {Math.abs(splitDiff) < 0.01 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Exact Match
                  </span>
                ) : splitDiff > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold">
                    Remaining: {formatInr(splitDiff)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-bold">
                    Exceeds Due by {formatInr(Math.abs(splitDiff))}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Touch Footer Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(false)}
              className="min-h-[48px] px-4 py-3 rounded-xl border-2 border-emerald-600 bg-emerald-50 text-emerald-800 font-bold text-sm hover:bg-emerald-100 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Zap className="w-4 h-4 shrink-0" />
              <span>{submitting ? 'Settling...' : 'Pay & Next Order'}</span>
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>{submitting ? 'Settling...' : 'Pay & Print Receipt'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
