import React, { useEffect, useState } from 'react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { SubscriptionSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { api, ApiError } from '../../services/api';
import { formatDateIst, formatInr } from '../../utils/format';

export function SubscriptionPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<any>(() => api.peek<any>('/subscriptions/current'));
  const [loading, setLoading] = useState(() => !api.peek<any>('/subscriptions/current'));

  useEffect(() => {
    api
      .get<any>('/subscriptions/current')
      .then(setData)
      .catch((err) => showToast(err instanceof ApiError ? err.message : 'Failed to load subscription', 'error'))
      .finally(() => setLoading(false));
  }, [showToast]);

  return (
    <AppLayout title="Subscription">
      {loading || !data ? (
        <SubscriptionSkeleton />
      ) : (
        <div className="space-y-5">
          <PageHeader
            title="Subscription"
            subtitle="Current plan limits, billing cycle, and payment records"
          />

          {/* Current Plan */}
          {data.current && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold uppercase text-slate-400">Current Subscription Plan</div>
                <div className="text-2xl font-extrabold text-slate-900 mt-1">
                  {data.current.plan_name}{' '}
                  <span className="text-sm font-semibold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 capitalize ml-2">
                    {data.current.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="text-sm text-slate-600 mt-1">
                  Expires on <strong>{formatDateIst(data.current.expires_at)}</strong>
                  {data.daysRemaining !== null && (
                    <span className="ml-2 text-xs text-slate-500">
                      ({data.daysRemaining >= 0 ? `${data.daysRemaining} day(s) remaining` : 'Expired'})
                    </span>
                  )}
                </div>
              </div>
              <div className="text-left sm:text-right">
                <div className="text-2xl font-bold text-slate-900">{formatInr(data.current.price_inr)}</div>
                <div className="text-xs text-slate-500 uppercase">/ {data.current.billing_cycle}</div>
              </div>
            </div>
          )}

          {/* Usage Metrics */}
          {data.current && data.usage && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Active Staff Users', used: data.usage.users, limit: data.current.user_limit },
                { label: 'Outlet Branches', used: data.usage.branches, limit: data.current.branch_limit },
                { label: 'Dining Tables', used: data.usage.tables, limit: data.current.table_limit },
                { label: 'Orders This Month', used: data.usage.monthly_orders, limit: data.current.monthly_order_limit }
              ].map((m) => {
                const pct = Math.min(100, Math.round((m.used / Math.max(1, m.limit)) * 100));
                return (
                  <div key={m.label} className="bg-white rounded-2xl border border-slate-200 p-4">
                    <div className="text-xs font-semibold text-slate-500">{m.label}</div>
                    <div className="text-xl font-extrabold text-slate-900 mt-1">
                      {m.used} <span className="text-sm font-normal text-slate-400">/ {m.limit}</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full mt-3 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct >= 90 ? 'bg-red-500' : 'bg-orange-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Payment History */}
          <DataTable
            title="Subscription Payment Records"
            rows={(data.payments || []) as any[]}
            rowKey={(p) => p.id}
            emptyTitle="No manual subscription payments recorded yet"
            columns={[
              { key: 'date', header: 'Date', sortValue: (p) => new Date(p.paid_at).getTime(), render: (p) => formatDateIst(p.paid_at) },
              { key: 'plan', header: 'Plan', sortValue: (p) => p.plan_name, render: (p) => <strong>{p.plan_name}</strong> },
              { key: 'method', header: 'Method', render: (p) => <span className="uppercase text-xs font-semibold">{p.payment_method}</span> },
              { key: 'ref', header: 'Reference', render: (p) => p.reference_number || '—' },
              { key: 'amt', header: 'Amount', align: 'right', sortValue: (p) => Number(p.amount_inr), render: (p) => <strong>{formatInr(p.amount_inr)}</strong> }
            ]}
          />

          <div className="rounded-xl bg-slate-100 border border-slate-200 p-4 text-xs text-slate-600">
            Manual billing mode is currently active. To upgrade or renew your subscription plan, please contact your platform administrator with your Restaurant Code.
          </div>
        </div>
      )}
    </AppLayout>
  );
}
