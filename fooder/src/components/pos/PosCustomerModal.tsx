import React from 'react';
import {
  Check,
  FileText,
  MapPin,
  Phone,
  Search,
  StickyNote,
  User,
  UserCheck,
  UserPlus,
  X
} from 'lucide-react';
import { Modal } from '../ui/Modal';

export interface PosCustomerFormState {
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  deliveryAddress: string;
  orderNotes: string;
}

interface PosCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderNumber?: string | null;
  orderType?: string;
  customers: any[];
  customerSearch: string;
  setCustomerSearch: (val: string) => void;
  custForm: PosCustomerFormState;
  setCustForm: React.Dispatch<React.SetStateAction<PosCustomerFormState>>;
  saving: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

const QUICK_NOTE_CHIPS = [
  'Less Spicy',
  'No Onion / Garlic',
  'Jain Prep',
  'Extra Cutlery',
  'Pack Separately'
];

function getInitials(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PosCustomerModal({
  isOpen,
  onClose,
  orderNumber,
  orderType,
  customers,
  customerSearch,
  setCustomerSearch,
  custForm,
  setCustForm,
  saving,
  onSubmit
}: PosCustomerModalProps) {
  const q = customerSearch.trim().toLowerCase();
  const filteredCustomers = customers
    .filter((c) => {
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.tags?.toLowerCase().includes(q)
      );
    })
    .slice(0, 8);

  const hasCustomerDetails = Boolean(
    custForm.customerId ||
      custForm.customerName.trim() ||
      custForm.customerPhone.trim() ||
      custForm.customerGstin.trim() ||
      custForm.deliveryAddress.trim()
  );

  const toggleNoteChip = (chip: string) => {
    setCustForm((prev) => {
      const currentParts = prev.orderNotes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const exists = currentParts.some((p) => p.toLowerCase() === chip.toLowerCase());
      const nextParts = exists
        ? currentParts.filter((p) => p.toLowerCase() !== chip.toLowerCase())
        : [...currentParts, chip];
      return { ...prev, orderNotes: nextParts.join(', ') };
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={orderNumber ? `Customer — ${orderNumber}` : 'Assign Customer to Order'}
      subtitle="Quick-pick a saved CRM profile or enter walk-in / delivery guest details"
    >
      <form onSubmit={onSubmit} className="space-y-5">
        {/* Saved CRM Directory Card */}
        {customers.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-slate-600 shrink-0" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Saved Customers (CRM)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-600 tabular-nums">
                  {customers.length}
                </span>
              </div>

              {hasCustomerDetails && (
                <button
                  type="button"
                  onClick={() =>
                    setCustForm((f) => ({
                      ...f,
                      customerId: '',
                      customerName: '',
                      customerPhone: '',
                      customerGstin: '',
                      deliveryAddress: ''
                    }))
                  }
                  className="text-xs font-bold text-rose-600 hover:text-rose-700 hover:underline px-2 py-0.5 rounded-lg"
                >
                  Clear to Walk-in
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search saved customer by name, mobile, or tag..."
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
              />
              {customerSearch && (
                <button
                  type="button"
                  onClick={() => setCustomerSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  aria-label="Clear customer search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-3 py-4 text-center text-xs text-slate-500">
                No saved customers match &ldquo;{customerSearch.trim()}&rdquo; — enter details below to attach & save.
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-0.5">
                {filteredCustomers.map((c) => {
                  const selected = custForm.customerId === c.id;
                  const totalOrders = Number(c.total_orders || 0);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setCustForm((f) => ({
                          ...f,
                          customerId: c.id,
                          customerName: c.name || '',
                          customerPhone: c.phone || '',
                          customerGstin: c.gstin || '',
                          deliveryAddress: c.address || f.deliveryAddress
                        }))
                      }
                      className={`text-left p-2.5 rounded-xl border transition-all flex items-center gap-2.5 ${
                        selected
                          ? 'border-orange-500 bg-orange-50/90 shadow-sm ring-1 ring-orange-500/20'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-xl text-xs font-extrabold flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-orange-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {getInitials(c.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-900 truncate">{c.name}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-orange-600 shrink-0" />}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mt-0.5">
                          <span className="inline-flex items-center gap-1 tabular-nums truncate">
                            <Phone className="w-3 h-3 shrink-0 text-slate-400" />
                            {c.phone || 'No phone'}
                          </span>
                          {totalOrders > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">
                              {totalOrders} {totalOrders === 1 ? 'order' : 'orders'}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Guest & Order Details Form */}
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Customer &amp; Billing Details
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
              <UserPlus className="w-3 h-3 text-slate-500" />
              Phone number auto-saves to CRM
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Customer Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={120}
                  placeholder="Walk-in Customer"
                  value={custForm.customerName}
                  onChange={(e) =>
                    setCustForm((f) => ({ ...f, customerId: '', customerName: e.target.value }))
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Mobile Number
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  maxLength={25}
                  placeholder="e.g. 9876543210"
                  value={custForm.customerPhone}
                  onChange={(e) =>
                    setCustForm((f) => ({ ...f, customerId: '', customerPhone: e.target.value }))
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Customer GSTIN <span className="text-[11px] font-normal text-slate-400">(optional)</span>
              </label>
              <div className="relative">
                <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={20}
                  placeholder="e.g. 29ABCDE1234F1Z5"
                  value={custForm.customerGstin}
                  onChange={(e) => setCustForm((f) => ({ ...f, customerGstin: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Delivery Address{' '}
                {orderType === 'delivery' ? (
                  <span className="text-[11px] font-semibold text-amber-600">(delivery order)</span>
                ) : (
                  <span className="text-[11px] font-normal text-slate-400">(optional)</span>
                )}
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={500}
                  placeholder="House no., street, landmark..."
                  value={custForm.deliveryAddress}
                  onChange={(e) => setCustForm((f) => ({ ...f, deliveryAddress: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
            </div>

            <div className="sm:col-span-2 min-w-0 space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Order &amp; Kitchen Notes
              </label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_NOTE_CHIPS.map((chip) => {
                  const active = custForm.orderNotes
                    .toLowerCase()
                    .split(',')
                    .some((p) => p.trim() === chip.toLowerCase());
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleNoteChip(chip)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {chip}
                    </button>
                  );
                })}
              </div>
              <div className="relative">
                <StickyNote className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={500}
                  placeholder="Special kitchen or billing instructions..."
                  value={custForm.orderNotes}
                  onChange={(e) => setCustForm((f) => ({ ...f, orderNotes: e.target.value }))}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-50 shadow-sm transition-colors"
          >
            {saving ? 'Saving...' : 'Save Customer to Order'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
