import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Briefcase,
  CreditCard,
  FileBadge,
  History,
  Landmark,
  MapPin,
  PhoneCall,
  Receipt,
  RefreshCw,
  User
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { DateRangePicker, type DateRangeValue } from '../../components/ui/DateRangePicker';
import { Skeleton, TableSkeleton } from '../../components/ui/StateViews';
import { SummaryKpiSkeletonGrid } from '../../components/ui/SummaryKpiCard';
import { Tabs } from '../../components/ui/Tabs';
import { BiodataPrintModal } from '../../components/staff/BiodataPrintModal';
import {
  StaffProfileHeaderCard,
  StaffResetPasswordModal,
  StaffSummaryKpiRow
} from '../../components/staff/StaffProfileHeaderCard';
import { ORDER_STATUS_STYLE } from '../../components/orders/RefundModal';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateIst, formatDateTimeIst, formatInr } from '../../utils/format';
import { formatStaffFieldLabel } from '../../utils/biodataPdf';

type StaffTab = 'biodata' | 'orders' | 'payments' | 'activity';

export function StaffDetailsPage() {
  const { staffId } = useParams<{ staffId: string }>();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('staff:manage');

  const cacheKey = staffId ? `/staff/users/${staffId}` : '';
  const initialWarm = cacheKey ? api.peek<any>(cacheKey) : null;

  const [staff, setStaff] = useState<any>(initialWarm);
  const [loading, setLoading] = useState<boolean>(() => !initialWarm);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StaffTab>('biodata');

  const [biodataModalOpen, setBiodataModalOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  // Lazy server-paginated Orders state
  const [ordersRows, setOrdersRows] = useState<any[]>([]);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPageSize, setOrdersPageSize] = useState(25);
  const [ordersSearchInput, setOrdersSearchInput] = useState('');
  const [ordersSearch, setOrdersSearch] = useState('');
  const [ordersTypeFilter, setOrdersTypeFilter] = useState('');
  const [ordersStatusFilter, setOrdersStatusFilter] = useState('');
  const [ordersDateRange, setOrdersDateRange] = useState<DateRangeValue>({ from: '', to: '' });

  // Lazy server-paginated Payments state
  const [paymentsRows, setPaymentsRows] = useState<any[]>([]);
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [paymentsPageSize, setPaymentsPageSize] = useState(25);
  const [paymentsSearchInput, setPaymentsSearchInput] = useState('');
  const [paymentsSearch, setPaymentsSearch] = useState('');
  const [paymentsMethodFilter, setPaymentsMethodFilter] = useState('');
  const [paymentsDateRange, setPaymentsDateRange] = useState<DateRangeValue>({ from: '', to: '' });

  // Lazy server-paginated Activity Log state
  const [activityRows, setActivityRows] = useState<any[]>([]);
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityPage, setActivityPage] = useState(1);
  const [activityPageSize, setActivityPageSize] = useState(25);
  const [activitySearchInput, setActivitySearchInput] = useState('');
  const [activitySearch, setActivitySearch] = useState('');
  const [activityActionFilter, setActivityActionFilter] = useState('');
  const [activityEntityFilter, setActivityEntityFilter] = useState('');
  const [activityDateRange, setActivityDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [availableEntityTypes, setAvailableEntityTypes] = useState<string[]>([]);

  useEffect(() => {
    const t = setTimeout(() => setOrdersSearch(ordersSearchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [ordersSearchInput]);

  useEffect(() => {
    const t = setTimeout(() => setPaymentsSearch(paymentsSearchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [paymentsSearchInput]);

  useEffect(() => {
    const t = setTimeout(() => setActivitySearch(activitySearchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [activitySearchInput]);

  const loadStaff = useCallback(
    async (forceRefresh = false) => {
      if (!staffId) return;
      const key = `/staff/users/${staffId}`;
      const cached = !forceRefresh ? api.peek<any>(key) : null;
      if (cached) {
        setStaff(cached);
        setLoading(false);
      } else if (!forceRefresh) {
        setLoading(true);
      }
      if (forceRefresh) setRefreshing(true);
      setError(null);
      try {
        const res = await api.get<any>(key, forceRefresh ? { forceRefresh: true } : undefined);
        setStaff(res);
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Failed to load staff profile';
        if (!cached) setError(msg);
        showToast(msg, 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast, staffId]
  );

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const loadOrdersPage = useCallback(
    async (forceRefresh = false) => {
      if (!staffId) return;
      const q = new URLSearchParams({
        page: String(ordersPage),
        limit: String(ordersPageSize)
      });
      if (ordersSearch) q.set('search', ordersSearch);
      if (ordersTypeFilter) q.set('orderType', ordersTypeFilter);
      if (ordersStatusFilter) q.set('status', ordersStatusFilter);
      if (ordersDateRange.from) q.set('from', ordersDateRange.from);
      if (ordersDateRange.to) q.set('to', ordersDateRange.to);

      const url = `/staff/users/${staffId}/orders?${q.toString()}`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setOrdersRows(cached.items || []);
        setOrdersTotal(Number(cached.total || 0));
      } else {
        setOrdersLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setOrdersRows(res.items || []);
        setOrdersTotal(Number(res.total || 0));
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load staff orders', 'error');
      } finally {
        setOrdersLoading(false);
      }
    },
    [
      staffId,
      ordersPage,
      ordersPageSize,
      ordersSearch,
      ordersTypeFilter,
      ordersStatusFilter,
      ordersDateRange.from,
      ordersDateRange.to,
      showToast
    ]
  );

  const loadPaymentsPage = useCallback(
    async (forceRefresh = false) => {
      if (!staffId) return;
      const q = new URLSearchParams({
        page: String(paymentsPage),
        limit: String(paymentsPageSize)
      });
      if (paymentsSearch) q.set('search', paymentsSearch);
      if (paymentsMethodFilter) q.set('paymentMethod', paymentsMethodFilter);
      if (paymentsDateRange.from) q.set('from', paymentsDateRange.from);
      if (paymentsDateRange.to) q.set('to', paymentsDateRange.to);

      const url = `/staff/users/${staffId}/payments?${q.toString()}`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setPaymentsRows(cached.items || []);
        setPaymentsTotal(Number(cached.total || 0));
      } else {
        setPaymentsLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setPaymentsRows(res.items || []);
        setPaymentsTotal(Number(res.total || 0));
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load staff payments', 'error');
      } finally {
        setPaymentsLoading(false);
      }
    },
    [
      staffId,
      paymentsPage,
      paymentsPageSize,
      paymentsSearch,
      paymentsMethodFilter,
      paymentsDateRange.from,
      paymentsDateRange.to,
      showToast
    ]
  );

  const loadActivityPage = useCallback(
    async (forceRefresh = false) => {
      if (!staffId) return;
      const q = new URLSearchParams({
        page: String(activityPage),
        limit: String(activityPageSize)
      });
      if (activitySearch) q.set('search', activitySearch);
      if (activityActionFilter) q.set('action', activityActionFilter);
      if (activityEntityFilter) q.set('entityType', activityEntityFilter);
      if (activityDateRange.from) q.set('from', activityDateRange.from);
      if (activityDateRange.to) q.set('to', activityDateRange.to);

      const url = `/staff/users/${staffId}/activity?${q.toString()}`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setActivityRows(cached.items || []);
        setActivityTotal(Number(cached.total || 0));
        setAvailableActions(cached.availableActions || []);
        setAvailableEntityTypes(cached.availableEntityTypes || []);
      } else {
        setActivityLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setActivityRows(res.items || []);
        setActivityTotal(Number(res.total || 0));
        setAvailableActions(res.availableActions || []);
        setAvailableEntityTypes(res.availableEntityTypes || []);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load staff activity logs', 'error');
      } finally {
        setActivityLoading(false);
      }
    },
    [
      staffId,
      activityPage,
      activityPageSize,
      activitySearch,
      activityActionFilter,
      activityEntityFilter,
      activityDateRange.from,
      activityDateRange.to,
      showToast
    ]
  );

  useEffect(() => {
    if (activeTab === 'orders') void loadOrdersPage();
  }, [activeTab, loadOrdersPage]);

  useEffect(() => {
    if (activeTab === 'payments') void loadPaymentsPage();
  }, [activeTab, loadPaymentsPage]);

  useEffect(() => {
    if (activeTab === 'activity') void loadActivityPage();
  }, [activeTab, loadActivityPage]);

  const handleRefreshAll = async () => {
    await loadStaff(true);
    if (activeTab === 'orders') await loadOrdersPage(true);
    else if (activeTab === 'payments') await loadPaymentsPage(true);
    else if (activeTab === 'activity') await loadActivityPage(true);
  };

  const handleToggleActive = async () => {
    if (!staff) return;
    try {
      await api.patch(`/staff/users/${staff.id}`, { isActive: !staff.is_active });
      showToast(`Staff account ${!staff.is_active ? 'activated' : 'deactivated'}`, 'success');
      await loadStaff(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update staff status', 'error');
    }
  };

  if (loading && !staff) {
    return (
      <AppLayout title="Staff Profile">
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
          <SummaryKpiSkeletonGrid />
          <TableSkeleton rows={5} columns={4} />
        </div>
      </AppLayout>
    );
  }

  if (error || !staff) {
    return (
      <AppLayout title="Staff Profile">
        <div className="max-w-lg mx-auto rounded-2xl border border-red-200 bg-white p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
          <div className="text-base font-bold text-slate-900">Unable to load staff profile</div>
          <p className="text-sm text-slate-500">{error || 'Staff account not found.'}</p>
          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/app/staff')}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Back to Staff
            </button>
            <button
              type="button"
              onClick={() => loadStaff(true)}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" /> Retry
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const rolesText =
    Array.isArray(staff.roles) && staff.roles.length > 0
      ? staff.roles.map((r: any) => r.name).join(', ')
      : 'Staff';
  const summary = staff.summary || {
    ordersCreatedCount: 0,
    allOrdersCount: 0,
    ordersSalesTotal: 0,
    paymentsCollectedCount: 0,
    paymentsCollectedTotal: 0,
    kotsCreatedCount: 0,
    activityLogsCount: 0
  };

  return (
    <AppLayout title={`${staff.full_name || 'Staff'} · Staff Profile`}>
      <div className="space-y-5">
        <StaffProfileHeaderCard
          mode="view"
          staff={staff}
          rolesText={rolesText}
          canManage={canManage}
          refreshing={refreshing}
          onBackToStaff={() => navigate('/app/staff')}
          onOpenBiodataPreview={() => setBiodataModalOpen(true)}
          onSwitchMode={() => navigate(`/app/staff/${staff.id}/edit`)}
          onOpenResetPassword={() => setResetOpen(true)}
          onToggleActive={handleToggleActive}
          onRefresh={handleRefreshAll}
        />

        <StaffSummaryKpiRow staff={staff} summary={summary} rolesText={rolesText} />

        {/* Navigation Tabs */}
        <Tabs
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            {
              id: 'biodata',
              label: 'Biodata & Details',
              icon: <User className="w-4 h-4" />
            },
            {
              id: 'orders',
              label: 'Orders Handled',
              count: summary.allOrdersCount ?? summary.ordersCreatedCount,
              icon: <Receipt className="w-4 h-4" />
            },
            {
              id: 'payments',
              label: 'Payments Collected',
              count: summary.paymentsCollectedCount,
              icon: <CreditCard className="w-4 h-4" />
            },
            {
              id: 'activity',
              label: 'Activity Log',
              count: summary.activityLogsCount ?? activityTotal,
              icon: <History className="w-4 h-4" />
            }
          ]}
        />

        {/* TAB 1: FULL BIODATA VIEW */}
        {activeTab === 'biodata' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <BiodataCard
              title="Personal & Identity Details"
              icon={<FileBadge className="w-4 h-4 text-orange-600" />}
              rows={[
                ['Full Name', staff.full_name || '—'],
                ['Father / Spouse Name', staff.father_or_spouse_name || '—'],
                ['Gender', formatStaffFieldLabel(staff.gender)],
                [
                  'Date of Birth',
                  staff.date_of_birth
                    ? formatDateIst(`${staff.date_of_birth}T12:00:00+05:30`)
                    : '—'
                ],
                ['Blood Group', staff.blood_group || '—'],
                ['Marital Status', formatStaffFieldLabel(staff.marital_status)],
                ['Aadhaar Number', staff.aadhaar_number || '—'],
                ['PAN Number', staff.pan_number || '—'],
                ['Qualifications', staff.qualifications || '—'],
                ['Experience', staff.experience_summary || '—']
              ]}
            />

            <BiodataCard
              title="Contact & Residential Address"
              icon={<MapPin className="w-4 h-4 text-orange-600" />}
              rows={[
                ['Mobile Number', staff.mobile || '—'],
                ['Email Address', staff.email || '—'],
                ['State', staff.state || '—'],
                ['City / Town', staff.city || '—'],
                ['PIN Code', staff.pin_code || '—'],
                ['Full Address', staff.address || '—']
              ]}
            />

            <BiodataCard
              title="Employment & Compensation Details"
              icon={<Briefcase className="w-4 h-4 text-orange-600" />}
              rows={[
                ['Employee Code', staff.employee_code || '—'],
                ['Username', `@${staff.username}`],
                ['System Role', rolesText],
                ['Branch', staff.branch_name || 'Main Branch'],
                ['Designation', staff.designation || '—'],
                ['Department', staff.department || '—'],
                [
                  'Joining Date',
                  staff.joining_date
                    ? formatDateIst(`${staff.joining_date}T12:00:00+05:30`)
                    : '—'
                ],
                ['Employment Type', formatStaffFieldLabel(staff.employment_type)],
                ['Shift Timing', staff.shift_timing || '—'],
                [
                  'Monthly Salary',
                  staff.monthly_salary !== null && staff.monthly_salary !== undefined
                    ? formatInr(staff.monthly_salary)
                    : '—'
                ]
              ]}
            />

            <div className="space-y-5">
              <BiodataCard
                title="Bank & Payroll Account"
                icon={<Landmark className="w-4 h-4 text-orange-600" />}
                rows={[
                  ['Account Holder', staff.bank_account_holder || '—'],
                  ['Bank Name', staff.bank_name || '—'],
                  ['Account Number', staff.bank_account_number || '—'],
                  ['IFSC Code', staff.bank_ifsc || '—']
                ]}
              />

              <BiodataCard
                title="Emergency Contact & HR Remarks"
                icon={<PhoneCall className="w-4 h-4 text-orange-600" />}
                rows={[
                  ['Emergency Contact Name', staff.emergency_contact_name || '—'],
                  ['Relation', staff.emergency_contact_relation || '—'],
                  ['Emergency Phone', staff.emergency_contact_phone || '—'],
                  ['HR Notes / Remarks', staff.notes || '—']
                ]}
              />
            </div>
          </div>
        )}

        {/* TAB 2: ORDERS HANDLED (SERVER PAGINATED) */}
        {activeTab === 'orders' && (
          <DataTable
            title="Orders Handled"
            subtitle="Server-paginated orders created by this staff member"
            loading={ordersLoading}
            rows={ordersRows}
            rowKey={(o) => o.id}
            searchable
            searchPlaceholder="Search order #, table, or customer..."
            defaultPageSize={25}
            serverSide={{
              total: ordersTotal,
              page: ordersPage,
              pageSize: ordersPageSize,
              search: ordersSearchInput,
              onSearchChange: setOrdersSearchInput,
              onPageChange: setOrdersPage,
              onPageSizeChange: setOrdersPageSize
            }}
            toolbarRight={
              <div className="flex flex-wrap items-center gap-2">
                <DateRangePicker
                  value={ordersDateRange}
                  onChange={(next) => {
                    setOrdersDateRange(next);
                    setOrdersPage(1);
                  }}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter staff orders by date range"
                />
                <select
                  value={ordersTypeFilter}
                  onChange={(e) => {
                    setOrdersTypeFilter(e.target.value);
                    setOrdersPage(1);
                  }}
                  aria-label="Filter by order type"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All Types</option>
                  <option value="dine_in">Dine-In</option>
                  <option value="takeaway">Takeaway</option>
                  <option value="delivery">Delivery</option>
                </select>
                <select
                  value={ordersStatusFilter}
                  onChange={(e) => {
                    setOrdersStatusFilter(e.target.value);
                    setOrdersPage(1);
                  }}
                  aria-label="Filter by order status"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="placed">Placed</option>
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="billed">Billed</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="paid">Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                {(ordersSearchInput || ordersTypeFilter || ordersStatusFilter || ordersDateRange.from || ordersDateRange.to) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOrdersSearchInput('');
                      setOrdersTypeFilter('');
                      setOrdersStatusFilter('');
                      setOrdersDateRange({ from: '', to: '' });
                      setOrdersPage(1);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
              </div>
            }
            emptyTitle="No orders found"
            emptyDescription="No orders match the current filters for this staff member."
            columns={[
              {
                key: 'order',
                header: 'Order #',
                sortValue: (o) => o.order_number,
                render: (o) => (
                  <div>
                    <Link
                      to={`/app/orders/${o.id}`}
                      className="font-bold text-slate-900 hover:text-orange-600"
                    >
                      {o.order_number}
                    </Link>
                    {o.customer_name && (
                      <div className="text-[11px] text-slate-500">{o.customer_name}</div>
                    )}
                  </div>
                )
              },
              {
                key: 'type',
                header: 'Channel / Table',
                render: (o) => (
                  <span className="text-xs font-semibold text-slate-600 uppercase">
                    {String(o.order_type || '').replace('_', ' ')}
                    {o.table_number ? ` · T${o.table_number}` : ''}
                  </span>
                )
              },
              {
                key: 'status',
                header: 'Status',
                render: (o) => (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                      ORDER_STATUS_STYLE[o.status] || 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {String(o.status || '').replace('_', ' ')}
                  </span>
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
                key: 'date',
                header: 'Created (IST)',
                sortValue: (o) => new Date(o.created_at).getTime(),
                render: (o) => (
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTimeIst(o.created_at)}
                  </span>
                )
              }
            ]}
          />
        )}

        {/* TAB 3: PAYMENTS COLLECTED (SERVER PAGINATED) */}
        {activeTab === 'payments' && (
          <DataTable
            title="Payments Collected"
            subtitle="Server-paginated payments recorded by this staff member"
            loading={paymentsLoading}
            rows={paymentsRows}
            rowKey={(p) => p.id}
            searchable
            searchPlaceholder="Search invoice #, order #, or ref..."
            defaultPageSize={25}
            serverSide={{
              total: paymentsTotal,
              page: paymentsPage,
              pageSize: paymentsPageSize,
              search: paymentsSearchInput,
              onSearchChange: setPaymentsSearchInput,
              onPageChange: setPaymentsPage,
              onPageSizeChange: setPaymentsPageSize
            }}
            toolbarRight={
              <div className="flex flex-wrap items-center gap-2">
                <DateRangePicker
                  value={paymentsDateRange}
                  onChange={(next) => {
                    setPaymentsDateRange(next);
                    setPaymentsPage(1);
                  }}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter staff payments by date range"
                />
                <select
                  value={paymentsMethodFilter}
                  onChange={(e) => {
                    setPaymentsMethodFilter(e.target.value);
                    setPaymentsPage(1);
                  }}
                  aria-label="Filter by payment method"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All Methods</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </select>
                {(paymentsSearchInput || paymentsMethodFilter || paymentsDateRange.from || paymentsDateRange.to) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentsSearchInput('');
                      setPaymentsMethodFilter('');
                      setPaymentsDateRange({ from: '', to: '' });
                      setPaymentsPage(1);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
              </div>
            }
            emptyTitle="No payments recorded"
            emptyDescription="No payments match the current filters for this staff account."
            columns={[
              {
                key: 'invoice',
                header: 'Invoice & Order',
                render: (p) => (
                  <div>
                    <div className="font-bold font-mono text-slate-900">{p.invoice_number}</div>
                    <Link
                      to={`/app/orders/${p.order_id}`}
                      className="text-xs font-semibold text-orange-600 hover:underline"
                    >
                      {p.order_number}
                    </Link>
                  </div>
                )
              },
              {
                key: 'method',
                header: 'Method',
                render: (p) => (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 text-xs font-bold uppercase">
                    {p.payment_method}
                  </span>
                )
              },
              {
                key: 'ref',
                header: 'Reference',
                render: (p) => (
                  <span className="text-xs text-slate-500 font-mono">
                    {p.reference_number || '—'}
                  </span>
                )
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
        )}

        {/* TAB 4: ACTIVITY LOG (DATATABLE + FILTERS + SERVER PAGINATION) */}
        {activeTab === 'activity' && (
          <DataTable
            title={`Staff Activity Timeline (${activityTotal})`}
            subtitle={`Paginated audit trail of POS actions and account updates for ${staff.full_name}`}
            loading={activityLoading}
            rows={activityRows}
            rowKey={(log) => log.id}
            searchable
            searchPlaceholder="Search action, summary, or module..."
            defaultPageSize={25}
            serverSide={{
              total: activityTotal,
              page: activityPage,
              pageSize: activityPageSize,
              search: activitySearchInput,
              onSearchChange: setActivitySearchInput,
              onPageChange: setActivityPage,
              onPageSizeChange: setActivityPageSize
            }}
            toolbarRight={
              <div className="flex flex-wrap items-center gap-2">
                <DateRangePicker
                  value={activityDateRange}
                  onChange={(next) => {
                    setActivityDateRange(next);
                    setActivityPage(1);
                  }}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter staff activity logs by date range"
                />
                <select
                  value={activityEntityFilter}
                  onChange={(e) => {
                    setActivityEntityFilter(e.target.value);
                    setActivityPage(1);
                  }}
                  aria-label="Filter by module"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All Modules</option>
                  {availableEntityTypes.map((et) => (
                    <option key={et} value={et}>
                      {formatStaffFieldLabel(et)}
                    </option>
                  ))}
                </select>
                <select
                  value={activityActionFilter}
                  onChange={(e) => {
                    setActivityActionFilter(e.target.value);
                    setActivityPage(1);
                  }}
                  aria-label="Filter by action"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm max-w-[200px]"
                >
                  <option value="">All Actions</option>
                  {availableActions.map((act) => (
                    <option key={act} value={act}>
                      {act.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
                {(activitySearchInput || activityActionFilter || activityEntityFilter || activityDateRange.from || activityDateRange.to) && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivitySearchInput('');
                      setActivityActionFilter('');
                      setActivityEntityFilter('');
                      setActivityDateRange({ from: '', to: '' });
                      setActivityPage(1);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Reset
                  </button>
                )}
              </div>
            }
            emptyTitle="No activity logs found"
            emptyDescription="No audit events match the selected search or filters."
            columns={[
              {
                key: 'action',
                header: 'Action',
                sortValue: (log) => log.action,
                render: (log) => (
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap">
                    {String(log.action || '').replace(/_/g, ' ')}
                  </span>
                )
              },
              {
                key: 'entity',
                header: 'Module',
                sortValue: (log) => log.entity_type,
                render: (log) => (
                  <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                    {formatStaffFieldLabel(log.entity_type)}
                  </span>
                )
              },
              {
                key: 'summary',
                header: 'Details',
                sortValue: (log) => log.summary,
                render: (log) => {
                  const targetOrderId =
                    log.entity_type === 'order' ? log.entity_id : log.metadata?.orderId || null;
                  return (
                    <div className="space-y-0.5">
                      <div className="text-xs sm:text-sm text-slate-800">{log.summary}</div>
                      {targetOrderId && (
                        <Link
                          to={`/app/orders/${targetOrderId}`}
                          className="inline-block text-[11px] font-bold text-orange-600 hover:underline"
                        >
                          View Order →
                        </Link>
                      )}
                    </div>
                  );
                }
              },
              {
                key: 'date',
                header: 'Time (IST)',
                align: 'right',
                sortValue: (log) => new Date(log.created_at).getTime(),
                render: (log) => (
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTimeIst(log.created_at)}
                  </span>
                )
              }
            ]}
          />
        )}
      </div>

      {/* Print / Preview Biodata A4 Sheet */}
      <BiodataPrintModal
        isOpen={biodataModalOpen}
        onClose={() => setBiodataModalOpen(false)}
        staff={staff}
        restaurant={staff.restaurant}
      />

      {/* Reset Password Modal */}
      <StaffResetPasswordModal
        staff={resetOpen ? staff : null}
        onClose={() => setResetOpen(false)}
        onSuccess={() => loadStaff(true)}
      />
    </AppLayout>
  );
}

function BiodataCard({
  title,
  icon,
  rows
}: {
  title: string;
  icon: React.ReactNode;
  rows: Array<[string, string]>;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
        {icon}
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
      </div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-xs">
        {rows.map(([label, val]) => (
          <div key={label} className={label.toLowerCase().includes('address') || label.toLowerCase().includes('notes') || label.toLowerCase().includes('experience') ? 'sm:col-span-2' : ''}>
            <dt className="text-[11px] font-bold uppercase text-slate-400">{label}</dt>
            <dd className="text-slate-800 font-semibold mt-0.5 break-words">{val}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
