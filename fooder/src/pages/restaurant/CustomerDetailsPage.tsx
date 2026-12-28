import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit2,
  Eye,
  History,
  Mail,
  MapPin,
  PauseCircle,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Smartphone,
  StickyNote,
  Table as TableIcon,
  UtensilsCrossed,
  Wallet
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import {
  DonutBreakdownChart,
  ReportChartExplorer,
  type ChartDimensionOption
} from '../../components/dashboard/DashboardCharts';
import { DataTable } from '../../components/ui/DataTable';
import { DateRangePicker, type DateRangeValue } from '../../components/ui/DateRangePicker';
import { Modal } from '../../components/ui/Modal';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Select } from '../../components/ui/Select';
import { Skeleton, TableSkeleton } from '../../components/ui/StateViews';
import { SummaryKpiCard, SummaryKpiSkeletonGrid } from '../../components/ui/SummaryKpiCard';
import { Tabs } from '../../components/ui/Tabs';
import { ORDER_STATUS_STYLE } from '../../components/orders/RefundModal';
import { RecordPaymentModal } from '../../components/orders/RecordPaymentModal';
import { PrintPreviewModal, type PrintDocType } from '../../components/print/PrintTemplates';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, generateIdempotencyKey } from '../../services/api';
import { formatDateIst, formatDateTimeIst, formatInr, todayDateInputIst } from '../../utils/format';
import {
  sanitizePhoneInput,
  validateEmail,
  validateGstin,
  validateIndianMobile
} from '../../utils/validators';

type CustomerTab = 'orders' | 'hold' | 'payments' | 'items' | 'activity';

const QUICK_TAGS = ['VIP', 'Regular', 'Corporate', 'Family', 'Less Spicy'];
const DISH_CHART_COLORS = [
  '#f97316',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#14b8a6',
  '#6366f1'
];
const CALENDAR_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toIstIsoDate(value?: string | Date | null): string {
  if (!value) return '';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

function shiftMonthYm(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return todayDateInputIst().slice(0, 7);
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthTitle(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return ym;
  const d = new Date(Date.UTC(y, m - 1, 15));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric'
  }).format(d);
}

function buildMonthCalendarCells(ym: string): Array<{ iso: string | null; day: number | null }> {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return [];
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: Array<{ iso: string | null; day: number | null }> = [];
  for (let i = 0; i < firstDow; i++) {
    cells.push({ iso: null, day: null });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      iso: `${yStr}-${mStr}-${String(day).padStart(2, '0')}`,
      day
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ iso: null, day: null });
  }
  return cells;
}

