import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Loader2,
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
import { api } from '../../services/api';
import { sanitizePhoneInput, validateGstin, validateIndianMobile } from '../../utils/validators';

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
  totalCustomers?: number;
  customerSearch: string;
  setCustomerSearch: (val: string) => void;
  custForm: PosCustomerFormState;
  setCustForm: React.Dispatch<React.SetStateAction<PosCustomerFormState>>;
  saving: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

type CustomerSortOption = 'recent' | 'orders' | 'name';

const CUSTOMER_PAGE_SIZE = 40;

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

function mergeUniqueCustomers(existing: any[], incoming: any[]): any[] {
  const map = new Map<string, any>();
  for (const item of existing) {
    if (item?.id) map.set(item.id, item);
  }
  for (const item of incoming) {
    if (item?.id) map.set(item.id, item);
  }
  return Array.from(map.values());
}

function sortCustomersClient(items: any[], sort: CustomerSortOption): any[] {
  if (sort === 'recent') return items;
  return [...items].sort((a, b) => {
    if (sort === 'orders') {
      const diff = Number(b.total_orders || 0) - Number(a.total_orders || 0);
      if (diff !== 0) return diff;
    }
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

function filterCustomersClient(items: any[], query: string): any[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (c) =>
      c.name?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.gstin?.toLowerCase().includes(q) ||
      c.tags?.toLowerCase().includes(q) ||
      c.address?.toLowerCase().includes(q)
  );
}

export function PosCustomerModal({
  isOpen,
  onClose,
  orderNumber,
  orderType,
  customers,
  totalCustomers,
  customerSearch,
  setCustomerSearch,
  custForm,
  setCustForm,
  saving,
  onSubmit
}: PosCustomerModalProps) {
  const [section, setSection] = useState<'search' | 'new'>('search');
  const [sortBy, setSortBy] = useState<CustomerSortOption>('recent');
  const [fieldErrors, setFieldErrors] = useState<{ mobile?: string; gstin?: string }>({});

  const initialTotal = Math.max(totalCustomers ?? customers.length, customers.length);
  const [remoteItems, setRemoteItems] = useState<any[]>(customers);
  const [directoryTotal, setDirectoryTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(1);
  const [settledKey, setSettledKey] = useState<string>('|recent');
  const [searchingRemote, setSearchingRemote] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const overallTotal = Math.max(totalCustomers ?? 0, customers.length, directoryTotal);
  const allKnownLoadedLocally = customers.length > 0 && overallTotal <= customers.length;
  const activeKey = `${customerSearch.trim()}|${sortBy}`;
  const isPendingRemote = !allKnownLoadedLocally && activeKey !== settledKey;

  const fetchCustomerPage = useCallback(
    async (opts: { query: string; sort: CustomerSortOption; targetPage: number; append: boolean }) => {
      const seq = ++requestSeqRef.current;
      const trimmedQuery = opts.query.trim();
      const targetKey = `${trimmedQuery}|${opts.sort}`;
      if (opts.append) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        setSearchingRemote(true);
      }
      setRemoteError(null);

      try {
        const params = new URLSearchParams({
          status: 'active',
          limit: String(CUSTOMER_PAGE_SIZE),
          page: String(opts.targetPage),
          sort: opts.sort
        });
        if (trimmedQuery) {
          params.set('search', trimmedQuery);
        }
        const res = await api.get<{ items: any[]; total: number }>(`/customers?${params.toString()}`);
        if (seq !== requestSeqRef.current) return;

        const rows = res.items || [];
        const total = Number(res.total ?? rows.length);
        setPage(opts.targetPage);
        setDirectoryTotal(total);
        setSettledKey(targetKey);
        setRemoteItems((prev) => (opts.append ? mergeUniqueCustomers(prev, rows) : rows));
      } catch {
        if (seq !== requestSeqRef.current) return;
        setRemoteError('Could not load more customers right now.');
      } finally {
        if (opts.append) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        } else if (seq === requestSeqRef.current) {
          setSearchingRemote(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    requestSeqRef.current += 1;
    loadingMoreRef.current = false;
    setFieldErrors({});
    setSortBy('recent');
    setPage(1);
    setSettledKey('|recent');
    setRemoteItems(customers);
    setDirectoryTotal(Math.max(totalCustomers ?? customers.length, customers.length));
    setSearchingRemote(false);
    setLoadingMore(false);
    setRemoteError(null);

    const hasCustomUnsaved =
      !custForm.customerId &&
      Boolean(
        custForm.customerName.trim() ||
          custForm.customerPhone.trim() ||
          custForm.customerGstin.trim() ||
          custForm.deliveryAddress.trim()
      );
    const knownCount = Math.max(totalCustomers ?? 0, customers.length);
    setSection(knownCount === 0 || hasCustomUnsaved ? 'new' : 'search');
  }, [isOpen]);

  // Keep default first page synced if parent workspace customers refresh while on default view
  useEffect(() => {
    if (!isOpen || customerSearch.trim() || sortBy !== 'recent' || page !== 1) return;
    setRemoteItems(customers);
    setDirectoryTotal(Math.max(totalCustomers ?? customers.length, customers.length));
    setSettledKey('|recent');
  }, [isOpen, customers, totalCustomers, customerSearch, sortBy, page]);

  // Live debounced backend search & sort across all 100+ / 10,000+ CRM customers
  useEffect(() => {
    if (!isOpen || section !== 'search') return;
    const trimmed = customerSearch.trim();

    if (allKnownLoadedLocally || (!trimmed && sortBy === 'recent')) {
      requestSeqRef.current += 1;
      setSearchingRemote(false);
      setRemoteError(null);
      setPage(1);
      setSettledKey(activeKey);
      setRemoteItems(customers);
      setDirectoryTotal(Math.max(totalCustomers ?? customers.length, customers.length));
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchCustomerPage({
        query: trimmed,
        sort: sortBy,
        targetPage: 1,
        append: false
      });
    }, 220);

    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    section,
    customerSearch,
    sortBy,
    allKnownLoadedLocally,
    activeKey,
    customers,
    totalCustomers,
    fetchCustomerPage
  ]);

  const { displayedCustomers, effectiveDirectoryTotal } = useMemo(() => {
    if (allKnownLoadedLocally) {
      const filtered = sortCustomersClient(filterCustomersClient(customers, customerSearch), sortBy);
      return { displayedCustomers: filtered, effectiveDirectoryTotal: filtered.length };
    }
    if (!isPendingRemote) {
      return { displayedCustomers: remoteItems, effectiveDirectoryTotal: directoryTotal };
    }
    const localMatches = sortCustomersClient(
      filterCustomersClient(mergeUniqueCustomers(customers, remoteItems), customerSearch),
      sortBy
    );
    return {
      displayedCustomers: localMatches,
      effectiveDirectoryTotal: localMatches.length
    };
  }, [
    allKnownLoadedLocally,
    customers,
    remoteItems,
    customerSearch,
    sortBy,
    isPendingRemote,
    directoryTotal
  ]);

  const showRemoteBusy = searchingRemote || isPendingRemote;
  const hasMore = !allKnownLoadedLocally && !showRemoteBusy && remoteItems.length < directoryTotal;
  const remainingCount = Math.max(0, directoryTotal - remoteItems.length);

  const handleLoadMore = useCallback(() => {
    if (loadingMoreRef.current || searchingRemote || !hasMore) return;
    void fetchCustomerPage({
      query: customerSearch,
      sort: sortBy,
      targetPage: page + 1,
      append: true
    });
  }, [searchingRemote, hasMore, fetchCustomerPage, customerSearch, sortBy, page]);

  const handleDirectoryScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (!hasMore || loadingMoreRef.current || searchingRemote) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 72) {
      handleLoadMore();
    }
  };

  const hasCustomerDetails = Boolean(
    custForm.customerId ||
      custForm.customerName.trim() ||
      custForm.customerPhone.trim() ||
      custForm.customerGstin.trim() ||
      custForm.deliveryAddress.trim()
  );

  const handleSelectCustomer = (c: any) => {
    setFieldErrors({});
    setCustForm((f) => ({
      ...f,
      customerId: c.id,
      customerName: c.name || '',
      customerPhone: c.phone || '',
      customerGstin: c.gstin || '',
      deliveryAddress: c.address || f.deliveryAddress
    }));
  };

  const handleClearToWalkIn = () => {
    setFieldErrors({});
    setCustForm((f) => ({
      ...f,
      customerId: '',
      customerName: '',
      customerPhone: '',
      customerGstin: '',
      deliveryAddress: ''
    }));
  };

  const handleSwitchToNewWithQuery = () => {
    const qTrim = customerSearch.trim();
    if (qTrim) {
      const looksLikePhone = /^\+?\d[\d\s()-]{4,}$/.test(qTrim);
      if (looksLikePhone && !custForm.customerPhone.trim()) {
        setCustForm((f) => ({
          ...f,
          customerId: '',
          customerPhone: sanitizePhoneInput(qTrim)
        }));
      } else if (!looksLikePhone && !custForm.customerName.trim()) {
        setCustForm((f) => ({
          ...f,
          customerId: '',
          customerName: qTrim
        }));
      }
    }
    setSection('new');
  };

  const handleValidatedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const mobErr = validateIndianMobile(custForm.customerPhone);
    const gstErr = validateGstin(custForm.customerGstin);
    if (mobErr || gstErr) {
      setFieldErrors({ mobile: mobErr, gstin: gstErr });
      setSection('new');
      return;
    }
    setFieldErrors({});
    onSubmit(e);
  };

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
      subtitle="Search saved CRM directory or enter new guest details"
    >
      <form onSubmit={handleValidatedSubmit} className="space-y-3.5">
        {/* Top Switcher: 1. Saved Directory | 2. New / Edit Guest */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setSection('search')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                section === 'search'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Search Customer</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                  section === 'search' ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                }`}
              >
                {overallTotal}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSection('new')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                section === 'new'
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>New Customer</span>
            </button>
          </div>

          {hasCustomerDetails && (
            <button
              type="button"
              onClick={handleClearToWalkIn}
              className="text-xs font-bold text-rose-600 hover:text-rose-700 hover:underline px-2 py-1 rounded-lg"
            >
              Clear to Walk-in
            </button>
          )}
        </div>

        {/* Attached Customer Summary Banner (always visible across 100+ pages & both tabs) */}
        {hasCustomerDetails && (
          <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-3 py-2.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-orange-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                {getInitials(custForm.customerName || custForm.customerPhone)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {custForm.customerName.trim() || 'Guest Customer'}
                  </span>
                  {custForm.customerPhone.trim() && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 tabular-nums shrink-0">
                      <Phone className="w-3 h-3 text-slate-400" />
                      {custForm.customerPhone.trim()}
                    </span>
                  )}
                  {custForm.customerGstin.trim() && (
                    <span className="px-1.5 py-0.5 rounded bg-white border border-orange-200 text-[10px] font-mono font-semibold text-orange-700 shrink-0">
                      GST {custForm.customerGstin.trim()}
                    </span>
                  )}
                </div>
                {custForm.deliveryAddress.trim() && (
                  <div className="text-[11px] text-slate-600 truncate flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 text-orange-500 shrink-0" />
                    <span className="truncate">{custForm.deliveryAddress.trim()}</span>
                  </div>
                )}
              </div>
            </div>
            {section === 'search' && (
              <button
                type="button"
                onClick={() => setSection('new')}
                className="shrink-0 px-2.5 py-1.5 rounded-lg border border-orange-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Edit Details
              </button>
            )}
          </div>
        )}

        {section === 'search' ? (
          /* SECTION 1: Scalable Saved Customer Directory (Supports 100+ / 10,000+ CRM Records) */
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                autoFocus
                placeholder={
                  overallTotal > 0
                    ? `Search ${overallTotal} customers by name, mobile, GSTIN, address, or tag...`
                    : 'Search saved customer by name, mobile, GSTIN, address, or tag...'
                }
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!showRemoteBusy && displayedCustomers.length > 0) {
                      const top = displayedCustomers[0];
                      if (custForm.customerId !== top.id) {
                        handleSelectCustomer(top);
                      }
                    }
                  }
                }}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-14 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {showRemoteBusy && (
                  <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" aria-label="Searching" />
                )}
                {customerSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerSearch('');
                      searchInputRef.current?.focus();
                    }}
                    className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
                    aria-label="Clear customer search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              {/* Subheader: Live count + Sort selector */}
              <div className="px-3 py-2 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                  {showRemoteBusy ? (
                    'Searching saved customers...'
                  ) : customerSearch.trim() ? (
                    `Showing ${displayedCustomers.length} of ${effectiveDirectoryTotal} matches`
                  ) : (
                    `Showing ${displayedCustomers.length} of ${effectiveDirectoryTotal} customers`
                  )}
                </span>

                <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-200/60 p-0.5">
                  {(
                    [
                      { id: 'recent', label: 'Recent' },
                      { id: 'orders', label: 'Top Orders' },
                      { id: 'name', label: 'A–Z' }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortBy(opt.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        sortBy === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {displayedCustomers.length === 0 ? (
                <div className="px-4 py-7 text-center space-y-2.5 bg-slate-50/40">
                  {showRemoteBusy ? (
                    <div className="inline-flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                      <span>Searching across {overallTotal} customers...</span>
                    </div>
                  ) : (
                    <>
                      <div className="text-xs text-slate-500">
                        {overallTotal === 0
                          ? 'No saved customers yet.'
                          : `No saved customers match "${customerSearch.trim()}".`}
                      </div>
                      <button
                        type="button"
                        onClick={handleSwitchToNewWithQuery}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add New Customer</span>
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div
                  onScroll={handleDirectoryScroll}
                  className="max-h-[230px] sm:max-h-[260px] overflow-y-auto divide-y divide-slate-100"
                >
                  {displayedCustomers.map((c) => {
                    const selected = custForm.customerId === c.id;
                    const totalOrders = Number(c.total_orders || 0);
                    const tagList = String(c.tags || '')
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .slice(0, 2);

                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCustomer(c)}
                        className={`w-full text-left px-3 py-2.5 transition-colors flex items-center gap-3 ${
                          selected
                            ? 'bg-orange-50/90 hover:bg-orange-50'
                            : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-xl text-xs font-extrabold flex items-center justify-center shrink-0 ${
                            selected ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {getInitials(c.name)}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                              {c.name}
                            </span>
                            {tagList.map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>

                          <div className="flex items-center gap-2.5 text-[11px] text-slate-500 mt-0.5 min-w-0">
                            <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                              <Phone className="w-3 h-3 shrink-0 text-slate-400" />
                              {c.phone || 'No phone'}
                            </span>
                            {c.address && (
                              <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                <span className="text-slate-400 shrink-0" aria-hidden="true">
                                  ·
                                </span>
                                <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                                <span className="truncate">{c.address}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          {totalOrders > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold tabular-nums">
                              {totalOrders} {totalOrders === 1 ? 'order' : 'orders'}
                            </span>
                          )}
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center border transition-colors ${
                              selected
                                ? 'bg-orange-600 border-orange-600 text-white'
                                : 'border-slate-300 bg-white text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                          </span>
                        </div>
                      </button>
                    );
                  })}

                  {remoteError && (
                    <div className="px-3 py-2 text-center text-xs text-rose-600 bg-rose-50/50">
                      {remoteError}
                    </div>
                  )}

                  {hasMore ? (
                    <button
                      type="button"
                      onClick={handleLoadMore}
                      disabled={loadingMore}
                      className="w-full min-h-[42px] px-3 py-2 bg-slate-50/80 hover:bg-slate-100 text-xs font-bold text-orange-600 flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      {loadingMore ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Loading more customers...</span>
                        </>
                      ) : (
                        <span>
                          Load More (+{Math.min(CUSTOMER_PAGE_SIZE, remainingCount)} of {remainingCount}{' '}
                          remaining)
                        </span>
                      )}
                    </button>
                  ) : (
                    displayedCustomers.length > 8 && (
                      <div className="px-3 py-2 text-center text-[11px] text-slate-400 bg-slate-50/40">
                        All {displayedCustomers.length} matching customers loaded
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* SECTION 2: New / Edit Guest Billing Details */
          <div className="space-y-3">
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
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Customer Name</label>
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
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Mobile Number</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    inputMode="tel"
                    maxLength={16}
                    placeholder="e.g. 9876543210"
                    value={custForm.customerPhone}
                    onChange={(e) => {
                      const clean = sanitizePhoneInput(e.target.value);
                      setCustForm((f) => ({ ...f, customerId: '', customerPhone: clean }));
                      setFieldErrors((p) => ({ ...p, mobile: undefined }));
                    }}
                    onBlur={() =>
                      setFieldErrors((p) => ({
                        ...p,
                        mobile: validateIndianMobile(custForm.customerPhone)
                      }))
                    }
                    className={`w-full min-h-[42px] rounded-xl border bg-white pl-9 pr-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors.mobile ? 'border-red-400' : 'border-slate-300 focus:border-slate-900'
                    }`}
                  />
                </div>
                {fieldErrors.mobile && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.mobile}</p>
                )}
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Customer GSTIN <span className="text-[11px] font-normal text-slate-400">(optional)</span>
                </label>
                <div className="relative">
                  <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    maxLength={15}
                    placeholder="e.g. 29ABCDE1234F1Z5"
                    value={custForm.customerGstin}
                    onChange={(e) => {
                      setCustForm((f) => ({
                        ...f,
                        customerGstin: e.target.value.toUpperCase()
                      }));
                      setFieldErrors((p) => ({ ...p, gstin: undefined }));
                    }}
                    onBlur={() =>
                      setFieldErrors((p) => ({
                        ...p,
                        gstin: validateGstin(custForm.customerGstin)
                      }))
                    }
                    className={`w-full min-h-[42px] rounded-xl border bg-white pl-9 pr-3 py-2 text-sm uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-slate-900/10 ${
                      fieldErrors.gstin ? 'border-red-400' : 'border-slate-300 focus:border-slate-900'
                    }`}
                  />
                </div>
                {fieldErrors.gstin && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.gstin}</p>
                )}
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
            </div>
          </div>
        )}

        {/* Shared Order & Kitchen Notes */}
        <div className="space-y-2 pt-2.5 border-t border-slate-100">
          <label className="block text-xs font-bold text-slate-700">Order &amp; Kitchen Notes</label>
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
