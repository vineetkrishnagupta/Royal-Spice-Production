import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  PauseCircle,
  Plus,
  Printer,
  Smartphone,
  Split,
  Trash2,
  Unlock,
  Wallet,
  Zap
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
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
const HOLD_REASON_CHIPS = ['Pay at Counter', 'VIP / Regular Guest', 'Pay Later Today', 'Event / Group'];

function getReferencePlaceholder(method: 'cash' | 'upi' | 'card' | 'other') {
  if (method === 'upi') return 'UPI Ref / UTR (optional)';
  if (method === 'card') return 'Card Auth / Last 4 (optional)';
  if (method === 'cash') return 'Cash remark (optional)';
  return 'Reference note (optional)';
}

interface RecordPaymentModalProps {
  invoice: any;
  enableSplitPayments?: boolean;
  allowPartialPayments?: boolean;
  allowHold?: boolean;
  hasActiveTable?: boolean;
  defaultPaymentMethod?: 'cash' | 'upi' | 'card' | 'other';
  onClose: () => void;
  onPreviewBill?: (invoice: any) => void;
  onSuccess: (settledInvoice: any, shouldPrint?: boolean, meta?: { releasedTable?: boolean }) => void | Promise<void>;
  onHold?: (heldInvoice: any, meta: { releaseTable: boolean }) => void | Promise<void>;
}

