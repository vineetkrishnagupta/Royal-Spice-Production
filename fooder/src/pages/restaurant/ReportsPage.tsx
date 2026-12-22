import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  ChefHat,
  Clock,
  CreditCard,
  Download,
  Filter,
  Grid2x2,
  IndianRupee,
  Percent,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Table as TableIcon,
  Users,
  UtensilsCrossed,
  XCircle
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { DateRangePicker } from '../../components/ui/DateRangePicker';
import { ReportsSkeleton } from '../../components/ui/StateViews';
import { Tabs } from '../../components/ui/Tabs';
import {
  DonutBreakdownChart,
  RankedBarListCard,
  ReportBarChartCard
} from '../../components/dashboard/DashboardCharts';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateTimeIst, formatInr, todayDateInputIst } from '../../utils/format';

type ReportTab =
  | 'sales'
  | 'hourly'
  | 'orders'
  | 'items'
  | 'payments'
  | 'taxes'
  | 'discounts'
  | 'cancellations'
  | 'cashiers'
  | 'kitchen'
  | 'tables'
  | 'customers'
  | 'audit';

interface FilterOptionsPayload {
  categories: Array<{ id: string; name: string }>;
  staff: Array<{ id: string; full_name: string; username: string }>;
  stations: string[];
  floorSections: string[];
  auditActions: string[];
}

type ReportGroup = 'all' | 'sales_orders' | 'finance_tax' | 'operations';

interface ReportCardMeta {
  id: ReportTab;
  group: Exclude<ReportGroup, 'all'>;
  category: string;
  title: string;
  description: string;
  hasCharts: boolean;
  icon: React.ReactNode;
  accentClass: string;
  permission?: string;
}

const REPORT_CARDS: ReportCardMeta[] = [
  {
    id: 'sales',
    group: 'sales_orders',
    category: 'Sales',
    title: 'Sales Summary',
    description: 'View gross sales, net taxable totals, GST, discounts, and channel revenue split.',
    hasCharts: true,
    icon: <BarChart3 className="w-4 h-4" />,
    accentClass: 'bg-orange-50 text-orange-600'
  },
  {
    id: 'hourly',
    group: 'sales_orders',
    category: 'Peak Traffic',
    title: 'Hourly Rush',
    description: 'Analyze hour-by-hour sales curve, guest footfall, and busiest dining time slots.',
    hasCharts: true,
    icon: <Clock className="w-4 h-4" />,
    accentClass: 'bg-amber-50 text-amber-600'
  },
  {
    id: 'orders',
    group: 'sales_orders',
    category: 'Orders',
    title: 'Orders & Channels',
    description: 'Browse full order ledger across Dine-In, Takeaway, Delivery, payment modes, and dues.',
    hasCharts: false,
    icon: <Receipt className="w-4 h-4" />,
    accentClass: 'bg-blue-50 text-blue-600'
  },
  {
    id: 'items',
    group: 'sales_orders',
    category: 'Menu',
    title: 'Items & Categories',
    description: 'Track item-wise quantity sold, category revenue, diet mix, and GST.',
    hasCharts: true,
    icon: <UtensilsCrossed className="w-4 h-4" />,
    accentClass: 'bg-emerald-50 text-emerald-600'
  },
  {
    id: 'payments',
    group: 'finance_tax',
    category: 'Payments',
    title: 'Payment Summary',
    description: 'View collections split across UPI, Cash, Card, digital share, and full transactions.',
    hasCharts: true,
    icon: <CreditCard className="w-4 h-4" />,
    accentClass: 'bg-indigo-50 text-indigo-600'
  },
  {
    id: 'taxes',
    group: 'finance_tax',
    category: 'Taxes',
    title: 'GST Tax Summary',
    description: 'Inspect GST collected across 0%–28% tax slabs with CGST, SGST, and IGST breakup.',
    hasCharts: true,
    icon: <Percent className="w-4 h-4" />,
    accentClass: 'bg-violet-50 text-violet-600'
  },
  {
    id: 'discounts',
    group: 'finance_tax',
    category: 'Discounts',
    title: 'Discount Ledger',
    description: 'Audit bill-level and item-level discounts granted by staff, type, and reason.',
    hasCharts: false,
    icon: <Award className="w-4 h-4" />,
    accentClass: 'bg-teal-50 text-teal-600'
  },
  {
    id: 'cancellations',
    group: 'finance_tax',
    category: 'Refunds & Voids',
    title: 'Cancellations & Refunds',
    description: 'Review cancelled orders, issued customer refunds, and voided kitchen items.',
    hasCharts: false,
    icon: <XCircle className="w-4 h-4" />,
    accentClass: 'bg-rose-50 text-rose-600'
  },
  {
    id: 'cashiers',
    group: 'operations',
    category: 'Staff',
    title: 'Staff Performance',
    description: 'Compare cashier collections across Cash, UPI, Card, invoice count, and avg bill.',
    hasCharts: true,
    icon: <Users className="w-4 h-4" />,
    accentClass: 'bg-sky-50 text-sky-600'
  },
  {
    id: 'kitchen',
    group: 'operations',
    category: 'Kitchen & KOT',
    title: 'Kitchen & KOT Log',
    description: 'Monitor kitchen station ticket load, average prep time, and complete KOT history.',
    hasCharts: false,
    icon: <ChefHat className="w-4 h-4" />,
    accentClass: 'bg-orange-50 text-orange-600'
  },
  {
    id: 'tables',
    group: 'operations',
    category: 'Tables',
    title: 'Table Performance',
    description: 'Evaluate revenue, guest turnover, average bill, and section split per dining table.',
    hasCharts: true,
    icon: <Grid2x2 className="w-4 h-4" />,
    accentClass: 'bg-emerald-50 text-emerald-600'
  },
  {
    id: 'customers',
    group: 'operations',
    category: 'Customers',
    title: 'Customer Summary',
    description: 'Analyze customer visit frequency, total spend, repeat visits, and pending balances.',
    hasCharts: false,
    icon: <ShoppingBag className="w-4 h-4" />,
    accentClass: 'bg-cyan-50 text-cyan-600'
  },
  {
    id: 'audit',
    group: 'operations',
    category: 'Security',
    title: 'Audit Logs',
    description: 'Inspect immutable event logs across orders, billing, KOTs, payments, and refunds.',
    hasCharts: false,
    icon: <Activity className="w-4 h-4" />,
    accentClass: 'bg-slate-100 text-slate-700',
    permission: 'audit:view'
  }
];

const REPORT_GROUP_LABELS: Array<{ id: ReportGroup; label: string }> = [
  { id: 'all', label: 'All Reports' },
  { id: 'sales_orders', label: 'Sales & Orders' },
  { id: 'finance_tax', label: 'Taxes, Payments & Refunds' },
  { id: 'operations', label: 'Staff, Kitchen & CRM' }
];

const REPORT_PAGE_SIZES = [10, 25, 50, 100, 250, 500];

const CHANNEL_COLOR: Record<string, string> = {
  dine_in: '#10b981',
  takeaway: '#3b82f6',
  delivery: '#f97316'
};

const CHANNEL_LABEL: Record<string, string> = {
  dine_in: 'Dine-In',
  takeaway: 'Takeaway',
  delivery: 'Delivery'
};

const PAYMENT_COLOR: Record<string, string> = {
  upi: '#10b981',
  cash: '#3b82f6',
  card: '#8b5cf6',
  other: '#f59e0b'
};

const STATUS_COLOR: Record<string, string> = {
  paid: '#10b981',
  billed: '#3b82f6',
  partially_paid: '#f59e0b',
  placed: '#6366f1',
  preparing: '#f97316',
  ready: '#14b8a6',
  served: '#0ea5e9',
  draft: '#94a3b8',
  cancelled: '#ef4444'
};

const KOT_STATUS_COLOR: Record<string, string> = {
  new: '#ef4444',
  preparing: '#f59e0b',
  ready: '#10b981',
  completed: '#3b82f6',
  cancelled: '#64748b'
};

const DIET_COLOR: Record<string, string> = {
  veg: '#16a34a',
  non_veg: '#dc2626',
  egg: '#f59e0b'
};

const PALETTE_COLORS = ['#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6'];

