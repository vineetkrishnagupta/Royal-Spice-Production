import React, { useEffect, useState } from 'react';
import { Archive, CreditCard, Edit2, Eye, KeyRound, Plus, RotateCcw } from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DataTable } from '../components/ui/DataTable';
import { RowActionsMenu } from '../components/ui/RowActionsMenu';
import { Modal } from '../components/ui/Modal';
import { TenantDetailModal } from '../components/tenants/TenantDetailModal';
import { useToast } from '../components/ui/ToastContext';
import { api, ApiError } from '../services/api';
import { formatDateIst } from '../utils/format';

const BUSINESS_TYPES = [
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'cafe', label: 'Cafe' },
  { value: 'bakery', label: 'Bakery' },
  { value: 'cloud_kitchen', label: 'Cloud Kitchen' },
  { value: 'takeaway', label: 'Takeaway' }
];

export function TenantsPage() {
  const { showToast } = useToast();
  const [tenants, setTenants] = useState<any[]>(
    () => api.peek<{ items: any[] }>('/super-admin/tenants?limit=50')?.items || []
  );
  const [plans, setPlans] = useState<any[]>(() => api.peek<any[]>('/super-admin/plans') || []);
  const [loading, setLoading] = useState(
    () => !(api.peek('/super-admin/tenants?limit=50') && api.peek('/super-admin/plans'))
  );
  const [statusFilter, setStatusFilter] = useState('');

  // Detail modal state
  const [detailTenantId, setDetailTenantId] = useState<string | null>(null);
  const [detailReloadKey, setDetailReloadKey] = useState(0);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    restaurantName: '',
    restaurantCode: '',
    businessType: 'restaurant',
    ownerName: '',
    ownerUsername: 'owner',
    ownerPassword: '',
    mobile: '',
    email: '',
    city: '',
    state: 'Karnataka',
    planCode: 'trial'
  });

  // Edit modal state
  const [editTarget, setEditTarget] = useState<any>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    displayName: '',
    businessType: 'restaurant',
    status: 'active' as 'active' | 'suspended' | 'inactive',
    suspensionReason: '',
    city: '',
    state: '',
    pinCode: '',
    address: '',
    phone: '',
    email: '',
    ownerName: '',
    ownerMobile: '',
    ownerEmail: ''
  });

  // Subscription modal state
  const [subTarget, setSubTarget] = useState<any>(null);
  const [subForm, setSubForm] = useState({
    planId: '',
    status: 'active' as 'trial' | 'active' | 'grace_period' | 'expired' | 'suspended',
    durationDays: '30',
    amountInr: '',
    paymentMethod: 'manual',
    referenceNumber: '',
    notes: ''
  });

  // Reset owner login modal state
  const [resetTarget, setResetTarget] = useState<any>(null);
  const [resetForm, setResetForm] = useState({
    mode: 'temporary_password' as 'temporary_password' | 'reset_token',
    temporaryPassword: ''
  });
  const [resetResult, setResetResult] = useState<{
    tenantName: string;
    mode: 'temporary_password' | 'reset_token';
    tempPassword?: string;
    resetToken?: string;
    expiresInHours?: number;
  } | null>(null);

  // Archive / restore modal state
  const [archiveTarget, setArchiveTarget] = useState<any>(null);
  const [archiveReason, setArchiveReason] = useState('');

  const loadData = async () => {
    const qs = new URLSearchParams({ limit: '50' });
    if (statusFilter) qs.set('status', statusFilter);
    const tKey = `/super-admin/tenants?${qs.toString()}`;
    const cachedT = api.peek<{ items: any[] }>(tKey);
    const cachedP = api.peek<any[]>('/super-admin/plans');
    if (cachedT && cachedP) {
      setTenants(cachedT.items || []);
      setPlans(cachedP);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const [tRes, pRes] = await Promise.all([
        api.get<{ items: any[] }>(tKey),
        api.get<any[]>('/super-admin/plans')
      ]);
      setTenants(tRes.items || []);
      setPlans(pRes);
      setDetailReloadKey((k) => k + 1);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load tenants', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/super-admin/tenants', {
        ...createForm,
        email: createForm.email || undefined
      });
      setCreateOpen(false);
      setCreateForm({
        restaurantName: '',
        restaurantCode: '',
        businessType: 'restaurant',
        ownerName: '',
        ownerUsername: 'owner',
        ownerPassword: '',
        mobile: '',
        email: '',
        city: '',
        state: 'Karnataka',
        planCode: 'trial'
      });
      showToast('Restaurant tenant created', 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create tenant', 'error');
    }
  };

  const openEditModal = (t: any) => {
    setEditTarget(t);
    setEditForm({
      name: t.name || '',
      displayName: t.display_name || '',
      businessType: t.business_type || 'restaurant',
      status: t.status || 'active',
      suspensionReason: t.suspension_reason || '',
      city: t.city || '',
      state: t.state || '',
      pinCode: t.pin_code || '',
      address: t.address || '',
      phone: t.restaurant_phone || t.owner_mobile || '',
      email: t.restaurant_email || '',
      ownerName: t.owner_name || '',
      ownerMobile: t.owner_mobile || '',
      ownerEmail: t.owner_email || ''
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await api.patch(`/super-admin/tenants/${editTarget.id}`, {
        name: editForm.name,
        displayName: editForm.displayName,
        businessType: editForm.businessType,
        status: editForm.status,
        suspensionReason: editForm.status === 'active' ? null : editForm.suspensionReason || null,
        city: editForm.city || null,
        state: editForm.state || null,
        pinCode: editForm.pinCode || null,
        address: editForm.address || null,
        phone: editForm.phone || null,
        email: editForm.email.trim(),
        ownerName: editForm.ownerName || undefined,
        ownerMobile: editForm.ownerMobile || undefined,
        ownerEmail: editForm.ownerEmail.trim()
      });
      setEditTarget(null);
      showToast('Restaurant details updated', 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update restaurant', 'error');
    }
  };

  const handleStatusChange = async (tenantId: string, status: string) => {
    try {
      await api.patch(`/super-admin/tenants/${tenantId}`, {
        status,
        suspensionReason: status === 'suspended' ? 'Suspended by Platform Admin' : null
      });
      showToast(`Tenant status updated to ${status}`, 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update tenant status', 'error');
    }
  };

  const openResetModal = (tenant: any) => {
    setResetTarget(tenant);
    setResetForm({ mode: 'temporary_password', temporaryPassword: '' });
  };

  const handleResetOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      const res = await api.post<any>(`/super-admin/tenants/${resetTarget.id}/reset-owner-login`, {
        mode: resetForm.mode,
        ...(resetForm.mode === 'temporary_password' && resetForm.temporaryPassword.trim()
          ? { temporaryPassword: resetForm.temporaryPassword.trim() }
          : {})
      });
      const tenantName = resetTarget.display_name;
      setResetTarget(null);
      setResetResult({
        tenantName,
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
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Reset failed', 'error');
    }
  };

  const openSubModal = (tenant: any) => {
    const matchedPlan = plans.find((p) => p.id === tenant.plan_id || p.code === tenant.plan_code) || plans[0];
    setSubTarget(tenant);
    setSubForm({
      planId: matchedPlan?.id || '',
      status: 'active',
      durationDays: String(matchedPlan?.duration_days || 30),
      amountInr: String(matchedPlan?.price_inr || 0),
      paymentMethod: 'manual',
      referenceNumber: '',
      notes: ''
    });
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subTarget) return;
    try {
      await api.post(`/super-admin/tenants/${subTarget.id}/subscriptions`, {
        planId: subForm.planId,
        status: subForm.status,
        durationDays: Number(subForm.durationDays),
        amountInr: Number(subForm.amountInr || 0),
        paymentMethod: subForm.paymentMethod || 'manual',
        referenceNumber: subForm.referenceNumber || null,
        notes: subForm.notes || null
      });
      setSubTarget(null);
      showToast('Subscription updated & payment recorded', 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update subscription', 'error');
    }
  };

  const handleArchiveOrRestoreConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveTarget) return;
    const isArchived = Boolean(archiveTarget.archived_at);
    try {
      if (isArchived) {
        await api.post(`/super-admin/tenants/${archiveTarget.id}/restore`);
        showToast(`${archiveTarget.display_name} restored to active`, 'success');
      } else {
        await api.delete(`/super-admin/tenants/${archiveTarget.id}`, {
          reason: archiveReason.trim() || undefined
        });
        showToast(`${archiveTarget.display_name} archived & active sessions revoked`, 'success');
      }
      setArchiveTarget(null);
      setArchiveReason('');
      if (detailTenantId === archiveTarget.id && !isArchived) {
        setDetailTenantId(null);
      }
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Action failed', 'error');
    }
  };

  return (
    <SuperAdminLayout title="Restaurants (Tenants)">
      <DataTable
        title="Registered Restaurants"
        subtitle="Manage tenant accounts, subscription plans, usage quotas, and access controls"
        loading={loading}
        rows={tenants}
        rowKey={(t) => t.id}
        searchable
        searchPlaceholder="Search restaurant, code, owner, city, or plan..."
        searchAccessor={(t) =>
          `${t.display_name} ${t.slug} ${t.city || ''} ${t.state || ''} ${t.owner_name} ${t.owner_username} ${t.owner_mobile} ${t.plan_name || ''}`
        }
        initialSortKey="name"
        toolbarRight={
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="flex-1 sm:flex-initial rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All Active & Suspended</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="inactive">Inactive</option>
              <option value="archived">Archived</option>
            </select>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex-1 sm:flex-initial justify-center inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition"
            >
              <Plus className="w-4 h-4" /> Create Restaurant
            </button>
          </div>
        }
        emptyTitle="No restaurants found"
        emptyDescription="Adjust the status filter or create a new restaurant tenant."
        columns={[
          {
            key: 'name',
            header: 'Restaurant',
            sortValue: (t) => t.display_name,
            render: (t) => (
              <button
                type="button"
                onClick={() => setDetailTenantId(t.id)}
                className="text-left group"
              >
                <div className="font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                  {t.display_name}
                </div>
                <div className="text-xs text-slate-500">
                  <span className="font-mono text-orange-700">{t.slug}</span>
                  {(t.city || t.state) ? ` · ${[t.city, t.state].filter(Boolean).join(', ')}` : ''}
                </div>
              </button>
            )
          },
          {
            key: 'owner',
            header: 'Owner',
            sortValue: (t) => t.owner_name,
            render: (t) => {
              const isLocked = Boolean(
                t.owner_locked_until && new Date(t.owner_locked_until).getTime() > Date.now()
              );
              return (
                <div className="text-xs">
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <span>{t.owner_name}</span>
                    {isLocked && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Locked
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500">@{t.owner_username} · {t.owner_mobile}</div>
                </div>
              );
            }
          },
          {
            key: 'plan',
            header: 'Plan & Expiry',
            sortValue: (t) => t.plan_name || '',
            render: (t) => (
              <div className="text-xs">
                <div className="font-semibold text-slate-800">
                  {t.plan_name || '—'} ({t.subscription_status || 'none'})
                </div>
                <div className="text-slate-500">Expires: {formatDateIst(t.subscription_expires_at)}</div>
              </div>
            )
          },
          {
            key: 'usage',
            header: 'Users / Branches',
            sortValue: (t) => Number(t.user_count || 0),
            render: (t) => (
              <span className="text-xs font-medium text-slate-700 tabular-nums">
                {t.user_count} users · {t.branch_count} branches
              </span>
            )
          },
          {
            key: 'status',
            header: 'Status',
            sortValue: (t) => (t.archived_at ? 'archived' : t.status),
            render: (t) =>
              t.archived_at ? (
                <span className="inline-block text-xs font-semibold rounded-lg px-2.5 py-1 bg-slate-200 text-slate-700">
                  Archived
                </span>
              ) : (
                <select
                  value={t.status}
                  onChange={(e) => handleStatusChange(t.id, e.target.value)}
                  className={`text-xs font-semibold rounded-lg px-2.5 py-1 border ${
                    t.status === 'active'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : t.status === 'suspended'
                      ? 'bg-red-50 text-red-800 border-red-200'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="inactive">Inactive</option>
                </select>
              )
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (t) => (
              <RowActionsMenu
                label={`Actions for ${t.display_name}`}
                items={[
                  {
                    key: 'details',
                    label: 'View Details & Usage',
                    icon: <Eye className="w-3.5 h-3.5" />,
                    onClick: () => setDetailTenantId(t.id)
                  },
                  {
                    key: 'edit',
                    label: 'Edit Restaurant',
                    icon: <Edit2 className="w-3.5 h-3.5" />,
                    hidden: Boolean(t.archived_at),
                    onClick: () => openEditModal(t)
                  },
                  {
                    key: 'plan',
                    label: 'Assign Plan / Payment',
                    icon: <CreditCard className="w-3.5 h-3.5" />,
                    variant: 'primary',
                    hidden: Boolean(t.archived_at),
                    onClick: () => openSubModal(t)
                  },
                  {
                    key: 'reset',
                    label: 'Reset Owner Login',
                    icon: <KeyRound className="w-3.5 h-3.5" />,
                    hidden: Boolean(t.archived_at),
                    onClick: () => openResetModal(t)
                  },
                  {
                    key: 'archive-restore',
                    label: t.archived_at ? 'Restore Restaurant' : 'Archive Restaurant',
                    icon: t.archived_at ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />,
                    variant: t.archived_at ? 'primary' : 'danger',
                    dividerBefore: true,
                    onClick: () => {
                      setArchiveReason('');
                      setArchiveTarget(t);
                    }
                  }
                ]}
              />
            )
          }
        ]}
      />

      {/* Tenant Comprehensive Detail Modal */}
      <TenantDetailModal
        tenantId={detailTenantId}
        reloadKey={detailReloadKey}
        onClose={() => setDetailTenantId(null)}
        onEdit={(t) => openEditModal(t)}
        onManageSub={(t) => openSubModal(t)}
        onResetOwner={(t) => openResetModal(t)}
        onArchiveOrRestore={(t) => {
          setArchiveReason('');
          setArchiveTarget(t);
        }}
        onRefreshParent={loadData}
      />

      {/* Create Restaurant Modal */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Restaurant Tenant" size="lg">
        <form onSubmit={handleCreateTenant} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="text" required placeholder="Restaurant Name *" value={createForm.restaurantName} onChange={(e) => setCreateForm({ ...createForm, restaurantName: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input type="text" required placeholder="Restaurant Code (slug) *" value={createForm.restaurantCode} onChange={(e) => setCreateForm({ ...createForm, restaurantCode: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <select value={createForm.businessType} onChange={(e) => setCreateForm({ ...createForm, businessType: e.target.value })} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
              {BUSINESS_TYPES.map((bt) => (
                <option key={bt.value} value={bt.value}>{bt.label}</option>
              ))}
            </select>
            <select value={createForm.planCode} onChange={(e) => setCreateForm({ ...createForm, planCode: e.target.value })} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
              {plans.map((p) => (
                <option key={p.id} value={p.code}>{p.name} (₹{p.price_inr} / {p.billing_cycle})</option>
              ))}
            </select>
            <input type="text" required placeholder="Owner Full Name *" value={createForm.ownerName} onChange={(e) => setCreateForm({ ...createForm, ownerName: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input type="text" required placeholder="Owner Username *" value={createForm.ownerUsername} onChange={(e) => setCreateForm({ ...createForm, ownerUsername: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input type="password" required minLength={8} placeholder="Initial Password (min 8 chars) *" value={createForm.ownerPassword} onChange={(e) => setCreateForm({ ...createForm, ownerPassword: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input type="tel" required placeholder="Mobile Number *" value={createForm.mobile} onChange={(e) => setCreateForm({ ...createForm, mobile: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input type="email" placeholder="Owner / Restaurant Email (optional)" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input type="text" required placeholder="City *" value={createForm.city} onChange={(e) => setCreateForm({ ...createForm, city: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            <input type="text" required placeholder="State *" value={createForm.state} onChange={(e) => setCreateForm({ ...createForm, state: e.target.value })} className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">Create Restaurant</button>
          </div>
        </form>
      </Modal>

      {/* Edit Restaurant & Owner Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Restaurant — ${editTarget?.display_name || ''}`}
        size="lg"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Legal Name *</label>
              <input type="text" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Display Name *</label>
              <input type="text" required value={editForm.displayName} onChange={(e) => setEditForm({ ...editForm, displayName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Business Type</label>
              <select value={editForm.businessType} onChange={(e) => setEditForm({ ...editForm, businessType: e.target.value })} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2">
                {BUSINESS_TYPES.map((bt) => (
                  <option key={bt.value} value={bt.value}>{bt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Account Status</label>
              <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2">
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            {editForm.status !== 'active' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Suspension / Inactive Reason</label>
                <input type="text" value={editForm.suspensionReason} onChange={(e) => setEditForm({ ...editForm, suspensionReason: e.target.value })} placeholder="Reason visible in logs / enforcement" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Address</label>
              <input type="text" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">PIN Code</label>
              <input type="text" value={editForm.pinCode} onChange={(e) => setEditForm({ ...editForm, pinCode: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">City</label>
              <input type="text" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">State</label>
              <input type="text" value={editForm.state} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Restaurant Phone</label>
              <input type="tel" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Restaurant Email</label>
              <input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div className="sm:col-span-2 border-t border-slate-200 pt-2 text-xs font-bold text-slate-500 uppercase">
              Owner Contact Details
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Owner Name</label>
              <input type="text" value={editForm.ownerName} onChange={(e) => setEditForm({ ...editForm, ownerName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Owner Mobile</label>
              <input type="tel" value={editForm.ownerMobile} onChange={(e) => setEditForm({ ...editForm, ownerMobile: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Owner Email</label>
              <input type="email" value={editForm.ownerEmail} onChange={(e) => setEditForm({ ...editForm, ownerEmail: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">Save Changes</button>
          </div>
        </form>
      </Modal>

      {/* Manage Subscription & Payment Modal */}
      <Modal isOpen={Boolean(subTarget)} onClose={() => setSubTarget(null)} title={`Manage Subscription — ${subTarget?.display_name || ''}`}>
        <form onSubmit={handleSaveSubscription} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">SaaS Plan</label>
            <select
              value={subForm.planId}
              onChange={(e) => {
                const p = plans.find((x) => x.id === e.target.value);
                setSubForm({ ...subForm, planId: e.target.value, durationDays: String(p?.duration_days || 30), amountInr: String(p?.price_inr || 0) });
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (₹{p.price_inr} / {p.billing_cycle})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Status</label>
              <select value={subForm.status} onChange={(e) => setSubForm({ ...subForm, status: e.target.value as any })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="active">Active</option>
                <option value="trial">Trial</option>
                <option value="grace_period">Grace Period</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Duration (Days)</label>
              <input type="number" min="1" value={subForm.durationDays} onChange={(e) => setSubForm({ ...subForm, durationDays: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Manual Payment (₹)</label>
              <input type="number" min="0" step="0.01" value={subForm.amountInr} onChange={(e) => setSubForm({ ...subForm, amountInr: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Payment Method</label>
              <select value={subForm.paymentMethod} onChange={(e) => setSubForm({ ...subForm, paymentMethod: e.target.value })} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="manual">Manual / Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
                <option value="card">Card</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium mb-1">Payment Reference</label>
              <input type="text" value={subForm.referenceNumber} onChange={(e) => setSubForm({ ...subForm, referenceNumber: e.target.value })} placeholder="UPI / NEFT / Receipt Ref" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium mb-1">Notes</label>
              <input type="text" value={subForm.notes} onChange={(e) => setSubForm({ ...subForm, notes: e.target.value })} placeholder="Optional billing note" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-orange-600 text-white font-semibold text-sm">Save Subscription & Record Payment</button>
        </form>
      </Modal>

      {/* Reset Owner Login Choice Modal */}
      <Modal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Owner Login — ${resetTarget?.display_name || ''}`}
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
                <div className="text-xs text-slate-500">Sets a one-time password, unlocks failed attempts, and revokes existing sessions.</div>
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
                <div className="text-xs text-slate-500">Generates a single-use reset token for self-service reset within 24 hours.</div>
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
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">Generate</button>
          </div>
        </form>
      </Modal>

      {/* Generated Secret Output Modal */}
      <Modal
        isOpen={Boolean(resetResult)}
        onClose={() => setResetResult(null)}
        title={resetResult?.mode === 'reset_token' ? 'Owner Reset Token Generated' : 'Owner Temporary Password Generated'}
        size="sm"
      >
        {resetResult && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">
              Share this one-time {resetResult.mode === 'reset_token' ? `reset token (valid ${resetResult.expiresInHours || 24}h)` : 'temporary password'} securely with the owner of <strong>{resetResult.tenantName}</strong>.
            </p>
            <div className="p-3 rounded-xl bg-slate-900 text-orange-300 font-mono text-center text-sm sm:text-base font-bold break-all select-all">
              {resetResult.mode === 'reset_token' ? resetResult.resetToken : resetResult.tempPassword}
            </div>
            <button type="button" onClick={() => setResetResult(null)} className="w-full py-2 rounded-xl bg-slate-100 font-semibold text-slate-800">Done</button>
          </div>
        )}
      </Modal>

      {/* Archive / Restore Confirmation Modal */}
      <Modal
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={archiveTarget?.archived_at ? 'Restore Restaurant Tenant' : 'Archive Restaurant Tenant'}
        size="sm"
      >
        {archiveTarget && (
          <form onSubmit={handleArchiveOrRestoreConfirm} className="space-y-4 text-sm">
            {archiveTarget.archived_at ? (
              <p className="text-slate-600">
                Restore <strong>{archiveTarget.display_name}</strong> ({archiveTarget.slug}) back to <strong>Active</strong> status so its owner and staff can log in again?
              </p>
            ) : (
              <>
                <p className="text-slate-600">
                  Archiving <strong>{archiveTarget.display_name}</strong> ({archiveTarget.slug}) immediately revokes all active logins and blocks POS access, while preserving historical tax/invoice audit records. You can restore it later from the <em>Archived</em> filter.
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
              <button type="button" onClick={() => setArchiveTarget(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-xl text-white text-sm font-semibold ${
                  archiveTarget.archived_at ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {archiveTarget.archived_at ? 'Confirm Restore' : 'Archive Restaurant'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </SuperAdminLayout>
  );
}
