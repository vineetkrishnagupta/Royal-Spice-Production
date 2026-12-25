import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileText,
  Loader2,
  Lock,
  MapPin,
  Phone,
  Search,
  StickyNote,
  Tag,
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
  customerTags: string;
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

const QUICK_CUSTOMER_TAGS = ['VIP', 'Regular', 'Corporate', 'Family', 'Less Spicy'];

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

export function parseCustomerTags(raw?: string | null): string[] {
  return String(raw || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

export function getCustomerTagClass(tag: string): string {
  const key = tag.trim().toLowerCase();
  if (key === 'vip') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (key === 'regular') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (key === 'corporate') return 'bg-blue-50 text-blue-700 border-blue-200';
  if (key === 'family') return 'bg-violet-50 text-violet-700 border-violet-200';
  if (key === 'retail') return 'bg-sky-50 text-sky-700 border-sky-200';
  if (key === 'less spicy') return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-slate-100 text-slate-600 border-slate-200';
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
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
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

  const comboboxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const isSavedSelected = Boolean(custForm.customerId);
  const selectedTags = useMemo(() => parseCustomerTags(custForm.customerTags), [custForm.customerTags]);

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

  // Reset modal transient UI whenever opened
  useEffect(() => {
    if (!isOpen) return;
    requestSeqRef.current += 1;
    loadingMoreRef.current = false;
    setSuggestionsOpen(false);
    setFieldErrors({});
    setSortBy('recent');
    setPage(1);
    setSettledKey('|recent');
    setRemoteItems(customers);
    setDirectoryTotal(Math.max(totalCustomers ?? customers.length, customers.length));
    setSearchingRemote(false);
    setLoadingMore(false);
    setRemoteError(null);
  }, [isOpen]);

  // Close suggestions dropdown when clicking outside the combobox
  useEffect(() => {
    if (!isOpen || !suggestionsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [isOpen, suggestionsOpen]);

  // Keep default first page synced if parent workspace customers refresh
  useEffect(() => {
    if (!isOpen || customerSearch.trim() || sortBy !== 'recent' || page !== 1) return;
    setRemoteItems(customers);
    setDirectoryTotal(Math.max(totalCustomers ?? customers.length, customers.length));
    setSettledKey('|recent');
  }, [isOpen, customers, totalCustomers, customerSearch, sortBy, page]);

  // Live debounced backend search & sort across all saved customers
  useEffect(() => {
    if (!isOpen || !suggestionsOpen) return;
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
    suggestionsOpen,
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
      custForm.deliveryAddress.trim() ||
      custForm.customerTags.trim()
  );

  const handleSelectCustomer = (c: any) => {
    setFieldErrors({});
    setCustForm((f) => ({
      ...f,
      customerId: c.id,
      customerName: c.name || '',
      customerPhone: c.phone || '',
      customerGstin: c.gstin || '',
      deliveryAddress: c.address || '',
      customerTags: c.tags || ''
    }));
    setCustomerSearch('');
    setSuggestionsOpen(false);
  };

  const handleClearToWalkIn = () => {
    setFieldErrors({});
    setCustForm((f) => ({
      ...f,
      customerId: '',
      customerName: '',
      customerPhone: '',
      customerGstin: '',
      deliveryAddress: '',
      customerTags: ''
    }));
    setCustomerSearch('');
  };

  const handleUseQueryAsNew = () => {
    const qTrim = customerSearch.trim();
    const looksLikePhone = /^\+?\d[\d\s()-]{4,}$/.test(qTrim);
    setFieldErrors({});
    setCustForm((f) => ({
      ...f,
      customerId: '',
      customerName: looksLikePhone ? '' : qTrim,
      customerPhone: looksLikePhone ? sanitizePhoneInput(qTrim) : '',
      customerGstin: '',
      deliveryAddress: '',
      customerTags: ''
    }));
    setCustomerSearch('');
    setSuggestionsOpen(false);
    window.setTimeout(() => {
      if (looksLikePhone) {
        nameInputRef.current?.focus();
      } else {
        phoneInputRef.current?.focus();
      }
    }, 30);
  };

  const toggleQuickTag = (tag: string) => {
    if (isSavedSelected) return;
    setCustForm((prev) => {
      const existing = parseCustomerTags(prev.customerTags);
      const exists = existing.some((t) => t.toLowerCase() === tag.toLowerCase());
      const next = exists
        ? existing.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...existing, tag];
      return { ...prev, customerTags: next.join(', ') };
    });
  };

  const handleValidatedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSavedSelected) {
      const mobErr = validateIndianMobile(custForm.customerPhone);
      const gstErr = validateGstin(custForm.customerGstin);
      if (mobErr || gstErr) {
        setFieldErrors({ mobile: mobErr, gstin: gstErr });
        return;
      }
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

  const disabledInputClass =
    'bg-slate-100/90 text-slate-600 border-slate-200 cursor-not-allowed select-none';
  const enabledInputClass =
    'bg-white text-slate-900 border-slate-300 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={orderNumber ? `Customer — ${orderNumber}` : 'Assign Customer to Order'}
      subtitle="Search saved customers for suggestions or fill details for a new guest"
    >
      <form onSubmit={handleValidatedSubmit} className="space-y-4">
        {/* Top Search Combobox (Opens Suggestions on Click / Focus / Type) */}
        <div ref={comboboxRef} className="relative">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-slate-500" />
              <span>Search Saved Customer</span>
              {overallTotal > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold tabular-nums">
                  {overallTotal}
                </span>
              )}
            </label>
            {hasCustomerDetails && (
              <button
                type="button"
                onClick={handleClearToWalkIn}
                className="text-[11px] font-bold text-rose-600 hover:text-rose-700 hover:underline px-1.5 py-0.5 rounded"
              >
                {isSavedSelected ? 'Clear & Enter New' : 'Clear to Walk-in'}
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              autoFocus
              role="combobox"
              aria-expanded={suggestionsOpen}
              aria-autocomplete="list"
              placeholder={
                isSavedSelected
                  ? `Selected: ${custForm.customerName || custForm.customerPhone} — click to switch customer...`
                  : overallTotal > 0
                  ? `Click to search ${overallTotal} customers by name, mobile, GSTIN, address, or tag...`
                  : 'Click to search saved customers by name, mobile, GSTIN, address, or tag...'
              }
              value={customerSearch}
              onFocus={() => setSuggestionsOpen(true)}
              onClick={() => setSuggestionsOpen(true)}
              onChange={(e) => {
                setCustomerSearch(e.target.value);
                if (!suggestionsOpen) setSuggestionsOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && suggestionsOpen) {
                  e.preventDefault();
                  e.stopPropagation();
                  setSuggestionsOpen(false);
                  return;
                }
                if (e.key === 'Enter' && suggestionsOpen) {
                  e.preventDefault();
                  if (!showRemoteBusy && displayedCustomers.length > 0) {
                    handleSelectCustomer(displayedCustomers[0]);
                  } else if (!showRemoteBusy && customerSearch.trim()) {
                    handleUseQueryAsNew();
                  }
                }
              }}
              className={`w-full min-h-[44px] rounded-xl border bg-white pl-9 pr-16 py-2 text-xs sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-slate-900/10 ${
                suggestionsOpen ? 'border-slate-900' : 'border-slate-300 hover:border-slate-400'
              }`}
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {showRemoteBusy && suggestionsOpen && (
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
                  aria-label="Clear search query"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !suggestionsOpen;
                  setSuggestionsOpen(next);
                  if (next) searchInputRef.current?.focus();
                }}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
                aria-label={suggestionsOpen ? 'Hide suggestions' : 'Show suggestions'}
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-150 ${
                    suggestionsOpen ? 'rotate-180 text-slate-700' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Floating Suggestions Dropdown */}
          {suggestionsOpen && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 overflow-hidden">
              {/* Subheader: Count + Sort */}
              <div className="px-3 py-2 bg-slate-50/95 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                  {showRemoteBusy
                    ? 'Searching saved customers...'
                    : customerSearch.trim()
                    ? `Showing ${displayedCustomers.length} of ${effectiveDirectoryTotal} matches`
                    : `Showing ${displayedCustomers.length} of ${effectiveDirectoryTotal} customers`}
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
                <div className="px-4 py-6 text-center space-y-2.5 bg-slate-50/40">
                  {showRemoteBusy ? (
                    <div className="inline-flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                      <span>Searching across {overallTotal} customers...</span>
                    </div>
                  ) : (
                    <>
                      <div className="text-xs text-slate-500">
                        {overallTotal === 0
                          ? 'No saved customers yet. Fill the fields below to add one.'
                          : `No saved customers match "${customerSearch.trim()}".`}
                      </div>
                      {customerSearch.trim() && (
                        <button
                          type="button"
                          onClick={handleUseQueryAsNew}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Use "{customerSearch.trim()}" as New Customer</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div
                  onScroll={handleDirectoryScroll}
                  className="max-h-[250px] overflow-y-auto divide-y divide-slate-100"
                >
                  {displayedCustomers.map((c) => {
                    const selected = custForm.customerId === c.id;
                    const totalOrders = Number(c.total_orders || 0);
                    const tagList = parseCustomerTags(c.tags);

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
                                className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${getCustomerTagClass(
                                  tag
                                )}`}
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
          )}
        </div>

        {/* Selected Saved Customer Banner */}
        {isSavedSelected && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                {getInitials(custForm.customerName || custForm.customerPhone)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {custForm.customerName || 'Saved Customer'}
                  </span>
                  {selectedTags.map((tag) => (
                    <span
                      key={tag}
                      className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${getCustomerTagClass(
                        tag
                      )}`}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="text-[11px] text-emerald-800/80 mt-0.5">
                  Selected from directory — customer fields below are locked.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearToWalkIn}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <X className="w-3 h-3" />
              <span>Change / New</span>
            </button>
          </div>
        )}

        {/* Customer & Billing Details Form (Auto-filled & disabled when saved customer selected) */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Customer &amp; Billing Details
            </span>
            {isSavedSelected ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                <Lock className="w-3 h-3 text-slate-500" />
                Locked · Saved Customer
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                <UserPlus className="w-3 h-3 text-slate-500" />
                Phone number auto-saves to CRM
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Customer Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={nameInputRef}
                  type="text"
                  maxLength={120}
                  disabled={isSavedSelected}
                  placeholder="Walk-in Customer"
                  value={custForm.customerName}
                  onChange={(e) =>
                    setCustForm((f) => ({ ...f, customerId: '', customerName: e.target.value }))
                  }
                  className={`w-full min-h-[42px] rounded-xl border pl-9 pr-3 py-2 text-sm transition-colors ${
                    isSavedSelected ? disabledInputClass : enabledInputClass
                  }`}
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Mobile Number</label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={phoneInputRef}
                  type="tel"
                  inputMode="tel"
                  maxLength={16}
                  disabled={isSavedSelected}
                  placeholder="e.g. 9876543210"
                  value={custForm.customerPhone}
                  onChange={(e) => {
                    const clean = sanitizePhoneInput(e.target.value);
                    setCustForm((f) => ({ ...f, customerId: '', customerPhone: clean }));
                    setFieldErrors((p) => ({ ...p, mobile: undefined }));
                  }}
                  onBlur={() => {
                    if (isSavedSelected) return;
                    setFieldErrors((p) => ({
                      ...p,
                      mobile: validateIndianMobile(custForm.customerPhone)
                    }));
                  }}
                  className={`w-full min-h-[42px] rounded-xl border pl-9 pr-3 py-2 text-sm tabular-nums transition-colors ${
                    isSavedSelected
                      ? disabledInputClass
                      : fieldErrors.mobile
                      ? 'bg-white text-slate-900 border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100'
                      : enabledInputClass
                  }`}
                />
              </div>
              {fieldErrors.mobile && !isSavedSelected && (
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
                  disabled={isSavedSelected}
                  placeholder="e.g. 29ABCDE1234F1Z5"
                  value={custForm.customerGstin}
                  onChange={(e) => {
                    setCustForm((f) => ({
                      ...f,
                      customerGstin: e.target.value.toUpperCase()
                    }));
                    setFieldErrors((p) => ({ ...p, gstin: undefined }));
                  }}
                  onBlur={() => {
                    if (isSavedSelected) return;
                    setFieldErrors((p) => ({
                      ...p,
                      gstin: validateGstin(custForm.customerGstin)
                    }));
                  }}
                  className={`w-full min-h-[42px] rounded-xl border pl-9 pr-3 py-2 text-sm uppercase tracking-wide placeholder:normal-case placeholder:tracking-normal transition-colors ${
                    isSavedSelected
                      ? disabledInputClass
                      : fieldErrors.gstin
                      ? 'bg-white text-slate-900 border-red-400 focus:outline-none focus:ring-2 focus:ring-red-100'
                      : enabledInputClass
                  }`}
                />
              </div>
              {fieldErrors.gstin && !isSavedSelected && (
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
                  disabled={isSavedSelected}
                  placeholder="House no., street, landmark..."
                  value={custForm.deliveryAddress}
                  onChange={(e) => setCustForm((f) => ({ ...f, deliveryAddress: e.target.value }))}
                  className={`w-full min-h-[42px] rounded-xl border pl-9 pr-3 py-2 text-sm transition-colors ${
                    isSavedSelected ? disabledInputClass : enabledInputClass
                  }`}
                />
              </div>
            </div>

            {/* Customer Tags */}
            <div className="min-w-0 sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Customer Tag <span className="text-[11px] font-normal text-slate-400">(optional)</span>
              </label>
              <div className="relative">
                <Tag className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  maxLength={200}
                  disabled={isSavedSelected}
                  placeholder={isSavedSelected ? 'No tags' : 'e.g. VIP, Regular, Corporate'}
                  value={custForm.customerTags}
                  onChange={(e) => setCustForm((f) => ({ ...f, customerTags: e.target.value }))}
                  className={`w-full min-h-[42px] rounded-xl border pl-9 pr-3 py-2 text-sm transition-colors ${
                    isSavedSelected ? disabledInputClass : enabledInputClass
                  }`}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {QUICK_CUSTOMER_TAGS.map((tag) => {
                  const active = selectedTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={isSavedSelected}
                      onClick={() => toggleQuickTag(tag)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                        active
                          ? isSavedSelected
                            ? `${getCustomerTagClass(tag)} opacity-85 cursor-not-allowed`
                            : 'bg-orange-600 text-white border-orange-600'
                          : isSavedSelected
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {tag}
                    </button>
                  );
                })}
                {/* Render any non-preset tags when a saved customer is selected */}
                {isSavedSelected &&
                  selectedTags
                    .filter((t) => !QUICK_CUSTOMER_TAGS.some((qt) => qt.toLowerCase() === t.toLowerCase()))
                    .map((customTag) => (
                      <span
                        key={customTag}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${getCustomerTagClass(
                          customTag
                        )} opacity-90`}
                      >
                        ✓ {customTag}
                      </span>
                    ))}
              </div>
            </div>
          </div>
        </div>

        {/* Shared Order & Kitchen Notes (Always editable) */}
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