function KpiCard({
  label,
  value,
  sub,
  tone = 'slate',
  icon
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'slate' | 'emerald' | 'orange' | 'rose' | 'blue';
  icon?: React.ReactNode;
}) {
  const valueTone =
    tone === 'emerald'
      ? 'text-emerald-700'
      : tone === 'orange'
      ? 'text-orange-700'
      : tone === 'rose'
      ? 'text-rose-700'
      : tone === 'blue'
      ? 'text-blue-700'
      : 'text-slate-900';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-400">
        <span className="truncate">{label}</span>
        {icon}
      </div>
      <div className={`text-xl font-extrabold mt-1 tabular-nums truncate ${valueTone}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500 mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

export function ReportsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canExport = hasPermission('reports:export');
  const today = todayDateInputIst();

  const availableCards = useMemo(
    () => REPORT_CARDS.filter((c) => !c.permission || hasPermission(c.permission)),
    [hasPermission]
  );

  const reqReport = searchParams.get('report');
  const activeReportMeta = useMemo(
    () => availableCards.find((c) => c.id === reqReport) || null,
    [availableCards, reqReport]
  );
  const tab: ReportTab = activeReportMeta ? activeReportMeta.id : 'sales';
  const reqView = searchParams.get('view');
  const viewTab: 'table' | 'charts' = reqView === 'charts' ? 'charts' : 'table';
  const setViewTab = (nextView: 'table' | 'charts') => {
    const next = new URLSearchParams(searchParams);
    if (nextView === 'table') next.delete('view');
    else next.set('view', nextView);
    setSearchParams(next, { replace: true });
  };

  const [hubSearch, setHubSearch] = useState('');
  const [hubGroup, setHubGroup] = useState<ReportGroup>('all');

  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [groupBy, setGroupBy] = useState<'hour' | 'day' | 'week' | 'month'>('day');

  // All-type report filters
  const [orderType, setOrderType] = useState('all');
  const [orderStatus, setOrderStatus] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [foodType, setFoodType] = useState('all');
  const [staffId, setStaffId] = useState('all');
  const [stationName, setStationName] = useState('all');
  const [floorSection, setFloorSection] = useState('all');
  const [taxMode, setTaxMode] = useState('all');
  const [discountType, setDiscountType] = useState('all');
  const [kotStatus, setKotStatus] = useState('all');
  const [auditAction, setAuditAction] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [filterOptions, setFilterOptions] = useState<FilterOptionsPayload>({
    categories: [],
    staff: [],
    stations: [],
    floorSections: [],
    auditActions: []
  });

  const [loading, setLoading] = useState(() => Boolean(reqReport));
  const [payload, setPayload] = useState<any>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput.trim()), 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!activeReportMeta) return;
    api
      .get<FilterOptionsPayload>('/reports/filter-options')
      .then((opts) => {
        if (opts) setFilterOptions(opts);
      })
      .catch(() => {});
  }, [activeReportMeta]);

  const buildReportPath = useCallback(
    (reportId: ReportTab) => {
      const params = new URLSearchParams();
      params.set('from', from);
      params.set('to', to);
      params.set('limit', '500');

      if (reportId === 'sales') params.set('groupBy', groupBy);
      if (orderType !== 'all') params.set('orderType', orderType);
      if (orderStatus !== 'all') params.set('orderStatus', orderStatus);
      if (paymentMethod !== 'all') params.set('paymentMethod', paymentMethod);
      if (categoryId !== 'all') params.set('categoryId', categoryId);
      if (foodType !== 'all') params.set('foodType', foodType);
      if (staffId !== 'all') params.set('staffId', staffId);
      if (stationName !== 'all') params.set('stationName', stationName);
      if (floorSection !== 'all') params.set('floorSection', floorSection);
      if (taxMode !== 'all') params.set('taxMode', taxMode);
      if (discountType !== 'all') params.set('discountType', discountType);
      if (kotStatus !== 'all') params.set('kotStatus', kotStatus);
      if (auditAction !== 'all') params.set('action', auditAction);
      if (searchQuery) params.set('search', searchQuery);

      const routeName = reportId === 'audit' ? 'audit-logs' : reportId;
      return `/reports/${routeName}?${params.toString()}`;
    },
    [
      from,
      to,
      groupBy,
      orderType,
      orderStatus,
      paymentMethod,
      categoryId,
      foodType,
      staffId,
      stationName,
      floorSection,
      taxMode,
      discountType,
      kotStatus,
      auditAction,
      searchQuery
    ]
  );

  const endpointPath = useMemo(() => buildReportPath(tab), [buildReportPath, tab]);

  const loadReport = useCallback(async () => {
    if (!activeReportMeta) {
      setLoading(false);
      return;
    }
    const cached = api.peek<any>(endpointPath);
    if (cached) {
      setPayload(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const fresh = await api.get<any>(endpointPath);
      setPayload(fresh);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load report', 'error');
      if (!cached) setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [activeReportMeta, endpointPath, showToast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const openReport = (id: ReportTab, replaceHistory = false) => {
    const next = new URLSearchParams(searchParams);
    next.set('report', id);
    next.delete('view');
    setSearchParams(next, { replace: replaceHistory });
  };

  const closeReport = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('report');
    next.delete('view');
    setSearchParams(next);
  };

  const prefetchReport = (id: ReportTab) => {
    api.prefetch(buildReportPath(id));
    api.prefetch('/reports/filter-options');
  };

  const handleExportCsv = async () => {
    try {
      const sep = endpointPath.includes('?') ? '&' : '?';
      await api.downloadCsv(`${endpointPath}${sep}export=csv`, `${tab}-report-${from}-to-${to}.csv`);
      showToast('CSV exported successfully', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'CSV export failed', 'error');
    }
  };

  const resetAllFilters = () => {
    setOrderType('all');
    setOrderStatus('all');
    setPaymentMethod('all');
    setCategoryId('all');
    setFoodType('all');
    setStaffId('all');
    setStationName('all');
    setFloorSection('all');
    setTaxMode('all');
    setDiscountType('all');
    setKotStatus('all');
    setAuditAction('all');
    setSearchInput('');
    setSearchQuery('');
  };

  const activeFilterCount = [
    orderType !== 'all',
    orderStatus !== 'all',
    paymentMethod !== 'all',
    categoryId !== 'all',
    foodType !== 'all',
    staffId !== 'all',
    stationName !== 'all',
    floorSection !== 'all',
    taxMode !== 'all',
    discountType !== 'all',
    kotStatus !== 'all',
    auditAction !== 'all',
    Boolean(searchQuery)
  ].filter(Boolean).length;

  const filteredHubCards = useMemo(() => {
    const q = hubSearch.trim().toLowerCase();
    return availableCards.filter((card) => {
      if (hubGroup !== 'all' && card.group !== hubGroup) return false;
      if (!q) return true;
      return (
        card.title.toLowerCase().includes(q) ||
        card.category.toLowerCase().includes(q) ||
        card.description.toLowerCase().includes(q)
      );
    });
  }, [availableCards, hubGroup, hubSearch]);

  // Which filters make sense for the active report tab
  const showOrderTypeFilter = !['tables', 'audit'].includes(tab);
  const showOrderStatusFilter = ['sales', 'orders', 'tables'].includes(tab);
  const showPaymentMethodFilter = ['sales', 'hourly', 'orders', 'payments', 'cancellations', 'cashiers'].includes(tab);
  const showCategoryFilter = ['items', 'taxes'].includes(tab);
  const showDietFilter = ['items', 'taxes'].includes(tab);
  const showStationFilter = ['items', 'kitchen'].includes(tab);
  const showKotStatusFilter = tab === 'kitchen';
  const showFloorFilter = ['sales', 'hourly', 'orders', 'tables'].includes(tab);
  const showTaxModeFilter = ['sales', 'orders', 'taxes'].includes(tab);
  const showDiscountTypeFilter = tab === 'discounts';
  const showStaffFilter = !['tables', 'customers'].includes(tab);
  const showAuditActionFilter = tab === 'audit';
  const countFmt = (n: number) => `${Math.round(n)}`;

  // Derived data safely typed for every report tab
  const salesRows: any[] = Array.isArray(payload) ? payload : payload?.rows || [];
  const salesChannels: any[] = payload?.channelBreakdown || [];
  const salesSummary = payload?.summary || {};

  const hourlyRows: any[] = Array.isArray(payload) ? payload : [];

  const orderRows: any[] = payload?.rows || [];
  const orderChannels: any[] = payload?.channelBreakdown || [];
  const orderStatuses: any[] = payload?.statusBreakdown || [];

  const itemRows: any[] = payload?.items || [];
  const categoryRows: any[] = payload?.categories || [];
  const dietRows: any[] = payload?.foodTypeBreakdown || [];

  const paymentMethods: any[] = payload?.methods || [];
  const paymentTxRows: any[] = payload?.transactions || [];
  const paymentTrendRows: any[] = payload?.dailyTrend || [];

  const taxSlabs: any[] = payload?.slabs || (Array.isArray(payload) ? payload : []);
  const taxModes: any[] = payload?.taxModeBreakdown || [];

  const discountRows: any[] = Array.isArray(payload) ? payload : payload?.rows || [];
  const discountByType: any[] = payload?.byType || [];

  const cancelledOrderRows: any[] = payload?.cancelledOrders || [];
  const refundRows: any[] = payload?.refunds || [];
  const voidedItemRows: any[] = payload?.voidedItems || [];
  const refundByMethod: any[] = payload?.refundByMethod || [];

  const cashierRows: any[] = Array.isArray(payload) ? payload : [];

  const kitchenStations: any[] = payload?.stations || [];
  const kitchenStatus: any[] = payload?.statusBreakdown || [];
  const kitchenTickets: any[] = payload?.tickets || [];

  const tableRows: any[] = payload?.rows || [];
  const floorSummary: any[] = payload?.floorSummary || [];

  const customerRows: any[] = payload?.rows || [];
  const customerSplit: any[] = payload?.customerSplit || [];

  const auditRows: any[] = payload?.items || [];
  const auditBreakdown: any[] = payload?.actionBreakdown || [];

  return (
    <AppLayout title={activeReportMeta ? activeReportMeta.title : 'Reports'}>
      {!activeReportMeta ? (
        <div className="space-y-5 animate-ui-fade">
          {/* Hub Header & Quick Filter Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">Reports Directory</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick a report card below to view detailed tables, visual analytics, filters, and CSV exports.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1 sm:flex-none sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={hubSearch}
                  onChange={(e) => setHubSearch(e.target.value)}
                  placeholder="Search reports (Sales, GST, KOT...)"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Group Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {REPORT_GROUP_LABELS.map((grp) => {
              const active = hubGroup === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() => setHubGroup(grp.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {grp.label}
                </button>
              );
            })}
          </div>

          {/* Categorized Report Cards Grid */}
          {filteredHubCards.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2 shadow-sm">
              <div className="text-sm font-bold text-slate-900">No reports match &ldquo;{hubSearch}&rdquo;</div>
              <button
                type="button"
                onClick={() => {
                  setHubSearch('');
                  setHubGroup('all');
                }}
                className="text-xs font-semibold text-orange-600 hover:underline"
              >
                Show all reports
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredHubCards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => openReport(card.id)}
                  onMouseEnter={() => prefetchReport(card.id)}
                  className="group bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm hover:border-orange-300 hover:shadow-md transition-all text-left flex flex-col gap-3.5"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.accentClass}`}
                      >
                        {card.icon}
                      </span>
                      <span className="text-sm font-bold text-slate-900 truncate">{card.category}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0">
                      Table & Charts
                    </span>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 group-hover:border-orange-300 p-3.5 transition-colors flex-1 flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                        {card.title}
                      </span>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-orange-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">{card.description}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
      <div className="space-y-4">
        {/* Selected Report Command Header + Toolbar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={closeReport}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-700 hover:bg-slate-100 shrink-0"
                title="Back to All Reports"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>All Reports</span>
              </button>
              <span
                className={`w-9 h-9 rounded-xl hidden sm:flex items-center justify-center shrink-0 ${activeReportMeta.accentClass}`}
              >
                {activeReportMeta.icon}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                    {activeReportMeta.title}
                  </h2>
                  <span className="hidden md:inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                    {activeReportMeta.category}
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate">{activeReportMeta.description}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={tab}
                onChange={(e) => openReport(e.target.value as ReportTab, true)}
                aria-label="Switch Report"
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                {availableCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.category}: {c.title}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={loadReport}
                title="Refresh report"
                aria-label="Refresh report"
                className="p-2 rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>

              {canExport && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <DateRangePicker
                value={{ from, to }}
                onChange={({ from: f, to: t }) => {
                  if (f && t) {
                    setFrom(f);
                    setTo(t);
                  }
                }}
                align="left"
                size="sm"
                ariaLabel="Select report date range"
              />

              {tab === 'sales' && (
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as any)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-medium bg-white"
                  aria-label="Time Grouping"
                >
                  <option value="hour">Group: By Hour</option>
                  <option value="day">Group: By Day</option>
                  <option value="week">Group: By Week</option>
                  <option value="month">Group: By Month</option>
                </select>
              )}

              <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search order #, item, guest, staff..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                  showFilters || activeFilterCount > 0
                    ? 'border-orange-300 bg-orange-50 text-orange-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                Filters
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-bold leading-none">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              )}
            </div>
          </div>

          {showFilters && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
              {showOrderTypeFilter && (
                <select
                  value={orderType}
                  onChange={(e) => setOrderType(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Order Type Filter"
                >
                  <option value="all">Channel: All Orders</option>
                  <option value="dine_in">Dine-In</option>
                  <option value="takeaway">Takeaway</option>
                  <option value="delivery">Delivery</option>
                </select>
              )}

              {showOrderStatusFilter && (
                <select
                  value={orderStatus}
                  onChange={(e) => setOrderStatus(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Order Status Filter"
                >
                  <option value="all">Status: All</option>
                  <option value="paid">Paid / Settled</option>
                  <option value="open">Open / Pending Due</option>
                  <option value="billed">Billed</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              )}

              {showPaymentMethodFilter && (
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Payment Mode Filter"
                >
                  <option value="all">Payment: All Modes</option>
                  <option value="upi">UPI / QR</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="other">Other / Wallet</option>
                </select>
              )}

              {showCategoryFilter && (
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Menu Category Filter"
                >
                  <option value="all">Category: All</option>
                  {filterOptions.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}

              {showDietFilter && (
                <select
                  value={foodType}
                  onChange={(e) => setFoodType(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Diet Preference Filter"
                >
                  <option value="all">Diet: All Types</option>
                  <option value="veg">Veg</option>
                  <option value="non_veg">Non-Veg</option>
                  <option value="egg">Egg</option>
                </select>
              )}

              {showStationFilter && (
                <select
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Kitchen Station Filter"
                >
                  <option value="all">Kitchen Station: All</option>
                  {filterOptions.stations.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}

              {showKotStatusFilter && (
                <select
                  value={kotStatus}
                  onChange={(e) => setKotStatus(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="KOT Stage Filter"
                >
                  <option value="all">KOT Stage: All</option>
                  <option value="new">New</option>
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              )}

              {showFloorFilter && (
                <select
                  value={floorSection}
                  onChange={(e) => setFloorSection(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Floor Section Filter"
                >
                  <option value="all">Floor Section: All</option>
                  {filterOptions.floorSections.map((fl) => (
                    <option key={fl} value={fl}>
                      {fl}
                    </option>
                  ))}
                </select>
              )}

              {showTaxModeFilter && (
                <select
                  value={taxMode}
                  onChange={(e) => setTaxMode(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="GST Mode Filter"
                >
                  <option value="all">Tax Mode: All</option>
                  <option value="cgst_sgst">CGST + SGST (Intra-State)</option>
                  <option value="igst">IGST (Inter-State)</option>
                </select>
              )}

              {showDiscountTypeFilter && (
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Discount Type Filter"
                >
                  <option value="all">Discount Type: All</option>
                  <option value="percent">Percent (%)</option>
                  <option value="fixed">Flat Fixed (₹)</option>
                  <option value="none">Item-Only Discount</option>
                </select>
              )}

              {showStaffFilter && (
                <select
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Staff Filter"
                >
                  <option value="all">Staff / Cashier: All</option>
                  {filterOptions.staff.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.full_name} (@{st.username})
                    </option>
                  ))}
                </select>
              )}

              {showAuditActionFilter && (
                <select
                  value={auditAction}
                  onChange={(e) => setAuditAction(e.target.value)}
                  className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  aria-label="Audit Action Filter"
                >
                  <option value="all">Audit Action: All</option>
                  {filterOptions.auditActions.map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* ==================== ALL REPORT VIEWS OR MATCHING SKELETON ==================== */}
        {loading && !payload ? (
          <ReportsSkeleton />
        ) : (
          <div className="space-y-4">
            {/* SECTION 0: REPORT KPI SUMMARY CARDS */}
            {tab === 'sales' && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <KpiCard
                  label="Gross Sales"
                  value={formatInr(salesSummary.grossSales || 0)}
                  sub={`Net Taxable: ${formatInr(salesSummary.taxable || 0)}`}
                  tone="orange"
                  icon={<IndianRupee className="w-4 h-4 text-orange-600" />}
                />
                <KpiCard
                  label="Orders & Guests"
                  value={`${salesSummary.orders || 0} orders`}
                  sub={`${salesSummary.guests || 0} guests · Avg ${formatInr(salesSummary.avgOrderValue || 0)}`}
                  icon={<Receipt className="w-4 h-4 text-blue-600" />}
                />
                <KpiCard
                  label="Collected vs Due"
                  value={formatInr(salesSummary.paidTotal || 0)}
                  sub={`Due: ${formatInr(salesSummary.dueTotal || 0)} · Cancelled: ${salesSummary.cancelledOrders || 0}`}
                  tone="emerald"
                  icon={<CreditCard className="w-4 h-4 text-emerald-600" />}
                />
                <KpiCard
                  label="GST & Discounts"
                  value={formatInr(salesSummary.taxAmount || 0)}
                  sub={`Discounts: ${formatInr(salesSummary.discount || 0)}`}
                />
              </div>
            )}

            {tab === 'hourly' && (() => {
              const totOrders = hourlyRows.reduce((s, r) => s + Number(r.orders || 0), 0);
              const totGuests = hourlyRows.reduce((s, r) => s + Number(r.guests || 0), 0);
              const totSales = hourlyRows.reduce((s, r) => s + Number(r.gross_sales || 0), 0);
              const peak = hourlyRows.reduce(
                (best, cur) => (Number(cur.gross_sales || 0) > Number(best?.gross_sales || 0) ? cur : best),
                hourlyRows[0] || null
              );
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard
                    label="Peak Hour Slot"
                    value={peak ? peak.hour_label : '—'}
                    sub={peak ? `${formatInr(peak.gross_sales)} (${peak.orders} orders)` : 'No peak data'}
                    tone="orange"
                    icon={<Clock className="w-4 h-4 text-orange-600" />}
                  />
                  <KpiCard label="Total Orders" value={totOrders} sub={`${hourlyRows.length} active hour(s)`} />
                  <KpiCard label="Guests Served" value={totGuests} sub="Non-cancelled orders" />
                  <KpiCard
                    label="Total Gross Sales"
                    value={formatInr(totSales)}
                    sub={`Avg Ticket: ${formatInr(totOrders > 0 ? totSales / totOrders : 0)}`}
                    tone="emerald"
                  />
                </div>
              );
            })()}

            {tab === 'orders' && (() => {
              const nonCancelled = orderRows.filter((o) => o.status !== 'cancelled');
              const totBilled = nonCancelled.reduce((s, r) => s + Number(r.grand_total || 0), 0);
              const totPaid = nonCancelled.reduce((s, r) => s + Number(r.paid_amount || 0), 0);
              const totDue = nonCancelled.reduce((s, r) => s + Number(r.due_amount || 0), 0);
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Orders Listed" value={orderRows.length} sub={`${nonCancelled.length} active/paid`} />
                  <KpiCard label="Total Billed" value={formatInr(totBilled)} tone="orange" />
                  <KpiCard label="Amount Collected" value={formatInr(totPaid)} tone="emerald" />
                  <KpiCard label="Pending Due" value={formatInr(totDue)} tone={totDue > 0 ? 'rose' : 'slate'} />
                </div>
              );
            })()}

            {tab === 'items' && (() => {
              const totalQty = itemRows.reduce((s, r) => s + Number(r.quantity || 0), 0);
              const totalSales = itemRows.reduce((s, r) => s + Number(r.total_sales || 0), 0);
              const topItem = itemRows[0];
              const topCat = categoryRows[0];
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Items Sold (SKUs)" value={itemRows.length} sub={`${categoryRows.length} categories`} />
                  <KpiCard label="Total Units Sold" value={totalQty} tone="blue" />
                  <KpiCard label="Item Sales Revenue" value={formatInr(totalSales)} tone="orange" />
                  <KpiCard
                    label="Best Seller"
                    value={topItem ? topItem.item_name : '—'}
                    sub={topCat ? `Top Category: ${topCat.category_name}` : ''}
                  />
                </div>
              );
            })()}

            {tab === 'payments' && (() => {
              const totCollected = paymentMethods.reduce((s, r) => s + Number(r.total_amount || 0), 0);
              const totTx = paymentMethods.reduce((s, r) => s + Number(r.transactions || 0), 0);
              const topMode = paymentMethods[0];
              const digitalAmt = paymentMethods
                .filter((p) => ['upi', 'card'].includes(p.payment_method))
                .reduce((s, p) => s + Number(p.total_amount || 0), 0);
              const digitalPct = totCollected > 0 ? Math.round((digitalAmt / totCollected) * 100) : 0;
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Total Collected" value={formatInr(totCollected)} tone="emerald" />
                  <KpiCard label="Completed Transactions" value={totTx} />
                  <KpiCard
                    label="Top Payment Mode"
                    value={topMode ? String(topMode.payment_method).toUpperCase() : '—'}
                    sub={topMode ? formatInr(topMode.total_amount) : ''}
                  />
                  <KpiCard label="Digital Share (UPI+Card)" value={`${digitalPct}%`} sub={formatInr(digitalAmt)} tone="blue" />
                </div>
              );
            })()}

            {tab === 'taxes' && (() => {
              const taxable = taxSlabs.reduce((s, r) => s + Number(r.taxable_amount || 0), 0);
              const cgst = taxSlabs.reduce((s, r) => s + Number(r.cgst_amount || 0), 0);
              const sgst = taxSlabs.reduce((s, r) => s + Number(r.sgst_amount || 0), 0);
              const igst = taxSlabs.reduce((s, r) => s + Number(r.igst_amount || 0), 0);
              const totalGst = taxSlabs.reduce((s, r) => s + Number(r.total_tax || 0), 0);
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Total Taxable Value" value={formatInr(taxable)} />
                  <KpiCard label="Total CGST" value={formatInr(cgst)} tone="blue" />
                  <KpiCard label="Total SGST" value={formatInr(sgst)} tone="emerald" />
                  <KpiCard label="Total GST Liability" value={formatInr(totalGst)} sub={`IGST: ${formatInr(igst)}`} tone="orange" />
                </div>
              );
            })()}

            {tab === 'discounts' && (() => {
              const totDisc = discountRows.reduce((s, r) => s + Number(r.discount_amount || 0), 0);
              const billDisc = discountRows.reduce((s, r) => s + Number(r.bill_discount_total || 0), 0);
              const itemDisc = discountRows.reduce((s, r) => s + Number(r.item_discount_total || 0), 0);
              const totGrand = discountRows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Discounted Orders" value={discountRows.length} />
                  <KpiCard label="Total Discounts" value={formatInr(totDisc)} tone="emerald" />
                  <KpiCard label="Bill vs Item Disc" value={formatInr(billDisc)} sub={`Item Discounts: ${formatInr(itemDisc)}`} />
                  <KpiCard label="Final Billed Value" value={formatInr(totGrand)} tone="orange" />
                </div>
              );
            })()}

            {tab === 'cancellations' && (() => {
              const cancelAmt = cancelledOrderRows.reduce((s, r) => s + Number(r.grand_total || 0), 0);
              const refundAmt = refundRows.reduce((s, r) => s + Number(r.amount || 0), 0);
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Cancelled Orders" value={cancelledOrderRows.length} sub={formatInr(cancelAmt)} tone="rose" />
                  <KpiCard label="Issued Refunds" value={refundRows.length} sub={formatInr(refundAmt)} tone="rose" />
                  <KpiCard label="Voided KOT Items" value={voidedItemRows.length} sub="Cancelled mid-order items" />
                  <KpiCard label="Total Leakage" value={formatInr(cancelAmt + refundAmt)} tone="orange" />
                </div>
              );
            })()}

            {tab === 'cashiers' && (() => {
              const totCollected = cashierRows.reduce((s, r) => s + Number(r.total_collected || 0), 0);
              const totInv = cashierRows.reduce((s, r) => s + Number(r.invoice_count || 0), 0);
              const topCashier = cashierRows[0];
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Cashiers Active" value={cashierRows.length} />
                  <KpiCard label="Total Collected" value={formatInr(totCollected)} tone="emerald" />
                  <KpiCard label="Invoices Settled" value={totInv} />
                  <KpiCard label="Top Collector" value={topCashier ? topCashier.cashier_name : '—'} sub={topCashier ? formatInr(topCashier.total_collected) : ''} tone="orange" />
                </div>
              );
            })()}

            {tab === 'kitchen' && (() => {
              const totKots = kitchenStations.reduce((s, r) => s + Number(r.total_kots || 0), 0);
              const activeKots = kitchenStations.reduce((s, r) => s + Number(r.active_kots || 0), 0);
              const completedKots = kitchenStations.reduce((s, r) => s + Number(r.completed_kots || 0), 0);
              const totItems = kitchenStations.reduce((s, r) => s + Number(r.items_count || 0), 0);
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Total KOT Tickets" value={totKots} sub={`${kitchenStations.length} active station(s)`} icon={<ChefHat className="w-4 h-4 text-orange-600" />} />
                  <KpiCard label="In Kitchen Queue" value={activeKots} sub="New + Preparing" tone={activeKots > 0 ? 'orange' : 'slate'} />
                  <KpiCard label="Ready / Completed" value={completedKots} tone="emerald" />
                  <KpiCard label="Total Items Fired" value={totItems} tone="blue" />
                </div>
              );
            })()}

            {tab === 'tables' && (() => {
              const totOrders = tableRows.reduce((s, r) => s + Number(r.orders_count || 0), 0);
              const totGuests = tableRows.reduce((s, r) => s + Number(r.guests_count || 0), 0);
              const totSales = tableRows.reduce((s, r) => s + Number(r.gross_sales || 0), 0);
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Floor Tables" value={tableRows.length} sub={`${floorSummary.length} section(s)`} />
                  <KpiCard label="Dine-In Orders" value={totOrders} sub={`${totGuests} guests seated`} tone="blue" />
                  <KpiCard label="Table Revenue" value={formatInr(totSales)} tone="orange" />
                  <KpiCard
                    label="Top Revenue Table"
                    value={tableRows[0]?.orders_count > 0 ? `Table ${tableRows[0].table_number}` : '—'}
                    sub={tableRows[0]?.orders_count > 0 ? formatInr(tableRows[0].gross_sales) : ''}
                  />
                </div>
              );
            })()}

            {tab === 'customers' && (() => {
              const totSpent = customerRows.reduce((s, r) => s + Number(r.total_spent || 0), 0);
              const totDue = customerRows.reduce((s, r) => s + Number(r.due_amount || 0), 0);
              const repeatGuests = customerRows.filter((c) => Number(c.orders_count) > 1).length;
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Customers in Period" value={customerRows.length} sub={`${repeatGuests} repeat customer(s)`} />
                  <KpiCard label="Total Customer Spend" value={formatInr(totSpent)} tone="orange" />
                  <KpiCard label="Repeat Customers" value={repeatGuests} tone="emerald" />
                  <KpiCard label="Customer Dues" value={formatInr(totDue)} tone={totDue > 0 ? 'rose' : 'slate'} />
                </div>
              );
            })()}

            {tab === 'audit' && (() => {
              const uniqueActors = new Set(auditRows.map((a) => a.actor_username || 'system')).size;
              const topAct = auditBreakdown[0];
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <KpiCard label="Events Loaded" value={auditRows.length} sub={`Total matching: ${payload?.total ?? auditRows.length}`} />
                  <KpiCard label="Unique Actors" value={uniqueActors} tone="blue" />
                  <KpiCard label="Top Action" value={topAct ? topAct.action : '—'} sub={topAct ? `${topAct.count} events` : ''} />
                  <KpiCard label="Date Window" value={`${from} → ${to}`} />
                </div>
              );
            })()}

            {/* TWO REPORT SECTION TABS: 1. TABLE DATA | 2. CHARTS & GRAPHS */}
            <Tabs
              size="sm"
              value={viewTab}
              onChange={setViewTab}
              tabs={[
                { id: 'table', label: 'Table Data', icon: <TableIcon className="w-4 h-4" /> },
                { id: 'charts', label: 'Charts & Graphs', icon: <BarChart3 className="w-4 h-4" /> }
              ]}
            />

            {/* ACTIVE TAB CONTENT */}
            <div key={`${tab}-${viewTab}`} className="space-y-4 animate-ui-fade">
              {viewTab === 'table' ? (
                <>
                  {tab === 'sales' && (
                    <DataTable
                      title="Sales Summary Breakdown"
                      loading={loading}
                      rows={salesRows}
                      rowKey={(r) => String(r.period)}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'period', header: 'Period', sortValue: (r) => r.period, render: (r) => <strong>{r.period}</strong> },
                        { key: 'orders', header: 'Orders', align: 'right', sortValue: (r) => Number(r.orders), render: (r) => r.orders },
                        { key: 'guests', header: 'Guests', align: 'right', sortValue: (r) => Number(r.guests || 0), render: (r) => r.guests ?? 0 },
                        { key: 'cancelled', header: 'Cancelled', align: 'right', sortValue: (r) => Number(r.cancelled_orders), render: (r) => r.cancelled_orders },
                        { key: 'subtotal', header: 'Subtotal', align: 'right', sortValue: (r) => Number(r.subtotal), render: (r) => formatInr(r.subtotal) },
                        { key: 'disc', header: 'Discounts', align: 'right', sortValue: (r) => Number(r.discount), render: (r) => formatInr(r.discount) },
                        { key: 'taxable', header: 'Taxable', align: 'right', sortValue: (r) => Number(r.taxable_amount), render: (r) => formatInr(r.taxable_amount) },
                        { key: 'tax', header: 'GST', align: 'right', sortValue: (r) => Number(r.tax_amount), render: (r) => formatInr(r.tax_amount) },
                        { key: 'avg', header: 'Avg Bill', align: 'right', sortValue: (r) => Number(r.avg_order_value || 0), render: (r) => formatInr(r.avg_order_value || 0) },
                        { key: 'gross', header: 'Gross Sales', align: 'right', sortValue: (r) => Number(r.gross_sales), render: (r) => <strong className="text-slate-900">{formatInr(r.gross_sales)}</strong> }
                      ]}
                    />
                  )}

                  {tab === 'hourly' && (
                    <DataTable
                      title="Hourly Sales & Footfall Ledger"
                      loading={loading}
                      rows={hourlyRows}
                      rowKey={(r) => String(r.hour)}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'slot', header: 'Hour Slot (IST)', sortValue: (r) => Number(r.hour), render: (r) => <strong>{r.hour_label}</strong> },
                        { key: 'orders', header: 'Orders', align: 'right', sortValue: (r) => Number(r.orders), render: (r) => r.orders },
                        { key: 'guests', header: 'Guests', align: 'right', sortValue: (r) => Number(r.guests), render: (r) => r.guests },
                        { key: 'taxable', header: 'Taxable', align: 'right', sortValue: (r) => Number(r.taxable_amount), render: (r) => formatInr(r.taxable_amount) },
                        { key: 'tax', header: 'GST', align: 'right', sortValue: (r) => Number(r.tax_amount), render: (r) => formatInr(r.tax_amount) },
                        { key: 'avg', header: 'Avg Ticket', align: 'right', sortValue: (r) => Number(r.avg_order_value), render: (r) => formatInr(r.avg_order_value) },
                        { key: 'gross', header: 'Gross Sales', align: 'right', sortValue: (r) => Number(r.gross_sales), render: (r) => <strong>{formatInr(r.gross_sales)}</strong> }
                      ]}
                    />
                  )}

                  {tab === 'orders' && (
                    <DataTable
                      title="Order-by-Order Detailed Ledger"
                      subtitle="Click any row to open full order invoice & KOT history (up to 500 rows/page)"
                      loading={loading}
                      rows={orderRows}
                      rowKey={(r) => r.id}
                      onRowClick={(r) => navigate(`/app/orders/${r.id}`)}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'ord', header: 'Order #', sortValue: (r) => r.order_number, render: (r) => <strong>{r.order_number}</strong> },
                        { key: 'ch', header: 'Channel', sortValue: (r) => r.order_type, render: (r) => <span className="uppercase text-xs font-semibold">{String(r.order_type).replace('_', ' ')}</span> },
                        { key: 'status', header: 'Status', sortValue: (r) => r.status, render: (r) => <span className="uppercase text-xs font-semibold">{String(r.status).replace('_', ' ')}</span> },
                        { key: 'tbl', header: 'Table / Section', render: (r) => (r.table_number ? `${r.table_number} (${r.floor_section})` : '—') },
                        { key: 'cust', header: 'Customer', sortValue: (r) => r.customer_name || 'Walk-in', render: (r) => r.customer_name || 'Walk-in' },
                        { key: 'pay', header: 'Payment Modes', render: (r) => <span className="text-xs font-medium">{r.payment_methods}</span> },
                        { key: 'disc', header: 'Disc', align: 'right', sortValue: (r) => Number(r.discount_amount), render: (r) => formatInr(r.discount_amount) },
                        { key: 'total', header: 'Total', align: 'right', sortValue: (r) => Number(r.grand_total), render: (r) => <strong>{formatInr(r.grand_total)}</strong> },
                        { key: 'due', header: 'Due', align: 'right', sortValue: (r) => Number(r.due_amount), render: (r) => <span className={Number(r.due_amount) > 0 ? 'text-rose-600 font-bold' : 'text-slate-500'}>{formatInr(r.due_amount)}</span> },
                        { key: 'time', header: 'Created (IST)', sortValue: (r) => new Date(r.created_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.created_at)}</span> }
                      ]}
                    />
                  )}

                  {tab === 'items' && (
                    <DataTable
                      title="Item-Wise Sales"
                      loading={loading}
                      rows={itemRows}
                      rowKey={(r) => `${r.item_name}-${r.category_name}-${r.kitchen_station}`}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'item', header: 'Menu Item', sortValue: (r) => r.item_name, render: (r) => <strong>{r.item_name}</strong> },
                        { key: 'cat', header: 'Category', sortValue: (r) => r.category_name, render: (r) => r.category_name },
                        { key: 'diet', header: 'Diet', sortValue: (r) => r.food_type, render: (r) => <span className="uppercase text-xs">{String(r.food_type).replace('_', '-')}</span> },
                        { key: 'station', header: 'Station', sortValue: (r) => r.kitchen_station, render: (r) => r.kitchen_station },
                        { key: 'qty', header: 'Qty Sold', align: 'right', sortValue: (r) => Number(r.quantity), render: (r) => r.quantity },
                        { key: 'disc', header: 'Discount', align: 'right', sortValue: (r) => Number(r.discount), render: (r) => formatInr(r.discount) },
                        { key: 'taxable', header: 'Taxable', align: 'right', sortValue: (r) => Number(r.taxable_amount), render: (r) => formatInr(r.taxable_amount) },
                        { key: 'tax', header: 'GST', align: 'right', sortValue: (r) => Number(r.tax_amount), render: (r) => formatInr(r.tax_amount) },
                        { key: 'total', header: 'Total Sales', align: 'right', sortValue: (r) => Number(r.total_sales), render: (r) => <strong>{formatInr(r.total_sales)}</strong> }
                      ]}
                    />
                  )}

                  {tab === 'payments' && (
                    <>
                      <DataTable
                        title="Payment Mode Summary"
                        loading={loading}
                        rows={paymentMethods}
                        rowKey={(r) => r.payment_method}
                        defaultPageSize={10}
                        pageSizeOptions={REPORT_PAGE_SIZES}
                        columns={[
                          { key: 'method', header: 'Method', sortValue: (r) => r.payment_method, render: (r) => <span className="uppercase font-bold">{r.payment_method}</span> },
                          { key: 'tx', header: 'Transactions', align: 'right', sortValue: (r) => Number(r.transactions), render: (r) => r.transactions },
                          { key: 'amt', header: 'Total Collected', align: 'right', sortValue: (r) => Number(r.total_amount), render: (r) => <strong>{formatInr(r.total_amount)}</strong> }
                        ]}
                      />
                      <DataTable
                        title="Payment Transactions Ledger"
                        loading={loading}
                        rows={paymentTxRows}
                        rowKey={(r) => r.id}
                        defaultPageSize={25}
                        pageSizeOptions={REPORT_PAGE_SIZES}
                        columns={[
                          { key: 'paidAt', header: 'Paid At (IST)', sortValue: (r) => new Date(r.paid_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.paid_at)}</span> },
                          { key: 'inv', header: 'Invoice #', sortValue: (r) => r.invoice_number, render: (r) => <strong>{r.invoice_number}</strong> },
                          { key: 'ord', header: 'Order #', sortValue: (r) => r.order_number, render: (r) => r.order_number },
                          { key: 'ch', header: 'Channel', render: (r) => <span className="uppercase text-xs">{String(r.order_type).replace('_', ' ')}</span> },
                          { key: 'mode', header: 'Method', sortValue: (r) => r.payment_method, render: (r) => <span className="uppercase font-bold text-xs">{r.payment_method}</span> },
                          { key: 'ref', header: 'Ref #', render: (r) => r.reference_number || '—' },
                          { key: 'cust', header: 'Customer', render: (r) => r.customer_name || 'Walk-in' },
                          { key: 'staff', header: 'Cashier', render: (r) => r.received_by },
                          { key: 'amt', header: 'Amount', align: 'right', sortValue: (r) => Number(r.amount), render: (r) => <strong>{formatInr(r.amount)}</strong> }
                        ]}
                      />
                    </>
                  )}

                  {tab === 'taxes' && (
                    <DataTable
                      title="GST Tax Breakup by Slab"
                      loading={loading}
                      rows={taxSlabs}
                      rowKey={(r) => String(r.tax_rate_percent)}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'slab', header: 'GST Slab %', sortValue: (r) => Number(r.tax_rate_percent), render: (r) => <strong>{r.tax_rate_percent}%</strong> },
                        { key: 'inv', header: 'Invoices', align: 'right', sortValue: (r) => Number(r.invoice_count || 0), render: (r) => r.invoice_count ?? '—' },
                        { key: 'qty', header: 'Qty Sold', align: 'right', sortValue: (r) => Number(r.items_count || 0), render: (r) => r.items_count ?? '—' },
                        { key: 'taxable', header: 'Taxable Value', align: 'right', sortValue: (r) => Number(r.taxable_amount), render: (r) => formatInr(r.taxable_amount) },
                        { key: 'cgst', header: 'CGST', align: 'right', sortValue: (r) => Number(r.cgst_amount), render: (r) => formatInr(r.cgst_amount) },
                        { key: 'sgst', header: 'SGST', align: 'right', sortValue: (r) => Number(r.sgst_amount), render: (r) => formatInr(r.sgst_amount) },
                        { key: 'igst', header: 'IGST', align: 'right', sortValue: (r) => Number(r.igst_amount), render: (r) => formatInr(r.igst_amount) },
                        { key: 'total', header: 'Total GST', align: 'right', sortValue: (r) => Number(r.total_tax), render: (r) => <strong>{formatInr(r.total_tax)}</strong> }
                      ]}
                    />
                  )}

                  {tab === 'discounts' && (
                    <DataTable
                      title="Discount Ledger"
                      loading={loading}
                      rows={discountRows}
                      rowKey={(r) => r.order_number}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'ord', header: 'Order #', sortValue: (r) => r.order_number, render: (r) => <strong>{r.order_number}</strong> },
                        { key: 'ch', header: 'Channel', render: (r) => <span className="uppercase text-xs">{String(r.order_type || '').replace('_', ' ')}</span> },
                        { key: 'cust', header: 'Customer', render: (r) => r.customer_name || 'Walk-in' },
                        { key: 'staff', header: 'Staff', render: (r) => r.staff_name || '—' },
                        { key: 'type', header: 'Disc Type', render: (r) => `${r.discount_type} (${r.discount_value})` },
                        { key: 'reason', header: 'Reason', render: (r) => r.discount_reason || '—' },
                        { key: 'amt', header: 'Total Discount', align: 'right', sortValue: (r) => Number(r.discount_amount), render: (r) => <strong className="text-emerald-700">{formatInr(r.discount_amount)}</strong> },
                        { key: 'grand', header: 'Grand Total', align: 'right', sortValue: (r) => Number(r.grand_total), render: (r) => formatInr(r.grand_total) }
                      ]}
                    />
                  )}

                  {tab === 'cancellations' && (
                    <>
                      <DataTable
                        title="Cancelled Orders"
                        loading={loading}
                        rows={cancelledOrderRows}
                        rowKey={(r) => r.order_number}
                        defaultPageSize={25}
                        pageSizeOptions={REPORT_PAGE_SIZES}
                        columns={[
                          { key: 'ord', header: 'Order #', sortValue: (r) => r.order_number, render: (r) => <strong>{r.order_number}</strong> },
                          { key: 'type', header: 'Channel', render: (r) => <span className="uppercase text-xs">{String(r.order_type).replace('_', ' ')}</span> },
                          { key: 'reason', header: 'Reason', render: (r) => r.cancellation_reason || '—' },
                          { key: 'by', header: 'Cancelled By', render: (r) => r.cancelled_by || '—' },
                          { key: 'time', header: 'Created (IST)', sortValue: (r) => new Date(r.created_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.created_at)}</span> },
                          { key: 'amt', header: 'Amount', align: 'right', sortValue: (r) => Number(r.grand_total), render: (r) => formatInr(r.grand_total) }
                        ]}
                      />
                      <DataTable
                        title="Issued Refunds"
                        rows={refundRows}
                        rowKey={(r) => r.id}
                        defaultPageSize={25}
                        pageSizeOptions={REPORT_PAGE_SIZES}
                        columns={[
                          { key: 'inv', header: 'Invoice #', render: (r) => <strong>{r.invoice_number}</strong> },
                          { key: 'ord', header: 'Order #', render: (r) => r.order_number || '—' },
                          { key: 'method', header: 'Method', render: (r) => <span className="uppercase text-xs font-bold">{r.refund_method}</span> },
                          { key: 'reason', header: 'Reason', render: (r) => r.reason },
                          { key: 'by', header: 'Processed By', render: (r) => r.processed_by || '—' },
                          { key: 'time', header: 'Refunded (IST)', sortValue: (r) => new Date(r.refunded_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.refunded_at)}</span> },
                          { key: 'amt', header: 'Refund Amount', align: 'right', sortValue: (r) => Number(r.amount), render: (r) => <strong className="text-red-600">{formatInr(r.amount)}</strong> }
                        ]}
                      />
                      {voidedItemRows.length > 0 && (
                        <DataTable
                          title="Voided Kitchen Items (Inside Active Orders)"
                          rows={voidedItemRows}
                          rowKey={(r) => r.id}
                          defaultPageSize={25}
                          pageSizeOptions={REPORT_PAGE_SIZES}
                          columns={[
                            { key: 'ord', header: 'Order #', render: (r) => <strong>{r.order_number}</strong> },
                            { key: 'item', header: 'Voided Item', render: (r) => r.item_name },
                            { key: 'qty', header: 'Qty', align: 'right', render: (r) => r.quantity },
                            { key: 'reason', header: 'Void Reason / Notes', render: (r) => r.item_notes || '—' },
                            { key: 'amt', header: 'Item Value', align: 'right', render: (r) => formatInr(r.line_total) }
                          ]}
                        />
                      )}
                    </>
                  )}

                  {tab === 'cashiers' && (
                    <DataTable
                      title="Cashier-Wise Collection & Mode Split"
                      loading={loading}
                      rows={cashierRows}
                      rowKey={(r) => r.staff_id || r.cashier_name}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'name', header: 'Cashier', sortValue: (r) => r.cashier_name, render: (r) => <strong>{r.cashier_name}</strong> },
                        { key: 'inv', header: 'Invoices', align: 'right', sortValue: (r) => Number(r.invoice_count), render: (r) => r.invoice_count },
                        { key: 'pay', header: 'Payments', align: 'right', sortValue: (r) => Number(r.payment_count), render: (r) => r.payment_count },
                        { key: 'cash', header: 'Cash', align: 'right', sortValue: (r) => Number(r.cash_collected || 0), render: (r) => formatInr(r.cash_collected || 0) },
                        { key: 'upi', header: 'UPI', align: 'right', sortValue: (r) => Number(r.upi_collected || 0), render: (r) => formatInr(r.upi_collected || 0) },
                        { key: 'card', header: 'Card', align: 'right', sortValue: (r) => Number(r.card_collected || 0), render: (r) => formatInr(r.card_collected || 0) },
                        { key: 'avg', header: 'Avg Ticket', align: 'right', sortValue: (r) => Number(r.avg_ticket || 0), render: (r) => formatInr(r.avg_ticket || 0) },
                        { key: 'total', header: 'Total Collected', align: 'right', sortValue: (r) => Number(r.total_collected), render: (r) => <strong>{formatInr(r.total_collected)}</strong> }
                      ]}
                    />
                  )}

                  {tab === 'kitchen' && (
                    <>
                      <DataTable
                        title="Kitchen Station Summary"
                        loading={loading}
                        rows={kitchenStations}
                        rowKey={(r) => r.station_name}
                        defaultPageSize={10}
                        pageSizeOptions={REPORT_PAGE_SIZES}
                        columns={[
                          { key: 'station', header: 'Station', sortValue: (r) => r.station_name, render: (r) => <strong>{r.station_name}</strong> },
                          { key: 'tot', header: 'Total KOTs', align: 'right', sortValue: (r) => Number(r.total_kots), render: (r) => r.total_kots },
                          { key: 'active', header: 'Active', align: 'right', sortValue: (r) => Number(r.active_kots), render: (r) => r.active_kots },
                          { key: 'done', header: 'Ready/Done', align: 'right', sortValue: (r) => Number(r.completed_kots), render: (r) => <span className="text-emerald-700 font-semibold">{r.completed_kots}</span> },
                          { key: 'cancel', header: 'Cancelled', align: 'right', sortValue: (r) => Number(r.cancelled_kots), render: (r) => r.cancelled_kots },
                          { key: 'items', header: 'Items Qty', align: 'right', sortValue: (r) => Number(r.items_count), render: (r) => r.items_count },
                          { key: 'prep', header: 'Avg Prep (min)', align: 'right', sortValue: (r) => Number(r.avg_prep_minutes), render: (r) => `${r.avg_prep_minutes}m` }
                        ]}
                      />
                      <DataTable
                        title="KOT Tickets History Log"
                        loading={loading}
                        rows={kitchenTickets}
                        rowKey={(r) => r.id}
                        defaultPageSize={25}
                        pageSizeOptions={REPORT_PAGE_SIZES}
                        columns={[
                          { key: 'kot', header: 'KOT #', sortValue: (r) => r.kot_number, render: (r) => <strong>{r.kot_number}</strong> },
                          { key: 'ord', header: 'Order #', sortValue: (r) => r.order_number, render: (r) => r.order_number },
                          { key: 'st', header: 'Station', render: (r) => r.station_name },
                          { key: 'tbl', header: 'Table / Type', render: (r) => (r.table_number ? `Table ${r.table_number}` : String(r.order_type).toUpperCase()) },
                          { key: 'status', header: 'Stage', sortValue: (r) => r.status, render: (r) => <span className="uppercase text-xs font-bold">{r.status}</span> },
                          { key: 'items', header: 'Items', align: 'right', sortValue: (r) => Number(r.items_count), render: (r) => r.items_count },
                          { key: 'elapsed', header: 'Prep / Age', align: 'right', sortValue: (r) => Number(r.elapsed_minutes), render: (r) => `${r.elapsed_minutes}m` },
                          { key: 'staff', header: 'Sent By', render: (r) => r.created_by },
                          { key: 'time', header: 'Created (IST)', sortValue: (r) => new Date(r.created_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.created_at)}</span> }
                        ]}
                      />
                    </>
                  )}

                  {tab === 'tables' && (
                    <DataTable
                      title="Dining Table Performance & Turnover"
                      loading={loading}
                      rows={tableRows}
                      rowKey={(r) => r.id}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'tbl', header: 'Table', sortValue: (r) => r.table_number, render: (r) => <strong>{r.table_number}</strong> },
                        { key: 'sec', header: 'Section', sortValue: (r) => r.floor_section, render: (r) => r.floor_section },
                        { key: 'cap', header: 'Seats', align: 'right', sortValue: (r) => Number(r.capacity), render: (r) => r.capacity },
                        { key: 'st', header: 'Live Status', render: (r) => <span className="capitalize text-xs font-medium">{r.current_status}</span> },
                        { key: 'ord', header: 'Orders', align: 'right', sortValue: (r) => Number(r.orders_count), render: (r) => r.orders_count },
                        { key: 'guests', header: 'Guests', align: 'right', sortValue: (r) => Number(r.guests_count), render: (r) => r.guests_count },
                        { key: 'avg', header: 'Avg Bill', align: 'right', sortValue: (r) => Number(r.avg_bill), render: (r) => formatInr(r.avg_bill) },
                        { key: 'gross', header: 'Gross Sales', align: 'right', sortValue: (r) => Number(r.gross_sales), render: (r) => <strong>{formatInr(r.gross_sales)}</strong> },
                        { key: 'due', header: 'Due', align: 'right', sortValue: (r) => Number(r.due_amount), render: (r) => formatInr(r.due_amount) }
                      ]}
                    />
                  )}

                  {tab === 'customers' && (
                    <DataTable
                      title="Customer Spend & Order Summary"
                      loading={loading}
                      rows={customerRows}
                      rowKey={(r) => r.customer_key}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'name', header: 'Customer Name', sortValue: (r) => r.customer_name, render: (r) => <strong>{r.customer_name}</strong> },
                        { key: 'phone', header: 'Phone', render: (r) => <span className="font-mono text-xs">{r.customer_phone}</span> },
                        { key: 'crm', header: 'Profile', render: (r) => <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${r.is_crm ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{r.is_crm ? 'CRM Saved' : 'Guest'}</span> },
                        { key: 'ord', header: 'Orders', align: 'right', sortValue: (r) => Number(r.orders_count), render: (r) => r.orders_count },
                        { key: 'avg', header: 'Avg Order', align: 'right', sortValue: (r) => Number(r.avg_order_value), render: (r) => formatInr(r.avg_order_value) },
                        { key: 'spent', header: 'Total Spend', align: 'right', sortValue: (r) => Number(r.total_spent), render: (r) => <strong>{formatInr(r.total_spent)}</strong> },
                        { key: 'due', header: 'Due', align: 'right', sortValue: (r) => Number(r.due_amount), render: (r) => <span className={Number(r.due_amount) > 0 ? 'text-rose-600 font-bold' : 'text-slate-500'}>{formatInr(r.due_amount)}</span> },
                        { key: 'last', header: 'Last Visit (IST)', sortValue: (r) => new Date(r.last_order_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.last_order_at)}</span> }
                      ]}
                    />
                  )}

                  {tab === 'audit' && (
                    <DataTable
                      title="Tenant Audit Logs"
                      loading={loading}
                      rows={auditRows}
                      rowKey={(r) => r.id}
                      defaultPageSize={25}
                      pageSizeOptions={REPORT_PAGE_SIZES}
                      columns={[
                        { key: 'time', header: 'Time (IST)', sortValue: (r) => new Date(r.created_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.created_at)}</span> },
                        { key: 'actor', header: 'User', sortValue: (r) => r.actor_username || 'system', render: (r) => <span className="text-xs font-semibold">{r.actor_username || 'system'}</span> },
                        { key: 'entity', header: 'Entity', sortValue: (r) => r.entity_type, render: (r) => <span className="text-xs capitalize text-slate-500">{r.entity_type}</span> },
                        { key: 'action', header: 'Action', sortValue: (r) => r.action, render: (r) => <span className="text-xs font-mono text-orange-700">{r.action}</span> },
                        { key: 'summary', header: 'Summary', render: (r) => <span className="text-xs">{r.summary}</span> }
                      ]}
                    />
                  )}
                </>
              ) : (
                <>
                  {tab === 'sales' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-8 min-w-0">
                        <ReportBarChartCard
                          title={`Sales Performance (${groupBy.toUpperCase()})`}
                          subtitle="Period-wise gross sales and order count"
                          emptyText="No sales recorded for selected filters."
                          defaultMode="area"
                          data={salesRows.map((r) => ({
                            key: String(r.period),
                            label: String(r.period),
                            value: Number(r.gross_sales || 0),
                            secondaryLabel: `${r.orders} orders · Avg ${formatInr(r.avg_order_value || 0)}`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-4 min-w-0">
                        <DonutBreakdownChart
                          title="Channel Revenue Split"
                          subtitle="Dine-In vs Takeaway vs Delivery"
                          emptyText="No channel revenue in this filter."
                          segments={salesChannels.map((c) => ({
                            key: c.order_type,
                            label: CHANNEL_LABEL[c.order_type] || c.order_type,
                            value: Number(c.gross_sales || 0),
                            sublabel: `${c.orders} orders`,
                            color: CHANNEL_COLOR[c.order_type] || '#64748b'
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'hourly' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-8 min-w-0">
                        <ReportBarChartCard
                          title="Hourly Sales Curve (IST)"
                          subtitle="Peak rush hours across selected date range"
                          emptyText="No hourly orders recorded for selected filters."
                          data={hourlyRows.map((r) => ({
                            key: String(r.hour),
                            label: `${Number(r.hour) % 12 || 12}${Number(r.hour) < 12 ? 'a' : 'p'}`,
                            value: Number(r.gross_sales || 0),
                            secondaryLabel: `${r.orders} orders · ${r.guests} guests`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-4 min-w-0">
                        <RankedBarListCard
                          title="Top Rush Hours"
                          subtitle="Highest revenue time slots"
                          emptyText="No hourly traffic in selected range."
                          rows={[...hourlyRows]
                            .sort((a, b) => Number(b.gross_sales) - Number(a.gross_sales))
                            .slice(0, 6)
                            .map((r) => ({
                              key: String(r.hour),
                              label: r.hour_label,
                              amount: Number(r.gross_sales || 0),
                              countLabel: `${r.orders} ord`
                            }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'orders' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <DonutBreakdownChart
                        title="Sales by Order Channel"
                        subtitle="Dine-In, Takeaway & Delivery share"
                        emptyText="No orders in selected filters."
                        segments={orderChannels.map((c) => ({
                          key: c.order_type,
                          label: CHANNEL_LABEL[c.order_type] || c.order_type,
                          value: Number(c.gross_sales || 0),
                          sublabel: `${c.orders} orders`,
                          color: CHANNEL_COLOR[c.order_type] || '#64748b'
                        }))}
                      />
                      <DonutBreakdownChart
                        title="Orders by Status"
                        subtitle="Count across order lifecycle states"
                        emptyText="No orders matching filters."
                        valueFormatter={countFmt}
                        segments={orderStatuses.map((s) => ({
                          key: s.status,
                          label: String(s.status).replace('_', ' ').toUpperCase(),
                          value: Number(s.count || 0),
                          sublabel: formatInr(s.total || 0),
                          color: STATUS_COLOR[s.status] || '#64748b'
                        }))}
                      />
                    </div>
                  )}

                  {tab === 'items' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-5 min-w-0">
                        <RankedBarListCard
                          title="Top 8 Menu Items"
                          subtitle="Ranked by total sales revenue"
                          emptyText="No items sold in selected filters."
                          rows={itemRows.slice(0, 8).map((r) => ({
                            key: `${r.item_name}-${r.category_name}`,
                            label: r.item_name,
                            amount: Number(r.total_sales || 0),
                            countLabel: `${r.quantity} qty`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-4 min-w-0">
                        <RankedBarListCard
                          title="Category Revenue"
                          subtitle="Revenue contribution by menu category"
                          emptyText="No category data found."
                          accentColor="bg-emerald-500"
                          rows={categoryRows.slice(0, 8).map((c) => ({
                            key: c.category_name,
                            label: c.category_name,
                            amount: Number(c.total_sales || 0),
                            countLabel: `${c.quantity} qty`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-3 min-w-0">
                        <DonutBreakdownChart
                          title="Diet Type Mix"
                          subtitle="Veg vs Non-Veg vs Egg"
                          emptyText="No sales breakdown."
                          segments={dietRows.map((d) => ({
                            key: d.food_type,
                            label: String(d.food_type).replace('_', '-').toUpperCase(),
                            value: Number(d.total_sales || 0),
                            sublabel: `${d.quantity} qty`,
                            color: DIET_COLOR[d.food_type] || '#64748b'
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'payments' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="Daily Collections Trend"
                          subtitle="Total settled payments per day"
                          emptyText="No payments recorded for selected filters."
                          defaultMode="area"
                          data={paymentTrendRows.map((d) => ({
                            key: String(d.bucket),
                            label: String(d.bucket),
                            value: Number(d.gross_sales || 0),
                            secondaryLabel: `${d.orders} transactions`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="Collection Split by Method"
                          subtitle="Cash vs UPI vs Card vs Other"
                          emptyText="No payment modes matched."
                          segments={paymentMethods.map((m) => ({
                            key: m.payment_method,
                            label: String(m.payment_method).toUpperCase(),
                            value: Number(m.total_amount || 0),
                            sublabel: `${m.transactions} tx`,
                            color: PAYMENT_COLOR[m.payment_method] || '#64748b'
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'taxes' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="GST Collection by Slab (%)"
                          subtitle="Tax generated across GST percentage tiers"
                          emptyText="No invoiced GST data in selected filters."
                          data={taxSlabs.map((r) => ({
                            key: String(r.tax_rate_percent),
                            label: `${r.tax_rate_percent}% GST`,
                            value: Number(r.total_tax || 0),
                            secondaryLabel: `Taxable ${formatInr(r.taxable_amount || 0)}`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="Tax Composition (Mode / Slab)"
                          subtitle="CGST/SGST vs IGST split"
                          emptyText="No tax invoices recorded."
                          segments={taxModes.map((m, idx) => ({
                            key: m.tax_mode,
                            label: m.tax_mode === 'igst' ? 'IGST (Inter-State)' : 'CGST + SGST',
                            value: Number(m.total_tax || 0),
                            sublabel: `${m.invoices} invoices`,
                            color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'discounts' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="Top Discounted Orders"
                          subtitle="Highest discount value granted per order"
                          emptyText="No discounted orders in selected filters."
                          data={[...discountRows]
                            .sort((a, b) => Number(b.discount_amount) - Number(a.discount_amount))
                            .slice(0, 12)
                            .map((r) => ({
                              key: r.order_number,
                              label: r.order_number,
                              value: Number(r.discount_amount || 0),
                              secondaryLabel: r.discount_reason || r.staff_name || ''
                            }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="Discounts by Type"
                          subtitle="Percent vs Flat Fixed vs Item-level"
                          emptyText="No discount breakdown available."
                          segments={discountByType.map((d, idx) => ({
                            key: d.discount_type,
                            label:
                              d.discount_type === 'percent'
                                ? 'PERCENT (%)'
                                : d.discount_type === 'fixed'
                                ? 'FLAT FIXED (₹)'
                                : 'ITEM LEVEL',
                            value: Number(d.total_discount || 0),
                            sublabel: `${d.orders} orders`,
                            color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'cancellations' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="Cancelled Orders Impact"
                          subtitle="Value of cancelled orders"
                          emptyText="No cancelled orders in selected filters."
                          data={cancelledOrderRows.slice(0, 12).map((o) => ({
                            key: o.order_number,
                            label: o.order_number,
                            value: Number(o.grand_total || 0),
                            secondaryLabel: o.cancellation_reason || o.cancelled_by || ''
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="Refunds by Method"
                          subtitle="Refund channel breakdown"
                          emptyText="No refunds issued in selected filters."
                          segments={refundByMethod.map((r) => ({
                            key: r.refund_method,
                            label: String(r.refund_method).toUpperCase(),
                            value: Number(r.total || 0),
                            sublabel: `${r.count} refund(s)`,
                            color: PAYMENT_COLOR[r.refund_method] || '#ef4444'
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'cashiers' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="Staff Revenue Leaderboard"
                          subtitle="Total collections handled by staff member"
                          emptyText="No staff payments recorded."
                          data={cashierRows.map((c) => ({
                            key: c.staff_id || c.cashier_name,
                            label: c.cashier_name,
                            value: Number(c.total_collected || 0),
                            secondaryLabel: `${c.invoice_count} invoices · Avg ${formatInr(c.avg_ticket || 0)}`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <RankedBarListCard
                          title="Top Staff Collectors"
                          subtitle="Collections rank"
                          emptyText="No staff collections in range."
                          rows={cashierRows.slice(0, 8).map((c) => ({
                            key: c.staff_id || c.cashier_name,
                            label: c.cashier_name,
                            amount: Number(c.total_collected || 0),
                            countLabel: `${c.payment_count} tx`
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'kitchen' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="KOT Volume by Kitchen Station"
                          subtitle="Total KOTs routed per station"
                          emptyText="No kitchen tickets fired in selected range."
                          valueType="number"
                          data={kitchenStations.map((st) => ({
                            key: st.station_name,
                            label: st.station_name,
                            value: Number(st.total_kots || 0),
                            secondaryLabel: `${st.items_count} items · Avg ${st.avg_prep_minutes}m`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="KOT Ticket Lifecycle"
                          subtitle="Count across preparation stages"
                          emptyText="No KOT statuses found."
                          valueFormatter={countFmt}
                          segments={kitchenStatus.map((s) => ({
                            key: s.status,
                            label: String(s.status).toUpperCase(),
                            value: Number(s.count || 0),
                            color: KOT_STATUS_COLOR[s.status] || '#64748b'
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'tables' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="Top Performing Tables"
                          subtitle="Gross revenue per dining table"
                          emptyText="No dine-in table sales in selected range."
                          data={tableRows
                            .filter((t) => Number(t.gross_sales || 0) > 0)
                            .slice(0, 12)
                            .map((t) => ({
                              key: t.id,
                              label: `Tbl ${t.table_number}`,
                              value: Number(t.gross_sales || 0),
                              secondaryLabel: `${t.floor_section} · ${t.orders_count} orders`
                            }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="Revenue by Floor Section"
                          subtitle="Hall / Patio / Lounge split"
                          emptyText="No floor sales recorded."
                          segments={floorSummary.map((fl, idx) => ({
                            key: fl.floor_section,
                            label: fl.floor_section,
                            value: Number(fl.gross_sales || 0),
                            sublabel: `${fl.orders_count} orders`,
                            color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'customers' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <RankedBarListCard
                          title="Top Spending Customers"
                          subtitle="Highest spenders in selected date range"
                          emptyText="No customer spend recorded."
                          rows={customerRows.slice(0, 8).map((c) => ({
                            key: c.customer_key,
                            label: c.customer_phone && c.customer_phone !== '—' ? `${c.customer_name} (${c.customer_phone})` : c.customer_name,
                            amount: Number(c.total_spent || 0),
                            countLabel: `${c.orders_count} ord`
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="Repeat vs Single Visit Spend"
                          subtitle="Customer retention revenue split"
                          emptyText="No customer transactions."
                          segments={customerSplit.map((cs, idx) => ({
                            key: cs.label,
                            label: cs.label,
                            value: Number(cs.value || 0),
                            sublabel: `${cs.count} guests`,
                            color: idx === 0 ? '#10b981' : '#3b82f6'
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {tab === 'audit' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 min-w-0">
                        <ReportBarChartCard
                          title="Activity Frequency by Action Type"
                          subtitle="Most common audit events in selected window"
                          emptyText="No audit activity matched."
                          valueType="number"
                          data={auditBreakdown.map((ab) => ({
                            key: ab.action,
                            label: ab.action,
                            value: Number(ab.count || 0)
                          }))}
                        />
                      </div>
                      <div className="lg:col-span-5 min-w-0">
                        <DonutBreakdownChart
                          title="Audit Event Distribution"
                          subtitle="Breakdown of top recorded actions"
                          emptyText="No audit records."
                          valueFormatter={countFmt}
                          segments={auditBreakdown.slice(0, 6).map((ab, idx) => ({
                            key: ab.action,
                            label: ab.action,
                            value: Number(ab.count || 0),
                            color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
                          }))}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
      )}
    </AppLayout>
  );
}
