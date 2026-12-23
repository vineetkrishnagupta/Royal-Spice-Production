import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  CreditCard,
  Edit2,
  Gauge,
  Grid2x2,
  History,
  KeyRound,
  RotateCcw,
  Save,
  ShieldAlert,
  ShoppingBag,
  Unlock,
  UserCheck,
  Users,
  UtensilsCrossed
} from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import {
  TenantCustomersTab,
  TenantMenuTab,
  TenantOperationsTab,
  TenantOrdersTab,
  TenantStaffTab
} from '../components/tenants/TenantDataTabs';
import { Modal } from '../components/ui/Modal';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import { TenantDetailsSkeleton } from '../components/ui/StateViews';
import { useToast } from '../components/ui/ToastContext';
import { api, ApiError } from '../services/api';
import { formatDateIst, formatDateTimeIst, formatInr } from '../utils/format';
import {
  getCitiesForState,
  INDIAN_STATE_NAMES,
  resolveIndianStateName
} from '../data/indiaLocations';
import {
  sanitizeDigitsInput,
  sanitizePhoneInput,
  validateEmail,
  validateIndianMobile,
  validateIndianPhone,
  validatePinCode
} from '../utils/validators';

type TenantDetailTab =
  | 'overview'
  | 'orders'
  | 'staff'
  | 'customers'
  | 'menu'
  | 'operations'
  | 'edit'
  | 'billing'
  | 'audit';

const BUSINESS_TYPES = [
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'cafe', label: 'Cafe' },
  { value: 'bakery', label: 'Bakery' },
  { value: 'cloud_kitchen', label: 'Cloud Kitchen' },
  { value: 'takeaway', label: 'Takeaway' }
];

function pluralize(count: number, singular: string, plural?: string): string {
  const n = Number(count || 0);
  return `${n} ${n === 1 ? singular : plural || `${singular}s`}`;
}

function getInitials(name?: string | null): string {
  const parts = (name || 'R').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'R').slice(0, 2).toUpperCase();
}