export function RecordPaymentModal({
  invoice,
  enableSplitPayments,
  allowPartialPayments,
  allowHold = true,
  hasActiveTable,
  defaultPaymentMethod = 'upi',
  onClose,
  onPreviewBill,
  onSuccess,
  onHold
}: RecordPaymentModalProps) {
  const { session, publicConfig } = useAuth();
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [idempKey, setIdempKey] = useState('');

  const canPartialPay =
    allowPartialPayments ??
    (session?.tenant?.billingSettings?.allowPartialPayments !== false &&
      publicConfig?.features.enablePartialPayments !== false);
  const canSplitPay =
    (enableSplitPayments ?? true) &&
    Boolean(session?.tenant?.posSettings?.enableSplitPayments) &&
    publicConfig?.features.enableSplitPayments !== false;

  // Single fast touch payment vs Split vs Hold Pay Later
  const [payMode, setPayMode] = useState<'single' | 'split' | 'hold'>('single');
  const [singleMethod, setSingleMethod] = useState<'cash' | 'upi' | 'card' | 'other'>(
    defaultPaymentMethod
  );
  const [singleAmount, setSingleAmount] = useState('');
  const [singleRef, setSingleRef] = useState('');

  const [splitLines, setSplitLines] = useState<PaymentSplitLine[]>([
    { paymentMethod: 'upi', amount: '', referenceNumber: '' },
    { paymentMethod: 'cash', amount: '', referenceNumber: '' }
  ]);

  const [holdNote, setHoldNote] = useState('');
  const [releaseTableOnHold, setReleaseTableOnHold] = useState(true);
  const [releaseTableOnPartial, setReleaseTableOnPartial] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const grandTotal = Number(invoice?.grand_total ?? 0);
  const dueAmount = Number(invoice?.due_amount ?? invoice?.grand_total ?? 0);
  const alreadyPaid = Math.max(0, grandTotal - dueAmount);
  const isPartiallyPaid =
    alreadyPaid > 0.01 ||
    invoice?.status === 'partially_paid' ||
    invoice?.order_status === 'partially_paid';
  const canHoldPay =
    allowHold &&
    canPartialPay &&
    !invoice?.is_payment_held &&
    !isPartiallyPaid &&
    dueAmount > 0.01;
  const effectivePayMode: 'single' | 'split' | 'hold' =
    !canHoldPay && payMode === 'hold'
      ? 'single'
      : !canSplitPay && payMode === 'split'
      ? 'single'
      : payMode;
  const isDineInTableAttached = Boolean(
    invoice?.order_type === 'dine_in' &&
      (invoice?.has_active_table !== undefined
        ? invoice.has_active_table
        : hasActiveTable !== undefined
        ? hasActiveTable
        : Boolean(invoice?.table_number_snapshot))
  );

  useEffect(() => {
    if (!invoice) {
      setPayMode('single');
      return;
    }
    const due = Number(invoice.due_amount ?? invoice.grand_total ?? 0);
    setIdempKey(generateIdempotencyKey());
    setPayMode('single');
    setSingleMethod(defaultPaymentMethod);
    setSingleAmount(due > 0 ? due.toFixed(2) : '');
    setSingleRef('');
    setSplitLines([
      { paymentMethod: defaultPaymentMethod, amount: due > 0 ? due.toFixed(2) : '', referenceNumber: '' },
      { paymentMethod: defaultPaymentMethod === 'cash' ? 'upi' : 'cash', amount: '', referenceNumber: '' }
    ]);
    setHoldNote(invoice.payment_hold_note || '');
    setReleaseTableOnHold(true);
    setReleaseTableOnPartial(false);
    setSubmitError(null);
  }, [invoice, defaultPaymentMethod]);

  const cashMetrics = useMemo(() => {
    const tendered = Number(singleAmount);
    if (!Number.isFinite(tendered) || tendered <= 0) {
      return { tendered: 0, settledAmount: 0, overAmount: 0 };
    }
    return {
      tendered,
      settledAmount: tendered,
      overAmount: Math.max(0, tendered - dueAmount)
    };
  }, [dueAmount, singleAmount]);

  const splitTotal = useMemo(
    () => splitLines.reduce((sum, l) => sum + (Number(l.amount) > 0 ? Number(l.amount) : 0), 0),
    [splitLines]
  );
  const splitDiff = dueAmount - splitTotal;

  const isSingleOverDue = effectivePayMode === 'single' && cashMetrics.overAmount > 0.009;
  const isSplitOverDue = effectivePayMode === 'split' && splitTotal - dueAmount > 0.009;
  const isOverDue = isSingleOverDue || isSplitOverDue;
  const currentPayTotal = effectivePayMode === 'split' ? splitTotal : cashMetrics.settledAmount;
  const isPartialAttempt =
    effectivePayMode !== 'hold' && currentPayTotal > 0 && dueAmount - currentPayTotal > 0.01;
  const isBlockedPartial = !canPartialPay && isPartialAttempt;
  const remainingAfterPay = Math.max(0, dueAmount - currentPayTotal);
  const validQuickCashNotes = useMemo(
    () => CASH_NOTES.filter((note) => note <= dueAmount + 0.009),
    [dueAmount]
  );

  const handleSubmit = async (shouldPrint: boolean) => {
    if (!invoice || submitting || effectivePayMode === 'hold') return;
    setSubmitError(null);

    if (isSingleOverDue) {
      const msg = `Payment amount (${formatInr(cashMetrics.tendered)}) cannot exceed due balance (${formatInr(dueAmount)}).`;
      setSubmitError(msg);
      return;
    }
    if (isSplitOverDue) {
      const msg = `Split total (${formatInr(splitTotal)}) cannot exceed due balance (${formatInr(dueAmount)}).`;
      setSubmitError(msg);
      return;
    }
    if (isBlockedPartial) {
      const msg = `Full invoice settlement (${formatInr(dueAmount)}) is required; partial payments are disabled.`;
      setSubmitError(msg);
      showToast(msg, 'error');
      return;
    }

    const payloadPayments =
      effectivePayMode === 'split'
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
      const msg = 'Enter a valid payment amount greater than ₹0.';
      setSubmitError(msg);
      return;
    }

    const shouldHoldRem = isPartialAttempt && isDineInTableAttached && releaseTableOnPartial;
    const shouldRelease = isPartialAttempt && isDineInTableAttached && releaseTableOnPartial;

    setSubmitting(true);
    try {
      const settledInv = await api.post<any>(
        '/billing/payments',
        {
          invoiceId: invoice.id,
          idempotencyKey: idempKey,
          holdRemaining: shouldHoldRem,
          holdNote: shouldHoldRem ? holdNote.trim() || null : null,
          releaseTable: shouldRelease,
          payments: payloadPayments
        },
        { 'Idempotency-Key': idempKey }
      );
      showToast(
        settledInv.status === 'paid'
          ? 'Payment recorded! Invoice settled.'
          : shouldRelease
          ? `Partial payment recorded & Table freed. Balance ${formatInr(settledInv.due_amount)} on Hold.`
          : `Partial payment recorded. Remaining ${formatInr(settledInv.due_amount)} due${
              isDineInTableAttached ? ' (Table stays occupied)' : ''
            }.`,
        'success'
      );
      onClose();
      await onSuccess(settledInv, shouldPrint, { releasedTable: shouldRelease });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Payment failed';
      setSubmitError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmHold = async (releaseTable: boolean) => {
    if (!invoice || submitting) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const heldInv = await api.post<any>(`/billing/invoices/${invoice.id}/hold`, {
        releaseTable: isDineInTableAttached && releaseTable,
        note: holdNote.trim() || null
      });
      showToast(
        isDineInTableAttached && releaseTable
          ? `Bill ${invoice.invoice_number} placed on Hold & Table freed!`
          : `Bill ${invoice.invoice_number} placed on Payment Hold`,
        'info'
      );
      onClose();
      if (onHold) {
        await onHold(heldInv, { releaseTable: isDineInTableAttached && releaseTable });
      } else {
        await onSuccess(heldInv, false, { releasedTable: isDineInTableAttached && releaseTable });
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not hold payment';
      setSubmitError(msg);
      showToast(msg, 'error');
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
      size={effectivePayMode === 'split' ? 'lg' : 'md'}
    >
      {invoice && (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (effectivePayMode === 'hold') {
              void handleConfirmHold(releaseTableOnHold);
            } else {
              void handleSubmit(true);
            }
          }}
          className="space-y-4"
        >
          {/* Due Summary Card */}
          <div className="rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100/90 border border-slate-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Due Balance
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    alreadyPaid > 0.01 || invoice.status === 'partially_paid'
                      ? 'bg-amber-100 text-amber-800'
                      : invoice.is_payment_held
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {alreadyPaid > 0.01 || invoice.status === 'partially_paid'
                    ? 'Partially Paid'
                    : invoice.is_payment_held
                    ? 'On Hold'
                    : 'Pending Payment'}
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

          {/* Mode Segmented Switcher (Single | Split | Optional Hold Payment) */}
          {(canSplitPay || canHoldPay) && (
            <div
              className={`grid gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 ${
                canSplitPay && canHoldPay ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <button
                type="button"
                onClick={() => setPayMode('single')}
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all focus:outline-none ${
                  effectivePayMode === 'single'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>Single Pay</span>
              </button>

              {canSplitPay && (
                <button
                  type="button"
                  onClick={() => setPayMode('split')}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all focus:outline-none ${
                    effectivePayMode === 'split'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Split className="w-3.5 h-3.5 shrink-0" />
                  <span>Split</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                      effectivePayMode === 'split' ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {splitLines.length}
                  </span>
                </button>
              )}

              {canHoldPay && (
                <button
                  type="button"
                  onClick={() => setPayMode('hold')}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all focus:outline-none ${
                    effectivePayMode === 'hold'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Hold Pay</span>
                </button>
              )}
            </div>
          )}

          {effectivePayMode === 'single' ? (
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
                          setSubmitError(null);
                          if (!canPartialPay) {
                            setSingleAmount(dueAmount.toFixed(2));
                          } else if (!singleAmount || Number(singleAmount) <= 0 || Number(singleAmount) > dueAmount + 0.009) {
                            setSingleAmount(dueAmount.toFixed(2));
                          }
                        }}
                        className={`min-h-[48px] px-2.5 py-2.5 rounded-xl border-2 font-bold text-xs sm:text-[13px] whitespace-nowrap flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] focus:outline-none ${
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

              {/* Cash Quick Notes (only when partial payments are enabled and note <= due balance) */}
              {canPartialPay && singleMethod === 'cash' && validQuickCashNotes.length > 0 && (
                <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-xs font-bold text-slate-600">Quick Cash Amount</div>
                  <div className="flex flex-wrap gap-1.5">
                    {validQuickCashNotes.map((note) => (
                      <button
                        key={note}
                        type="button"
                        onClick={() => {
                          setSingleAmount(String(note));
                          setSubmitError(null);
                        }}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 h-6 mb-1.5">
                    <label className="text-xs font-bold text-slate-700 leading-none">
                      {singleMethod === 'cash' ? 'Cash Amount' : 'Payment Amount'}
                    </label>
                    {canPartialPay && (
                      <button
                        type="button"
                        onClick={() => {
                          setSingleAmount(dueAmount.toFixed(2));
                          setSubmitError(null);
                        }}
                        className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold leading-tight transition-colors shrink-0 ${
                          Math.abs(Number(singleAmount) - dueAmount) < 0.01
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-orange-600 border-orange-200 hover:bg-orange-50'
                        }`}
                      >
                        Exact ({formatInr(dueAmount)})
                      </button>
                    )}
                  </div>
                  <div
                    className={`flex items-center h-[46px] rounded-xl border overflow-hidden ${
                      isSingleOverDue
                        ? 'border-red-500 bg-white ring-2 ring-red-500/15'
                        : !canPartialPay
                        ? 'border-slate-200 bg-slate-50'
                        : 'border-slate-300 bg-white focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20'
                    }`}
                  >
                    <span className="pl-3.5 text-slate-400 font-bold text-sm shrink-0">₹</span>
                    <input
                      type="number"
                      step="0.01"
                      readOnly={!canPartialPay}
                      value={singleAmount}
                      aria-invalid={isSingleOverDue}
                      onChange={(e) => {
                        setSingleAmount(e.target.value);
                        if (submitError) setSubmitError(null);
                      }}
                      className={`w-full min-w-0 h-full bg-transparent px-2.5 py-2 text-base font-extrabold text-slate-900 tabular-nums focus:outline-none ${
                        !canPartialPay ? 'cursor-not-allowed text-slate-700' : ''
                      }`}
                    />
                  </div>
                  {isSingleOverDue ? (
                    <p className="mt-1 text-[11px] font-semibold text-red-600">
                      Amount cannot exceed due balance ({formatInr(dueAmount)}).
                    </p>
                  ) : !canPartialPay ? (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Full invoice settlement required
                    </p>
                  ) : null}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center h-6 mb-1.5">
                    <label className="text-xs font-bold text-slate-700 leading-none">
                      {singleMethod === 'upi'
                        ? 'UPI Ref / UTR (Optional)'
                        : singleMethod === 'card'
                        ? 'Card Auth Code (Optional)'
                        : 'Reference Note (Optional)'}
                    </label>
                  </div>
                  <input
                    type="text"
                    value={singleRef}
                    onChange={(e) => setSingleRef(e.target.value)}
                    placeholder={singleMethod === 'cash' ? 'Optional remark' : 'UTR / Auth code'}
                    className="w-full min-w-0 h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                  />
                </div>
              </div>

              {/* Settlement Preview */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>
                  Settling:{' '}
                  <strong className={isSingleOverDue ? 'text-red-600' : 'text-slate-900'}>
                    {formatInr(cashMetrics.settledAmount)}
                  </strong>
                </span>
                <span>
                  Remaining due:{' '}
                  <strong
                    className={
                      isSingleOverDue
                        ? 'text-red-600'
                        : remainingAfterPay < 0.01
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }
                  >
                    {formatInr(remainingAfterPay)}
                  </strong>
                </span>
              </div>
            </div>
          ) : effectivePayMode === 'split' ? (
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

              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-0.5">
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
                        <div className="flex items-center w-full min-h-[42px] rounded-xl border border-slate-300 bg-slate-50/60 focus-within:bg-white focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/20 overflow-hidden">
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
                              if (submitError) setSubmitError(null);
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
          ) : (
            /* Hold Payment / Pay Later Mode */
            <div className="space-y-4">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Hold Payment ({formatInr(dueAmount)} Pending)</div>
                  <p className="mt-0.5 text-amber-800/90">
                    Keeps this bill open under <strong>Hold Payments</strong> so the customer can settle later while you take new orders.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Hold Note / Customer Remark (Optional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {HOLD_REASON_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setHoldNote(chip)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                        holdNote === chip
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  maxLength={250}
                  value={holdNote}
                  onChange={(e) => setHoldNote(e.target.value)}
                  placeholder="e.g. Guest paying at counter after dining..."
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600"
                />
              </div>

              {isDineInTableAttached && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Table Handling ({invoice.table_number_snapshot ? `Table ${invoice.table_number_snapshot}` : 'Dine-In'})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setReleaseTableOnHold(true)}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        releaseTableOnHold
                          ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-extrabold inline-flex items-center gap-1">
                        <Unlock className="w-3.5 h-3.5" />
                        Hold &amp; Free Table
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          releaseTableOnHold ? 'text-amber-50' : 'text-slate-500'
                        }`}
                      >
                        Guest left; free table &amp; track due in Hold Bills.
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setReleaseTableOnHold(false)}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        !releaseTableOnHold
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-extrabold">Keep Table Occupied</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          !releaseTableOnHold ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        Guest is still seated; table stays blocked.
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Partial Payment Table Rule & Optional Hold/Free Toggle (only when table is still actively occupied) */}
          {canPartialPay && isPartialAttempt && isDineInTableAttached && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2 text-amber-950">
                <span className="font-bold">
                  Partial Payment: {formatInr(remainingAfterPay)} will remain due
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/80 border border-amber-200 text-amber-900 shrink-0">
                  {releaseTableOnPartial ? 'Table Will Free' : 'Table Stays Occupied'}
                </span>
              </div>

              <label className="flex items-start gap-2 cursor-pointer text-amber-900 select-none">
                <input
                  type="checkbox"
                  checked={releaseTableOnPartial}
                  onChange={(e) => setReleaseTableOnPartial(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
                <span>
                  <strong>Hold remaining balance &amp; free Table</strong> (check only if guest has vacated the table)
                </span>
              </label>

              {releaseTableOnPartial && (
                <input
                  type="text"
                  maxLength={250}
                  value={holdNote}
                  onChange={(e) => setHoldNote(e.target.value)}
                  placeholder="Optional hold note for remaining balance..."
                  className="w-full rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              )}
            </div>
          )}

          {/* Inline Split Over-limit Error */}
          {isSplitOverDue && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>
                Split total ({formatInr(splitTotal)}) cannot exceed due balance ({formatInr(dueAmount)}).
              </span>
            </div>
          )}

          {/* Inline Server / Submission Error inside Modal */}
          {submitError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Full settlement required notice when partial payments are disabled */}
          {isBlockedPartial && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 font-medium">
              Full payment of <strong>{formatInr(dueAmount)}</strong> is required. Partial payments are disabled in restaurant settings.
            </div>
          )}

          {/* Touch Footer Actions */}
          {effectivePayMode === 'hold' ? (
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-amber-600 text-white font-bold text-sm hover:bg-amber-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <PauseCircle className="w-4 h-4 shrink-0" />
                <span>
                  {submitting
                    ? 'Saving Hold...'
                    : isDineInTableAttached && releaseTableOnHold
                    ? `Hold ${formatInr(dueAmount)} & Free Table`
                    : `Hold Payment (${formatInr(dueAmount)})`}
                </span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-100">
              <button
                type="button"
                disabled={submitting || isBlockedPartial || isOverDue || currentPayTotal <= 0}
                onClick={() => handleSubmit(false)}
                className="min-h-[48px] px-4 py-3 rounded-xl border-2 border-emerald-600 bg-emerald-50 text-emerald-800 font-bold text-sm hover:bg-emerald-100 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Zap className="w-4 h-4 shrink-0" />
                <span>
                  {submitting
                    ? 'Settling...'
                    : canPartialPay && isPartialAttempt
                    ? 'Record Partial Pay'
                    : 'Pay & Next Order'}
                </span>
              </button>
              <button
                type="submit"
                disabled={submitting || isBlockedPartial || isOverDue || currentPayTotal <= 0}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>
                  {submitting
                    ? 'Settling...'
                    : canPartialPay && isPartialAttempt
                    ? 'Partial Pay & Print'
                    : 'Pay & Print Receipt'}
                </span>
              </button>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
