import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, KeyRound } from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DataTable } from '../components/ui/DataTable';
import { FormSkeleton } from '../components/ui/StateViews';
import { useToast } from '../components/ui/ToastContext';
import { useAuth } from '../app/AuthContext';
import { api, ApiError } from '../services/api';
import { formatDateTimeIst } from '../utils/format';

export function PlatformSettingsPage() {
  const { logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'platform' | 'password'>(
    searchParams.get('tab') === 'password' ? 'password' : 'platform'
  );
  const [loading, setLoading] = useState(true);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [form, setForm] = useState({
    gracePeriodDays: '7',
    requireEmailOnRegistration: false,
    allowSelfRegistration: true,
    platformName: 'VyaparBite Restaurant POS',
    supportEmail: 'support@example.com'
  });
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [savingPassword, setSavingPassword] = useState(false);

  const loadAll = async () => {
    const hasWarm = Boolean(
      api.peek('/super-admin/settings', { allowStale: false }) &&
        api.peek('/super-admin/audit-logs?limit=40', { allowStale: false })
    );
    if (!hasWarm) setLoading(true);
    try {
      const [settings, logsRes] = await Promise.all([
        api.get<any[]>('/super-admin/settings'),
        api.get<{ items: any[] }>('/super-admin/audit-logs?limit=40')
      ]);
      const map = new Map(settings.map((s) => [s.key, s.value]));
      setForm({
        gracePeriodDays: String(map.get('grace_period_days')?.days ?? 7),
        requireEmailOnRegistration: Boolean(map.get('registration')?.requireEmail),
        allowSelfRegistration: map.get('registration')?.allowSelfRegistration !== false,
        platformName: map.get('platform_branding')?.name || 'VyaparBite Restaurant POS',
        supportEmail: map.get('platform_branding')?.supportEmail || 'support@example.com'
      });
      setAuditLogs(logsRes.items || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load platform settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.patch('/super-admin/settings', {
        gracePeriodDays: Number(form.gracePeriodDays),
        requireEmailOnRegistration: form.requireEmailOnRegistration,
        allowSelfRegistration: form.allowSelfRegistration,
        platformName: form.platformName,
        supportEmail: form.supportEmail
      });
      showToast('Platform settings saved', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update settings', 'error');
    }
  };

  const requestedTab = searchParams.get('tab') === 'password' ? 'password' : 'platform';

  useEffect(() => {
    setTab(requestedTab);
  }, [requestedTab]);

  const handleTabChange = (nextTab: 'platform' | 'password') => {
    setTab(nextTab);
    setSearchParams(nextTab === 'platform' ? {} : { tab: nextTab }, { replace: true });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('Passwords do not match', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await api.post('/auth/change-password', pwForm);
      showToast('Password updated. Please sign in again.', 'success');
      await logout();
      navigate('/login');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to change password', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <SuperAdminLayout title="Platform Audit & Settings">
      <div className="space-y-6">
        <div
          role="tablist"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 shadow-sm max-w-full"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'platform'}
            onClick={() => handleTabChange('platform')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'platform' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Platform & Audit</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'password'}
            onClick={() => handleTabChange('password')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'password' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>Change Password</span>
          </button>
        </div>

        {tab === 'password' ? (
          <div className="max-w-md bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div>
              <h2 className="font-bold text-slate-900">Change Super Admin Password</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Updating your password signs you out across all sessions.
              </p>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingPassword}
                className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>
        ) : loading ? (
          <FormSkeleton fields={3} includeTable />
        ) : (
        <div className="space-y-6">
          <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-bold text-slate-900">Platform-Wide Policies</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Platform Name</label>
                <input type="text" value={form.platformName} onChange={(e) => setForm({ ...form, platformName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Support Email</label>
                <input type="email" value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Subscription Grace Period (Days)</label>
                <input type="number" min="0" max="60" value={form.gracePeriodDays} onChange={(e) => setForm({ ...form, gracePeriodDays: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.allowSelfRegistration} onChange={(e) => setForm({ ...form, allowSelfRegistration: e.target.checked })} />
                <span>Allow Public Restaurant Registration</span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.requireEmailOnRegistration} onChange={(e) => setForm({ ...form, requireEmailOnRegistration: e.target.checked })} />
                <span>Require Email on Registration</span>
              </label>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">Save Platform Settings</button>
            </div>
          </form>

          <DataTable
            title="Platform Audit Trail"
            subtitle="Security events, tenant lifecycle actions, and platform configuration changes"
            rows={auditLogs}
            rowKey={(l) => l.id}
            searchable
            searchPlaceholder="Search actor, tenant, action, or summary..."
            searchAccessor={(l) =>
              `${l.actor_username || l.actor_scope} ${l.tenant_name || 'Platform'} ${l.action} ${l.summary}`
            }
            initialSortKey="time"
            initialSortDir="desc"
            emptyTitle="No audit events yet"
            emptyDescription="Administrative actions across the platform will be logged here."
            columns={[
              {
                key: 'time',
                header: 'Time (IST)',
                sortValue: (l) => l.created_at,
                render: (l) => <span className="text-xs text-slate-600 tabular-nums">{formatDateTimeIst(l.created_at)}</span>
              },
              {
                key: 'actor',
                header: 'Actor',
                sortValue: (l) => l.actor_username || l.actor_scope,
                render: (l) => <span className="text-xs font-semibold text-slate-900">{l.actor_username || l.actor_scope}</span>
              },
              {
                key: 'tenant',
                header: 'Tenant',
                sortValue: (l) => l.tenant_name || 'Platform',
                render: (l) => (
                  <span className="text-xs font-medium text-slate-700">{l.tenant_name || 'Platform'}</span>
                )
              },
              {
                key: 'action',
                header: 'Action',
                sortValue: (l) => l.action,
                render: (l) => (
                  <span className="inline-block px-2 py-0.5 rounded-md bg-orange-50 text-xs font-mono font-medium text-orange-700">
                    {l.action}
                  </span>
                )
              },
              {
                key: 'summary',
                header: 'Summary',
                sortValue: (l) => l.summary,
                render: (l) => <span className="text-xs text-slate-700">{l.summary}</span>
              }
            ]}
          />
        </div>
        )}
      </div>
    </SuperAdminLayout>
  );
}
