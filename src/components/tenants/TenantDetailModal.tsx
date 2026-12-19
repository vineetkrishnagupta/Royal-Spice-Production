import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Building2,
  CreditCard,
  Edit2,
  History,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  Unlock,
  UserCheck
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { api, ApiError } from '../../services/api';
import { formatDateIst, formatDateTimeIst, formatInr } from '../../utils/format';

interface TenantDetailModalProps {
  tenantId: string | null;
  reloadKey: number;
  onClose: () => void;
  onEdit: (tenant: any) => void;
  onManageSub: (tenant: any) => void;
  onResetOwner: (tenant: any) => void;
  onArchiveOrRestore: (tenant: any) => void;
  onRefreshParent: () => void;
}

type DetailTab = 'overview' | 'billing' | 'audit';

function QuotaCard({ label, used, limit }: { label: string; used: number; limit?: number | null }) {
  const safeLimit = limit && limit > 0 ? limit : 0;
  const pct = safeLimit > 0 ? Math.min(100, Math.round((used / safeLimit) * 100)) : 0;
  const barColor = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500';

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-600">{label}</span>
        <span className="font-bold text-slate-900 tabular-nums">
          {used}
          {safeLimit > 0 ? ` / ${safeLimit}` : ''}
        </span>
      </div>
      {safeLimit > 0 && (
        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export function TenantDetailModal({
  tenantId,
  reloadKey,
  onClose,
  onEdit,
  onManageSub,
  onResetOwner,
  onArchiveOrRestore,
  onRefreshParent
}: TenantDetailModalProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<DetailTab>('overview');
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [busyAction, setBusyAction] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!tenantId) return;
    const key = `/super-admin/tenants/${tenantId}`;
    const cached = api.peek<any>(key);
    if (cached) {
      setDetail(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const res = await api.get<any>(key);
      setDetail(res);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load restaurant details', 'error');
    } finally {
      setLoading(false);
    }
  }, [tenantId, showToast]);

  useEffect(() => {
    if (tenantId) {
      setTab('overview');
      loadDetail();
    } else {
      setDetail(null);
    }
  }, [tenantId, reloadKey, loadDetail]);

  const handleUnlockOwner = async () => {
    if (!tenantId || busyAction) return;
    setBusyAction(true);
    try {
      await api.patch(`/super-admin/tenants/${tenantId}`, { unlockOwner: true });
      showToast('Owner login lock cleared', 'success');
      await loadDetail();
      onRefreshParent();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to unlock owner', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handlePaymentStatusChange = async (paymentId: string, status: string) => {
    if (!tenantId) return;
    try {
      await api.patch(`/super-admin/tenants/${tenantId}/payments/${paymentId}`, { status });
      showToast('Payment record updated', 'success');
      await loadDetail();
      onRefreshParent();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update payment status', 'error');
    }
  };

  const t = detail?.tenant;
  const sub = detail?.currentSubscription;
  const usage = detail?.usage;
  const isArchived = Boolean(t?.archived_at);
  const isOwnerLocked = Boolean(
    t?.owner_locked_until && new Date(t.owner_locked_until).getTime() > Date.now()
  );

  const totalPaidInr = (detail?.payments || [])
    .filter((p: any) => p.status === 'paid')
    .reduce((sum: number, p: any) => sum + Number(p.amount_inr || 0), 0);

  return (
    <Modal
      isOpen={Boolean(tenantId)}
      onClose={onClose}
      title={t ? `${t.display_name} (${t.slug})` : 'Restaurant Details'}
      size="xl"
    >
      {loading || !detail ? (
        <div className="space-y-4 animate-pulse py-2">
          <div className="h-14 rounded-xl bg-slate-100" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-slate-100" />
            ))}
          </div>
          <div className="h-44 rounded-xl bg-slate-100" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Quick Header Action Bar */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`px-2.5 py-1 rounded-full font-bold uppercase ${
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
              <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 font-semibold text-slate-700 capitalize">
                {(t.business_type || 'restaurant').replace('_', ' ')}
              </span>
              {(t.city || t.state) && (
                <span className="text-slate-600 font-medium">
                  {[t.city, t.state].filter(Boolean).join(', ')}
                </span>
              )}
              {t.suspension_reason && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700">
                  <ShieldAlert className="w-3.5 h-3.5" /> {t.suspension_reason}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isArchived && (
                <>
                  <button
                    type="button"
                    onClick={() => onEdit(t)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Edit2 className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onManageSub({ ...t, plan_id: sub?.plan_id, plan_code: sub?.plan_code })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <CreditCard className="w-3.5 h-3.5" /> Plan / Pay
                  </button>
                  <button
                    type="button"
                    onClick={() => onResetOwner(t)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 text-xs font-semibold text-orange-700 hover:bg-orange-100"
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Reset Login
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onArchiveOrRestore(t)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  isArchived
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-red-50 text-red-700 hover:bg-red-100'
                }`}
              >
                {isArchived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                {isArchived ? 'Restore Restaurant' : 'Archive'}
              </button>
            </div>
          </div>

          {/* Segmented Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
            {[
              { id: 'overview' as const, label: 'Overview & Usage', icon: <Building2 className="w-3.5 h-3.5" /> },
              {
                id: 'billing' as const,
                label: `Plans & Payments (${(detail.payments || []).length})`,
                icon: <CreditCard className="w-3.5 h-3.5" />
              },
              {
                id: 'audit' as const,
                label: `Activity Logs (${(detail.recentAuditLogs || []).length})`,
                icon: <History className="w-3.5 h-3.5" />
              }
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  tab === item.id ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="space-y-4">
              {/* Plan Quota Usage */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <QuotaCard label="Active Staff Users" used={usage?.users || 0} limit={sub?.user_limit} />
                <QuotaCard label="Branches" used={usage?.branches || 0} limit={sub?.branch_limit} />
                <QuotaCard label="Dining Tables" used={usage?.tables || 0} limit={sub?.table_limit} />
                <QuotaCard
                  label="Orders This Month"
                  used={usage?.monthly_orders || 0}
                  limit={sub?.monthly_order_limit}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Restaurant Profile Card */}
                <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-orange-600" /> Restaurant Profile
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-slate-600">
                    <span className="text-slate-400">Legal Name</span>
                    <span className="col-span-2 font-semibold text-slate-800">{t.name}</span>
                    <span className="text-slate-400">Display Name</span>
                    <span className="col-span-2 font-semibold text-slate-800">{t.display_name}</span>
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
                    <span className="text-slate-400">Created</span>
                    <span className="col-span-2 text-slate-800">{formatDateTimeIst(t.created_at)}</span>
                  </div>
                </div>

                {/* Owner Account Card */}
                <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-orange-600" /> Owner Account
                    </span>
                    {isOwnerLocked && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={handleUnlockOwner}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold hover:bg-amber-200 disabled:opacity-50"
                      >
                        <Unlock className="w-3 h-3" /> Unlock Account
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-slate-600">
                    <span className="text-slate-400">Full Name</span>
                    <span className="col-span-2 font-semibold text-slate-800">{t.owner_name || '—'}</span>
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
                        <span className="text-emerald-700 font-medium">
                          Healthy ({t.owner_failed_attempts || 0} failed attempts)
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Branches */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                  Branches ({(detail.branches || []).length})
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {(detail.branches || []).length === 0 ? (
                    <div className="p-4 text-slate-400">No active branches found.</div>
                  ) : (
                    detail.branches.map((br: any) => (
                      <div key={br.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-800">{br.name}</span>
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
          )}

          {tab === 'billing' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Current Plan</div>
                  <div className="text-base font-extrabold text-slate-900 mt-1">{sub?.plan_name || 'None'}</div>
                  <div className="text-xs text-slate-500 capitalize">Status: {sub?.status || '—'}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Expiry Date</div>
                  <div className="text-base font-extrabold text-slate-900 mt-1">{formatDateIst(sub?.expires_at)}</div>
                  <div className="text-xs text-slate-500">Grace ends: {formatDateIst(sub?.grace_ends_at)}</div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Total Subscription Paid</div>
                  <div className="text-base font-extrabold text-emerald-700 mt-1 tabular-nums">
                    {formatInr(totalPaidInr)}
                  </div>
                  <div className="text-xs text-slate-500">{(detail.payments || []).length} payment record(s)</div>
                </div>
              </div>

              {/* Subscription History */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Subscription History</span>
                  {!isArchived && (
                    <button
                      type="button"
                      onClick={() => onManageSub({ ...t, plan_id: sub?.plan_id, plan_code: sub?.plan_code })}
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
                        <th className="px-3 py-2 font-semibold">Plan</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                        <th className="px-3 py-2 font-semibold">Started</th>
                        <th className="px-3 py-2 font-semibold">Expires</th>
                        <th className="px-3 py-2 font-semibold">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detail.subscriptions || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                            No subscription records.
                          </td>
                        </tr>
                      ) : (
                        detail.subscriptions.map((s: any) => (
                          <tr key={s.id}>
                            <td className="px-3 py-2 font-semibold text-slate-800">{s.plan_name}</td>
                            <td className="px-3 py-2 capitalize">{s.status}</td>
                            <td className="px-3 py-2 text-slate-600">{formatDateIst(s.started_at)}</td>
                            <td className="px-3 py-2 text-slate-600">{formatDateIst(s.expires_at)}</td>
                            <td className="px-3 py-2 text-slate-500">{s.notes || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Subscription Payments */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                  Subscription Payment History
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/60 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Paid At</th>
                        <th className="px-3 py-2 font-semibold">Plan</th>
                        <th className="px-3 py-2 font-semibold">Method / Ref</th>
                        <th className="px-3 py-2 font-semibold text-right">Amount</th>
                        <th className="px-3 py-2 font-semibold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detail.payments || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                            No subscription payments recorded yet.
                          </td>
                        </tr>
                      ) : (
                        detail.payments.map((p: any) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 text-slate-600">{formatDateTimeIst(p.paid_at)}</td>
                            <td className="px-3 py-2 font-semibold text-slate-800">{p.plan_name}</td>
                            <td className="px-3 py-2 text-slate-600">
                              <span className="uppercase">{p.payment_method}</span>
                              {p.reference_number ? ` · ${p.reference_number}` : ''}
                            </td>
                            <td className="px-3 py-2 text-right font-bold tabular-nums">{formatInr(p.amount_inr)}</td>
                            <td className="px-3 py-2 text-right">
                              <select
                                value={p.status}
                                onChange={(e) => handlePaymentStatusChange(p.id, e.target.value)}
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold"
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

          {tab === 'audit' && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Time (IST)</th>
                      <th className="px-3 py-2 font-semibold">Actor</th>
                      <th className="px-3 py-2 font-semibold">Action</th>
                      <th className="px-3 py-2 font-semibold">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(detail.recentAuditLogs || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                          No audit events recorded for this restaurant.
                        </td>
                      </tr>
                    ) : (
                      detail.recentAuditLogs.map((log: any) => (
                        <tr key={log.id}>
                          <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                            {formatDateTimeIst(log.created_at)}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-700">
                            {log.actor_username || 'system'}
                            <span className="ml-1 text-[10px] text-slate-400">({log.actor_scope})</span>
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-slate-700">{log.action}</td>
                          <td className="px-3 py-2 text-slate-600">{log.summary || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
