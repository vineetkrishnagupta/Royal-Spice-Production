import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  RefreshCw,
  Printer,
  CheckCircle2,
  Clock,
  ChefHat,
  CheckCheck,
  LayoutGrid,
  Columns3,
  Search,
  X,
  ArrowRight
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { Select } from '../../components/ui/Select';
import { DateRangePicker, type DateRangeValue } from '../../components/ui/DateRangePicker';
import { CardGridSkeleton, EmptyState } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateTimeIst } from '../../utils/format';
import { PrintPreviewModal } from '../../components/print/PrintTemplates';

type KdsViewMode = 'grid' | 'board';
type KdsStatusFilter = 'active' | 'all' | 'new' | 'preparing' | 'ready' | 'completed';
type KdsOrderTypeFilter = 'all' | 'dine_in' | 'takeaway' | 'delivery';

function formatElapsedAge(iso: string | Date | null | undefined, nowMs: number): string {
  if (!iso) return '0m';
  const createdMs = new Date(iso).getTime();
  if (!Number.isFinite(createdMs)) return '0m';
  const diffMin = Math.max(0, Math.floor((nowMs - createdMs) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (hrs < 24) return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0 ? `${days}d ${remHrs}h` : `${days}d`;
}

export function KitchenDisplayPage() {
  const { session, hasPermission } = useAuth();
  const { showToast } = useToast();
  const canUpdate = hasPermission('kot:update_status');
  const posSettings = session?.tenant?.posSettings;
  const refreshMs = (posSettings?.kdsAutoRefreshSeconds || 10) * 1000;
  const lateThresholdMins = posSettings?.kdsLateWarningMinutes || 15;

  const [dateRange, setDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const buildKotQuery = (base: string) => {
    const qs = new URLSearchParams(base);
    qs.set('posVisibleOnly', 'true');
    if (dateRange.from) qs.set('from', dateRange.from);
    if (dateRange.to) qs.set('to', dateRange.to);
    return `/kot?${qs.toString()}`;
  };

  const initialActiveKey = '/kot?activeOnly=true&posVisibleOnly=true';
  const [tickets, setTickets] = useState<any[]>(() => api.peek<any[]>(initialActiveKey) || []);
  const [completedTickets, setCompletedTickets] = useState<any[]>(
    () => api.peek<any[]>('/kot?status=completed&limit=50&posVisibleOnly=true') || []
  );
  const [configuredStations, setConfiguredStations] = useState<string[]>(() => {
    const cached =
      api.peek<any[]>('/menu/kitchen-stations?activeOnly=true') ||
      api.peek<any[]>('/menu/kitchen-stations') ||
      [];
    return cached
      .filter((st) => st && st.name && st.is_active !== false)
      .map((st) => String(st.name));
  });
  const [loading, setLoading] = useState(() => !api.peek<any[]>(initialActiveKey));
  const [refreshing, setRefreshing] = useState(false);
  const [printTicket, setPrintTicket] = useState<any>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [searchParams, setSearchParams] = useSearchParams();
  const explicitView = searchParams.get('view');
  const viewMode: KdsViewMode =
    explicitView === 'board' || explicitView === 'grid'
      ? explicitView
      : posSettings?.defaultKdsView === 'board'
      ? 'board'
      : 'grid';

  const [orderTypeFilter, setOrderTypeFilter] = useState<KdsOrderTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<KdsStatusFilter>('active');
  const stationFilter = searchParams.get('station') || '';
  const [search, setSearch] = useState('');

  const handleSetViewMode = (mode: KdsViewMode) => {
    const next = new URLSearchParams(searchParams);
    next.set('view', mode);
    setSearchParams(next, { replace: true });
  };

  const handleSetStationFilter = (station: string) => {
    const next = new URLSearchParams(searchParams);
    if (station) {
      next.set('station', station);
    } else {
      next.delete('station');
    }
    setSearchParams(next, { replace: true });
  };

  const loadKots = async (manual = false, forceRefresh = manual) => {
    if (manual) setRefreshing(true);
    try {
      const opts = forceRefresh ? { forceRefresh: true } : { staleTimeMs: 4_000 };
      const stationOpts = forceRefresh ? { forceRefresh: true } : { staleTimeMs: 30_000 };
      const [activeData, completedData, stationRows] = await Promise.all([
        api.get<any[]>(buildKotQuery('activeOnly=true'), opts),
        api.get<any[]>(buildKotQuery('status=completed&limit=50'), opts).catch(() => []),
        api.get<any[]>('/menu/kitchen-stations?activeOnly=true', stationOpts).catch(() => null)
      ]);
      setTickets(activeData || []);
      setCompletedTickets(completedData || []);
      if (Array.isArray(stationRows)) {
        setConfiguredStations(
          stationRows
            .filter((st) => st && st.name && st.is_active !== false)
            .map((st) => String(st.name))
        );
      }
      setNowMs(Date.now());
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load kitchen tickets', 'error');
    } finally {
      setLoading(false);
      if (manual) setRefreshing(false);
    }
  };

  useEffect(() => {
    loadKots(false, false);
    const timer = setInterval(() => loadKots(false, true), refreshMs);
    const clockTimer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => {
      clearInterval(timer);
      clearInterval(clockTimer);
    };
  }, [dateRange.from, dateRange.to, refreshMs]);

  const updateStatus = async (ticketId: string, status: 'preparing' | 'ready' | 'completed') => {
    try {
      await api.patch(`/kot/${ticketId}/status`, { status });
      showToast(`Ticket marked ${status}`, 'success');
      loadKots();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update KOT status', 'error');
    }
  };

  const reprintTicket = async (ticketId: string) => {
    try {
      const data = await api.post<any>(`/kot/${ticketId}/reprint`);
      setPrintTicket(data);
      loadKots();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reprint KOT', 'error');
    }
  };

  // Source pool depending on whether completed tickets are included
  const basePool = useMemo(() => {
    if (statusFilter === 'completed') return completedTickets;
    if (statusFilter === 'all') return [...tickets, ...completedTickets];
    return tickets;
  }, [tickets, completedTickets, statusFilter]);

  const stations = useMemo(() => {
    const all = [...tickets, ...completedTickets];
    return Array.from(
      new Set([...configuredStations, ...all.map((t) => t.station_name).filter(Boolean)])
    ).sort((a, b) => a.localeCompare(b));
  }, [configuredStations, tickets, completedTickets]);

  // Apply station, search, and orderType filters uniformly
  const applyNonStatusFilters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return basePool.filter((t) => {
      if (orderTypeFilter !== 'all' && t.order_type !== orderTypeFilter) return false;
      if (stationFilter && t.station_name !== stationFilter) return false;
      if (q) {
        const cleanQ = q.replace(/^#/, '');
        const hitHeader =
          (t.kot_number || '').toLowerCase().includes(q) ||
          (t.kot_serial_number != null && `#${t.kot_serial_number}` === q) ||
          (t.kot_serial_number != null && String(t.kot_serial_number) === cleanQ) ||
          (t.order_number || '').toLowerCase().includes(q) ||
          (t.order_serial_number != null && `#${t.order_serial_number}` === q) ||
          (t.order_serial_number != null && String(t.order_serial_number) === cleanQ) ||
          (t.station_name || '').toLowerCase().includes(q) ||
          (t.table_number || '').toLowerCase().includes(q) ||
          (t.customer_name || '').toLowerCase().includes(q);
        const hitItem = (t.items || []).some(
          (it: any) =>
            (it.item_name || '').toLowerCase().includes(q) ||
            (it.variant_name || '').toLowerCase().includes(q)
        );
        if (!hitHeader && !hitItem) return false;
      }
      return true;
    });
  }, [basePool, orderTypeFilter, stationFilter, search]);

  const filteredTickets = useMemo(() => {
    if (statusFilter === 'active') {
      return applyNonStatusFilters.filter((t) => ['new', 'preparing', 'ready'].includes(t.status));
    }
    if (statusFilter === 'all') return applyNonStatusFilters;
    return applyNonStatusFilters.filter((t) => t.status === statusFilter);
  }, [applyNonStatusFilters, statusFilter]);

  // Live counts for filter pills (scoped to active + current station/search when appropriate)
  const orderTypeCounts = useMemo(() => {
    const pool = statusFilter === 'completed' ? completedTickets : statusFilter === 'all' ? [...tickets, ...completedTickets] : tickets;
    return {
      all: pool.length,
      dine_in: pool.filter((t) => t.order_type === 'dine_in').length,
      takeaway: pool.filter((t) => t.order_type === 'takeaway').length,
      delivery: pool.filter((t) => t.order_type === 'delivery').length
    };
  }, [tickets, completedTickets, statusFilter]);

  const statusCounts = useMemo(() => {
    return {
      active: tickets.length,
      all: tickets.length + completedTickets.length,
      new: tickets.filter((t) => t.status === 'new').length,
      preparing: tickets.filter((t) => t.status === 'preparing').length,
      ready: tickets.filter((t) => t.status === 'ready').length,
      completed: completedTickets.length
    };
  }, [tickets, completedTickets]);

  const hasFiltersActive =
    orderTypeFilter !== 'all' ||
    statusFilter !== 'active' ||
    Boolean(stationFilter) ||
    Boolean(search.trim()) ||
    Boolean(dateRange.from || dateRange.to);

  const resetFilters = () => {
    setOrderTypeFilter('all');
    setStatusFilter('active');
    handleSetStationFilter('');
    setSearch('');
    setDateRange({ from: '', to: '' });
  };

  const kdsHeaderCenter = (
    <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 w-full">
      {/* Station + Search */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0 w-full lg:w-auto">
        {stations.length > 0 && (
          <Select
            size="sm"
            value={stationFilter}
            onChange={(val) => handleSetStationFilter(val)}
            ariaLabel="Filter by kitchen station"
            className="w-44 shrink-0"
            buttonClassName="min-h-[40px] text-xs font-semibold"
            options={[
              { value: '', label: `All Stations (${stations.length})` },
              ...stations.map((st) => ({ value: st, label: st }))
            ]}
          />
        )}

        <div className="relative flex-1 min-w-[140px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search KOT #, table, item..."
            className="w-full min-h-[40px] pl-8 pr-8 py-1.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Date Range + View Switcher (Grid / Board) + Refresh Icon */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
        <DateRangePicker
          value={dateRange}
          onChange={setDateRange}
          allowAllTime
          align="right"
          size="sm"
          ariaLabel="Filter KOT tickets by date range"
        />

        <div
          className="min-h-[40px] inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200"
          role="group"
          aria-label="KOT view layout"
        >
          <button
            type="button"
            onClick={() => handleSetViewMode('grid')}
            title="Grid View"
            aria-label="Grid View"
            className={`min-h-[30px] inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
              viewMode === 'grid'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Grid</span>
          </button>
          <button
            type="button"
            onClick={() => handleSetViewMode('board')}
            title="Board View"
            aria-label="Board View"
            className={`min-h-[30px] inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
              viewMode === 'board'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Board</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => loadKots(true)}
          disabled={refreshing}
          title="Refresh KOT queue"
          aria-label="Refresh KOT queue"
          className="w-10 h-10 inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );

  const boardColumns = useMemo(() => {
    const allCols = [
      {
        status: 'new' as const,
        title: 'New Orders',
        icon: <Clock className="w-4 h-4 text-red-600 shrink-0" />,
        headerClass: 'border-red-400 bg-white',
        countClass: 'bg-red-100 text-red-800',
        cardBorderClass: 'border-red-300'
      },
      {
        status: 'preparing' as const,
        title: 'Preparing',
        icon: <ChefHat className="w-4 h-4 text-amber-600 shrink-0" />,
        headerClass: 'border-amber-400 bg-white',
        countClass: 'bg-amber-100 text-amber-800',
        cardBorderClass: 'border-amber-300'
      },
      {
        status: 'ready' as const,
        title: 'Ready',
        icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />,
        headerClass: 'border-emerald-400 bg-white',
        countClass: 'bg-emerald-100 text-emerald-800',
        cardBorderClass: 'border-emerald-300'
      },
      {
        status: 'completed' as const,
        title: 'Completed',
        icon: <CheckCheck className="w-4 h-4 text-blue-600 shrink-0" />,
        headerClass: 'border-blue-400 bg-white',
        countClass: 'bg-blue-100 text-blue-800',
        cardBorderClass: 'border-slate-200'
      }
    ];

    if (statusFilter === 'all') return allCols;
    if (statusFilter === 'active') return allCols.slice(0, 3);
    return allCols.filter((c) => c.status === statusFilter);
  }, [statusFilter]);

  return (
    <AppLayout title="Kitchen Display (KDS)" headerCenter={kdsHeaderCenter}>
      <div className="space-y-4">
        {/* Compact Single-Row Filter Strip (Order Types + Ticket Stages) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Order Type Filter Pills */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200 max-w-full overflow-x-auto">
            {[
              { id: 'all' as const, label: 'All Types', count: orderTypeCounts.all },
              { id: 'dine_in' as const, label: 'Dine-In', count: orderTypeCounts.dine_in },
              { id: 'takeaway' as const, label: 'Takeaway', count: orderTypeCounts.takeaway },
              { id: 'delivery' as const, label: 'Delivery', count: orderTypeCounts.delivery }
            ].map((ot) => (
              <button
                key={ot.id}
                type="button"
                onClick={() => setOrderTypeFilter(ot.id)}
                className={`min-h-[32px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                  orderTypeFilter === ot.id
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                }`}
              >
                <span>{ot.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                    orderTypeFilter === ot.id ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {ot.count}
                </span>
              </button>
            ))}
          </div>

          {/* Ticket Stage / Status Filter Pills + Reset */}
          <div className="flex flex-nowrap overflow-x-auto sm:flex-wrap sm:overflow-visible max-w-full items-center gap-1.5">
            {[
              { id: 'active' as const, label: 'Active Queue', count: statusCounts.active, dot: '' },
              { id: 'new' as const, label: 'New Orders', count: statusCounts.new, dot: 'bg-red-500' },
              { id: 'preparing' as const, label: 'Preparing', count: statusCounts.preparing, dot: 'bg-amber-500' },
              { id: 'ready' as const, label: 'Ready', count: statusCounts.ready, dot: 'bg-emerald-500' },
              { id: 'completed' as const, label: 'Completed', count: statusCounts.completed, dot: 'bg-blue-500' },
              { id: 'all' as const, label: 'All Stages', count: statusCounts.all, dot: '' }
            ].map((sf) => (
              <button
                key={sf.id}
                type="button"
                onClick={() => setStatusFilter(sf.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  statusFilter === sf.id
                    ? 'bg-orange-600 border-orange-600 text-white shadow-sm'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {sf.dot && (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      statusFilter === sf.id ? 'bg-white' : sf.dot
                    }`}
                  />
                )}
                <span>{sf.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    statusFilter === sf.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {sf.count}
                </span>
              </button>
            ))}

            {hasFiltersActive && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-bold text-orange-600 hover:underline px-2 py-1"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <CardGridSkeleton
            count={8}
            columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-4"
          />
        ) : viewMode === 'board' ? (
          /* DESIGN 2: Stage Columns Board (Kanban) View */
          <div
            className={`grid gap-4 items-start ${
              boardColumns.length === 4
                ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
                : boardColumns.length === 3
                ? 'grid-cols-1 lg:grid-cols-3'
                : 'grid-cols-1'
            }`}
          >
            {boardColumns.map((col) => {
              const colTickets = filteredTickets.filter((t) => t.status === col.status);
              const singleColumnWide = boardColumns.length === 1;
              return (
                <div key={col.status} className="space-y-3 min-w-0">
                  {/* Column Header Banner */}
                  <div
                    className={`rounded-xl border-2 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-sm ${col.headerClass}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {col.icon}
                      <span className="font-extrabold text-sm text-slate-900 truncate">{col.title}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums shrink-0 ${col.countClass}`}
                    >
                      {colTickets.length}
                    </span>
                  </div>

                  {/* Column Cards */}
                  {colTickets.length === 0 ? (
                    <div className="min-h-[120px] rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 flex items-center justify-center text-xs font-medium text-slate-500">
                      No orders here
                    </div>
                  ) : (
                    <div
                      className={
                        singleColumnWide
                          ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5'
                          : 'space-y-3'
                      }
                    >
                      {colTickets.map((t) => {
                        const ageMins = Math.floor((nowMs - new Date(t.created_at).getTime()) / 60000);
                        return (
                          <div
                            key={t.id}
                            className={`rounded-2xl border-2 bg-white p-3.5 shadow-sm flex flex-col justify-between min-w-0 ${col.cardBorderClass}`}
                          >
                            <div>
                              {/* Card Top Row: KOT # / Order # & Timer / Reprint */}
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="font-extrabold text-base text-slate-900 truncate">
                                      {t.kot_number}
                                    </span>
                                    {t.kot_serial_number !== undefined && t.kot_serial_number !== null && (
                                      <span
                                        className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-bold text-slate-600 shrink-0"
                                        title="Lifetime running KOT serial"
                                      >
                                        #{t.kot_serial_number}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-semibold text-slate-500 truncate">
                                    {t.order_number}
                                    {t.order_serial_number !== undefined && t.order_serial_number !== null
                                      ? ` (#${t.order_serial_number})`
                                      : ''}{' '}
                                    · {t.station_name}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${
                                      ageMins >= lateThresholdMins && t.status !== 'completed'
                                        ? 'text-red-600'
                                        : 'text-slate-500'
                                    }`}
                                    title={formatDateTimeIst(t.created_at)}
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    {formatElapsedAge(t.created_at, nowMs)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => reprintTicket(t.id)}
                                    className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                                    title="Reprint KOT"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Badges Row: Order Type + Table */}
                              <div className="flex flex-wrap items-center gap-1.5 mt-2 pb-2.5 border-b border-slate-100">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                                    t.order_type === 'delivery'
                                      ? 'bg-orange-100 text-orange-800'
                                      : t.order_type === 'takeaway'
                                      ? 'bg-slate-900 text-white'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                  {String(t.order_type || '').replace('_', ' ')}
                                </span>
                                {t.table_number && (
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-50 text-orange-800 border border-orange-200">
                                    Table {t.table_number}
                                  </span>
                                )}
                                {t.customer_name && (
                                  <span className="text-[11px] font-medium text-slate-500 truncate max-w-[140px]">
                                    {t.customer_name}
                                  </span>
                                )}
                              </div>

                              {/* Items List with crisp green qty prefix & cancelled strikethrough */}
                              <div className="py-2.5 space-y-1.5">
                                {(t.items || []).map((it: any) => {
                                  const isCancelled = it.status === 'cancelled';
                                  return (
                                    <div key={it.id} className="text-sm leading-snug">
                                      <div className="flex items-start gap-2">
                                        <span
                                          className={`font-extrabold tabular-nums shrink-0 ${
                                            isCancelled ? 'text-red-500 line-through' : 'text-emerald-700'
                                          }`}
                                        >
                                          {it.quantity}×
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`font-semibold break-words ${
                                                isCancelled
                                                  ? 'line-through decoration-2 decoration-red-500 text-red-700/90'
                                                  : 'text-slate-900'
                                              }`}
                                            >
                                              {it.item_name}
                                              {it.variant_name ? ` (${it.variant_name})` : ''}
                                            </span>
                                            {isCancelled && (
                                              <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                                                Cancelled
                                              </span>
                                            )}
                                          </div>
                                          {it.modifiers_summary && (
                                            <div
                                              className={`text-xs ${
                                                isCancelled ? 'line-through text-red-400' : 'text-slate-500'
                                              }`}
                                            >
                                              + {it.modifiers_summary}
                                            </div>
                                          )}
                                          {it.item_notes && (
                                            <div
                                              className={`text-xs font-semibold ${
                                                isCancelled ? 'line-through text-red-400' : 'text-red-700'
                                              }`}
                                            >
                                              Note: {it.item_notes}
                                            </div>
                                          )}
                                          {isCancelled && it.cancellation_reason && (
                                            <div className="text-[11px] font-semibold text-red-700 mt-0.5 break-words">
                                              Reason: {it.cancellation_reason}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {t.notes && (
                                <div className="mb-2.5 p-2 rounded-lg bg-amber-50 text-xs font-semibold text-amber-900 break-words">
                                  Order Note: {t.notes}
                                </div>
                              )}
                            </div>

                            {/* Full-width Stage Action Button */}
                            {canUpdate && t.status !== 'completed' ? (
                              <div className="pt-2">
                                {t.status === 'new' && (
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(t.id, 'preparing')}
                                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-bold shadow-sm active:scale-[0.98] transition-all"
                                  >
                                    <span>Start Preparing</span>
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                  </button>
                                )}
                                {t.status === 'preparing' && (
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(t.id, 'ready')}
                                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm active:scale-[0.98] transition-all"
                                  >
                                    <span>Mark Ready</span>
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                  </button>
                                )}
                                {t.status === 'ready' && (
                                  <button
                                    type="button"
                                    onClick={() => updateStatus(t.id, 'completed')}
                                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-sm active:scale-[0.98] transition-all"
                                  >
                                    <span>Complete</span>
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                                <span>{formatDateTimeIst(t.created_at)}</span>
                                <span className="font-semibold text-blue-700">Completed</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : filteredTickets.length === 0 ? (
          <EmptyState
            title={hasFiltersActive ? 'No KOT tickets match these filters' : 'Kitchen queue is clear'}
            description={
              hasFiltersActive
                ? 'Try clearing order type, status, station, or search filters.'
                : 'New KOT tickets sent from POS appear here immediately.'
            }
          />
        ) : (
          /* DESIGN 1: Classic Responsive Cards Grid View */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-4">
            {filteredTickets.map((t) => (
              <div
                key={t.id}
                className={`rounded-2xl border-2 bg-white p-3.5 sm:p-4 shadow-sm flex flex-col justify-between min-w-0 ${
                  t.status === 'new'
                    ? 'border-red-400'
                    : t.status === 'preparing'
                    ? 'border-amber-400'
                    : t.status === 'ready'
                    ? 'border-emerald-400'
                    : 'border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-extrabold text-base text-slate-900 truncate">{t.kot_number}</span>
                        {t.kot_serial_number !== undefined && t.kot_serial_number !== null && (
                          <span
                            className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-bold text-slate-600 shrink-0"
                            title="Lifetime running KOT serial"
                          >
                            #{t.kot_serial_number}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-600 uppercase truncate">
                        {t.order_number}
                        {t.order_serial_number !== undefined && t.order_serial_number !== null
                          ? ` (#${t.order_serial_number})`
                          : ''}{' '}
                        · {t.order_type?.replace('_', ' ')} {t.table_number ? `· Table ${t.table_number}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {t.station_name} · {formatDateTimeIst(t.created_at)}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase shrink-0 ${
                        t.status === 'new'
                          ? 'bg-red-100 text-red-800'
                          : t.status === 'preparing'
                          ? 'bg-amber-100 text-amber-800'
                          : t.status === 'ready'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>

                  <div className="py-3 space-y-2.5">
                    {(t.items || []).map((it: any) => {
                      const isCancelled = it.status === 'cancelled';
                      return (
                        <div
                          key={it.id}
                          className="flex items-start justify-between gap-2 text-sm"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-bold break-words ${
                                  isCancelled
                                    ? 'line-through decoration-2 decoration-red-500 text-red-700/90'
                                    : 'text-slate-900'
                                }`}
                              >
                                {it.item_name}
                                {it.variant_name ? ` (${it.variant_name})` : ''}
                              </span>
                              {isCancelled && (
                                <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                                  Cancelled
                                </span>
                              )}
                            </div>
                            {it.modifiers_summary && (
                              <div
                                className={`text-xs ${
                                  isCancelled ? 'line-through text-red-400' : 'text-slate-500'
                                }`}
                              >
                                + {it.modifiers_summary}
                              </div>
                            )}
                            {it.item_notes && (
                              <div
                                className={`text-xs font-semibold ${
                                  isCancelled ? 'line-through text-red-400' : 'text-red-700'
                                }`}
                              >
                                Note: {it.item_notes}
                              </div>
                            )}
                            {isCancelled && it.cancellation_reason && (
                              <div className="text-[11px] font-semibold text-red-700 mt-0.5 break-words">
                                Reason: {it.cancellation_reason}
                              </div>
                            )}
                          </div>
                          <span
                            className={`text-base font-extrabold px-2.5 py-0.5 rounded-lg shrink-0 tabular-nums ${
                              isCancelled
                                ? 'bg-red-100 text-red-600 line-through decoration-2'
                                : 'bg-slate-100 text-slate-900'
                            }`}
                          >
                            x{it.quantity}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {t.notes && (
                    <div className="mb-3 p-2 rounded-lg bg-amber-50 text-xs font-semibold text-amber-900 break-words">
                      Order Note: {t.notes}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                  {canUpdate && t.status === 'new' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(t.id, 'preparing')}
                      className="flex-1 min-h-[42px] py-2 px-3 rounded-xl bg-amber-500 text-white text-xs sm:text-sm font-bold hover:bg-amber-600 active:scale-[0.98] transition-transform whitespace-nowrap"
                    >
                      Start Preparing
                    </button>
                  )}
                  {canUpdate && (t.status === 'new' || t.status === 'preparing') && (
                    <button
                      type="button"
                      onClick={() => updateStatus(t.id, 'ready')}
                      className="flex-1 min-h-[42px] py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 active:scale-[0.98] transition-transform whitespace-nowrap"
                    >
                      Mark Ready
                    </button>
                  )}
                  {canUpdate && t.status === 'ready' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(t.id, 'completed')}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold active:scale-[0.98] transition-transform whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" /> Served / Done
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => reprintTicket(t.id)}
                    className="min-w-[42px] min-h-[42px] p-2.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0"
                    title="Reprint KOT"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <PrintPreviewModal
        isOpen={Boolean(printTicket)}
        onClose={() => setPrintTicket(null)}
        docType="kot"
        data={printTicket}
      />
    </AppLayout>
  );
}
