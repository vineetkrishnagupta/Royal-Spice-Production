import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { formatDateTimeIst, formatInr } from '../../utils/format';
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

  const printBody = (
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
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatInr(data.subtotal)}</span>
            </div>
            {(Number(data.item_discount_total) > 0 || Number(data.bill_discount_total) > 0) && (
              <div className="flex justify-between">
                <span>Discount</span>
                <span>
                  -{formatInr(Number(data.item_discount_total) + Number(data.bill_discount_total))}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Taxable Value</span>
              <span>{formatInr(data.taxable_amount)}</span>
            </div>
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
              <span>KOT: {data.kot_number}</span>
              <span className="uppercase">{data.order_type?.replace('_', ' ')}</span>
            </div>
            <div className="flex justify-between">
              <span>Order: {data.order_number}</span>
              <span>{data.table_number ? `Table: ${data.table_number}` : ''}</span>
            </div>
            <div>Station: {data.station_name}</div>
            <div>Time: {formatDateTimeIst(data.created_at)}</div>
          </div>

          <div className="space-y-1.5">
            {(data.items || []).map((item: any) => (
              <div key={item.id} className="border-b border-dotted border-slate-400 pb-1">
                <div className="flex justify-between font-bold">
                  <span>
                    {item.item_name}
                    {item.variant_name ? ` (${item.variant_name})` : ''}
                  </span>
                  <span className="text-sm">x{item.quantity}</span>
                </div>
                {item.modifiers_summary && (
                  <div className="text-[11px] pl-2">+ {item.modifiers_summary}</div>
                )}
                {item.item_notes && (
                  <div className="text-[11px] pl-2 font-bold">Note: {item.item_notes}</div>
                )}
              </div>
            ))}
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
          <div className="text-3xl font-extrabold border-2 border-black py-2">
            {data.order_number}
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
        title={`Print Preview — ${docType === 'invoice' ? 'Customer Invoice' : docType === 'kot' ? 'Kitchen Order Ticket' : 'Order Token'}`}
        size="md"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-2.5 rounded-xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <span>Paper Width:</span>
              {(['58mm', '80mm', 'A4'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setPaperWidth(w)}
                  className={`px-2.5 py-1 rounded-lg ${
                    paperWidth === w ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border'
                  }`}
                >
                  {w}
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
