import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { QrCodeDisplay } from '../ui/QrCodeDisplay';
import {
  computeDisplayBillTotals,
  formatDateTimeIst,
  formatInr,
  formatInrInWords,
  formatPlaceOfSupply
} from '../../utils/format';
import { resolveAssetUrl } from '../../services/api';
import { buildUpiPaymentUri, isValidUpiId } from '../../utils/upi';

export type PrintDocType = 'invoice' | 'kot' | 'token';

interface PrintPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  docType: PrintDocType;
  data: any;
  defaultPaperWidth?: '58mm' | '80mm' | 'A4';
}

export function PrintPreviewModal({
  isOpen,
  onClose,
  docType,
  data,
  defaultPaperWidth = '80mm'
}: PrintPreviewModalProps) {
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm' | 'A4'>(
    data?.restaurant_snapshot?.paperWidth || data?.printer_paper_width || defaultPaperWidth
  );

  useEffect(() => {
    setPaperWidth(data?.restaurant_snapshot?.paperWidth || data?.printer_paper_width || defaultPaperWidth);
  }, [isOpen, data, defaultPaperWidth]);

  if (!isOpen || !data) return null;

  const snap = data.restaurant_snapshot || {};
  const isReprint = Boolean(data.isReprint || (docType === 'invoice' ? (data.reprint_count || 0) > 0 : (data.print_count || 1) > 1));

  const handlePrint = () => {
    window.print();
  };

  const widthClass =
    paperWidth === '58mm'
      ? 'w-[58mm]'
      : paperWidth === '80mm'
      ? 'w-[80mm]'
      : 'w-full max-w-[210mm]';

  const items = data.items || [];
  const payments = data.payments || [];
  const isIgst = data.tax_mode === 'igst';
  const restaurantDisplayName = snap.displayName || snap.name || 'Restaurant';
  const legalEntityName = snap.name || snap.displayName || 'Restaurant';
  const fullAddress = [snap.address, snap.city, snap.state, snap.pinCode].filter(Boolean).join(', ');
  const placeOfSupply = formatPlaceOfSupply(snap.state, snap.gstin);

  const itemTotals = items.reduce(
    (
      acc: { qty: number; gross: number; discount: number; net: number; cgst: number; sgst: number; igst: number; total: number },
      item: any
    ) => {
      const qty = Number(item.quantity || 0);
      const disc = Number(item.discount_amount || 0);
      const net = Number(item.taxable_amount || 0);
      const gross = Number((net + disc).toFixed(2));
      acc.qty += qty;
      acc.gross += gross;
      acc.discount += disc;
      acc.net += net;
      acc.cgst += Number(item.cgst_amount || 0);
      acc.sgst += Number(item.sgst_amount || 0);
      acc.igst += Number(item.igst_amount || 0);
      acc.total += Number(item.line_total || 0);
      return acc;
    },
    { qty: 0, gross: 0, discount: 0, net: 0, cgst: 0, sgst: 0, igst: 0, total: 0 }
  );
  const showItemDiscountCol = itemTotals.discount > 0.004;

  const gstSlabMap = new Map<number, { rate: number; taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const item of items) {
    const rate = Number(item.tax_rate_percent || 0);
    const prev = gstSlabMap.get(rate) || { rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    prev.taxable += Number(item.taxable_amount || 0);
    prev.cgst += Number(item.cgst_amount || 0);
    prev.sgst += Number(item.sgst_amount || 0);
    prev.igst += Number(item.igst_amount || 0);
    gstSlabMap.set(rate, prev);
  }
  const gstSlabs = Array.from(gstSlabMap.values()).sort((a, b) => a.rate - b.rate);
  const totalTaxAmount = isIgst
    ? Number(data.igst_amount || itemTotals.igst || 0)
    : Number(data.cgst_amount || itemTotals.cgst || 0) + Number(data.sgst_amount || itemTotals.sgst || 0);

  const paymentSummaryText =
    payments.length > 0
      ? payments
          .map(
            (p: any) =>
              `${String(p.payment_method || 'payment').toUpperCase()} (${formatInr(p.amount)}${
                p.reference_number ? ` · Ref: ${p.reference_number}` : ''
              })`
          )
          .join(', ')
      : null;

  const effectiveUpiQrEnabled =
    data.live_show_upi_qr_on_bill !== undefined && data.live_show_upi_qr_on_bill !== null
      ? Boolean(data.live_show_upi_qr_on_bill)
      : Boolean(snap.showUpiQrOnBill);
  const effectiveUpiId = String(data.live_upi_id ?? snap.upiId ?? '').trim();
  const effectiveUpiPayeeName =
    String(data.live_upi_payee_name ?? snap.upiPayeeName ?? restaurantDisplayName).trim() ||
    restaurantDisplayName;
  const isSettledOrClosedBill =
    ['paid', 'void', 'cancelled'].includes(String(data.status || '')) ||
    (String(data.status || '') === 'refunded' && Number(data.due_amount || 0) <= 0.009);
  const upiPayableAmount =
    Number(data.due_amount || 0) > 0.009
      ? Number(data.due_amount)
      : Number(data.grand_total || 0);
  const showBillUpiQr =
    docType === 'invoice' &&
    effectiveUpiQrEnabled &&
    isValidUpiId(effectiveUpiId) &&
    !isSettledOrClosedBill &&
    upiPayableAmount > 0.009;
  const billUpiUri = showBillUpiQr
    ? buildUpiPaymentUri({
        upiId: effectiveUpiId,
        payeeName: effectiveUpiPayeeName,
        amount: upiPayableAmount,
        note: data.invoice_number || data.order_number || ''
      })
    : '';

  const isA4Invoice = docType === 'invoice' && paperWidth === 'A4';

  const a4InvoiceBody = (
    <div className="mx-auto bg-white text-slate-900 font-sans border border-slate-300 shadow-sm print:border-0 print:shadow-none p-5 sm:p-7 w-full max-w-[210mm] min-h-[297mm] flex flex-col justify-between gap-3 thermal-A4 text-[12px] leading-snug">
      <div className="space-y-3">
      {/* Compact Header: Brand + Supplier Info (Left) | Tax Invoice + Invoice # (Right) */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-300 pb-3">
        <div className="flex items-start gap-3 min-w-0">
          {snap.logoUrl && (
            <img
              src={resolveAssetUrl(snap.logoUrl)}
              alt={`${restaurantDisplayName} Logo`}
              className="w-12 h-12 object-contain rounded border border-slate-200 p-0.5 bg-white shrink-0"
            />
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="text-lg font-extrabold tracking-tight text-slate-900 leading-tight">
              {restaurantDisplayName}
              {legalEntityName !== restaurantDisplayName && (
                <span className="ml-1.5 text-[11px] font-medium text-slate-500">
                  ({legalEntityName})
                </span>
              )}
            </div>
            {(fullAddress || snap.phone) && (
              <div className="text-[11px] text-slate-600 leading-tight">
                {fullAddress}
                {fullAddress && snap.phone ? ' · ' : ''}
                {snap.phone ? `Ph: ${snap.phone}` : ''}
              </div>
            )}
            <div className="text-[11px] text-slate-600 leading-tight flex flex-wrap gap-x-2.5 gap-y-0.5">
              <span>
                GSTIN: <strong className="text-slate-900 font-mono">{snap.gstin || 'Unregistered'}</strong>
              </span>
              {snap.fssaiNumber && (
                <span>
                  FSSAI: <span className="text-slate-900 font-mono">{snap.fssaiNumber}</span>
                </span>
              )}
              {snap.receiptHeader && <span className="italic text-slate-500">{snap.receiptHeader}</span>}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0 space-y-0.5">
          <div className="text-base font-extrabold text-slate-900 tracking-tight leading-tight">
            Tax Invoice
          </div>
          <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 leading-tight">
            {isReprint && snap.showReprintWatermark !== false
              ? `Duplicate Copy (Reprint #${data.reprint_count || 1})`
              : 'ORIGINAL For Recipient'}
          </div>
          <div className="text-[11px] text-slate-700 leading-tight pt-0.5">
            <strong className="font-mono text-slate-900">{data.invoice_number}</strong> ·{' '}
            {formatDateTimeIst(data.issued_at)}
          </div>
          {data.status === 'void' && (
            <div className="inline-block px-1.5 py-0.5 border border-red-600 text-red-700 font-bold text-[10px] uppercase">
              VOID INVOICE
            </div>
          )}
        </div>
      </div>

      {/* Compact Single Metadata Strip: Recipient (Left) | Order & Supply (Right) */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-[11px] border border-slate-200 rounded-md px-3 py-2 bg-slate-50/50">
        <div className="sm:col-span-6 space-y-0.5 min-w-0">
          <div className="truncate">
            <span className="text-slate-500 font-semibold uppercase text-[10px] mr-1">Bill To:</span>
            <strong className="text-slate-900">{data.customer_name || 'Walk-in Customer'}</strong>
            {data.customer_phone && (
              <span className="text-slate-600 font-mono ml-1.5">· {data.customer_phone}</span>
            )}
          </div>
          {(data.customer_gstin || data.delivery_address) && (
            <div className="text-slate-600 truncate">
              {data.customer_gstin && (
                <span>
                  GSTIN: <strong className="text-slate-900 font-mono">{data.customer_gstin}</strong>
                </span>
              )}
              {data.customer_gstin && data.delivery_address ? ' · ' : ''}
              {data.delivery_address && <span>{data.delivery_address}</span>}
            </div>
          )}
        </div>

        <div className="sm:col-span-6 sm:text-right space-y-0.5 min-w-0">
          <div className="truncate">
            <span className="text-slate-500">Order: </span>
            <strong className="text-slate-900 font-mono">{data.order_number || '—'}</strong>
            <span className="text-slate-600">
              {' '}({String(data.order_type || '').replace('_', ' ').toUpperCase()}
              {data.table_number_snapshot ? ` · Table ${data.table_number_snapshot}` : ''})
            </span>
          </div>
          <div className="text-slate-600 truncate">
            POS: <strong className="text-slate-900">{placeOfSupply}</strong> · SAC:{' '}
            <strong className="text-slate-900 font-mono">996331</strong>
          </div>
        </div>
      </div>

      {/* Ultra-Compact Itemized GST Table (Max Items Per A4 Page) */}
      <div className="rounded-md border border-slate-200 overflow-x-auto">
        <table className="w-full border-collapse text-[11.5px] tabular-nums">
          <thead>
            <tr className="bg-slate-100 text-slate-600 text-[10.5px] font-bold uppercase tracking-wider border-b border-slate-200">
              <th className="px-2.5 py-2 text-left">Item</th>
              <th className="px-1.5 py-2 text-center w-10">Qty</th>
              {showItemDiscountCol && (
                <th className="px-1.5 py-2 text-right whitespace-nowrap w-[64px]">Disc.</th>
              )}
              <th className="px-1.5 py-2 text-right whitespace-nowrap w-[74px]">Taxable</th>
              {isIgst ? (
                <th className="px-1.5 py-2 text-right whitespace-nowrap w-[96px]">IGST</th>
              ) : (
                <>
                  <th className="px-1.5 py-2 text-right whitespace-nowrap w-[86px]">CGST</th>
                  <th className="px-1.5 py-2 text-right whitespace-nowrap w-[86px]">SGST</th>
                </>
              )}
              <th className="px-2.5 py-2 text-right whitespace-nowrap w-[80px]">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item: any) => {
              const qty = Number(item.quantity || 0);
              const disc = Number(item.discount_amount || 0);
              const net = Number(item.taxable_amount || 0);
              const lineTotal = Number(item.line_total || 0);
              const unitRate =
                item.unit_price !== undefined && item.unit_price !== null && Number(item.unit_price) > 0
                  ? Number(item.unit_price)
                  : qty > 0
                  ? lineTotal / qty
                  : 0;
              const rate = Number(item.tax_rate_percent || 0);
              const halfRate = Number((rate / 2).toFixed(2));
              const isInclusive = Boolean(item.tax_inclusive);

              return (
                <tr key={item.id} className="align-middle even:bg-slate-50/40">
                  <td className="px-2.5 py-1.5 text-left">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-tight">
                      <span className="font-semibold text-slate-900">
                        {item.item_name_snapshot}
                        {item.variant_name_snapshot ? ` (${item.variant_name_snapshot})` : ''}
                      </span>
                      <span className="inline-flex items-center px-1.5 py-[0.5px] rounded bg-slate-100 border border-slate-200 text-[9.5px] font-semibold text-slate-600 tabular-nums leading-tight">
                        @{formatInr(unitRate)}
                      </span>
                      {rate > 0 && (
                        <span
                          className={`inline-flex items-center px-1.5 py-[0.5px] rounded border text-[9.5px] font-semibold leading-tight ${
                            isInclusive
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-amber-50 border-amber-200 text-amber-700'
                          }`}
                        >
                          {rate}% {isInclusive ? 'Incl.' : 'Excl.'}
                        </span>
                      )}
                    </div>
                    {item.modifiers_summary && (
                      <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                        + {item.modifiers_summary}
                      </div>
                    )}
                  </td>
                  <td className="px-1.5 py-1.5 text-center font-medium text-slate-700">{qty}</td>
                  {showItemDiscountCol && (
                    <td className="px-1.5 py-1.5 text-right text-emerald-700">
                      {disc > 0 ? `-${disc.toFixed(2)}` : '—'}
                    </td>
                  )}
                  <td className="px-1.5 py-1.5 text-right text-slate-800">{net.toFixed(2)}</td>
                  {isIgst ? (
                    <td className="px-1.5 py-1.5 text-right whitespace-nowrap">
                      <span className="text-slate-800">{Number(item.igst_amount || 0).toFixed(2)}</span>
                      <span className="text-[9.5px] text-slate-400 ml-1">({rate}%)</span>
                    </td>
                  ) : (
                    <>
                      <td className="px-1.5 py-1.5 text-right whitespace-nowrap">
                        <span className="text-slate-800">{Number(item.cgst_amount || 0).toFixed(2)}</span>
                        <span className="text-[9.5px] text-slate-400 ml-1">({halfRate}%)</span>
                      </td>
                      <td className="px-1.5 py-1.5 text-right whitespace-nowrap">
                        <span className="text-slate-800">{Number(item.sgst_amount || 0).toFixed(2)}</span>
                        <span className="text-[9.5px] text-slate-400 ml-1">({halfRate}%)</span>
                      </td>
                    </>
                  )}
                  <td className="px-2.5 py-1.5 text-right font-bold text-slate-900">
                    {lineTotal.toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100/90 border-t border-slate-300 font-bold text-slate-900 text-[11.5px]">
              <td className="px-2.5 py-2 text-left">Items Total ({items.length})</td>
              <td className="px-1.5 py-2 text-center">{itemTotals.qty}</td>
              {showItemDiscountCol && (
                <td className="px-1.5 py-2 text-right text-emerald-700">
                  -{itemTotals.discount.toFixed(2)}
                </td>
              )}
              <td className="px-1.5 py-2 text-right">{itemTotals.net.toFixed(2)}</td>
              {isIgst ? (
                <td className="px-1.5 py-2 text-right">{itemTotals.igst.toFixed(2)}</td>
              ) : (
                <>
                  <td className="px-1.5 py-2 text-right">{itemTotals.cgst.toFixed(2)}</td>
                  <td className="px-1.5 py-2 text-right">{itemTotals.sgst.toFixed(2)}</td>
                </>
              )}
              <td className="px-2.5 py-2 text-right">{itemTotals.total.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      </div>

      {/* Bottom Anchored Section: GST Summary + Totals + Legal Footer */}
      <div className="mt-auto space-y-3 pt-2">
      {/* Compact Bottom Summary: Tax Breakdown & Words (Left) + Totals Calculation (Right) */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start border-b border-slate-200 pb-3">
        <div className="sm:col-span-7 space-y-2 text-[11px] text-slate-700">
          {gstSlabs.length > 0 && (
            <div className="rounded-md border border-slate-200 overflow-hidden">
              <table className="w-full text-[10.5px] tabular-nums">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <th className="px-2.5 py-1.5 text-left font-bold uppercase tracking-wider">GST Slab</th>
                    <th className="px-2 py-1.5 text-right font-bold">Taxable</th>
                    {isIgst ? (
                      <th className="px-2.5 py-1.5 text-right font-bold">IGST</th>
                    ) : (
                      <>
                        <th className="px-2 py-1.5 text-right font-bold">CGST</th>
                        <th className="px-2.5 py-1.5 text-right font-bold">SGST</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gstSlabs.map((slab) => (
                    <tr key={slab.rate}>
                      <td className="px-2.5 py-1 font-semibold text-slate-800">{slab.rate}% GST</td>
                      <td className="px-2 py-1 text-right text-slate-700">{slab.taxable.toFixed(2)}</td>
                      {isIgst ? (
                        <td className="px-2.5 py-1 text-right text-slate-700">{slab.igst.toFixed(2)}</td>
                      ) : (
                        <>
                          <td className="px-2 py-1 text-right text-slate-700">{slab.cgst.toFixed(2)}</td>
                          <td className="px-2.5 py-1 text-right text-slate-700">{slab.sgst.toFixed(2)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="space-y-1 leading-snug">
            <div>
              <span className="font-bold text-slate-900">In words: </span>
              <span className="font-medium text-slate-800">{formatInrInWords(data.grand_total)}</span>
            </div>

            {Number(data.paid_amount || 0) > 0 && (
              <div>
                Paid <strong>{formatInr(data.paid_amount)}</strong> via{' '}
                <strong>{paymentSummaryText || 'recorded payment'}</strong>
              </div>
            )}

            {Number(data.due_amount || 0) > 0 && (
              <div className="text-rose-700 font-semibold">
                Due: {formatInr(data.due_amount)}
                {data.is_payment_held && Number(data.paid_amount || 0) <= 0.009
                  ? ` · On Hold${data.payment_hold_note ? ` (${data.payment_hold_note})` : ''}`
                  : Number(data.paid_amount || 0) > 0.009
                  ? ' · Partially Paid'
                  : ' · Pending'}
              </div>
            )}

            <div>
              <span>Reverse charge: </span>
              <strong className="text-slate-900">No</strong>
            </div>

            {showBillUpiQr && (
              <div className="pt-2">
                <div className="inline-flex items-center gap-3 rounded-md border border-slate-300 bg-white p-2">
                  <QrCodeDisplay
                    value={billUpiUri}
                    size={76}
                    className="!rounded-none !border-0 shrink-0"
                  />
                  <div className="space-y-0.5 text-[10.5px] leading-snug">
                    <div className="font-extrabold uppercase tracking-wide text-slate-900">
                      Scan to Pay · {formatInr(upiPayableAmount)}
                    </div>
                    <div className="font-mono text-slate-700 break-all">{effectiveUpiId}</div>
                    <div className="text-[9.5px] text-slate-500">
                      GPay · PhonePe · Paytm · BHIM
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Compact Right Totals Calculation Box */}
        <div className="sm:col-span-5 rounded-md border border-slate-200 bg-slate-50/60 overflow-hidden text-[11px] tabular-nums">
          <div className="divide-y divide-slate-200/70">
            <div className="px-3 py-1.5 flex items-center justify-between text-slate-700">
              <span>Taxable Subtotal</span>
              <span className="font-medium text-slate-900">{formatInr(itemTotals.net)}</span>
            </div>
            {Number(data.bill_discount_total || 0) > 0 && (
              <div className="px-3 py-1.5 flex items-center justify-between text-emerald-700">
                <span className="truncate pr-2">
                  Bill Discount{data.discount_reason ? ` (${data.discount_reason})` : ''}
                </span>
                <span className="font-semibold shrink-0">-{formatInr(data.bill_discount_total)}</span>
              </div>
            )}
            {isIgst ? (
              <div className="px-3 py-1.5 flex items-center justify-between text-slate-700">
                <span>IGST</span>
                <span className="font-medium text-slate-900">
                  {formatInr(data.igst_amount ?? itemTotals.igst)}
                </span>
              </div>
            ) : (
              <>
                <div className="px-3 py-1.5 flex items-center justify-between text-slate-700">
                  <span>CGST</span>
                  <span className="font-medium text-slate-900">
                    {formatInr(data.cgst_amount ?? itemTotals.cgst)}
                  </span>
                </div>
                <div className="px-3 py-1.5 flex items-center justify-between text-slate-700">
                  <span>SGST</span>
                  <span className="font-medium text-slate-900">
                    {formatInr(data.sgst_amount ?? itemTotals.sgst)}
                  </span>
                </div>
              </>
            )}
            {Number(data.service_charge_amount || 0) > 0 && (
              <div className="px-3 py-1.5 flex items-center justify-between text-slate-700">
                <span className="truncate pr-2">{snap.serviceChargeLabel || 'Service Charge'}</span>
                <span className="font-medium text-slate-900 shrink-0">
                  {formatInr(data.service_charge_amount)}
                </span>
              </div>
            )}
            {Number(data.packaging_charge_amount || 0) > 0 && (
              <div className="px-3 py-1.5 flex items-center justify-between text-slate-700">
                <span className="truncate pr-2">{snap.packagingChargeLabel || 'Packaging Charge'}</span>
                <span className="font-medium text-slate-900 shrink-0">
                  {formatInr(data.packaging_charge_amount)}
                </span>
              </div>
            )}
            {Number(data.delivery_charge_amount || 0) > 0 && (
              <div className="px-3 py-1.5 flex items-center justify-between text-slate-700">
                <span className="truncate pr-2">{snap.deliveryChargeLabel || 'Delivery Charge'}</span>
                <span className="font-medium text-slate-900 shrink-0">
                  {formatInr(data.delivery_charge_amount)}
                </span>
              </div>
            )}
            {Number(data.round_off || 0) !== 0 && (
              <div className="px-3 py-1.5 flex items-center justify-between text-slate-600">
                <span>Round Off</span>
                <span>
                  {Number(data.round_off) > 0
                    ? `+${formatInr(data.round_off)}`
                    : formatInr(data.round_off)}
                </span>
              </div>
            )}
          </div>
          <div className="px-3 py-2 bg-slate-100 border-t-2 border-slate-900 text-slate-900 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-900 leading-tight">
                Grand Total
              </div>
              <div className="text-[9.5px] text-slate-600 leading-tight">
                Incl. Tax {formatInr(totalTaxAmount)}
              </div>
            </div>
            <div className="text-lg font-extrabold text-slate-900">{formatInr(data.grand_total)}</div>
          </div>
        </div>
      </div>

      {/* Compact Legal Footer & Authorised Signatory */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-0.5 text-[11px]">
        <div className="text-slate-600 leading-snug">
          <span className="font-bold text-slate-900 uppercase">For {legalEntityName}</span>
          {data.cashier_name_snapshot && <span> · Billed by {data.cashier_name_snapshot}</span>}
          <span className="text-slate-500">
            {' '}· {snap.receiptFooter || 'Thank you for dining with us!'}
          </span>
        </div>

        <div className="text-right shrink-0 sm:min-w-[160px]">
          <div className="h-8 border-b border-dashed border-slate-400 flex items-end justify-end pb-0.5">
            <span className="text-[9.5px] italic text-slate-400">Stamp / Sign</span>
          </div>
          <div className="font-bold text-slate-900 text-[10.5px] mt-0.5">Authorised Signatory</div>
        </div>
      </div>
      </div>
    </div>
  );

  const printBody = isA4Invoice ? (
    a4InvoiceBody
  ) : (
    <div className={`mx-auto bg-white text-black font-mono p-3 border border-slate-300 print:border-0 ${widthClass} thermal-${paperWidth}`}>
      {docType === 'invoice' && (
        <div className="space-y-2 text-[11px] leading-snug">
          {snap.logoUrl && (
            <div className="flex justify-center mb-1">
              <img src={resolveAssetUrl(snap.logoUrl)} alt="Logo" className="max-h-12 object-contain" />
            </div>
          )}
          <div className="text-center">
            <div className="font-bold text-sm uppercase">{snap.displayName || snap.name || 'Restaurant'}</div>
            {snap.address && <div>{snap.address}</div>}
            {(snap.city || snap.state || snap.pinCode) && (
              <div>{[snap.city, snap.state, snap.pinCode].filter(Boolean).join(', ')}</div>
            )}
            {snap.phone && <div>Ph: {snap.phone}</div>}
            {snap.gstin && <div className="font-bold">GSTIN: {snap.gstin}</div>}
            {snap.fssaiNumber && <div>FSSAI: {snap.fssaiNumber}</div>}
            {snap.receiptHeader && <div className="mt-1 italic">{snap.receiptHeader}</div>}
          </div>

          {isReprint && snap.showReprintWatermark !== false && (
            <div className="text-center font-bold border border-black py-0.5 uppercase tracking-wider">
              *** DUPLICATE / REPRINT ***
            </div>
          )}

          <div className="border-t border-b border-dashed border-black py-1.5 space-y-0.5">
            <div className="flex justify-between">
              <span>Bill No: {data.invoice_number}</span>
              <span className="uppercase">{data.order_type?.replace('_', ' ')}</span>
            </div>
            <div>Date: {formatDateTimeIst(data.issued_at)}</div>
            {data.table_number_snapshot && <div>Table: {data.table_number_snapshot}</div>}
            {data.cashier_name_snapshot && <div>Cashier: {data.cashier_name_snapshot}</div>}
            {data.customer_name && <div>Customer: {data.customer_name}</div>}
            {data.customer_gstin && <div>Cust GSTIN: {data.customer_gstin}</div>}
          </div>

          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-dashed border-black text-left">
                <th className="py-1">Item</th>
                <th className="py-1 text-right">Qty</th>
                <th className="py-1 text-right">Rate</th>
                <th className="py-1 text-right">Amt</th>
              </tr>
            </thead>
            <tbody>
              {(data.items || []).map((item: any) => (
                <tr key={item.id} className="align-top">
                  <td className="py-0.5 pr-1">
                    <div>
                      {item.item_name_snapshot}
                      {item.variant_name_snapshot ? ` (${item.variant_name_snapshot})` : ''}
                    </div>
                    {item.modifiers_summary && (
                      <div className="text-[10px] text-slate-700">+ {item.modifiers_summary}</div>
                    )}
                    <div className="text-[9px]">GST {item.tax_rate_percent}%</div>
                  </td>
                  <td className="py-0.5 text-right">{item.quantity}</td>
                  <td className="py-0.5 text-right">{Number(item.unit_price).toFixed(2)}</td>
                  <td className="py-0.5 text-right">{Number(item.line_total).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-dashed border-black pt-1.5 space-y-0.5">
            {(() => {
              const totals = computeDisplayBillTotals(data);
              return (
                <>
                  {totals.discountAmount > 0 && (
                    <>
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span>{formatInr(totals.subtotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Discount</span>
                        <span>-{formatInr(totals.discountAmount)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between font-semibold">
                    <span>Item Total</span>
                    <span>{formatInr(totals.itemTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Taxable Amount</span>
                    <span>{formatInr(totals.taxableAmount)}</span>
                  </div>
                </>
              );
            })()}
            {data.tax_mode === 'igst' ? (
              <div className="flex justify-between">
                <span>IGST</span>
                <span>{formatInr(data.igst_amount)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span>CGST</span>
                  <span>{formatInr(data.cgst_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST</span>
                  <span>{formatInr(data.sgst_amount)}</span>
                </div>
              </>
            )}
            {Number(data.service_charge_amount) > 0 && (
              <div className="flex justify-between">
                <span>{snap.serviceChargeLabel || 'Service Charge'}</span>
                <span>{formatInr(data.service_charge_amount)}</span>
              </div>
            )}
            {Number(data.packaging_charge_amount) > 0 && (
              <div className="flex justify-between">
                <span>{snap.packagingChargeLabel || 'Packaging Charge'}</span>
                <span>{formatInr(data.packaging_charge_amount)}</span>
              </div>
            )}
            {Number(data.delivery_charge_amount) > 0 && (
              <div className="flex justify-between">
                <span>{snap.deliveryChargeLabel || 'Delivery Charge'}</span>
                <span>{formatInr(data.delivery_charge_amount)}</span>
              </div>
            )}
            {Number(data.round_off) !== 0 && (
              <div className="flex justify-between">
                <span>Round Off</span>
                <span>{Number(data.round_off).toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-sm border-t border-b border-black py-1 mt-1">
              <span>GRAND TOTAL</span>
              <span>{formatInr(data.grand_total)}</span>
            </div>
          </div>

          {(data.payments || []).length > 0 && (
            <div className="pt-1 space-y-0.5 text-[10px]">
              <div className="font-bold uppercase">Payments:</div>
              {data.payments.map((p: any) => (
                <div key={p.id} className="flex justify-between">
                  <span className="uppercase">
                    {p.payment_method}
                    {p.reference_number ? ` (${p.reference_number})` : ''}
                  </span>
                  <span>{formatInr(p.amount)}</span>
                </div>
              ))}
              {Number(data.due_amount) > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Balance Due</span>
                  <span>{formatInr(data.due_amount)}</span>
                </div>
              )}
            </div>
          )}

          {showBillUpiQr && (
            <div className="pt-2 border-t border-dashed border-black text-center space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wide">
                Scan to Pay · {formatInr(upiPayableAmount)}
              </div>
              <div className="flex justify-center">
                <QrCodeDisplay
                  value={billUpiUri}
                  size={paperWidth === '58mm' ? 112 : 128}
                  className="!rounded-none !border-0"
                />
              </div>
              <div className="text-[9.5px] font-mono break-all">UPI: {effectiveUpiId}</div>
            </div>
          )}

          <div className="text-center pt-2 border-t border-dashed border-black text-[10px]">
            {snap.receiptFooter || 'Thank you for dining with us!'}
          </div>
        </div>
      )}

      {docType === 'kot' && (
        <div className="space-y-2 text-[12px] leading-snug">
          <div className="text-center font-bold text-sm border-b border-black pb-1">
            KITCHEN ORDER TICKET
          </div>
          {isReprint && (
            <div className="text-center font-bold border border-black py-0.5 uppercase">
              *** REPRINT ***
            </div>
          )}
          <div className="space-y-0.5 text-[11px] border-b border-dashed border-black pb-1.5">
            <div className="flex justify-between font-bold">
              <span>
                KOT: {data.kot_number}
                {data.kot_serial_number !== undefined && data.kot_serial_number !== null
                  ? ` (#${data.kot_serial_number})`
                  : ''}
              </span>
              <span className="uppercase">{data.order_type?.replace('_', ' ')}</span>
            </div>
            <div className="flex justify-between">
              <span>
                Order: {data.order_number}
                {data.order_serial_number !== undefined && data.order_serial_number !== null
                  ? ` (#${data.order_serial_number})`
                  : ''}
              </span>
              <span>{data.table_number ? `Table: ${data.table_number}` : ''}</span>
            </div>
            <div>Station: {data.station_name}</div>
            <div>Time: {formatDateTimeIst(data.created_at)}</div>
          </div>

          <div className="space-y-1.5">
            {(data.items || []).map((item: any) => {
              const isCancelled = item.status === 'cancelled';
              return (
                <div key={item.id} className="border-b border-dotted border-slate-400 pb-1">
                  <div className={`flex justify-between font-bold ${isCancelled ? 'line-through' : ''}`}>
                    <span>
                      {item.item_name}
                      {item.variant_name ? ` (${item.variant_name})` : ''}
                      {isCancelled ? ' [CANCELLED]' : ''}
                    </span>
                    <span className="text-sm">x{item.quantity}</span>
                  </div>
                  {item.modifiers_summary && (
                    <div className={`text-[11px] pl-2 ${isCancelled ? 'line-through' : ''}`}>
                      + {item.modifiers_summary}
                    </div>
                  )}
                  {item.item_notes && (
                    <div className={`text-[11px] pl-2 font-bold ${isCancelled ? 'line-through' : ''}`}>
                      Note: {item.item_notes}
                    </div>
                  )}
                  {isCancelled && (
                    <div className="text-[11px] pl-2 font-bold uppercase">
                      CANCELLED{item.cancellation_reason ? ` — Reason: ${item.cancellation_reason}` : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {data.notes && (
            <div className="border-t border-dashed border-black pt-1 text-[11px] font-bold">
              Order Note: {data.notes}
            </div>
          )}
        </div>
      )}

      {docType === 'token' && (
        <div className="text-center space-y-2 py-2">
          <div className="text-xs font-bold uppercase">ORDER TOKEN</div>
          <div className="border-2 border-black py-2 px-2">
            <div className="text-3xl font-extrabold">{data.order_number}</div>
            {data.order_serial_number !== undefined && data.order_serial_number !== null && (
              <div className="text-xs font-mono font-bold mt-0.5">
                Running Serial: #{data.order_serial_number}
              </div>
            )}
          </div>
          <div className="text-xs uppercase">{data.order_type?.replace('_', ' ')}</div>
          {data.table_number && <div className="text-xs font-bold">Table: {data.table_number}</div>}
          {data.customer_name && <div className="text-xs">Name: {data.customer_name}</div>}
          <div className="text-[10px]">{formatDateTimeIst(data.created_at || new Date())}</div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {isA4Invoice && (
        <style>{`@media print { @page { size: A4 portrait; margin: 7mm; } }`}</style>
      )}
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Print Preview — ${docType === 'invoice' ? (paperWidth === 'A4' ? 'A4 Tax Invoice' : 'Customer Invoice') : docType === 'kot' ? 'Kitchen Order Ticket' : 'Order Token'}`}
        size={paperWidth === 'A4' ? 'xl' : 'md'}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-2.5 rounded-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
              <span>Paper Width:</span>
              {(['58mm', '80mm', 'A4'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setPaperWidth(w)}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    paperWidth === w ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border hover:bg-slate-50'
                  }`}
                >
                  {w === 'A4' && docType === 'invoice' ? 'A4 Tax Invoice' : w}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
            >
              <Printer className="w-4 h-4" /> Print Now
            </button>
          </div>

          <div className="bg-slate-200 p-4 rounded-xl overflow-x-auto">{printBody}</div>
        </div>
      </Modal>

      {/* Printable container rendered directly on body so browser @media print isolates receipt */}
      {typeof document !== 'undefined' && createPortal(<div className="print-only">{printBody}</div>, document.body)}
    </>
  );
}
