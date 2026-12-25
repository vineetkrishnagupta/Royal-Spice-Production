import React, { useEffect, useState } from 'react';
import { Plus, Edit2, Power } from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DataTable } from '../components/ui/DataTable';
import { RowActionsMenu } from '../components/ui/RowActionsMenu';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { useToast } from '../components/ui/ToastContext';
import { api, ApiError } from '../services/api';
import { formatInr } from '../utils/format';

export function PlansPage() {
  const { showToast } = useToast();
  const [plans, setPlans] = useState<any[]>(() => api.peek<any[]>('/super-admin/plans') || []);
  const [loading, setLoading] = useState(() => !api.peek('/super-admin/plans'));
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({
    name: '',
    code: '',
    description: '',
    tagline: '',
    ctaLabel: 'Get Started',
    isPopular: false,
    marketingFeaturesText: '',
    sortOrder: '0',
    priceInr: '999',
    billingCycle: 'monthly' as 'monthly' | 'quarterly' | 'yearly' | 'custom',
    durationDays: '30',
    trialDays: '0',
    userLimit: '10',
    branchLimit: '1',
    tableLimit: '25',
    monthlyOrderLimit: '3000',
    isActive: true,
    isDefaultTrial: false
  });

  const loadPlans = async () => {
    if (!api.peek('/super-admin/plans')) setLoading(true);
    try {
      const data = await api.get<any[]>('/super-admin/plans');
      setPlans(data);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load plans', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '', code: '', description: '', tagline: '', ctaLabel: 'Get Started',
      isPopular: false, marketingFeaturesText: '', sortOrder: String(plans.length + 1),
      priceInr: '999', billingCycle: 'monthly',
      durationDays: '30', trialDays: '0', userLimit: '10', branchLimit: '1',
      tableLimit: '25', monthlyOrderLimit: '3000', isActive: true, isDefaultTrial: false
    });
    setModalOpen(true);
  };

  const openEdit = (p: any) => {
    setEditing(p);
    setForm({
      name: p.name, code: p.code, description: p.description || '',
      tagline: p.tagline || '', ctaLabel: p.cta_label || 'Get Started',
      isPopular: Boolean(p.is_popular),
      marketingFeaturesText: Array.isArray(p.marketing_features) ? p.marketing_features.join('\n') : '',
      sortOrder: String(p.sort_order ?? 0),
      priceInr: String(p.price_inr), billingCycle: p.billing_cycle,
      durationDays: String(p.duration_days), trialDays: String(p.trial_days),
      userLimit: String(p.user_limit), branchLimit: String(p.branch_limit),
      tableLimit: String(p.table_limit), monthlyOrderLimit: String(p.monthly_order_limit),
      isActive: Boolean(p.is_active), isDefaultTrial: Boolean(p.is_default_trial)
    });
    setModalOpen(true);
  };

  const togglePlanActive = async (plan: any) => {
    try {
      await api.patch(`/super-admin/plans/${plan.id}`, { isActive: !plan.is_active });
      showToast(`Plan "${plan.name}" ${plan.is_active ? 'disabled' : 'activated'}`, 'info');
      loadPlans();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update plan status', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: form.name,
        code: form.code,
        description: form.description || null,
        tagline: form.tagline || null,
        ctaLabel: form.ctaLabel || 'Get Started',
        isPopular: form.isPopular,
        marketingFeatures: form.marketingFeaturesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        sortOrder: Number(form.sortOrder || 0),
        priceInr: Number(form.priceInr),
        billingCycle: form.billingCycle,
        durationDays: Number(form.durationDays),
        trialDays: Number(form.trialDays),
        userLimit: Number(form.userLimit),
        branchLimit: Number(form.branchLimit),
        tableLimit: Number(form.tableLimit),
        monthlyOrderLimit: Number(form.monthlyOrderLimit),
        isActive: form.isActive,
        isDefaultTrial: form.isDefaultTrial
      };
      if (editing) {
        await api.patch(`/super-admin/plans/${editing.id}`, payload);
        showToast('Plan updated', 'success');
      } else {
        await api.post('/super-admin/plans', payload);
        showToast('Plan created', 'success');
      }
      setModalOpen(false);
      loadPlans();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save plan', 'error');
    }
  };

  return (
    <SuperAdminLayout title="Plans">
      <DataTable
        title="Subscription Plans"
        subtitle="Configure pricing, billing cycles, trial periods, and tenant quotas"
        loading={loading}
        rows={plans}
        rowKey={(p) => p.id}
        searchable
        searchPlaceholder="Search plan name, code, or billing cycle..."
        searchAccessor={(p) => `${p.name} ${p.code} ${p.billing_cycle} ${p.description || ''}`}
        initialSortKey="price"
        toolbarRight={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 transition"
          >
            <Plus className="w-4 h-4" /> Create Plan
          </button>
        }
        emptyTitle="No subscription plans yet"
        emptyDescription="Create your first subscription plan for restaurants."
        columns={[
          {
            key: 'name',
            header: 'Plan',
            sortValue: (p) => p.name,
            render: (p) => (
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{p.name}</span>
                  <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                    {p.code}
                  </span>
                </div>
                {p.description && <div className="text-xs text-slate-500 mt-0.5">{p.description}</div>}
              </div>
            )
          },
          {
            key: 'price',
            header: 'Price & Cycle',
            align: 'right',
            sortValue: (p) => Number(p.price_inr || 0),
            render: (p) => (
              <div>
                <div className="font-bold text-slate-900 tabular-nums">{formatInr(p.price_inr)}</div>
                <div className="text-xs text-slate-500 capitalize">/ {p.billing_cycle}</div>
              </div>
            )
          },
          {
            key: 'duration',
            header: 'Duration / Trial',
            align: 'right',
            sortValue: (p) => Number(p.duration_days || 0),
            render: (p) => (
              <div className="text-xs tabular-nums">
                <div className="font-semibold text-slate-800">{p.duration_days} days</div>
                <div className="text-slate-500">Trial: {p.trial_days} days</div>
              </div>
            )
          },
          {
            key: 'limits',
            header: 'Quotas & Limits',
            sortValue: (p) => Number(p.user_limit || 0),
            render: (p) => (
              <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-slate-700">
                <span className="px-2 py-0.5 rounded-md bg-slate-100">{p.user_limit} users</span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100">{p.branch_limit} branches</span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100">{p.table_limit} tables</span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100">{p.monthly_order_limit} orders/mo</span>
              </div>
            )
          },
          {
            key: 'status',
            header: 'Status',
            sortValue: (p) => (p.is_active ? 1 : 0),
            render: (p) => (
              <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
                <span className={`px-2.5 py-0.5 rounded-full ${p.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                  {p.is_active ? 'Active' : 'Disabled'}
                </span>
                {p.is_default_trial && (
                  <span className="px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800">Default Trial</span>
                )}
                {p.is_popular && (
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">Popular</span>
                )}
              </div>
            )
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (p) => (
              <RowActionsMenu
                label={`Actions for ${p.name}`}
                items={[
                  {
                    key: 'edit',
                    label: 'Edit Plan',
                    icon: <Edit2 className="w-3.5 h-3.5" />,
                    onClick: () => openEdit(p)
                  },
                  {
                    key: 'toggle',
                    label: p.is_active ? 'Disable Plan' : 'Activate Plan',
                    icon: <Power className="w-3.5 h-3.5" />,
                    onClick: () => togglePlanActive(p)
                  }
                ]}
              />
            )
          }
        ]}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Subscription Plan' : 'Create Subscription Plan'} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Plan Name *</label><input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Plan Code *</label><input type="text" required disabled={Boolean(editing)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100" /></div>
            <div><label className="block text-xs font-medium mb-1">Price (₹)</label><input type="number" min="0" step="0.01" value={form.priceInr} onChange={(e) => setForm({ ...form, priceInr: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div>
              <label className="block text-xs font-medium mb-1">Billing Cycle</label>
              <Select
                value={form.billingCycle}
                onChange={(val) => setForm({ ...form, billingCycle: val as any })}
                ariaLabel="Billing Cycle"
                options={[
                  { value: 'monthly', label: 'Monthly' },
                  { value: 'quarterly', label: 'Quarterly' },
                  { value: 'yearly', label: 'Yearly' },
                  { value: 'custom', label: 'Custom' }
                ]}
              />
            </div>
            <div><label className="block text-xs font-medium mb-1">Duration Days</label><input type="number" min="1" value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Trial Days</label><input type="number" min="0" value={form.trialDays} onChange={(e) => setForm({ ...form, trialDays: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">User Limit</label><input type="number" min="1" value={form.userLimit} onChange={(e) => setForm({ ...form, userLimit: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Branch Limit</label><input type="number" min="1" value={form.branchLimit} onChange={(e) => setForm({ ...form, branchLimit: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Table Limit</label><input type="number" min="1" value={form.tableLimit} onChange={(e) => setForm({ ...form, tableLimit: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Monthly Order Limit</label><input type="number" min="1" value={form.monthlyOrderLimit} onChange={(e) => setForm({ ...form, monthlyOrderLimit: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div className="sm:col-span-2"><label className="block text-xs font-medium mb-1">Description</label><input type="text" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Public Tagline (Website)</label><input type="text" value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} placeholder="Ideal for growing restaurants" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Public CTA Button Label</label><input type="text" value={form.ctaLabel} onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })} placeholder="Get Started" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-medium mb-1">Website Display Order</label><input type="number" min="0" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" /></div>
            <label className="flex items-center gap-2 text-sm pt-5"><input type="checkbox" checked={form.isPopular} onChange={(e) => setForm({ ...form, isPopular: e.target.checked })} /><span>Highlight as Most Popular</span></label>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Website Feature Bullets (one per line)</label>
              <textarea rows={3} value={form.marketingFeaturesText} onChange={(e) => setForm({ ...form, marketingFeaturesText: e.target.value })} placeholder="Fast GST billing & thermal printing&#10;Kitchen Display & KOT routing" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /><span>Plan Active</span></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isDefaultTrial} onChange={(e) => setForm({ ...form, isDefaultTrial: e.target.checked })} /><span>Default Trial Plan</span></label>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">Save Plan</button>
          </div>
        </form>
      </Modal>
    </SuperAdminLayout>
  );
}
