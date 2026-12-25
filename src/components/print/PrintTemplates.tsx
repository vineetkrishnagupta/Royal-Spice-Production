import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Modal } from '../ui/Modal';
import {
  computeDisplayBillTotals,
  formatDateTimeIst,
  formatInr,
  formatInrInWords,
  formatPlaceOfSupply
} from '../../utils/format';
import { resolveAssetUrl } from '../../services/api';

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
    (acc: { gross: number; discount: number; net: number; cgst: number; sgst: number; igst: number; total: number }, item: any) => {
      const disc = Number(item.discount_amount || 0);
      const net = Number(item.taxable_amount || 0);
      const gross = Number((net + disc).toFixed(2));
      acc.gross += gross;
      acc.discount += disc;
      acc.net += net;
      acc.cgst += Number(item.cgst_amount || 0);
      acc.sgst += Number(item.sgst_amount || 0);
      acc.igst += Number(item.igst_amount || 0);
      acc.total += Number(item.line_total || 0);
      return acc;
    },
    { gross: 0, discount: 0, net: 0, cgst: 0, sgst: 0, igst: 0, total: 0 }
  );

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

  const isA4Invoice = docType === 'invoice' && paperWidth === 'A4';

  const a4InvoiceBody = (
    <div className="mx-auto bg-white text-slate-900 font-sans border border-slate-300 print:border-0 p-6 sm:p-8 w-full max-w-[210mm] thermal-A4 space-y-5 text-[12px] leading-relaxed">
      {/* Header Brand & Tax Invoice Classification */}
      <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {snap.logoUrl && (
            <img
              src={resolveAssetUrl(snap.logoUrl)}
              alt={`${restaurantDisplayName} Logo`}
              className="w-14 h-14 object-contain rounded-lg border border-slate-200 p-1 bg-white shrink-0"
            />
          )}
          <div className="min-w-0">
            <div className="text-xl font-extrabold tracking-tight text-slate-900 leading-tight">
              {restaurantDisplayName}
            </div>
            {legalEntityName !== restaurantDisplayName && (
              <div className="text-xs font-medium text-slate-600">{legalEntityName}</div>
            )}
            {snap.receiptHeader && (
              <div className="text-[11px] text-slate-500 mt-0.5 italic">{snap.receiptHeader}</div>
            )}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-base font-extrabold text-slate-900 tracking-tight">Tax Invoice</div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            {isReprint && snap.showReprintWatermark !== false
              ? `Duplicate Copy (Reprint #${data.reprint_count || 1})`
              : 'ORIGINAL For Recipient'}
          </div>
          {data.status === 'void' && (
            <div className="mt-1 inline-block px-2 py-0.5 border border-red-600 text-red-700 font-bold text-[10px] uppercase">
              VOID INVOICE
            </div>
          )}
        </div>
      </div>

      {/* Formal Two-Column Supplier, Invoice & Recipient Block */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[11.5px]">
        <div className="space-y-1 border border-slate-200 rounded-lg p-3 bg-slate-50/40">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Supplier &amp; Invoice Details
          </div>
          <div>
            <span className="text-slate-600">Legal Entity Name : </span>
            <strong className="text-slate-900">{legalEntityName}</strong>
          </div>
          <div>
            <span className="text-slate-600">Restaurant Name : </span>
            <strong className="text-slate-900">{restaurantDisplayName}</strong>
          </div>
          {fullAddress && (
            <div>
              <span className="text-slate-600">Restaurant Address : </span>
              <span className="text-slate-900">{fullAddress}</span>
            </div>
          )}
          {snap.phone && (
            <div>
              <span className="text-slate-600">Contact Phone : </span>
              <span className="text-slate-900">{snap.phone}</span>
            </div>
          )}
          <div>
            <span className="text-slate-600">Restaurant GSTIN : </span>
            <strong className="text-slate-900 font-mono">{snap.gstin || 'Unregistered'}</strong>
          </div>
          <div>
            <span className="text-slate-600">Restaurant FSSAI : </span>
            <span className="text-slate-900 font-mono">{snap.fssaiNumber || '—'}</span>
          </div>
          <div className="pt-1 border-t border-slate-200 mt-1.5">
            <span className="text-slate-600">Invoice No. : </span>
            <strong className="text-slate-900 font-mono">{data.invoice_number}</strong>
          </div>
          <div>
            <span className="text-slate-600">Invoice Date : </span>
            <span className="text-slate-900">{formatDateTimeIst(data.issued_at)}</span>
          </div>
        </div>

        <div className="space-y-1 border border-slate-200 rounded-lg p-3 bg-slate-50/40">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Recipient &amp; Supply Details
          </div>
          <div>
            <span className="text-slate-600">Customer Name : </span>
            <strong className="text-slate-900">{data.customer_name || 'Walk-in Customer'}</strong>
          </div>
          {data.customer_phone && (
            <div>
              <span className="text-slate-600">Customer Mobile : </span>
              <span className="text-slate-900 font-mono">{data.customer_phone}</span>
            </div>
          )}
          {data.customer_gstin && (
            <div>
              <span className="text-slate-600">Customer GSTIN : </span>
              <strong className="text-slate-900 font-mono">{data.customer_gstin}</strong>
            </div>
          )}
          {data.delivery_address && (
            <div>
              <span className="text-slate-600">Delivery Address : </span>
              <span className="text-slate-900">{data.delivery_address}</span>
            </div>
          )}
          <div>
            <span className="text-slate-600">Order Reference : </span>
            <span className="text-slate-900 font-medium">
              {data.order_number || '—'} ({String(data.order_type || '').replace('_', ' ').toUpperCase()})
              {data.table_number_snapshot ? ` · Table ${data.table_number_snapshot}` : ''}
            </span>
          </div>
          <div>
            <span className="text-slate-600">State Name &amp; Place of Supply : </span>
            <strong className="text-slate-900">{placeOfSupply}</strong>
          </div>
          <div className="pt-1 border-t border-slate-200 mt-1.5">
            <span className="text-slate-600">HSN / SAC Code : </span>
            <strong className="text-slate-900 font-mono">996331</strong>
          </div>
          <div>
            <span className="text-slate-600">Service Description : </span>
            <span className="text-slate-900">Restaurant &amp; Food Service</span>
          </div>
        </div>
      </div>

      {/* Itemized GST Particulars Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-slate-700 text-[11px] tabular-nums">
          <thead>
            <tr className="bg-slate-100 text-slate-900 font-bold">
              <th className="border border-slate-700 px-2.5 py-2 text-left">Particulars</th>
              <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">Gross value</th>
              <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">Discount</th>
              <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">Net value</th>
              {isIgst ? (
                <>
                  <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">IGST (Rate)</th>
                  <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">IGST (INR)</th>
                </>
              ) : (
                <>
                  <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">CGST (Rate)</th>
                  <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">CGST (INR)</th>
                  <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">SGST (Rate)</th>
                  <th className="border border-slate-700 px-2 py-2 text-right whitespace-nowrap">SGST (INR)</th>
                </>
              )}
              <th className="border border-slate-700 px-2.5 py-2 text-right whitespace-nowrap">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item: any) => {
              const disc = Number(item.discount_amount || 0);
              const net = Number(item.taxable_amount || 0);
              const gross = Number((net + disc).toFixed(2));
              const rate = Number(item.tax_rate_percent || 0);
              const halfRate = Number((rate / 2).toFixed(2));

              return (
                <tr key={item.id} className="align-top">
                  <td className="border border-slate-700 px-2.5 py-1.5 text-left">
                    <div className="font-medium text-slate-900">
                      {item.quantity} × {item.item_name_snapshot}
                      {item.variant_name_snapshot ? ` (${item.variant_name_snapshot})` : ''}
                    </div>
                    {item.modifiers_summary && (
                      <div className="text-[10px] text-slate-600">+ {item.modifiers_summary}</div>
                    )}
                  </td>
                  <td className="border border-slate-700 px-2 py-1.5 text-right">{gross.toFixed(2)}</td>
                  <td className="border border-slate-700 px-2 py-1.5 text-right">{disc.toFixed(2)}</td>
                  <td className="border border-slate-700 px-2 py-1.5 text-right">{net.toFixed(2)}</td>
                  {isIgst ? (
                    <>
                      <td className="border border-slate-700 px-2 py-1.5 text-right">{rate}%</td>
                      <td className="border border-slate-700 px-2 py-1.5 text-right">
                        {Number(item.igst_amount || 0).toFixed(2)}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="border border-slate-700 px-2 py-1.5 text-right">{halfRate}%</td>
                      <td className="border border-slate-700 px-2 py-1.5 text-right">
                        {Number(item.cgst_amount || 0).toFixed(2)}
                      </td>
                      <td className="border border-slate-700 px-2 py-1.5 text-right">{halfRate}%</td>
                      <td className="border border-slate-700 px-2 py-1.5 text-right">
                        {Number(item.sgst_amount || 0).toFixed(2)}
                      </td>
                    </>
                  )}
                  <td className="border border-slate-700 px-2.5 py-1.5 text-right font-semibold">
                    {Number(item.line_total || 0).toFixed(2)}
                  </td>
                </tr>
              );
            })}

            {/* Item(s) Total Subtotal Row */}
            <tr className="bg-slate-50 font-semibold text-slate-900">
              <td className="border border-slate-700 px-2.5 py-1.5">Item(s) Total</td>
              <td className="border border-slate-700 px-2 py-1.5 text-right">{itemTotals.gross.toFixed(2)}</td>
              <td className="border border-slate-700 px-2 py-1.5 text-right">{itemTotals.discount.toFixed(2)}</td>
              <td className="border border-slate-700 px-2 py-1.5 text-right">{itemTotals.net.toFixed(2)}</td>
              {isIgst ? (
                <>
                  <td className="border border-slate-700 px-2 py-1.5 text-right" />
                  <td className="border border-slate-700 px-2 py-1.5 text-right">{itemTotals.igst.toFixed(2)}</td>
                </>
              ) : (
                <>
                  <td className="border border-slate-700 px-2 py-1.5 text-right" />
                  <td className="border border-slate-700 px-2 py-1.5 text-right">{itemTotals.cgst.toFixed(2)}</td>
                  <td className="border border-slate-700 px-2 py-1.5 text-right" />
                  <td className="border border-slate-700 px-2 py-1.5 text-right">{itemTotals.sgst.toFixed(2)}</td>
                </>
              )}
              <td className="border border-slate-700 px-2.5 py-1.5 text-right">{itemTotals.total.toFixed(2)}</td>
            </tr>

            {Number(data.bill_discount_total || 0) > 0 && (
              <tr>
                <td className="border border-slate-700 px-2.5 py-1.5 text-emerald-800">
                  Bill-Level Discount{data.discount_reason ? ` (${data.discount_reason})` : ''}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                <td className="border border-slate-700 px-2 py-1.5 text-right text-emerald-800 font-medium">
                  {Number(data.bill_discount_total).toFixed(2)}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right text-emerald-800">
                  -{Number(data.bill_discount_total).toFixed(2)}
                </td>
                {isIgst ? (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                  </>
                ) : (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                  </>
                )}
                <td className="border border-slate-700 px-2.5 py-1.5 text-right text-emerald-800">
                  -{Number(data.bill_discount_total).toFixed(2)}
                </td>
              </tr>
            )}

            {Number(data.service_charge_amount || 0) > 0 && (
              <tr>
                <td className="border border-slate-700 px-2.5 py-1.5">
                  {snap.serviceChargeLabel || 'Restaurant Service Charge'}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">
                  {Number(data.service_charge_amount).toFixed(2)}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">
                  {Number(data.service_charge_amount).toFixed(2)}
                </td>
                {isIgst ? (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                  </>
                ) : (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                  </>
                )}
                <td className="border border-slate-700 px-2.5 py-1.5 text-right">
                  {Number(data.service_charge_amount).toFixed(2)}
                </td>
              </tr>
            )}

            {Number(data.packaging_charge_amount || 0) > 0 && (
              <tr>
                <td className="border border-slate-700 px-2.5 py-1.5">
                  {snap.packagingChargeLabel || 'Restaurant Packaging Charge'}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">
                  {Number(data.packaging_charge_amount).toFixed(2)}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">
                  {Number(data.packaging_charge_amount).toFixed(2)}
                </td>
                {isIgst ? (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                  </>
                ) : (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                  </>
                )}
                <td className="border border-slate-700 px-2.5 py-1.5 text-right">
                  {Number(data.packaging_charge_amount).toFixed(2)}
                </td>
              </tr>
            )}

            {Number(data.delivery_charge_amount || 0) > 0 && (
              <tr>
                <td className="border border-slate-700 px-2.5 py-1.5">
                  {snap.deliveryChargeLabel || 'Delivery Charge'}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">
                  {Number(data.delivery_charge_amount).toFixed(2)}
                </td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                <td className="border border-slate-700 px-2 py-1.5 text-right">
                  {Number(data.delivery_charge_amount).toFixed(2)}
                </td>
                {isIgst ? (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                  </>
                ) : (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">—</td>
                    <td className="border border-slate-700 px-2 py-1.5 text-right">0.00</td>
                  </>
                )}
                <td className="border border-slate-700 px-2.5 py-1.5 text-right">
                  {Number(data.delivery_charge_amount).toFixed(2)}
                </td>
              </tr>
            )}

            {Number(data.round_off || 0) !== 0 && (
              <tr>
                <td className="border border-slate-700 px-2.5 py-1.5">Round Off</td>
                <td className="border border-slate-700 px-2 py-1.5" />
                <td className="border border-slate-700 px-2 py-1.5" />
                <td className="border border-slate-700 px-2 py-1.5" />
                {isIgst ? (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                  </>
                ) : (
                  <>
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                    <td className="border border-slate-700 px-2 py-1.5" />
                  </>
                )}
                <td className="border border-slate-700 px-2.5 py-1.5 text-right">
                  {Number(data.round_off) > 0 ? `+${Number(data.round_off).toFixed(2)}` : Number(data.round_off).toFixed(2)}
                </td>
              </tr>
            )}

            {/* Grand Total Row */}
            <tr className="bg-slate-100 font-extrabold text-slate-900 text-xs">
              <td className="border border-slate-700 px-2.5 py-2">Total Value</td>
              <td className="border border-slate-700 px-2 py-2 text-right" />
              <td className="border border-slate-700 px-2 py-2 text-right" />
              <td className="border border-slate-700 px-2 py-2 text-right">
                {Number(data.taxable_amount || 0).toFixed(2)}
              </td>
              {isIgst ? (
                <>
                  <td className="border border-slate-700 px-2 py-2 text-right" />
                  <td className="border border-slate-700 px-2 py-2 text-right">
                    {Number(data.igst_amount || 0).toFixed(2)}
                  </td>
                </>
              ) : (
                <>
                  <td className="border border-slate-700 px-2 py-2 text-right" />
                  <td className="border border-slate-700 px-2 py-2 text-right">
                    {Number(data.cgst_amount || 0).toFixed(2)}
                  </td>
                  <td className="border border-slate-700 px-2 py-2 text-right" />
                  <td className="border border-slate-700 px-2 py-2 text-right">
                    {Number(data.sgst_amount || 0).toFixed(2)}
                  </td>
                </>
              )}
              <td className="border border-slate-700 px-2.5 py-2 text-right">
                {formatInr(data.grand_total)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Amount in Words, Payment Declaration & Reverse Charge */}
      <div className="space-y-2 text-[11.5px] text-slate-800 border-b border-slate-200 pb-4">
        <div>
          <span className="font-bold text-slate-900">Amount (in words): </span>
          <span className="font-medium">{formatInrInWords(data.grand_total)}</span>
        </div>

        {Number(data.paid_amount || 0) > 0 && (
          <div>
            Amount <strong>{formatInr(data.paid_amount)}</strong> settled via{' '}
            <strong>{paymentSummaryText || 'recorded payment'}</strong> against Order ID:{' '}
            <span className="font-mono font-semibold">{data.order_number || data.invoice_number}</span>
          </div>
        )}

        {Number(data.due_amount || 0) > 0 && (
          <div className="text-rose-700 font-semibold">
            Balance Due: {formatInr(data.due_amount)}
            {data.is_payment_held
              ? ` · Payment on Hold${data.payment_hold_note ? ` (${data.payment_hold_note})` : ''}`
              : ' · Pending Settlement'}
          </div>
        )}

        <div>
          <span>Supply attracts reverse charge : </span>
          <strong className="text-slate-900">No</strong>
        </div>
      </div>

      {/* Legal Footer & Authorised Signatory */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pt-2 text-[11px]">
        <div className="space-y-0.5 text-slate-700">
          <div className="font-extrabold text-slate-900 uppercase tracking-wide">
            For {legalEntityName}
          </div>
          {snap.gstin && (
            <div>
              GSTIN : <span className="font-mono">{snap.gstin}</span>
            </div>
          )}
          {snap.fssaiNumber && (
            <div>
              FSSAI : <span className="font-mono">{snap.fssaiNumber}</span>
            </div>
          )}
          {data.cashier_name_snapshot && <div>Billed By : {data.cashier_name_snapshot}</div>}
          <div className="text-slate-500 pt-1">
            {snap.receiptFooter || 'Thank you for dining with us!'}
          </div>
        </div>

        <div className="text-right shrink-0 space-y-2 sm:min-w-[180px]">
          <div className="h-12 border-b border-dashed border-slate-400 flex items-end justify-end pb-1">
            <span className="text-[10px] italic text-slate-400">Restaurant Stamp / Sign</span>
          </div>
          <div className="font-bold text-slate-900">Authorised Signatory</div>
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