function QuotaRow({ label, used, limit }: { label: string; used: number; limit?: number | null }) {
  const safeLimit = limit && limit > 0 ? limit : 0;
  const pct = safeLimit > 0 ? Math.min(100, Math.round((used / safeLimit) * 100)) : 0;
  const barColor = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500';
  const countColor = pct >= 100 ? 'text-red-700' : 'text-slate-900';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-700">{label}</span>
        <div className="flex items-center gap-2 tabular-nums">
          {safeLimit > 0 && (
            <span className="text-[11px] font-medium text-slate-400">
              {pct >= 100 ? 'Limit reached' : `${pct}%`}
            </span>
          )}
          <span className={`font-extrabold ${countColor}`}>
            {used}
            {safeLimit > 0 ? ` / ${safeLimit}` : ''}
          </span>
        </div>
      </div>
      {safeLimit > 0 && (
        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function buildEditFormState(t: any) {
  return {
    name: t?.name || '',
    displayName: t?.display_name || '',
    businessType: t?.business_type || 'restaurant',
    status: (t?.status || 'active') as 'active' | 'suspended' | 'inactive',
    suspensionReason: t?.suspension_reason || '',
    city: t?.city || '',
    state: resolveIndianStateName(t?.state) || t?.state || '',
    pinCode: t?.pin_code || '',
    address: t?.address || '',
    phone: t?.restaurant_phone || t?.owner_mobile || '',
    email: t?.restaurant_email || '',
    ownerName: t?.owner_name || '',
    ownerMobile: t?.owner_mobile || '',
    ownerEmail: t?.owner_email || ''
  };
}

export function TenantDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const requestedTab = searchParams.get('tab');
  const activeTab: TenantDetailTab =
    requestedTab === 'orders' ||
    requestedTab === 'staff' ||
    requestedTab === 'customers' ||
    requestedTab === 'menu' ||
    requestedTab === 'operations' ||
    requestedTab === 'edit' ||
    requestedTab === 'billing' ||
    requestedTab === 'audit'
      ? requestedTab
      : 'overview';

  const [detail, setDetail] = useState<any>(() =>
    id ? api.peek<any>(`/super-admin/tenants/${id}`) : null
  );
  const [plans, setPlans] = useState<any[]>(() => api.peek<any[]>('/super-admin/plans') || []);
  const [loading, setLoading] = useState(() => !(id && api.peek(`/super-admin/tenants/${id}`)));
  const [notFoundError, setNotFoundError] = useState<string | null>(null);

  const [editForm, setEditForm] = useState(() => buildEditFormState(detail?.tenant));
  const [editErrors, setEditErrors] = useState<Record<string, string | undefined>>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [showSubPanel, setShowSubPanel] = useState(false);
  const [savingSub, setSavingSub] = useState(false);
  const [subForm, setSubForm] = useState({
    planId: '',
    status: 'active' as 'trial' | 'active' | 'grace_period' | 'expired' | 'suspended',
    durationDays: '30',
    amountInr: '',
    paymentMethod: 'manual',
    referenceNumber: '',
    notes: ''
  });

  const [busyAction, setBusyAction] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetForm, setResetForm] = useState({
    mode: 'temporary_password' as 'temporary_password' | 'reset_token',
    temporaryPassword: ''
  });
  const [resetResult, setResetResult] = useState<{
    mode: 'temporary_password' | 'reset_token';
    tempPassword?: string;
    resetToken?: string;
    expiresInHours?: number;
  } | null>(null);

  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');

  const setTab = (nextTab: TenantDetailTab) => {
    setSearchParams(nextTab === 'overview' ? {} : { tab: nextTab }, { replace: true });
  };

  const syncSubFormFromPlan = useCallback((loadedDetail: any, loadedPlans: any[]) => {
    const sub = loadedDetail?.currentSubscription;
    const matchedPlan =
      loadedPlans.find((p) => p.id === sub?.plan_id || p.code === sub?.plan_code) || loadedPlans[0];
    setSubForm((prev) => ({
      ...prev,
      planId: matchedPlan?.id || prev.planId,
      durationDays: String(matchedPlan?.duration_days || 30),
      amountInr: String(matchedPlan?.price_inr ?? 0)
    }));
  }, []);

  const loadAll = useCallback(async () => {
    if (!id) return;
    const key = `/super-admin/tenants/${id}`;
    const hasWarm = Boolean(api.peek(key, { allowStale: false }));
    if (!hasWarm) setLoading(true);
    setNotFoundError(null);

    try {
      const [detailRes, plansRes] = await Promise.all([
        api.get<any>(key),
        api.get<any[]>('/super-admin/plans')
      ]);
      setDetail(detailRes);
      setPlans(plansRes || []);
      setEditForm(buildEditFormState(detailRes?.tenant));
      syncSubFormFromPlan(detailRes, plansRes || []);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load restaurant details';
      if (err instanceof ApiError && err.status === 404) {
        setNotFoundError(msg);
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [id, showToast, syncSubFormFromPlan]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const t = detail?.tenant;
  const sub = detail?.currentSubscription;
  const usage = detail?.usage;
  const isArchived = Boolean(t?.archived_at);
  const isOwnerLocked = Boolean(
    t?.owner_locked_until && new Date(t.owner_locked_until).getTime() > Date.now()
  );

  const totalPaidInr = useMemo(
    () =>
      (detail?.payments || [])
        .filter((p: any) => p.status === 'paid')
        .reduce((sum: number, p: any) => sum + Number(p.amount_inr || 0), 0),
    [detail?.payments]
  );

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || savingEdit) return;
    const errs: Record<string, string | undefined> = {};
    if (editForm.name.trim().length < 2) errs.name = 'Legal name must be at least 2 characters';
    if (editForm.displayName.trim().length < 2) errs.displayName = 'Display name must be at least 2 characters';
    const pinErr = validatePinCode(editForm.pinCode);
    if (pinErr) errs.pinCode = pinErr;
    const phoneErr = validateIndianPhone(editForm.phone);
    if (phoneErr) errs.phone = phoneErr;
    const emailErr = validateEmail(editForm.email);
    if (emailErr) errs.email = emailErr;
    if (editForm.ownerName.trim() && editForm.ownerName.trim().length < 2) {
      errs.ownerName = 'Owner name must be at least 2 characters';
    }
    const ownerMobErr = validateIndianMobile(editForm.ownerMobile);
    if (ownerMobErr) errs.ownerMobile = ownerMobErr;
    const ownerEmailErr = validateEmail(editForm.ownerEmail);
    if (ownerEmailErr) errs.ownerEmail = ownerEmailErr;
    setEditErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted validation errors', 'error');
      return;
    }

    setSavingEdit(true);
    try {
      await api.patch(`/super-admin/tenants/${id}`, {
        name: editForm.name.trim(),
        displayName: editForm.displayName.trim(),
        businessType: editForm.businessType,
        status: editForm.status,
        suspensionReason: editForm.status === 'active' ? null : editForm.suspensionReason || null,
        city: editForm.city || null,
        state: resolveIndianStateName(editForm.state) || editForm.state || null,
        pinCode: editForm.pinCode || null,
        address: editForm.address || null,
        phone: editForm.phone || null,
        email: editForm.email.trim(),
        ownerName: editForm.ownerName || undefined,
        ownerMobile: editForm.ownerMobile || undefined,
        ownerEmail: editForm.ownerEmail.trim()
      });
      setEditErrors({});
      showToast('Restaurant details saved', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update restaurant', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUnlockOwner = async () => {
    if (!id || busyAction) return;
    setBusyAction(true);
    try {
      await api.patch(`/super-admin/tenants/${id}`, { unlockOwner: true });
      showToast('Owner login lock cleared', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to unlock owner', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || savingSub) return;
    setSavingSub(true);
    try {
      await api.post(`/super-admin/tenants/${id}/subscriptions`, {
        planId: subForm.planId,
        status: subForm.status,
        durationDays: Number(subForm.durationDays),
        amountInr: Number(subForm.amountInr || 0),
        paymentMethod: subForm.paymentMethod || 'manual',
        referenceNumber: subForm.referenceNumber || null,
        notes: subForm.notes || null
      });
      showToast('Subscription updated & payment recorded', 'success');
      setShowSubPanel(false);
      setSubForm((prev) => ({ ...prev, referenceNumber: '', notes: '' }));
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update subscription', 'error');
    } finally {
      setSavingSub(false);
    }
  };

  const handlePaymentStatusChange = async (paymentId: string, status: string) => {
    if (!id) return;
    try {
      await api.patch(`/super-admin/tenants/${id}/payments/${paymentId}`, { status });
      showToast('Payment record updated', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update payment status', 'error');
    }
  };

  const handleResetOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      const res = await api.post<any>(`/super-admin/tenants/${id}/reset-owner-login`, {
        mode: resetForm.mode,
        ...(resetForm.mode === 'temporary_password' && resetForm.temporaryPassword.trim()
          ? { temporaryPassword: resetForm.temporaryPassword.trim() }
          : {})
      });
      setResetModalOpen(false);
      setResetResult({
        mode: res.mode,
        tempPassword: res.temporaryPassword,
        resetToken: res.resetToken,
        expiresInHours: res.expiresInHours
      });
      showToast(
        res.mode === 'reset_token'
          ? 'Owner 24h reset token generated'
          : 'Owner temporary password generated',
        'success'
      );
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Reset failed', 'error');
    }
  };

  const handleArchiveOrRestoreConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !t) return;
    try {
      if (isArchived) {
        await api.post(`/super-admin/tenants/${id}/restore`);
        showToast(`${t.display_name} restored to active`, 'success');
        setArchiveModalOpen(false);
        await loadAll();
      } else {
        await api.delete(`/super-admin/tenants/${id}`, {
          reason: archiveReason.trim() || undefined
        });
        showToast(`${t.display_name} archived & active sessions revoked`, 'success');
        setArchiveModalOpen(false);
        setArchiveReason('');
        await loadAll();
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Action failed', 'error');
    }
  };

  const openPlanFromHeader = () => {
    syncSubFormFromPlan(detail, plans);
    setShowSubPanel(true);
    setTab('billing');
  };

  return (
    <SuperAdminLayout title="Restaurant Details">
      <div className="w-full space-y-4">
        {loading ? (
          <TenantDetailsSkeleton />
        ) : notFoundError || !detail || !t ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Restaurant Not Found</h2>
            <p className="text-sm text-slate-500">
              {notFoundError || 'This tenant record could not be loaded.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('/tenants')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
            >
              <ArrowLeft className="w-4 h-4" /> Return to Restaurants
            </button>
          </div>
        ) : (
          <>
            {/* Unified Restaurant Header + Underline Tab Strip */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                  <Link
                    to="/tenants"
                    title="Back to Restaurants"
                    aria-label="Back to Restaurants"
                    className="mt-0.5 inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Back</span>
                  </Link>

                  <span className="hidden sm:flex w-11 h-11 rounded-xl bg-orange-600 text-white font-extrabold text-sm items-center justify-center shrink-0">
                    {getInitials(t.display_name)}
                  </span>

                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base sm:text-xl font-extrabold text-slate-900 truncate">
                        {t.display_name}
                      </h2>
                      <span className="px-2 py-0.5 rounded-lg bg-orange-50 border border-orange-200 font-mono text-[11px] font-semibold text-orange-700">
                        {t.slug}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                          isArchived
                            ? 'bg-slate-200 text-slate-700'
                            : t.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : t.status === 'suspended'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {isArchived ? 'archived' : t.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 capitalize">
                        {(t.business_type || 'restaurant').replace('_', ' ')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                      {(t.city || t.state) && <span>{[t.city, t.state].filter(Boolean).join(', ')}</span>}
                      {t.owner_name && (
                        <span>
                          · Owner: <strong className="text-slate-700">{t.owner_name}</strong> (@{t.owner_username})
                        </span>
                      )}
                      {sub?.plan_name && (
                        <span>
                          · Plan: <strong className="text-slate-700">{sub.plan_name}</strong>
                        </span>
                      )}
                      {t.suspension_reason && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5" /> {t.suspension_reason}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isArchived && (
                    <>
                      <button
                        type="button"
                        onClick={openPlanFromHeader}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                      >
                        <CreditCard className="w-3.5 h-3.5" /> Plan / Pay
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetForm({ mode: 'temporary_password', temporaryPassword: '' });
                          setResetModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 text-xs font-semibold text-orange-700 hover:bg-orange-100 transition-colors"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> Reset Login
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveReason('');
                      setArchiveModalOpen(true);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      isArchived
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-red-50 text-red-700 hover:bg-red-100'
                    }`}
                  >
                    {isArchived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                    {isArchived ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </div>

              {/* Seamless Bottom Tab Bar */}
              <div
                role="tablist"
                className="border-t border-slate-200 bg-slate-50/50 px-3 sm:px-5 flex items-center gap-1 overflow-x-auto"
              >
                {[
                  { id: 'overview' as const, label: 'Overview', icon: <Building2 className="w-3.5 h-3.5" /> },
                  {
                    id: 'orders' as const,
                    label: 'Orders',
                    count: usage?.total_orders ?? 0,
                    icon: <ShoppingBag className="w-3.5 h-3.5" />
                  },
                  {
                    id: 'staff' as const,
                    label: 'Staff',
                    count: usage?.users ?? 0,
                    icon: <UserCheck className="w-3.5 h-3.5" />
                  },
                  {
                    id: 'customers' as const,
                    label: 'Customers',
                    count: usage?.customers ?? 0,
                    icon: <Users className="w-3.5 h-3.5" />
                  },
                  {
                    id: 'menu' as const,
                    label: 'Menu',
                    count: usage?.menu_items ?? 0,
                    icon: <UtensilsCrossed className="w-3.5 h-3.5" />
                  },
                  {
                    id: 'operations' as const,
                    label: 'Tables & Setup',
                    count: usage?.tables ?? 0,
                    icon: <Grid2x2 className="w-3.5 h-3.5" />
                  },
                  {
                    id: 'billing' as const,
                    label: 'Plans & Payments',
                    count: (detail.payments || []).length,
                    icon: <CreditCard className="w-3.5 h-3.5" />
                  },
                  {
                    id: 'edit' as const,
                    label: 'Edit Profile',
                    icon: <Edit2 className="w-3.5 h-3.5" />,
                    hidden: isArchived
                  },
                  {
                    id: 'audit' as const,
                    label: 'Logs',
                    count: (detail.recentAuditLogs || []).length,
                    icon: <History className="w-3.5 h-3.5" />
                  }
                ]
                  .filter((item) => !item.hidden)
                  .map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTab(item.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                          active
                            ? 'border-orange-600 text-orange-700 font-bold'
                            : 'border-transparent text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                        {item.count !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                              active ? 'bg-orange-100 text-orange-800' : 'bg-slate-200/70 text-slate-600'
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* TAB 1: Overview */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                {/* 4 Structured Quick Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="group text-left rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-orange-300 transition flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-400">
                      <span>POS Sales & Orders</span>
                      <ShoppingBag className="w-4 h-4 text-orange-600" />
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                      {formatInr(usage?.paid_sales_inr || 0)}
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {pluralize(usage?.total_orders || 0, 'order')} · Due {formatInr(usage?.due_balance_inr || 0)}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-600 shrink-0" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('billing')}
                    className="group text-left rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-orange-300 transition flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-400">
                      <span>Active Subscription</span>
                      <CreditCard className="w-4 h-4 text-blue-600" />
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xl font-extrabold text-slate-900 truncate">
                        {sub?.plan_name || 'No Plan'}
                      </span>
                      {sub?.status && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                            sub.status === 'active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : sub.status === 'trial'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {sub.status}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {sub?.expires_at ? `Expires ${formatDateIst(sub.expires_at)}` : 'Assign plan'}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-600 shrink-0" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('customers')}
                    className="group text-left rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-orange-300 transition flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-400">
                      <span>CRM Customers</span>
                      <Users className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                      {usage?.customers || 0}
                    </div>
                    <div className="flex items-center justify-between text-xs text-orange-600 font-semibold">
                      <span>Inspect guest directory</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('menu')}
                    className="group text-left rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-orange-300 transition flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-400">
                      <span>Menu & Floor</span>
                      <UtensilsCrossed className="w-4 h-4 text-orange-600" />
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                      {pluralize(usage?.menu_items || 0, 'item', 'items')} ·{' '}
                      {pluralize(usage?.tables || 0, 'table')}
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {pluralize(usage?.categories || 0, 'category', 'categories')} ·{' '}
                        {pluralize(usage?.printers || 0, 'printer')}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-600 shrink-0" />
                    </div>
                  </button>
                </div>

                {/* Main 2-Column Bento Details Workspace */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* Left: Restaurant Profile + Branches */}
                  <div className="lg:col-span-7 space-y-4">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5 text-xs shadow-sm">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-orange-600" /> Restaurant Profile
                        </span>
                        {!isArchived && (
                          <button
                            type="button"
                            onClick={() => setTab('edit')}
                            className="text-xs font-semibold text-orange-600 hover:underline"
                          >
                            Edit Profile
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-y-2.5 gap-x-3 text-slate-600">
                        <span className="text-slate-400">Legal Name</span>
                        <span className="col-span-2 font-semibold text-slate-900">{t.name}</span>
                        <span className="text-slate-400">Display Name</span>
                        <span className="col-span-2 font-semibold text-slate-900">{t.display_name}</span>
                        <span className="text-slate-400">Address</span>
                        <span className="col-span-2 text-slate-800">
                          {[t.address, t.city, t.state, t.pin_code].filter(Boolean).join(', ') || '—'}
                        </span>
                        <span className="text-slate-400">Contact</span>
                        <span className="col-span-2 text-slate-800">
                          {t.restaurant_phone || '—'} {t.restaurant_email ? `· ${t.restaurant_email}` : ''}
                        </span>
                        <span className="text-slate-400">GSTIN / FSSAI</span>
                        <span className="col-span-2 font-mono text-slate-800">
                          {t.gstin || '—'} {t.fssai_number ? `· FSSAI ${t.fssai_number}` : ''}
                        </span>
                        <span className="text-slate-400">Onboarding</span>
                        <span className="col-span-2">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              t.onboarding_completed
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {t.onboarding_completed ? 'Completed' : `Pending (Step ${t.onboarding_step || 1})`}
                          </span>
                        </span>
                        <span className="text-slate-400">Created</span>
                        <span className="col-span-2 text-slate-800">{formatDateTimeIst(t.created_at)}</span>
                      </div>
                    </div>

                    {/* Branches */}
                    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                      <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>Branches ({(detail.branches || []).length})</span>
                        <button
                          type="button"
                          onClick={() => setTab('operations')}
                          className="text-xs font-semibold text-orange-600 hover:underline"
                        >
                          View Floor & Printers
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100 text-xs">
                        {(detail.branches || []).length === 0 ? (
                          <div className="p-5 text-slate-400">No active branches found.</div>
                        ) : (
                          detail.branches.map((br: any) => (
                            <div key={br.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-slate-900">{br.name}</span>
                                <span className="ml-2 font-mono text-[11px] text-slate-500">({br.code})</span>
                                {br.is_default && (
                                  <span className="ml-2 px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-bold">
                                    Default
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-500">
                                {[br.city, br.state].filter(Boolean).join(', ') || '—'}
                                {br.phone ? ` · ${br.phone}` : ''}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Plan Quota Utilization + Owner Account */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                        <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                          <Gauge className="w-4 h-4 text-orange-600" /> Plan Quota Usage
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {sub?.plan_name || 'Standard'}
                        </span>
                      </div>
                      <div className="space-y-3.5">
                        <QuotaRow label="Active Staff Users" used={usage?.users || 0} limit={sub?.user_limit} />
                        <QuotaRow label="Branches" used={usage?.branches || 0} limit={sub?.branch_limit} />
                        <QuotaRow label="Dining Tables" used={usage?.tables || 0} limit={sub?.table_limit} />
                        <QuotaRow
                          label="Orders This Month"
                          used={usage?.monthly_orders || 0}
                          limit={sub?.monthly_order_limit}
                        />
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5 text-xs shadow-sm">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                          <UserCheck className="w-4 h-4 text-orange-600" /> Owner & Login Security
                        </span>
                        {isOwnerLocked ? (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={handleUnlockOwner}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold hover:bg-amber-200 disabled:opacity-50"
                          >
                            <Unlock className="w-3 h-3" /> Unlock Account
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTab('staff')}
                            className="text-xs font-semibold text-orange-600 hover:underline"
                          >
                            View All Staff
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-y-2.5 gap-x-3 text-slate-600">
                        <span className="text-slate-400">Full Name</span>
                        <span className="col-span-2 font-semibold text-slate-900">{t.owner_name || '—'}</span>
                        <span className="text-slate-400">Username</span>
                        <span className="col-span-2 font-mono text-slate-800">@{t.owner_username || '—'}</span>
                        <span className="text-slate-400">Mobile</span>
                        <span className="col-span-2 text-slate-800">{t.owner_mobile || '—'}</span>
                        <span className="text-slate-400">Email</span>
                        <span className="col-span-2 text-slate-800">{t.owner_email || '—'}</span>
                        <span className="text-slate-400">Last Login</span>
                        <span className="col-span-2 text-slate-800">{formatDateTimeIst(t.owner_last_login_at)}</span>
                        <span className="text-slate-400">Login Security</span>
                        <span className="col-span-2">
                          {isOwnerLocked ? (
                            <span className="text-red-700 font-semibold">
                              Locked until {formatDateTimeIst(t.owner_locked_until)} ({t.owner_failed_attempts} failed)
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-semibold">
                              Healthy ({t.owner_failed_attempts || 0} failed attempts)
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Edit Restaurant & Owner Details (Full Page Form) */}
            {activeTab === 'edit' && !isArchived && (
              <form
                onSubmit={handleSaveEdit}
                className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6 shadow-sm"
              >
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Edit Restaurant & Owner Details
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Update legal details, business classification, operational status, and owner contact records.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Legal Name *</label>
                    <input
                      type="text"
                      required
                      value={editForm.name}
                      onChange={(e) => {
                        setEditForm({ ...editForm, name: e.target.value });
                        setEditErrors((p) => ({ ...p, name: undefined }));
                      }}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        editErrors.name ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {editErrors.name && <p className="mt-1 text-xs text-red-600">{editErrors.name}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name *</label>
                    <input
                      type="text"
                      required
                      value={editForm.displayName}
                      onChange={(e) => {
                        setEditForm({ ...editForm, displayName: e.target.value });
                        setEditErrors((p) => ({ ...p, displayName: undefined }));
                      }}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        editErrors.displayName ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {editErrors.displayName && <p className="mt-1 text-xs text-red-600">{editErrors.displayName}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Business Type</label>
                    <select
                      value={editForm.businessType}
                      onChange={(e) => setEditForm({ ...editForm, businessType: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                    >
                      {BUSINESS_TYPES.map((bt) => (
                        <option key={bt.value} value={bt.value}>
                          {bt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Account Status</label>
                    <select
                      value={editForm.status}
                      onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="suspended">Suspended</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                  {editForm.status !== 'active' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Suspension / Inactive Reason
                      </label>
                      <input
                        type="text"
                        value={editForm.suspensionReason}
                        onChange={(e) => setEditForm({ ...editForm, suspensionReason: e.target.value })}
                        placeholder="Reason visible in logs / enforcement"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Street Address</label>
                    <input
                      type="text"
                      value={editForm.address}
                      onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">PIN Code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="e.g. 560001"
                      value={editForm.pinCode}
                      onChange={(e) => {
                        const clean = sanitizeDigitsInput(e.target.value, 6);
                        setEditForm({ ...editForm, pinCode: clean });
                        setEditErrors((p) => ({
                          ...p,
                          pinCode: clean ? validatePinCode(clean) : undefined
                        }));
                      }}
                      onBlur={() =>
                        setEditErrors((p) => ({ ...p, pinCode: validatePinCode(editForm.pinCode) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm font-mono ${
                        editErrors.pinCode ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {editErrors.pinCode && <p className="mt-1 text-xs text-red-600">{editErrors.pinCode}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
                    <SearchableSelect
                      size="sm"
                      value={resolveIndianStateName(editForm.state) || editForm.state}
                      options={INDIAN_STATE_NAMES}
                      clearable
                      onChange={(nextState) => {
                        const validCities = getCitiesForState(nextState);
                        const keepCity = nextState && validCities.includes(editForm.city) ? editForm.city : '';
                        setEditForm({ ...editForm, state: nextState, city: keepCity });
                      }}
                      placeholder="Select state / UT"
                      searchPlaceholder="Search state or UT..."
                      ariaLabel="Restaurant State"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                    <SearchableSelect
                      size="sm"
                      value={editForm.city}
                      options={getCitiesForState(editForm.state)}
                      disabled={!editForm.state}
                      allowCustom
                      clearable
                      onChange={(nextCity) => setEditForm({ ...editForm, city: nextCity })}
                      placeholder={editForm.state ? 'Search & select city' : 'Select state first'}
                      searchPlaceholder="Search city..."
                      emptyText="Type town name to add it"
                      ariaLabel="Restaurant City"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Restaurant Phone</label>
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder="9876543210 or 080-41234567"
                      value={editForm.phone}
                      onChange={(e) => {
                        setEditForm({ ...editForm, phone: sanitizePhoneInput(e.target.value) });
                        setEditErrors((p) => ({ ...p, phone: undefined }));
                      }}
                      onBlur={() =>
                        setEditErrors((p) => ({ ...p, phone: validateIndianPhone(editForm.phone) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        editErrors.phone ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {editErrors.phone && <p className="mt-1 text-xs text-red-600">{editErrors.phone}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Restaurant Email</label>
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) => {
                        setEditForm({ ...editForm, email: e.target.value });
                        setEditErrors((p) => ({ ...p, email: undefined }));
                      }}
                      onBlur={() =>
                        setEditErrors((p) => ({ ...p, email: validateEmail(editForm.email) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        editErrors.email ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {editErrors.email && <p className="mt-1 text-xs text-red-600">{editErrors.email}</p>}
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5 space-y-4">
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Owner Contact Details
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Name</label>
                      <input
                        type="text"
                        value={editForm.ownerName}
                        onChange={(e) => {
                          setEditForm({ ...editForm, ownerName: e.target.value });
                          setEditErrors((p) => ({ ...p, ownerName: undefined }));
                        }}
                        className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                          editErrors.ownerName ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      {editErrors.ownerName && <p className="mt-1 text-xs text-red-600">{editErrors.ownerName}</p>}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Mobile</label>
                      <input
                        type="tel"
                        inputMode="tel"
                        placeholder="e.g. 9876543210"
                        value={editForm.ownerMobile}
                        onChange={(e) => {
                          setEditForm({ ...editForm, ownerMobile: sanitizePhoneInput(e.target.value) });
                          setEditErrors((p) => ({ ...p, ownerMobile: undefined }));
                        }}
                        onBlur={() =>
                          setEditErrors((p) => ({ ...p, ownerMobile: validateIndianMobile(editForm.ownerMobile) }))
                        }
                        className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                          editErrors.ownerMobile ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      {editErrors.ownerMobile && <p className="mt-1 text-xs text-red-600">{editErrors.ownerMobile}</p>}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Email</label>
                      <input
                        type="email"
                        value={editForm.ownerEmail}
                        onChange={(e) => {
                          setEditForm({ ...editForm, ownerEmail: e.target.value });
                          setEditErrors((p) => ({ ...p, ownerEmail: undefined }));
                        }}
                        onBlur={() =>
                          setEditErrors((p) => ({ ...p, ownerEmail: validateEmail(editForm.ownerEmail) }))
                        }
                        className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                          editErrors.ownerEmail ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      {editErrors.ownerEmail && <p className="mt-1 text-xs text-red-600">{editErrors.ownerEmail}</p>}
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditForm(buildEditFormState(t));
                      setTab('overview');
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
                  >
                    <Save className="w-4 h-4" />
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            {/* TAB 3: Plans & Payments */}
            {activeTab === 'billing' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-slate-200 p-4 bg-white shadow-sm">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Current Plan</div>
                    <div className="text-lg font-extrabold text-slate-900 mt-1">{sub?.plan_name || 'None'}</div>
                    <div className="text-xs text-slate-500 capitalize">Status: {sub?.status || '—'}</div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-4 bg-white shadow-sm">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Expiry Date</div>
                    <div className="text-lg font-extrabold text-slate-900 mt-1">
                      {formatDateIst(sub?.expires_at)}
                    </div>
                    <div className="text-xs text-slate-500">Grace ends: {formatDateIst(sub?.grace_ends_at)}</div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-4 bg-white shadow-sm">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Total Subscription Paid</div>
                    <div className="text-lg font-extrabold text-emerald-700 mt-1 tabular-nums">
                      {formatInr(totalPaidInr)}
                    </div>
                    <div className="text-xs text-slate-500">{(detail.payments || []).length} payment record(s)</div>
                  </div>
                </div>

                {/* Inline Assign / Renew Plan Form */}
                {showSubPanel && !isArchived && (
                  <form
                    onSubmit={handleSaveSubscription}
                    className="rounded-2xl border border-orange-200 bg-orange-50/40 p-5 space-y-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Assign / Renew Plan & Record Payment
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowSubPanel(false)}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Subscription Plan</label>
                        <select
                          value={subForm.planId}
                          onChange={(e) => {
                            const p = plans.find((x) => x.id === e.target.value);
                            setSubForm({
                              ...subForm,
                              planId: e.target.value,
                              durationDays: String(p?.duration_days || 30),
                              amountInr: String(p?.price_inr ?? 0)
                            });
                          }}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        >
                          {plans.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (₹{p.price_inr} / {p.billing_cycle})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                        <select
                          value={subForm.status}
                          onChange={(e) => setSubForm({ ...subForm, status: e.target.value as any })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        >
                          <option value="active">Active</option>
                          <option value="trial">Trial</option>
                          <option value="grace_period">Grace Period</option>
                          <option value="expired">Expired</option>
                          <option value="suspended">Suspended</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Duration (Days)</label>
                        <input
                          type="number"
                          min="1"
                          value={subForm.durationDays}
                          onChange={(e) => setSubForm({ ...subForm, durationDays: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Manual Payment (₹)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={subForm.amountInr}
                          onChange={(e) => setSubForm({ ...subForm, amountInr: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method</label>
                        <select
                          value={subForm.paymentMethod}
                          onChange={(e) => setSubForm({ ...subForm, paymentMethod: e.target.value })}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          <option value="manual">Manual / Cash</option>
                          <option value="upi">UPI</option>
                          <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                          <option value="card">Card</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Reference</label>
                        <input
                          type="text"
                          value={subForm.referenceNumber}
                          onChange={(e) => setSubForm({ ...subForm, referenceNumber: e.target.value })}
                          placeholder="UPI / NEFT / Receipt Ref"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                        <input
                          type="text"
                          value={subForm.notes}
                          onChange={(e) => setSubForm({ ...subForm, notes: e.target.value })}
                          placeholder="Optional billing note"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowSubPanel(false)}
                        className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingSub}
                        className="px-5 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50"
                      >
                        {savingSub ? 'Saving...' : 'Save Subscription & Record Payment'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Subscription History */}
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                  <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Subscription History</span>
                    {!isArchived && !showSubPanel && (
                      <button
                        type="button"
                        onClick={() => {
                          syncSubFormFromPlan(detail, plans);
                          setShowSubPanel(true);
                        }}
                        className="text-xs font-bold text-orange-600 hover:underline"
                      >
                        + Assign / Renew Plan
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/60 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Plan</th>
                          <th className="px-4 py-2.5 font-semibold">Status</th>
                          <th className="px-4 py-2.5 font-semibold">Started</th>
                          <th className="px-4 py-2.5 font-semibold">Expires</th>
                          <th className="px-4 py-2.5 font-semibold">Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(detail.subscriptions || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              No subscription records.
                            </td>
                          </tr>
                        ) : (
                          detail.subscriptions.map((s: any) => (
                            <tr key={s.id}>
                              <td className="px-4 py-2.5 font-semibold text-slate-900">{s.plan_name}</td>
                              <td className="px-4 py-2.5 capitalize">{s.status}</td>
                              <td className="px-4 py-2.5 text-slate-600">{formatDateIst(s.started_at)}</td>
                              <td className="px-4 py-2.5 text-slate-600">{formatDateIst(s.expires_at)}</td>
                              <td className="px-4 py-2.5 text-slate-500">{s.notes || '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Subscription Payments */}
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                  <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                    Subscription Payment History
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/60 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">Paid At</th>
                          <th className="px-4 py-2.5 font-semibold">Plan</th>
                          <th className="px-4 py-2.5 font-semibold">Method / Ref</th>
                          <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                          <th className="px-4 py-2.5 font-semibold text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(detail.payments || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                              No subscription payments recorded yet.
                            </td>
                          </tr>
                        ) : (
                          detail.payments.map((p: any) => (
                            <tr key={p.id}>
                              <td className="px-4 py-2.5 text-slate-600">{formatDateTimeIst(p.paid_at)}</td>
                              <td className="px-4 py-2.5 font-semibold text-slate-900">{p.plan_name}</td>
                              <td className="px-4 py-2.5 text-slate-600">
                                <span className="uppercase">{p.payment_method}</span>
                                {p.reference_number ? ` · ${p.reference_number}` : ''}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                                {formatInr(p.amount_inr)}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <select
                                  value={p.status}
                                  onChange={(e) => handlePaymentStatusChange(p.id, e.target.value)}
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold"
                                >
                                  <option value="paid">Paid</option>
                                  <option value="pending">Pending</option>
                                  <option value="failed">Failed</option>
                                  <option value="refunded">Refunded</option>
                                </select>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* FOODER FULL DATA INSPECTION TABS */}
            {activeTab === 'orders' && id && <TenantOrdersTab tenantId={id} />}
            {activeTab === 'staff' && id && <TenantStaffTab tenantId={id} onChanged={loadAll} />}
            {activeTab === 'customers' && id && <TenantCustomersTab tenantId={id} />}
            {activeTab === 'menu' && id && <TenantMenuTab tenantId={id} />}
            {activeTab === 'operations' && id && <TenantOperationsTab tenantId={id} />}

            {/* TAB 4: Activity Logs */}
            {activeTab === 'audit' && (
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Time (IST)</th>
                        <th className="px-4 py-3 font-semibold">Actor</th>
                        <th className="px-4 py-3 font-semibold">Action</th>
                        <th className="px-4 py-3 font-semibold">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detail.recentAuditLogs || []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                            No audit events recorded for this restaurant.
                          </td>
                        </tr>
                      ) : (
                        detail.recentAuditLogs.map((log: any) => (
                          <tr key={log.id}>
                            <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                              {formatDateTimeIst(log.created_at)}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-800">
                              {log.actor_username || 'system'}
                              <span className="ml-1 text-[10px] text-slate-400">({log.actor_scope})</span>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">{log.action}</td>
                            <td className="px-4 py-2.5 text-slate-600">{log.summary || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Reset Owner Login Dialog */}
      <Modal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title={`Reset Owner Login — ${t?.display_name || ''}`}
        size="sm"
      >
        <form onSubmit={handleResetOwnerSubmit} className="space-y-4 text-sm">
          <div className="space-y-2">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="radio"
                checked={resetForm.mode === 'temporary_password'}
                onChange={() => setResetForm({ ...resetForm, mode: 'temporary_password' })}
                className="mt-1"
              />
              <div>
                <div className="font-bold text-slate-900">Temporary Password (Immediate)</div>
                <div className="text-xs text-slate-500">
                  Sets a one-time password, unlocks failed attempts, and revokes existing sessions.
                </div>
              </div>
            </label>
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="radio"
                checked={resetForm.mode === 'reset_token'}
                onChange={() => setResetForm({ ...resetForm, mode: 'reset_token' })}
                className="mt-1"
              />
              <div>
                <div className="font-bold text-slate-900">24h Password Reset Token</div>
                <div className="text-xs text-slate-500">
                  Generates a single-use reset token for self-service reset within 24 hours.
                </div>
              </div>
            </label>
          </div>
          {resetForm.mode === 'temporary_password' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Custom Temporary Password (leave blank to auto-generate)
              </label>
              <input
                type="text"
                minLength={8}
                placeholder="Auto-generated if blank"
                value={resetForm.temporaryPassword}
                onChange={(e) => setResetForm({ ...resetForm, temporaryPassword: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetModalOpen(false)}
              className="px-4 py-2 rounded-xl border text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold"
            >
              Generate
            </button>
          </div>
        </form>
      </Modal>

      {/* Generated Secret Output Dialog */}
      <Modal
        isOpen={Boolean(resetResult)}
        onClose={() => setResetResult(null)}
        title={
          resetResult?.mode === 'reset_token'
            ? 'Owner Reset Token Generated'
            : 'Owner Temporary Password Generated'
        }
        size="sm"
      >
        {resetResult && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">
              Share this one-time{' '}
              {resetResult.mode === 'reset_token'
                ? `reset token (valid ${resetResult.expiresInHours || 24}h)`
                : 'temporary password'}{' '}
              securely with the owner of <strong>{t?.display_name}</strong>.
            </p>
            <div className="p-3 rounded-xl bg-slate-900 text-orange-300 font-mono text-center text-sm sm:text-base font-bold break-all select-all">
              {resetResult.mode === 'reset_token' ? resetResult.resetToken : resetResult.tempPassword}
            </div>
            <button
              type="button"
              onClick={() => setResetResult(null)}
              className="w-full py-2 rounded-xl bg-slate-100 font-semibold text-slate-800"
            >
              Done
            </button>
          </div>
        )}
      </Modal>

      {/* Archive / Restore Confirmation Dialog */}
      <Modal
        isOpen={archiveModalOpen}
        onClose={() => setArchiveModalOpen(false)}
        title={isArchived ? 'Restore Restaurant Tenant' : 'Archive Restaurant Tenant'}
        size="sm"
      >
        {t && (
          <form onSubmit={handleArchiveOrRestoreConfirm} className="space-y-4 text-sm">
            {isArchived ? (
              <p className="text-slate-600">
                Restore <strong>{t.display_name}</strong> ({t.slug}) back to <strong>Active</strong> status so its
                owner and staff can log in again?
              </p>
            ) : (
              <>
                <p className="text-slate-600">
                  Archiving <strong>{t.display_name}</strong> ({t.slug}) immediately revokes all active logins and
                  blocks POS access, while preserving historical tax/invoice audit records.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Reason (optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Account closed / test tenant"
                    value={archiveReason}
                    onChange={(e) => setArchiveReason(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveModalOpen(false)}
                className="px-4 py-2 rounded-xl border text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-xl text-white text-sm font-semibold ${
                  isArchived ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {isArchived ? 'Confirm Restore' : 'Archive Restaurant'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </SuperAdminLayout>
  );
}