function getInitials(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CustomerDetailsPage() {
  const { customerId } = useParams<{ customerId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, publicConfig, hasPermission } = useAuth();
  const { showToast } = useToast();

  const canManage = hasPermission('customers:manage');
  const canRecordPayment = hasPermission('billing:record_payment');
  const canGenerateBill = hasPermission('billing:generate_invoice');
  const canReprintBill = hasPermission('billing:reprint_invoice', 'billing:view');

  const rawTab = searchParams.get('tab');
  const activeTab: CustomerTab =
    rawTab === 'hold' || rawTab === 'udhar'
      ? 'hold'
      : rawTab === 'payments' || rawTab === 'items' || rawTab === 'activity'
      ? rawTab
      : 'orders';
  const setActiveTab = (next: CustomerTab) => {
    const p = new URLSearchParams(searchParams);
    if (next === 'orders') p.delete('tab');
    else p.set('tab', next);
    setSearchParams(p, { replace: true });
  };

  const cacheKey = customerId ? `/customers/${customerId}` : '';
  const initialWarm = cacheKey ? api.peek<any>(cacheKey) : null;
  const [customer, setCustomer] = useState<any>(initialWarm);
  const [loading, setLoading] = useState<boolean>(() => !initialWarm);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Order, Hold, Items & Activity filters / views
  const [orderTypeFilter, setOrderTypeFilter] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [orderDateRange, setOrderDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const [holdDateRange, setHoldDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const [itemsDateRange, setItemsDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const [itemsViewTab, setItemsViewTab] = useState<'table' | 'charts'>('table');
  const [activityDateRange, setActivityDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const [activityViewTab, setActivityViewTab] = useState<'timeline' | 'calendar'>('timeline');
  const [activityCalendarMonth, setActivityCalendarMonth] = useState<string>(() =>
    todayDateInputIst().slice(0, 7)
  );
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string>(() => todayDateInputIst());
  const [calendarPickedManually, setCalendarPickedManually] = useState(false);

  // Hold orders selection & bulk settlement modal
  const [selectedHoldIds, setSelectedHoldIds] = useState<string[]>([]);
  const [settleModal, setSettleModal] = useState<{
    open: boolean;
    mode: 'all' | 'filtered' | 'selected';
    dateRange?: DateRangeValue;
    targetOrders: any[];
    totalDue: number;
  }>({
    open: false,
    mode: 'all',
    targetOrders: [],
    totalDue: 0
  });
  const [settleMethod, setSettleMethod] = useState<'upi' | 'cash' | 'card' | 'other'>(
    () => session?.tenant?.posSettings?.defaultPaymentMethod || 'upi'
  );
  const [settleAmount, setSettleAmount] = useState('');
  const [settleRef, setSettleRef] = useState('');
  const [settleNotes, setSettleNotes] = useState('');
  const [settling, setSettling] = useState(false);

  // Single invoice payment & bill print modals
  const [paymentTarget, setPaymentTarget] = useState<any>(null);
  const [collectingOrderId, setCollectingOrderId] = useState<string | null>(null);
  const [printState, setPrintState] = useState<{ open: boolean; docType: PrintDocType; data: any }>({
    open: false,
    docType: 'invoice',
    data: null
  });

  // Edit customer modal
  const [editOpen, setEditOpen] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string | undefined>>({});
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    email: '',
    gstin: '',
    address: '',
    tags: '',
    notes: '',
    isActive: true
  });

  const loadCustomer = useCallback(
    async (forceRefresh = false) => {
      if (!customerId) return;
      const key = `/customers/${customerId}`;
      const cached = !forceRefresh ? api.peek<any>(key) : null;
      if (cached) {
        setCustomer(cached);
        setLoading(false);
      } else if (!forceRefresh) {
        setLoading(true);
      }
      if (forceRefresh) setRefreshing(true);
      setError(null);
      try {
        const res = await api.get<any>(key, forceRefresh ? { forceRefresh: true } : undefined);
        setCustomer(res);
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to load customer details';
        if (!cached) setError(msg);
        showToast(msg, 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [customerId, showToast]
  );

  useEffect(() => {
    loadCustomer();
  }, [loadCustomer]);

  const holdOrders: any[] = customer?.holdOrders || [];
  const orders: any[] = customer?.orders || [];
  const payments: any[] = customer?.payments || [];
  const refunds: any[] = customer?.refunds || [];
  const topItems: any[] = customer?.topItems || [];
  const orderItems: any[] = customer?.orderItems || [];
  const activityLogs: any[] = customer?.activityLogs || [];

  const filteredHoldOrders = useMemo(() => {
    return holdOrders.filter((h) => {
      const dateStr = toIstIsoDate(h.payment_held_at || h.created_at);
      if (holdDateRange.from && dateStr < holdDateRange.from) return false;
      if (holdDateRange.to && dateStr > holdDateRange.to) return false;
      return true;
    });
  }, [holdOrders, holdDateRange.from, holdDateRange.to]);

  const filteredTopItems = useMemo(() => {
    if (!itemsDateRange.from && !itemsDateRange.to) {
      return topItems;
    }
    const buckets = new Map<
      string,
      {
        item_name: string;
        variant_name: string | null;
        category_name: string;
        total_qty: number;
        orderIds: Set<string>;
        total_spend: number;
        last_ordered_at: string;
      }
    >();
    for (const row of orderItems) {
      const dateStr = toIstIsoDate(row.ordered_at);
      if (itemsDateRange.from && dateStr < itemsDateRange.from) continue;
      if (itemsDateRange.to && dateStr > itemsDateRange.to) continue;
      const key = `${row.item_name}::${row.variant_name || ''}`;
      let entry = buckets.get(key);
      if (!entry) {
        entry = {
          item_name: row.item_name,
          variant_name: row.variant_name || null,
          category_name: row.category_name || 'Uncategorized',
          total_qty: 0,
          orderIds: new Set<string>(),
          total_spend: 0,
          last_ordered_at: row.ordered_at
        };
        buckets.set(key, entry);
      }
      entry.total_qty += Number(row.quantity || 0);
      if (row.order_id) entry.orderIds.add(String(row.order_id));
      entry.total_spend += Number(row.line_total || 0);
      if (row.ordered_at && new Date(row.ordered_at).getTime() > new Date(entry.last_ordered_at || 0).getTime()) {
        entry.last_ordered_at = row.ordered_at;
      }
    }
    return Array.from(buckets.values())
      .map((b) => ({
        item_name: b.item_name,
        variant_name: b.variant_name,
        category_name: b.category_name,
        total_qty: b.total_qty,
        orders_count: b.orderIds.size,
        total_spend: Number(b.total_spend.toFixed(2)),
        last_ordered_at: b.last_ordered_at
      }))
      .sort((a, b) => b.total_qty - a.total_qty || b.total_spend - a.total_spend);
  }, [topItems, orderItems, itemsDateRange.from, itemsDateRange.to]);

  const dishCategoryBreakdown = useMemo(() => {
    const map = new Map<string, { category_name: string; total_qty: number; total_spend: number; dishes_count: number }>();
    for (const it of filteredTopItems) {
      const cat = it.category_name || 'Uncategorized';
      const cur = map.get(cat) || { category_name: cat, total_qty: 0, total_spend: 0, dishes_count: 0 };
      cur.total_qty += Number(it.total_qty || 0);
      cur.total_spend += Number(it.total_spend || 0);
      cur.dishes_count += 1;
      map.set(cat, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total_spend - a.total_spend || b.total_qty - a.total_qty);
  }, [filteredTopItems]);

  const dishChartDimensions = useMemo<ChartDimensionOption[]>(
    () => [
      {
        id: 'dishes',
        label: 'Ordered Dishes',
        defaultType: 'bar',
        metrics: [
          { id: 'total_qty', label: 'Quantity Ordered', valueType: 'number' },
          { id: 'total_spend', label: 'Total Spend (₹)', valueType: 'currency' },
          { id: 'orders_count', label: 'Orders Count', valueType: 'number' }
        ],
        getSeries: (metricId) =>
          filteredTopItems.map((it, idx) => ({
            key: `${it.item_name}::${it.variant_name || 'base'}`,
            label: it.variant_name ? `${it.item_name} (${it.variant_name})` : String(it.item_name),
            value: Number(it[metricId] || 0),
            secondaryLabel: `${it.total_qty}× · ${it.orders_count} ord · ${formatInr(it.total_spend)}`,
            color: DISH_CHART_COLORS[idx % DISH_CHART_COLORS.length]
          }))
      },
      {
        id: 'categories',
        label: 'Category Split',
        defaultType: 'donut',
        metrics: [
          { id: 'total_spend', label: 'Total Spend (₹)', valueType: 'currency' },
          { id: 'total_qty', label: 'Quantity Ordered', valueType: 'number' },
          { id: 'dishes_count', label: 'Unique Dishes', valueType: 'number' }
        ],
        getSeries: (metricId) =>
          dishCategoryBreakdown.map((c, idx) => ({
            key: c.category_name,
            label: c.category_name,
            value: Number((c as any)[metricId] || 0),
            secondaryLabel: `${c.dishes_count} dish(es) · ${c.total_qty}× · ${formatInr(c.total_spend)}`,
            color: DISH_CHART_COLORS[idx % DISH_CHART_COLORS.length]
          }))
      }
    ],
    [filteredTopItems, dishCategoryBreakdown]
  );

  const filteredActivityLogs = useMemo(() => {
    return activityLogs.filter((log) => {
      const dateStr = toIstIsoDate(log.created_at);
      if (activityDateRange.from && dateStr < activityDateRange.from) return false;
      if (activityDateRange.to && dateStr > activityDateRange.to) return false;
      return true;
    });
  }, [activityLogs, activityDateRange.from, activityDateRange.to]);

  const activityByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const log of filteredActivityLogs) {
      const dateStr = toIstIsoDate(log.created_at);
      if (!dateStr) continue;
      const list = map.get(dateStr);
      if (list) list.push(log);
      else map.set(dateStr, [log]);
    }
    return map;
  }, [filteredActivityLogs]);

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(activityCalendarMonth),
    [activityCalendarMonth]
  );

  const activeDaysInCalendarMonth = useMemo(() => {
    let count = 0;
    for (const cell of calendarCells) {
      if (cell.iso && activityByDate.has(cell.iso)) count += 1;
    }
    return count;
  }, [calendarCells, activityByDate]);

  const selectedDayLogs = useMemo(
    () => activityByDate.get(selectedCalendarDate) || [],
    [activityByDate, selectedCalendarDate]
  );

  useEffect(() => {
    setCalendarPickedManually(false);
  }, [customerId, activityDateRange.from, activityDateRange.to]);

  // Auto-select latest activity day initially (without overriding manual calendar day clicks)
  useEffect(() => {
    if (calendarPickedManually || filteredActivityLogs.length === 0) return;
    if (!selectedCalendarDate || !activityByDate.has(selectedCalendarDate)) {
      const latestIso = toIstIsoDate(filteredActivityLogs[0].created_at);
      if (latestIso) {
        setSelectedCalendarDate(latestIso);
        setActivityCalendarMonth(latestIso.slice(0, 7));
      }
    }
  }, [calendarPickedManually, filteredActivityLogs, activityByDate, selectedCalendarDate]);

  // Keep selectedHoldIds valid whenever filteredHoldOrders updates
  useEffect(() => {
    const validIds = new Set(filteredHoldOrders.map((h) => h.id));
    setSelectedHoldIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [filteredHoldOrders]);

  const summary = customer?.summary || {
    totalOrders: Number(customer?.total_orders || 0),
    nonCancelledOrders: Number(customer?.total_orders || 0),
    paidOrders: 0,
    openOrders: 0,
    cancelledOrders: 0,
    dineInOrders: 0,
    takeawayOrders: 0,
    deliveryOrders: 0,
    totalSpent: Number(customer?.total_spent || 0),
    totalPaid: 0,
    totalDue: 0,
    holdOrdersCount: holdOrders.length,
    holdDueAmount: 0,
    avgOrderValue: 0
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderTypeFilter && o.order_type !== orderTypeFilter) {
        return false;
      }
      if (orderStatusFilter === 'hold') {
        const isHeld =
          Boolean(o.is_payment_held) &&
          o.status === 'billed' &&
          Number(o.paid_amount || 0) <= 0.009 &&
          Number(o.due_amount || 0) > 0;
        if (!isHeld) return false;
      } else if (orderStatusFilter === 'open') {
        if (['paid', 'cancelled'].includes(o.status)) return false;
      } else if (orderStatusFilter === 'refunded') {
        if (Number(o.refunded_total || 0) <= 0) return false;
      } else if (orderStatusFilter && o.status !== orderStatusFilter) {
        return false;
      }
      const dateStr = toIstIsoDate(o.created_at);
      if (orderDateRange.from && dateStr < orderDateRange.from) return false;
      if (orderDateRange.to && dateStr > orderDateRange.to) return false;
      return true;
    });
  }, [orders, orderTypeFilter, orderStatusFilter, orderDateRange.from, orderDateRange.to]);

  const selectedHoldTotal = useMemo(() => {
    const idSet = new Set(selectedHoldIds);
    return filteredHoldOrders.reduce(
      (sum, h) => (idSet.has(h.id) ? sum + Math.max(0, Number(h.due_amount || 0)) : sum),
      0
    );
  }, [filteredHoldOrders, selectedHoldIds]);

  const filteredHoldDueTotal = useMemo(
    () => filteredHoldOrders.reduce((sum, h) => sum + Math.max(0, Number(h.due_amount || 0)), 0),
    [filteredHoldOrders]
  );

  const allHoldDueTotal = useMemo(
    () => holdOrders.reduce((sum, h) => sum + Math.max(0, Number(h.due_amount || 0)), 0),
    [holdOrders]
  );

  const openSettleModal = (opts: { mode: 'all' | 'filtered' | 'selected' }) => {
    const sourceList = opts.mode === 'all' ? holdOrders : filteredHoldOrders;
    let target = sourceList.filter((h) => Number(h.due_amount || 0) > 0);
    if (opts.mode === 'selected') {
      const idSet = new Set(selectedHoldIds);
      target = target.filter((h) => idSet.has(h.id));
    }
    const dueSum = target.reduce((s, o) => s + Math.max(0, Number(o.due_amount || 0)), 0);
    if (target.length === 0 || dueSum <= 0) {
      showToast('No held balance due for this selection', 'info');
      return;
    }
    setSettleMethod(session?.tenant?.posSettings?.defaultPaymentMethod || 'upi');
    setSettleAmount(dueSum.toFixed(2));
    setSettleRef('');
    setSettleNotes('Hold order payment settlement');
    setSettleModal({
      open: true,
      mode: opts.mode,
      dateRange:
        opts.mode === 'filtered' && (holdDateRange.from || holdDateRange.to)
          ? { ...holdDateRange }
          : undefined,
      targetOrders: target,
      totalDue: dueSum
    });
  };

  const handleConfirmSettleHolds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || settling) return;
    const amtNum = Number(settleAmount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      showToast('Please enter a valid positive settlement amount', 'error');
      return;
    }
    if (amtNum > settleModal.totalDue + 0.01) {
      showToast(`Amount cannot exceed due balance (${formatInr(settleModal.totalDue)})`, 'error');
      return;
    }

    setSettling(true);
    try {
      const idempKey = generateIdempotencyKey();
      const payload: Record<string, unknown> = {
        paymentMethod: settleMethod,
        amount: amtNum,
        referenceNumber: settleRef.trim() || null,
        notes: settleNotes.trim() || null,
        idempotencyKey: idempKey
      };
      if (settleModal.mode === 'selected') {
        payload.orderIds = settleModal.targetOrders.map((o) => o.id);
      } else if (settleModal.mode === 'filtered' && settleModal.dateRange) {
        if (settleModal.dateRange.from) payload.from = settleModal.dateRange.from;
        if (settleModal.dateRange.to) payload.to = settleModal.dateRange.to;
      }

      const res = await api.post<any>(
        `/customers/${customerId}/settle-holds`,
        payload,
        { 'Idempotency-Key': idempKey }
      );
      showToast(
        `Settled ${formatInr(res.settledTotal)} across ${res.settledCount} hold order(s)`,
        'success'
      );
      setSettleModal((prev) => ({ ...prev, open: false }));
      setSelectedHoldIds([]);
      await loadCustomer(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Settlement failed', 'error');
    } finally {
      setSettling(false);
    }
  };

  const handleOpenOrderPayment = async (orderId: string) => {
    if (collectingOrderId) return;
    setCollectingOrderId(orderId);
    try {
      const inv = await api.post<any>('/billing/invoices', { orderId });
      setPaymentTarget(inv);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not open payment modal', 'error');
    } finally {
      setCollectingOrderId(null);
    }
  };

  const handleReprintBill = async (invoiceId: string) => {
    try {
      const inv = await api.post<any>(`/billing/invoices/${invoiceId}/reprint`);
      setPrintState({ open: true, docType: 'invoice', data: inv });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reprint invoice', 'error');
    }
  };

  const handleGenerateAndPrintBill = async (orderId: string) => {
    try {
      const inv = await api.post<any>(
        '/billing/invoices',
        { orderId, idempotencyKey: `inv-${orderId}` },
        { 'Idempotency-Key': `inv-${orderId}` }
      );
      setPrintState({ open: true, docType: 'invoice', data: inv });
      loadCustomer(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate bill', 'error');
    }
  };

  const openEditCustomer = () => {
    if (!customer) return;
    setEditErrors({});
    setEditForm({
      name: customer.name || '',
      phone: customer.phone || '',
      email: customer.email || '',
      gstin: customer.gstin || '',
      address: customer.address || '',
      tags: customer.tags || '',
      notes: customer.notes || '',
      isActive: customer.is_active !== false
    });
    setEditOpen(true);
  };

  const toggleEditTag = (tag: string) => {
    const parts = editForm.tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.some((p) => p.toLowerCase() === tag.toLowerCase());
    const next = exists ? parts.filter((p) => p.toLowerCase() !== tag.toLowerCase()) : [...parts, tag];
    setEditForm((prev) => ({ ...prev, tags: next.join(', ') }));
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || editSubmitting) return;
    const errs: Record<string, string | undefined> = {};
    if (editForm.name.trim().length < 2) errs.name = 'Customer name must be at least 2 characters';
    errs.phone = validateIndianMobile(editForm.phone, true);
    errs.email = validateEmail(editForm.email);
    errs.gstin = validateGstin(editForm.gstin);
    setEditErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix highlighted fields', 'error');
      return;
    }

    setEditSubmitting(true);
    try {
      await api.patch(`/customers/${customerId}`, {
        name: editForm.name.trim(),
        phone: editForm.phone.trim(),
        email: editForm.email.trim() || null,
        gstin: editForm.gstin.trim().toUpperCase() || null,
        address: editForm.address.trim() || null,
        tags: editForm.tags.trim() || null,
        notes: editForm.notes.trim() || null,
        isActive: editForm.isActive
      });
      setEditOpen(false);
      showToast('Customer profile updated', 'success');
      await loadCustomer(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update customer', 'error');
    } finally {
      setEditSubmitting(false);
    }
  };

  if (loading && !customer) {
    return (
      <AppLayout title="Customer Details">
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-80" />
          </div>
          <SummaryKpiSkeletonGrid />
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <TableSkeleton columns={6} rows={6} />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (error && !customer) {
    return (
      <AppLayout title="Customer Details">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
          <div className="font-bold text-rose-900">{error}</div>
          <button
            type="button"
            onClick={() => navigate('/app/customers')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Customers
          </button>
        </div>
      </AppLayout>
    );
  }

  if (!customer) return null;

  const tagList = String(customer.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <AppLayout title={`${customer.name} · Customer Profile`}>
      <div className="space-y-5">
        {/* Top Profile Header Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => navigate('/app/customers')}
                title="Back to Customers"
                aria-label="Back to Customers"
                className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Customers</span>
              </button>

              <span className="w-11 h-11 rounded-2xl bg-orange-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                {getInitials(customer.name)}
              </span>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                    {customer.name}
                  </h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      customer.is_active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {customer.is_active ? 'Active' : 'Inactive'}
                  </span>
                  {tagList.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200 text-[11px] font-semibold"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {customer.phone}
                  </span>
                  {customer.email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      {customer.email}
                    </span>
                  )}
                  {customer.gstin && (
                    <span className="font-mono bg-slate-100 px-2 py-0.5 rounded text-[11px] font-semibold text-slate-700">
                      GSTIN: {customer.gstin}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Calendar className="w-3.5 h-3.5" />
                    Since {formatDateIst(customer.created_at)}
                  </span>
                </div>

                {(customer.address || customer.notes) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-0.5">
                    {customer.address && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {customer.address}
                      </span>
                    )}
                    {customer.notes && (
                      <span className="inline-flex items-center gap-1 italic text-amber-800">
                        <StickyNote className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        {customer.notes}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              {canManage && (
                <button
                  type="button"
                  onClick={openEditCustomer}
                  title="Edit Profile"
                  aria-label="Edit Profile"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
                >
                  <Edit2 className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline xl:hidden">Edit</span>
                  <span className="hidden xl:inline">Edit Profile</span>
                </button>
              )}
              {canRecordPayment && allHoldDueTotal > 0 && (
                <button
                  type="button"
                  onClick={() => openSettleModal({ mode: 'all' })}
                  title={`Settle Hold Orders (${formatInr(allHoldDueTotal)})`}
                  aria-label={`Settle Hold Orders (${formatInr(allHoldDueTotal)})`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 xl:px-4 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 shadow-sm"
                >
                  <Wallet className="w-4 h-4 shrink-0" />
                  <span className="xl:hidden">Settle {formatInr(allHoldDueTotal)}</span>
                  <span className="hidden xl:inline">
                    Settle Hold Orders ({formatInr(allHoldDueTotal)})
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={refreshing}
                onClick={() => loadCustomer(true)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                title="Refresh customer profile"
                aria-label="Refresh customer profile"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Pending Hold Orders Quick Alert */}
          {allHoldDueTotal > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-950">
                <PauseCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Hold Orders Balance:{' '}
                  <strong className="text-rose-700 tabular-nums">{formatInr(allHoldDueTotal)}</strong> across{' '}
                  <strong>{holdOrders.length}</strong> held order(s).
                </span>
              </div>
              {activeTab !== 'hold' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('hold')}
                  className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-bold hover:bg-amber-800 shrink-0"
                >
                  View Hold Orders
                </button>
              )}
            </div>
          ) : summary.totalDue > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-950">
                <PauseCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Unpaid Open Orders Balance:{' '}
                  <strong className="text-rose-700 tabular-nums">{formatInr(summary.totalDue)}</strong> across{' '}
                  <strong>{summary.openOrders}</strong> open order(s).
                </span>
              </div>
              {activeTab !== 'orders' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="px-3 py-1.5 rounded-lg bg-amber-900 text-white text-xs font-bold hover:bg-amber-800 shrink-0"
                >
                  View Orders &amp; Bills
                </button>
              )}
            </div>
          ) : null}
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <SummaryKpiCard
            label="Total Orders"
            value={summary.totalOrders}
            subtext={`Dine-In ${summary.dineInOrders} · Takeaway ${summary.takeawayOrders} · Delivery ${summary.deliveryOrders}`}
            icon={<ShoppingBag className="w-4 h-4 text-orange-600" />}
          />
          <SummaryKpiCard
            label="Total Spend & Collected"
            value={formatInr(summary.totalSpent)}
            subtext={`Collected: ${formatInr(summary.totalPaid)} · Avg: ${formatInr(summary.avgOrderValue)}`}
            icon={<Wallet className="w-4 h-4 text-emerald-600" />}
          />
          <SummaryKpiCard
            label="Hold Orders & Due"
            value={formatInr(summary.holdDueAmount)}
            subtext={`Hold Bills: ${summary.holdOrdersCount} · Total Open Due: ${formatInr(summary.totalDue)}`}
            icon={<PauseCircle className="w-4 h-4 text-amber-600" />}
          />
          <SummaryKpiCard
            label="Settled & Top Dish"
            value={`${summary.paidOrders} paid`}
            subtext={`Top: ${topItems[0]?.item_name || '—'} · Last: ${
              customer.last_order_at ? formatDateIst(customer.last_order_at) : '—'
            }`}
            icon={<UtensilsCrossed className="w-4 h-4 text-blue-600" />}
          />
        </div>

        {/* Navigation Tabs */}
        <Tabs
          size="sm"
          compactOnMobile
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            {
              id: 'orders',
              label: 'Orders & Bills',
              shortLabel: 'Orders',
              count: orders.length,
              icon: <Receipt className="w-4 h-4" />
            },
            {
              id: 'hold',
              label: 'Hold Orders',
              shortLabel: 'Hold',
              count: holdOrders.length,
              icon: <PauseCircle className="w-4 h-4" />
            },
            {
              id: 'payments',
              label: 'Payments & Refunds',
              shortLabel: 'Payments',
              count: payments.length + refunds.length,
              icon: <CreditCard className="w-4 h-4" />
            },
            {
              id: 'items',
              label: 'Top Items',
              shortLabel: 'Items',
              count: filteredTopItems.length,
              icon: <UtensilsCrossed className="w-4 h-4" />
            },
            {
              id: 'activity',
              label: 'Activity Timeline',
              shortLabel: 'Activity',
              count: filteredActivityLogs.length,
              icon: <History className="w-4 h-4" />
            }
          ]}
        />

        {/* TAB 1: ORDERS & BILLS */}
        {activeTab === 'orders' && (
          <DataTable
            rows={filteredOrders}
            rowKey={(o) => o.id}
            searchable
            searchPlaceholder="Search order #, invoice #, table, or notes..."
            searchAccessor={(o) =>
              `${o.order_number} ${o.invoice_number || ''} ${o.table_number || ''} ${o.order_notes || ''} ${o.status}`
            }
            initialSortKey="date"
            initialSortDir="desc"
            toolbarRight={
              <div className="flex flex-wrap items-center gap-2">
                <DateRangePicker
                  value={orderDateRange}
                  onChange={setOrderDateRange}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter customer orders by date range"
                />
                <Select
                  size="sm"
                  value={orderTypeFilter}
                  onChange={(val) => setOrderTypeFilter(val)}
                  ariaLabel="Filter orders by type"
                  className="w-32 sm:w-36"
                  options={[
                    { value: '', label: 'All Types' },
                    { value: 'dine_in', label: 'Dine-In' },
                    { value: 'takeaway', label: 'Takeaway' },
                    { value: 'delivery', label: 'Delivery' }
                  ]}
                />
                <Select
                  size="sm"
                  value={orderStatusFilter}
                  onChange={(val) => setOrderStatusFilter(val)}
                  ariaLabel="Filter orders by status"
                  className="w-36 sm:w-40"
                  options={[
                    { value: '', label: 'All Statuses' },
                    { value: 'open', label: 'Open / Unsettled' },
                    { value: 'draft', label: 'Draft' },
                    { value: 'placed', label: 'Placed' },
                    { value: 'preparing', label: 'Preparing' },
                    { value: 'ready', label: 'Ready' },
                    { value: 'billed', label: 'Billed' },
                    { value: 'hold', label: 'On Hold' },
                    { value: 'partially_paid', label: 'Partially Paid' },
                    { value: 'paid', label: 'Paid' },
                    { value: 'cancelled', label: 'Cancelled' },
                    { value: 'refunded', label: 'Refunded' }
                  ]}
                />
              </div>
            }
            emptyTitle="No orders found"
            emptyDescription="Orders linked to this customer will appear here."
            columns={[
              {
                key: 'order',
                header: 'Order # & Invoice',
                sortValue: (o) => o.order_number,
                render: (o) => (
                  <button
                    type="button"
                    onClick={() => navigate(`/app/orders/${o.id}`)}
                    className="text-left group"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                        {o.order_number}
                      </span>
                      {o.invoice_number && (
                        <span className="text-[11px] font-mono text-slate-500">{o.invoice_number}</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 uppercase">
                      {o.order_type?.replace('_', ' ')}
                      {o.table_number ? ` · Table ${o.table_number}` : ''}
                      {Number(o.item_count || 0) > 0 ? ` · ${o.item_count} item(s)` : ''}
                    </div>
                  </button>
                )
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (o) => o.status,
                render: (o) => (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                        ORDER_STATUS_STYLE[o.status] || 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {o.status?.replace('_', ' ')}
                    </span>
                    {o.is_payment_held &&
                      o.status !== 'partially_paid' &&
                      Number(o.paid_amount || 0) <= 0.009 &&
                      Number(o.due_amount || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">
                        On Hold
                      </span>
                    )}
                    {Number(o.refunded_total || 0) > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                        {Number(o.paid_amount || 0) > 0 &&
                        Number(o.refunded_total || 0) >= Number(o.paid_amount || 0) - 0.009
                          ? 'Refunded'
                          : 'Partial Refund'}
                      </span>
                    )}
                  </div>
                )
              },
              {
                key: 'total',
                header: 'Grand Total',
                align: 'right',
                sortValue: (o) => Number(o.grand_total),
                render: (o) => (
                  <span className="font-bold text-slate-900 tabular-nums">
                    {formatInr(o.grand_total)}
                  </span>
                )
              },
              {
                key: 'due',
                header: 'Paid / Due',
                align: 'right',
                sortValue: (o) => Number(o.due_amount),
                render: (o) => (
                  <div className="text-xs tabular-nums">
                    <div className="text-emerald-700 font-semibold">Paid: {formatInr(o.paid_amount)}</div>
                    {Number(o.due_amount) > 0 && (
                      <div className="text-rose-600 font-bold">Due: {formatInr(o.due_amount)}</div>
                    )}
                    {Number(o.refunded_total || 0) > 0 && (
                      <div className="text-rose-700 font-semibold">
                        Refunded: {formatInr(o.refunded_total)}
                      </div>
                    )}
                  </div>
                )
              },
              {
                key: 'date',
                header: 'Date (IST)',
                sortValue: (o) => new Date(o.created_at).getTime(),
                render: (o) => (
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTimeIst(o.created_at)}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (o) => (
                  <RowActionsMenu
                    label={`Actions for ${o.order_number}`}
                    items={[
                      {
                        key: 'view',
                        label: 'View Order & Activity',
                        icon: <Eye className="w-3.5 h-3.5" />,
                        onClick: () => navigate(`/app/orders/${o.id}`)
                      },
                      {
                        key: 'collect',
                        label: collectingOrderId === o.id ? 'Opening...' : 'Collect Payment',
                        icon: <Wallet className="w-3.5 h-3.5" />,
                        variant: 'primary',
                        disabled: collectingOrderId === o.id,
                        hidden: !(
                          canRecordPayment &&
                          !['paid', 'cancelled'].includes(o.status) &&
                          Number(o.due_amount || 0) > 0
                        ),
                        onClick: () => handleOpenOrderPayment(o.id)
                      },
                      {
                        key: 'reprint',
                        label: 'Print / Reprint Bill',
                        icon: <Printer className="w-3.5 h-3.5" />,
                        hidden: !(o.active_invoice_id && canReprintBill),
                        onClick: () => handleReprintBill(o.active_invoice_id)
                      },
                      {
                        key: 'generate',
                        label: 'Generate & Print Bill',
                        icon: <Printer className="w-3.5 h-3.5" />,
                        hidden: !(
                          !o.active_invoice_id &&
                          o.status !== 'cancelled' &&
                          Number(o.item_count || 0) > 0 &&
                          canGenerateBill
                        ),
                        onClick: () => handleGenerateAndPrintBill(o.id)
                      }
                    ]}
                  />
                )
              }
            ]}
          />
        )}

        {/* TAB 2: HOLD ORDERS WITH DATE RANGE FILTER */}
        {activeTab === 'hold' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Hold Orders ({filteredHoldOrders.length}
                    {filteredHoldOrders.length !== holdOrders.length ? ` of ${holdOrders.length}` : ''})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Filter held POS bills by date range, pay individually, or settle selected / filtered hold bills together
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <DateRangePicker
                    value={holdDateRange}
                    onChange={setHoldDateRange}
                    allowAllTime
                    align="right"
                    size="sm"
                    ariaLabel="Filter hold orders by date range"
                  />

                  {filteredHoldOrders.length > 0 && canRecordPayment && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedHoldIds(
                            selectedHoldIds.length === filteredHoldOrders.length
                              ? []
                              : filteredHoldOrders.map((h) => h.id)
                          )
                        }
                        className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <span className="sm:hidden">
                          {selectedHoldIds.length === filteredHoldOrders.length ? 'Clear' : 'All'}
                        </span>
                        <span className="hidden sm:inline">
                          {selectedHoldIds.length === filteredHoldOrders.length
                            ? 'Clear Selection'
                            : 'Select All'}
                        </span>
                      </button>

                      {selectedHoldIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openSettleModal({ mode: 'selected' })}
                          className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                        >
                          <Wallet className="w-3.5 h-3.5 shrink-0" />
                          <span className="xl:hidden">
                            Selected ({selectedHoldIds.length}) · {formatInr(selectedHoldTotal)}
                          </span>
                          <span className="hidden xl:inline">
                            Settle Selected ({selectedHoldIds.length}) · {formatInr(selectedHoldTotal)}
                          </span>
                        </button>
                      )}

                      {filteredHoldDueTotal > 0 && (
                        <button
                          type="button"
                          onClick={() => openSettleModal({ mode: 'filtered' })}
                          className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 shadow-sm"
                        >
                          <Wallet className="w-3.5 h-3.5 shrink-0" />
                          <span className="xl:hidden">Settle ({formatInr(filteredHoldDueTotal)})</span>
                          <span className="hidden xl:inline">
                            Settle Hold Bills ({formatInr(filteredHoldDueTotal)})
                          </span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {holdOrders.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">No hold orders pending</div>
                  <p className="text-xs text-slate-500">
                    All held payments for this customer have been settled.
                  </p>
                </div>
              ) : filteredHoldOrders.length === 0 ? (
                <div className="p-8 text-center space-y-2.5">
                  <div className="text-sm font-bold text-slate-800">
                    No hold orders in selected date range
                  </div>
                  <p className="text-xs text-slate-500">
                    Adjust the date range or reset to view all {holdOrders.length} held order(s).
                  </p>
                  <button
                    type="button"
                    onClick={() => setHoldDateRange({ from: '', to: '' })}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Reset Date Filter
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3 w-10">Pick</th>
                        <th className="px-4 py-3">Order &amp; Invoice</th>
                        <th className="px-4 py-3">Hold Date &amp; Note</th>
                        <th className="px-4 py-3 text-right">Bill Total</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Due Balance</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredHoldOrders.map((h) => {
                        const checked = selectedHoldIds.includes(h.id);
                        return (
                          <tr
                            key={h.id}
                            className={`transition-colors ${
                              checked ? 'bg-orange-50/70' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedHoldIds((prev) =>
                                    prev.includes(h.id)
                                      ? prev.filter((id) => id !== h.id)
                                      : [...prev, h.id]
                                  )
                                }
                                aria-label={`Select ${h.order_number}`}
                                className="rounded border-slate-300"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <Link
                                to={`/app/orders/${h.id}`}
                                className="font-bold text-slate-900 hover:text-orange-600"
                              >
                                {h.order_number}
                              </Link>
                              <div className="text-[11px] text-slate-500 uppercase">
                                {h.order_type?.replace('_', ' ')}
                                {h.table_number ? ` · T${h.table_number}` : ''}
                                {h.invoice_number ? ` · ${h.invoice_number}` : ''}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="text-xs font-semibold text-slate-700">
                                {formatDateTimeIst(h.payment_held_at || h.created_at)}
                              </div>
                              {h.payment_hold_note && (
                                <div className="text-[11px] text-amber-800 italic mt-0.5">
                                  Note: {h.payment_hold_note}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                              {formatInr(h.grand_total)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-semibold">
                              {formatInr(h.paid_amount)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-extrabold text-rose-600">
                              {formatInr(h.due_amount)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {canRecordPayment && (
                                <button
                                  type="button"
                                  disabled={collectingOrderId === h.id}
                                  onClick={() => handleOpenOrderPayment(h.id)}
                                  className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-50"
                                >
                                  {collectingOrderId === h.id ? 'Opening...' : 'Pay Bill'}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: PAYMENTS & REFUNDS */}
        {activeTab === 'payments' && (
          <div className="space-y-5">
            <DataTable
              title="Payments Collected"
              subtitle="All cash, UPI, card, and hold settlement transactions recorded for this customer"
              rows={payments}
              rowKey={(p) => p.id}
              searchable
              searchPlaceholder="Search invoice #, order #, method, or ref #..."
              searchAccessor={(p) =>
                `${p.invoice_number} ${p.order_number} ${p.payment_method} ${p.reference_number || ''} ${p.notes || ''}`
              }
              initialSortKey="date"
              initialSortDir="desc"
              emptyTitle="No payments recorded yet"
              emptyDescription="Completed payments and hold order settlements will appear here."
              columns={[
                {
                  key: 'invoice',
                  header: 'Invoice & Order',
                  sortValue: (p) => p.invoice_number,
                  render: (p) => (
                    <div>
                      <div className="font-bold text-slate-900 font-mono">{p.invoice_number}</div>
                      <Link
                        to={`/app/orders/${p.order_id}`}
                        className="text-xs text-orange-600 font-semibold hover:underline"
                      >
                        {p.order_number}
                      </Link>
                    </div>
                  )
                },
                {
                  key: 'method',
                  header: 'Method',
                  sortValue: (p) => p.payment_method,
                  render: (p) => (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 text-xs font-bold uppercase">
                      {p.payment_method}
                    </span>
                  )
                },
                {
                  key: 'ref',
                  header: 'Reference & Notes',
                  render: (p) => (
                    <div className="text-xs text-slate-600">
                      <div>{p.reference_number || '—'}</div>
                      {p.notes && <div className="text-[11px] text-slate-400">{p.notes}</div>}
                    </div>
                  )
                },
                {
                  key: 'staff',
                  header: 'Received By',
                  sortValue: (p) => p.received_by_name,
                  render: (p) => <span className="text-xs text-slate-700">{p.received_by_name}</span>
                },
                {
                  key: 'amount',
                  header: 'Amount',
                  align: 'right',
                  sortValue: (p) => Number(p.amount),
                  render: (p) => (
                    <span className="font-bold text-emerald-700 tabular-nums">
                      {formatInr(p.amount)}
                    </span>
                  )
                },
                {
                  key: 'date',
                  header: 'Paid At (IST)',
                  sortValue: (p) => new Date(p.paid_at).getTime(),
                  render: (p) => (
                    <span className="text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTimeIst(p.paid_at)}
                    </span>
                  )
                }
              ]}
            />

            {refunds.length > 0 && (
              <DataTable
                title="Refunds Issued"
                subtitle="Refunds processed against this customer's invoices"
                rows={refunds}
                rowKey={(r) => r.id}
                columns={[
                  {
                    key: 'invoice',
                    header: 'Invoice & Order',
                    render: (r) => (
                      <div>
                        <div className="font-bold font-mono text-slate-900">{r.invoice_number}</div>
                        <Link
                          to={`/app/orders/${r.order_id}`}
                          className="text-xs text-orange-600 font-semibold hover:underline"
                        >
                          {r.order_number}
                        </Link>
                      </div>
                    )
                  },
                  {
                    key: 'method',
                    header: 'Method',
                    render: (r) => (
                      <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 text-xs font-bold uppercase">
                        {r.refund_method}
                      </span>
                    )
                  },
                  {
                    key: 'reason',
                    header: 'Reason',
                    render: (r) => <span className="text-xs text-slate-700">{r.reason}</span>
                  },
                  {
                    key: 'amount',
                    header: 'Refund Amount',
                    align: 'right',
                    render: (r) => (
                      <span className="font-bold text-rose-600 tabular-nums inline-flex items-center gap-1">
                        <RotateCcw className="w-3 h-3" /> {formatInr(r.amount)}
                      </span>
                    )
                  },
                  {
                    key: 'date',
                    header: 'Date (IST)',
                    render: (r) => (
                      <span className="text-xs text-slate-500">{formatDateTimeIst(r.refunded_at)}</span>
                    )
                  }
                ]}
              />
            )}
          </div>
        )}

        {/* TAB 4: MOST ORDERED DISHES (TABLE & CHARTS + DATE FILTER) */}
        {activeTab === 'items' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white px-4 sm:px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Most Ordered Dishes ({filteredTopItems.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Top ordered items, cumulative spend, and visual breakdown across selected dates
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <DateRangePicker
                  value={itemsDateRange}
                  onChange={setItemsDateRange}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter most ordered dishes by date range"
                />
                {(itemsDateRange.from || itemsDateRange.to) && (
                  <button
                    type="button"
                    onClick={() => setItemsDateRange({ from: '', to: '' })}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <Tabs
              size="sm"
              value={itemsViewTab}
              onChange={setItemsViewTab}
              tabs={[
                { id: 'table', label: 'Table Data', shortLabel: 'Table', icon: <TableIcon className="w-4 h-4" /> },
                { id: 'charts', label: 'Charts & Graphs', shortLabel: 'Charts', icon: <BarChart3 className="w-4 h-4" /> }
              ]}
            />

            {itemsViewTab === 'table' ? (
              <DataTable
                title="Most Ordered Dishes"
                subtitle={
                  itemsDateRange.from || itemsDateRange.to
                    ? `Filtered items (${itemsDateRange.from || 'Start'} to ${itemsDateRange.to || 'Today'})`
                    : "Customer's top ordered items and cumulative spend"
                }
                rows={filteredTopItems}
                rowKey={(it) => `${it.item_name}::${it.variant_name || 'base'}`}
                searchable
                searchPlaceholder="Search dish, variant, or category..."
                searchAccessor={(it) =>
                  `${it.item_name} ${it.variant_name || ''} ${it.category_name || ''}`
                }
                emptyTitle={
                  topItems.length > 0 && filteredTopItems.length === 0
                    ? 'No dishes ordered in selected date range'
                    : 'No ordered dishes yet'
                }
                emptyDescription={
                  topItems.length > 0 && filteredTopItems.length === 0
                    ? 'Try widening or resetting the date range filter.'
                    : 'Once this customer orders items, their favorites appear here.'
                }
                columns={[
                  {
                    key: 'item',
                    header: 'Dish',
                    sortValue: (it) => it.item_name,
                    render: (it) => (
                      <div>
                        <div className="font-bold text-slate-900">{it.item_name}</div>
                        <div className="text-xs text-slate-500">
                          {it.category_name || 'Uncategorized'}
                          {it.variant_name ? ` · Variant: ${it.variant_name}` : ''}
                        </div>
                      </div>
                    )
                  },
                  {
                    key: 'qty',
                    header: 'Total Qty',
                    align: 'center',
                    sortValue: (it) => Number(it.total_qty),
                    render: (it) => (
                      <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-800 text-xs font-bold tabular-nums">
                        {it.total_qty}×
                      </span>
                    )
                  },
                  {
                    key: 'orders',
                    header: 'Orders',
                    align: 'center',
                    sortValue: (it) => Number(it.orders_count),
                    render: (it) => (
                      <span className="text-xs font-semibold text-slate-700 tabular-nums">
                        {it.orders_count}
                      </span>
                    )
                  },
                  {
                    key: 'spend',
                    header: 'Total Spend',
                    align: 'right',
                    sortValue: (it) => Number(it.total_spend),
                    render: (it) => (
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatInr(it.total_spend)}
                      </span>
                    )
                  },
                  {
                    key: 'last',
                    header: 'Last Ordered',
                    sortValue: (it) => new Date(it.last_ordered_at || 0).getTime(),
                    render: (it) => (
                      <span className="text-xs text-slate-500">{formatDateIst(it.last_ordered_at)}</span>
                    )
                  }
                ]}
              />
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div className="xl:col-span-8 min-w-0">
                  <ReportChartExplorer
                    reportKey={`customer-items-${customer.id}`}
                    title="Most Ordered Dishes Analytics"
                    dimensions={dishChartDimensions}
                    emptyText="No ordered dishes match the selected date range."
                  />
                </div>
                <div className="xl:col-span-4 min-w-0">
                  <DonutBreakdownChart
                    title="Spend by Category"
                    subtitle="Share of customer dish spend across menu categories"
                    emptyText="No category spend in selected date range."
                    segments={dishCategoryBreakdown.map((c, idx) => ({
                      key: c.category_name,
                      label: c.category_name,
                      value: Number(c.total_spend || 0),
                      sublabel: `${c.dishes_count} dish(es) · ${c.total_qty}×`,
                      color: DISH_CHART_COLORS[idx % DISH_CHART_COLORS.length]
                    }))}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: CUSTOMER ACTIVITY TIMELINE & CALENDAR */}
        {activeTab === 'activity' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white px-4 sm:px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Customer Activity Timeline ({filteredActivityLogs.length}
                  {filteredActivityLogs.length !== activityLogs.length ? ` of ${activityLogs.length}` : ''})
                </h2>
                <p className="text-xs text-slate-500">
                  Unified audit trail across CRM profile updates, orders, KOTs, holds, invoices, and payments
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <DateRangePicker
                  value={activityDateRange}
                  onChange={(next) => {
                    setActivityDateRange(next);
                    if (next.from) {
                      setSelectedCalendarDate(next.from);
                      setActivityCalendarMonth(next.from.slice(0, 7));
                    }
                  }}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter customer activity by date range"
                />
                {(activityDateRange.from || activityDateRange.to) && (
                  <button
                    type="button"
                    onClick={() => setActivityDateRange({ from: '', to: '' })}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <Tabs
              size="sm"
              value={activityViewTab}
              onChange={setActivityViewTab}
              tabs={[
                {
                  id: 'timeline',
                  label: 'Timeline',
                  count: filteredActivityLogs.length,
                  icon: <History className="w-4 h-4" />
                },
                {
                  id: 'calendar',
                  label: 'Calendar',
                  count: activityByDate.size,
                  icon: <Calendar className="w-4 h-4" />
                }
              ]}
            />

            {activityViewTab === 'timeline' ? (
              <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
                {activityLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No activity logs recorded yet for this customer.
                  </div>
                ) : filteredActivityLogs.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5">
                    <div className="text-sm font-bold text-slate-800">
                      No activity in selected date range
                    </div>
                    <p className="text-xs text-slate-500">
                      Adjust or clear the date range filter to view all {activityLogs.length} activity event(s).
                    </p>
                    <button
                      type="button"
                      onClick={() => setActivityDateRange({ from: '', to: '' })}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      Reset Date Filter
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredActivityLogs.map((log) => {
                      const targetOrderId =
                        log.entity_type === 'order' ? log.entity_id : log.metadata?.orderId || null;
                      return (
                        <div
                          key={log.id}
                          className="px-4 sm:px-5 py-3.5 flex flex-wrap items-start justify-between gap-2 hover:bg-slate-50/60"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold uppercase tracking-wide">
                                {String(log.action || '').replace(/_/g, ' ')}
                              </span>
                              <span className="text-xs font-semibold text-slate-700">{log.actor_name}</span>
                              {targetOrderId && (
                                <Link
                                  to={`/app/orders/${targetOrderId}`}
                                  className="text-[11px] font-bold text-orange-600 hover:underline"
                                >
                                  View Order
                                </Link>
                              )}
                            </div>
                            <div className="text-xs sm:text-sm text-slate-800">{log.summary}</div>
                          </div>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                            {formatDateTimeIst(log.created_at)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                {/* Monthly Activity Calendar Grid */}
                <div className="xl:col-span-7 rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
                  <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        {formatMonthTitle(activityCalendarMonth)}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {activeDaysInCalendarMonth} active day(s) this month · Tap any date to inspect events
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActivityCalendarMonth((m) => shiftMonthYm(m, -1))}
                        className="w-8 h-8 inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        aria-label="Previous month"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const today = todayDateInputIst();
                          setCalendarPickedManually(true);
                          setActivityCalendarMonth(today.slice(0, 7));
                          setSelectedCalendarDate(today);
                        }}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivityCalendarMonth((m) => shiftMonthYm(m, 1))}
                        className="w-8 h-8 inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        aria-label="Next month"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="p-3 sm:p-4">
                    <div className="grid grid-cols-7 gap-1.5 mb-2">
                      {CALENDAR_WEEKDAYS.map((wd) => (
                        <div
                          key={wd}
                          className="text-center text-[11px] font-bold uppercase tracking-wider text-slate-400 py-1"
                        >
                          {wd}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {calendarCells.map((cell, idx) => {
                        if (!cell.iso || cell.day === null) {
                          return <div key={`empty-${idx}`} className="min-h-[60px] sm:min-h-[68px]" />;
                        }
                        const dayLogs = activityByDate.get(cell.iso) || [];
                        const isSelected = selectedCalendarDate === cell.iso;
                        const isToday = cell.iso === todayDateInputIst();
                        const hasEvents = dayLogs.length > 0;
                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            onClick={() => {
                              setCalendarPickedManually(true);
                              setSelectedCalendarDate(cell.iso!);
                            }}
                            className={`min-h-[60px] sm:min-h-[68px] p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all ${
                              isSelected
                                ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                                : hasEvents
                                ? 'border-orange-200 bg-orange-50/70 hover:bg-orange-100/70 text-slate-900'
                                : 'border-slate-200/80 bg-white hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className={`text-xs font-bold tabular-nums ${
                                  isToday && !isSelected ? 'text-orange-600 underline underline-offset-2' : ''
                                }`}
                              >
                                {cell.day}
                              </span>
                              {hasEvents && (
                                <span
                                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                                    isSelected
                                      ? 'bg-orange-500 text-white'
                                      : 'bg-orange-600 text-white'
                                  }`}
                                >
                                  {dayLogs.length}
                                </span>
                              )}
                            </div>
                            {hasEvents && (
                              <div
                                className={`text-[10px] font-semibold truncate ${
                                  isSelected ? 'text-slate-200' : 'text-orange-900/80'
                                }`}
                              >
                                {dayLogs.length === 1 ? '1 event' : `${dayLogs.length} events`}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Selected Date Activity Details */}
                <div className="xl:col-span-5 rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {selectedCalendarDate
                          ? formatDateIst(`${selectedCalendarDate}T12:00:00+05:30`)
                          : 'Selected Date'}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {selectedDayLogs.length} activity event(s) on this date
                      </p>
                    </div>
                    {filteredActivityLogs.length > 0 && selectedDayLogs.length === 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const latest = toIstIsoDate(filteredActivityLogs[0].created_at);
                          if (latest) {
                            setSelectedCalendarDate(latest);
                            setActivityCalendarMonth(latest.slice(0, 7));
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 shrink-0"
                      >
                        Jump to Latest
                      </button>
                    )}
                  </div>

                  {selectedDayLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No customer activity recorded on this date.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                      {selectedDayLogs.map((log) => {
                        const targetOrderId =
                          log.entity_type === 'order' ? log.entity_id : log.metadata?.orderId || null;
                        return (
                          <div key={log.id} className="px-4 py-3 space-y-1 hover:bg-slate-50/60">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold uppercase tracking-wide">
                                {String(log.action || '').replace(/_/g, ' ')}
                              </span>
                              <span className="text-[11px] text-slate-400 whitespace-nowrap">
                                {formatDateTimeIst(log.created_at)}
                              </span>
                            </div>
                            <div className="text-xs sm:text-sm text-slate-800">{log.summary}</div>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>By {log.actor_name}</span>
                              {targetOrderId && (
                                <Link
                                  to={`/app/orders/${targetOrderId}`}
                                  className="font-bold text-orange-600 hover:underline"
                                >
                                  View Order →
                                </Link>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hold Orders Settlement Modal */}
      <Modal
        isOpen={settleModal.open}
        onClose={() => setSettleModal((p) => ({ ...p, open: false }))}
        title={
          settleModal.mode === 'selected'
            ? `Settle ${settleModal.targetOrders.length} Selected Hold Order(s)`
            : settleModal.dateRange?.from || settleModal.dateRange?.to
            ? `Settle Filtered Hold Orders — ${customer.name}`
            : `Settle Hold Orders — ${customer.name}`
        }
        size="md"
      >
        <form onSubmit={handleConfirmSettleHolds} className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between font-bold text-slate-900">
              <span>Target Hold Orders ({settleModal.targetOrders.length})</span>
              <span className="text-rose-700 text-sm tabular-nums">{formatInr(settleModal.totalDue)}</span>
            </div>
            <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] text-slate-600 pr-1">
              {settleModal.targetOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between">
                  <span>
                    {o.order_number} ({formatDateIst(o.payment_held_at || o.created_at)})
                  </span>
                  <span className="font-semibold tabular-nums">{formatInr(o.due_amount)}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Payment Method
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'upi', label: 'UPI', icon: <Smartphone className="w-4 h-4" /> },
                  { id: 'cash', label: 'Cash', icon: <Banknote className="w-4 h-4" /> },
                  { id: 'card', label: 'Card', icon: <CreditCard className="w-4 h-4" /> },
                  { id: 'other', label: 'Other', icon: <Wallet className="w-4 h-4" /> }
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSettleMethod(m.id)}
                  className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-colors ${
                    settleMethod === m.id
                      ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700">Settlement Amount (₹)</label>
              <button
                type="button"
                onClick={() => setSettleAmount(settleModal.totalDue.toFixed(2))}
                className="text-[11px] font-bold text-orange-600 hover:underline"
              >
                Full: {formatInr(settleModal.totalDue)}
              </button>
            </div>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={settleModal.totalDue.toFixed(2)}
              required
              value={settleAmount}
              onChange={(e) => setSettleAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold tabular-nums"
            />
            {Number(settleAmount) > 0 && Number(settleAmount) < settleModal.totalDue - 0.01 && (
              <p className="mt-1 text-[11px] text-amber-700">
                Oldest hold orders are settled first; remaining{' '}
                {formatInr(settleModal.totalDue - Number(settleAmount))} stays on hold.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reference / UTR #</label>
              <input
                type="text"
                maxLength={120}
                placeholder="Optional transaction ref"
                value={settleRef}
                onChange={(e) => setSettleRef(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
              <input
                type="text"
                maxLength={300}
                placeholder="e.g. Settled at counter"
                value={settleNotes}
                onChange={(e) => setSettleNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSettleModal((p) => ({ ...p, open: false }))}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={settling}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-50"
            >
              {settling ? 'Settling...' : `Confirm Settlement`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Customer Modal */}
      <Modal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit Customer — ${customer.name}`}
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  editErrors.name ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {editErrors.name && <p className="mt-1 text-xs text-red-600">{editErrors.name}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone / Mobile *</label>
              <input
                type="tel"
                required
                value={editForm.phone}
                onChange={(e) =>
                  setEditForm({ ...editForm, phone: sanitizePhoneInput(e.target.value) })
                }
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  editErrors.phone ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {editErrors.phone && <p className="mt-1 text-xs text-red-600">{editErrors.phone}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  editErrors.email ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {editErrors.email && <p className="mt-1 text-xs text-red-600">{editErrors.email}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                maxLength={15}
                value={editForm.gstin}
                onChange={(e) => setEditForm({ ...editForm, gstin: e.target.value.toUpperCase() })}
                className={`w-full rounded-xl border px-3 py-2 text-sm font-mono uppercase ${
                  editErrors.gstin ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {editErrors.gstin && <p className="mt-1 text-xs text-red-600">{editErrors.gstin}</p>}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Delivery Address</label>
            <textarea
              rows={2}
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Tags</label>
            <input
              type="text"
              value={editForm.tags}
              onChange={(e) => setEditForm({ ...editForm, tags: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {QUICK_TAGS.map((tag) => {
                const selected = editForm.tags
                  .split(',')
                  .map((s) => s.trim().toLowerCase())
                  .includes(tag.toLowerCase());
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleEditTag(tag)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      selected
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Customer Notes</label>
            <textarea
              rows={2}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={editForm.isActive}
              onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
            />
            <span>Active Customer Profile</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editSubmitting}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {editSubmitting ? 'Saving...' : 'Update Customer'}
            </button>
          </div>
        </form>
      </Modal>

      <RecordPaymentModal
        invoice={paymentTarget}
        enableSplitPayments={publicConfig?.features.enableSplitPayments !== false}
        allowHold={
          activeTab !== 'hold' &&
          paymentTarget?.status !== 'partially_paid' &&
          Number(paymentTarget?.paid_amount || 0) <= 0.009
        }
        defaultPaymentMethod={session?.tenant?.posSettings?.defaultPaymentMethod || 'upi'}
        onClose={() => setPaymentTarget(null)}
        onPreviewBill={(inv) => setPrintState({ open: true, docType: 'invoice', data: inv })}
        onSuccess={async () => {
          setPaymentTarget(null);
          await loadCustomer(true);
        }}
        onHold={async () => {
          setPaymentTarget(null);
          await loadCustomer(true);
        }}
      />

      <PrintPreviewModal
        isOpen={printState.open}
        onClose={() => setPrintState({ open: false, docType: 'invoice', data: null })}
        docType={printState.docType}
        data={printState.data}
        defaultPaperWidth={publicConfig?.printing.defaultPaperWidth}
      />
    </AppLayout>
  );
}
