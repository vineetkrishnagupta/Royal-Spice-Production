import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, PauseCircle, IndianRupee } from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DashboardSkeleton } from '../components/ui/StateViews';
import { useToast } from '../components/ui/ToastContext';
import { api, ApiError } from '../services/api';
import { formatInr } from '../utils/format';

export function SuperAdminDashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<any>(() => api.peek<any>('/super-admin/dashboard'));
  const [loading, setLoading] = useState(() => !api.peek<any>('/super-admin/dashboard'));

  useEffect(() => {
    api
      .get<any>('/super-admin/dashboard')
      .then(setData)
      .catch((err) => showToast(err instanceof ApiError ? err.message : 'Failed to load dashboard', 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  return (
    <SuperAdminLayout title="Platform Overview">
      {loading || !data ? (
        <DashboardSkeleton />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>Total Restaurants</span>
                <Building2 className="w-5 h-5 text-orange-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">{data.tenants.total}</div>
              <div className="text-xs text-slate-500 mt-1">
                {data.tenants.active} Active · {data.tenants.suspended} Suspended
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>Active & Trial Plans</span>
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">
                {data.subscriptions.active + data.subscriptions.trial}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {data.subscriptions.trial} Trial · {data.subscriptions.active} Paid Active
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>Grace / Expired</span>
                <PauseCircle className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">
                {data.subscriptions.gracePeriod + data.subscriptions.expired}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {data.subscriptions.gracePeriod} Grace · {data.subscriptions.expired} Expired
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>SaaS Revenue</span>
                <IndianRupee className="w-5 h-5 text-blue-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">
                {formatInr(data.revenue.totalSubscriptionRevenueInr)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {data.revenue.subscriptionPaymentsCount} recorded subscription payment(s)
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6">
            <h2 className="font-bold text-slate-900 mb-4">Tenants by SaaS Plan</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {data.planDistribution.map((p: any) => (
                <div key={p.code} className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                  <div className="text-sm font-bold text-slate-900">{p.name}</div>
                  <div className="text-2xl font-extrabold text-orange-600 mt-1">{p.tenant_count}</div>
                  <div className="text-xs text-slate-500">Restaurants</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900 text-slate-200 p-5 text-xs">
            <strong>Tenant Privacy Guard Active:</strong> Super Admin views platform metrics, tenant status, and subscription records only. Individual restaurant bills, menus, and customer transaction rows remain strictly isolated inside each fooder tenant.
          </div>
        </div>
      )}
    </SuperAdminLayout>
  );
}
