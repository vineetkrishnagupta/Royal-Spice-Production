import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Merge, Receipt, Users } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { formatInr } from '../../utils/format';

interface PosTransferMergeModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedOrder: any;
  tables: any[];
  activeOrders: any[];
  transferTargetTableId: string;
  setTransferTargetTableId: (id: string) => void;
  mergeSourceOrderId: string;
  setMergeSourceOrderId: (id: string) => void;
  onTransfer: (e: React.FormEvent) => void;
  onMerge: (e: React.FormEvent) => void;
}

export function PosTransferMergeModal({
  isOpen,
  onClose,
  selectedOrder,
  tables,
  activeOrders,
  transferTargetTableId,
  setTransferTargetTableId,
  mergeSourceOrderId,
  setMergeSourceOrderId,
  onTransfer,
  onMerge
}: PosTransferMergeModalProps) {
  const [activeTab, setActiveTab] = useState<'transfer' | 'merge'>('transfer');

  useEffect(() => {
    if (isOpen) {
      setActiveTab('transfer');
    }
  }, [isOpen]);

  const availableTables = useMemo(
    () => tables.filter((t) => !t.active_order_id),
    [tables]
  );

  const mergeableOrders = useMemo(
    () =>
      activeOrders.filter(
        (ao) => ao.id !== selectedOrder?.id && !['billed', 'partially_paid'].includes(ao.status)
      ),
    [activeOrders, selectedOrder?.id]
  );

  const selectedTargetTable = availableTables.find((t) => t.id === transferTargetTableId);
  const selectedSourceOrder = mergeableOrders.find((ao) => ao.id === mergeSourceOrderId);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="Transfer or Merge Table"
      subtitle="Move this order to an empty table or combine another active order into this bill"
    >
      <div className="space-y-4">
        {/* Current Order Context Banner */}
        {selectedOrder && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-extrabold text-slate-900">
                    {selectedOrder.order_number}
                  </span>
                  {selectedOrder.table_number && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                      Current: Table {selectedOrder.table_number}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 truncate mt-0.5">
                  {selectedOrder.customer_name || 'Walk-in Customer'} ·{' '}
                  {(selectedOrder.items || []).filter((i: any) => !i.is_cancelled).length} active items
                </div>
              </div>
            </div>
            <div className="text-right tabular-nums shrink-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Order Total
              </div>
              <div className="text-base font-extrabold text-slate-900">
                {formatInr(selectedOrder.grand_total)}
              </div>
            </div>
          </div>
        )}

        {/* Segmented Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('transfer')}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'transfer'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Transfer Table</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                activeTab === 'transfer' ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
              }`}
            >
              {availableTables.length} Free
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('merge')}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'merge'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Merge className="w-3.5 h-3.5 shrink-0" />
            <span>Merge Orders</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                activeTab === 'merge' ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
              }`}
            >
              {mergeableOrders.length} Open
            </span>
          </button>
        </div>

        {activeTab === 'transfer' ? (
          <form onSubmit={onTransfer} className="space-y-4">
            <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs text-blue-900">
              Tap an empty table below to move this order &amp; its KOTs. Your current table will automatically become available.
            </div>

            {availableTables.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center">
                <div className="text-sm font-bold text-slate-700">No free tables available</div>
                <p className="text-xs text-slate-500 mt-1">
                  All dining tables currently have active orders. Try merging instead.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-0.5">
                {availableTables.map((t) => {
                  const selected = transferTargetTableId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTransferTargetTableId(t.id)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`text-sm font-extrabold truncate ${
                            selected ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          {t.table_number}
                        </span>
                        {selected ? (
                          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        )}
                      </div>
                      <div
                        className={`text-[11px] mt-1 flex items-center justify-between gap-1 ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        <span className="truncate">{t.floor_section || 'Main Floor'}</span>
                        {Number(t.capacity || 0) > 0 && (
                          <span className="inline-flex items-center gap-0.5 shrink-0 tabular-nums">
                            <Users className="w-3 h-3" />
                            {t.capacity}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!transferTargetTableId}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2 transition-colors shadow-sm"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>
                  {selectedTargetTable
                    ? `Transfer to ${selectedTargetTable.table_number}`
                    : 'Select a Table'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={onMerge} className="space-y-4">
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
              Select another unbilled open order to merge its items &amp; KOTs into{' '}
              <strong>{selectedOrder?.order_number}</strong>. Its source table will be released.
            </div>

            {mergeableOrders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center">
                <div className="text-sm font-bold text-slate-700">No open orders to merge</div>
                <p className="text-xs text-slate-500 mt-1">
                  Only unbilled open orders can be merged into this order.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
                {mergeableOrders.map((ao) => {
                  const selected = mergeSourceOrderId === ao.id;
                  return (
                    <button
                      key={ao.id}
                      type="button"
                      onClick={() => setMergeSourceOrderId(ao.id)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        selected
                          ? 'border-orange-500 bg-orange-50 shadow-sm ring-1 ring-orange-500/20'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-extrabold text-slate-900 truncate">
                            {ao.order_number}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                            {ao.table_number
                              ? `Table ${ao.table_number}`
                              : String(ao.order_type || '').replace('_', ' ')}
                          </span>
                        </div>
                        {selected && <Check className="w-4 h-4 text-orange-600 shrink-0" />}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1.5 text-xs">
                        <span className="text-slate-500 truncate">
                          {ao.customer_name || 'Walk-in Customer'}
                        </span>
                        <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                          {formatInr(ao.grand_total)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!mergeSourceOrderId}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-40 inline-flex items-center gap-2 transition-colors shadow-sm"
              >
                <Merge className="w-4 h-4" />
                <span>
                  {selectedSourceOrder
                    ? `Merge ${selectedSourceOrder.order_number}`
                    : 'Select Order to Merge'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
