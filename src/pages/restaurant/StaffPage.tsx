import React, { useEffect, useState } from 'react';
import {
  Plus,
  KeyRound,
  Users,
  ShieldCheck,
  Power,
  SlidersHorizontal,
  Download,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Tabs } from '../../components/ui/Tabs';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { parseCsvPreview } from '../../utils/csvPreview';
import {
  sanitizePhoneInput,
  USERNAME_RE,
  validateEmail,
  validateIndianMobile
} from '../../utils/validators';

export function StaffPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('staff:manage');

  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<any[]>(() => api.peek<{ items: any[] }>('/staff/users')?.items || []);
  const [roles, setRoles] = useState<any[]>(() => api.peek<{ roles: any[] }>('/staff/roles')?.roles || []);
  const [allPermissions, setAllPermissions] = useState<any[]>(
    () => api.peek<{ allPermissions: any[] }>('/staff/roles')?.allPermissions || []
  );
  const [loading, setLoading] = useState(() => !(api.peek('/staff/users') && api.peek('/staff/roles')));

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [userErrors, setUserErrors] = useState<Record<string, string | undefined>>({});
  const [userForm, setUserForm] = useState({
    username: '',
    fullName: '',
    mobile: '',
    email: '',
    password: '',
    roleId: ''
  });

  const [resetTarget, setResetTarget] = useState<any>(null);
  const [newPassword, setNewPassword] = useState('');

  const [editingRole, setEditingRole] = useState<any>(null);

  // Staff CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvUpdateExisting, setCsvUpdateExisting] = useState(true);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvPreviewHeaders, setCsvPreviewHeaders] = useState<string[]>([]);
  const [csvPreviewRows, setCsvPreviewRows] = useState<string[][]>([]);
  const [csvTotalDetected, setCsvTotalDetected] = useState(0);
  const [csvResult, setCsvResult] = useState<{
    totalRows: number;
    created: number;
    updated: number;
    skipped: number;
    errors: Array<{ row: number; name: string; error: string }>;
  } | null>(null);

  const loadData = async () => {
    if (!(api.peek('/staff/users') && api.peek('/staff/roles'))) setLoading(true);
    try {
      const [uRes, rRes] = await Promise.all([
        api.get<{ items: any[] }>('/staff/users'),
        api.get<{ roles: any[]; allPermissions: any[] }>('/staff/roles')
      ]);
      setUsers(uRes.items || []);
      setRoles(rRes.roles || []);
      setAllPermissions(rRes.allPermissions || []);
      if (rRes.roles?.length && !userForm.roleId) {
        const cashier = rRes.roles.find((r) => r.slug === 'cashier') || rRes.roles[0];
        setUserForm((f) => ({ ...f, roleId: cashier.id }));
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load staff', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string | undefined> = {};
    if (userForm.fullName.trim().length < 2) errs.fullName = 'Full name must be at least 2 characters';
    if (!USERNAME_RE.test(userForm.username.trim())) {
      errs.username = 'Username: 3–60 chars (letters, numbers, ., _, -)';
    }
    const mobErr = validateIndianMobile(userForm.mobile);
    if (mobErr) errs.mobile = mobErr;
    const emailErr = validateEmail(userForm.email);
    if (emailErr) errs.email = emailErr;
    if (userForm.password.length < 8) errs.password = 'Password must be at least 8 characters';
    setUserErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted staff fields', 'error');
      return;
    }

    try {
      await api.post('/staff/users', {
        ...userForm,
        mobile: userForm.mobile.trim() || null,
        email: userForm.email.trim() || null
      });
      setUserModalOpen(false);
      setUserErrors({});
      setUserForm((f) => ({ ...f, username: '', fullName: '', mobile: '', email: '', password: '' }));
      showToast('Staff user created', 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create staff user', 'error');
    }
  };

  const toggleActive = async (u: any) => {
    try {
      await api.patch(`/staff/users/${u.id}`, { isActive: !u.is_active });
      showToast(`Staff account ${!u.is_active ? 'activated' : 'deactivated'}`, 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update staff status', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await api.post(`/staff/users/${resetTarget.id}/reset-password`, {
        newPassword,
        mustChangePassword: false
      });
      setResetTarget(null);
      setNewPassword('');
      showToast('Staff password reset successfully', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reset password', 'error');
    }
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    try {
      await api.patch(`/staff/roles/${editingRole.id}`, {
        maxDiscountPercent: Number(editingRole.max_discount_percent),
        maxDiscountAmount: editingRole.max_discount_amount ? Number(editingRole.max_discount_amount) : null,
        permissionCodes: editingRole.slug === 'owner' ? undefined : editingRole.permissions
      });
      setEditingRole(null);
      showToast('Role permissions updated', 'success');
      loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update role', 'error');
    }
  };

  const openCsvModal = () => {
    setCsvFile(null);
    setCsvPreviewHeaders([]);
    setCsvPreviewRows([]);
    setCsvTotalDetected(0);
    setCsvResult(null);
    setCsvUpdateExisting(true);
    setCsvModalOpen(true);
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setCsvFile(file);
    setCsvResult(null);
    if (!file) {
      setCsvPreviewHeaders([]);
      setCsvPreviewRows([]);
      setCsvTotalDetected(0);
      return;
    }
    try {
      const preview = await parseCsvPreview(file);
      setCsvPreviewHeaders(preview.headers);
      setCsvPreviewRows(preview.rows);
      setCsvTotalDetected(preview.totalDetected);
    } catch {
      showToast('Could not read CSV file preview', 'error');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) {
      showToast('Please choose a CSV file first', 'error');
      return;
    }
    setCsvImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      const res = await api.upload<{
        totalRows: number;
        created: number;
        updated: number;
        skipped: number;
        errors: Array<{ row: number; name: string; error: string }>;
      }>(`/staff/users/import-csv?updateExisting=${csvUpdateExisting}`, fd);
      setCsvResult(res);
      await loadData();
      if (res.errors.length === 0) {
        showToast(`CSV imported: ${res.created} added, ${res.updated} updated`, 'success');
      } else {
        showToast(`Imported with ${res.errors.length} row issue(s). Check modal details.`, 'info');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to import staff CSV', 'error');
    } finally {
      setCsvImporting(false);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      await api.downloadCsv('/staff/users/export', 'staff-users.csv');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to download CSV', 'error');
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await api.downloadCsv('/staff/users/import-template', 'staff-import-template.csv');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to download sample CSV', 'error');
    }
  };

  return (
    <AppLayout title="Staff & Role Permissions">
      <div className="space-y-6">
        <Tabs
          size="sm"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'users', label: 'Staff Accounts', count: users.length, icon: <Users className="w-4 h-4" /> },
            { id: 'roles', label: 'Roles & Permissions', count: roles.length, icon: <ShieldCheck className="w-4 h-4" /> }
          ]}
          rightSlot={
            tab === 'users' ? (
              <div className="flex flex-wrap items-center gap-2">
                {users.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
                  >
                    <Download className="w-4 h-4" /> Download CSV
                  </button>
                )}
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={openCsvModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs sm:text-sm font-semibold hover:bg-orange-100"
                    >
                      <Upload className="w-4 h-4" /> Upload CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => setUserModalOpen(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700"
                    >
                      <Plus className="w-4 h-4" /> Add Staff Member
                    </button>
                  </>
                )}
              </div>
            ) : undefined
          }
        />

        {tab === 'users' ? (
          <DataTable
            title="Staff Accounts"
            subtitle="Manage restaurant logins, active status, and password resets"
            loading={loading}
            rows={users}
            rowKey={(u) => u.id}
            searchable
            searchPlaceholder="Search staff name, username, or mobile..."
            searchAccessor={(u) => `${u.full_name} ${u.username} ${u.mobile || ''} ${(u.roles || []).map((r: any) => r.name).join(' ')}`}
            columns={[
              {
                key: 'name',
                header: 'Staff Member',
                sortValue: (u) => u.full_name,
                render: (u) => (
                  <div>
                    <div className="font-semibold text-slate-900">{u.full_name}</div>
                    <div className="text-xs text-slate-500">@{u.username}</div>
                  </div>
                )
              },
              {
                key: 'role',
                header: 'Role',
                sortValue: (u) => (u.roles || []).map((r: any) => r.name).join(', '),
                render: (u) => (
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-semibold">
                    {(u.roles || []).map((r: any) => r.name).join(', ') || '—'}
                  </span>
                )
              },
              { key: 'mobile', header: 'Mobile', render: (u) => u.mobile || '—' },
              {
                key: 'status',
                header: 'Status',
                sortValue: (u) => u.is_active,
                render: (u) => (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {u.is_active ? 'Active' : 'Inactive'}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (u) =>
                  canManage ? (
                    <RowActionsMenu
                      label={`Actions for ${u.full_name}`}
                      items={[
                        {
                          key: 'toggle',
                          label: u.is_active ? 'Deactivate Staff' : 'Activate Staff',
                          icon: <Power className="w-3.5 h-3.5" />,
                          onClick: () => toggleActive(u)
                        },
                        {
                          key: 'reset',
                          label: 'Reset Password',
                          icon: <KeyRound className="w-3.5 h-3.5" />,
                          variant: 'primary',
                          onClick: () => setResetTarget(u)
                        }
                      ]}
                    />
                  ) : null
              }
            ]}
          />
        ) : (
          <DataTable
            title="Roles & Discount Limits"
            subtitle="Configure role permissions and maximum allowed POS discounts"
            loading={loading}
            rows={roles}
            rowKey={(r) => r.id}
            searchable
            searchPlaceholder="Search role or permission..."
            searchAccessor={(r) => `${r.name} ${r.description || ''} ${(r.permissions || []).join(' ')}`}
            columns={[
              {
                key: 'role',
                header: 'Role',
                sortValue: (r) => r.name,
                render: (r) => (
                  <div>
                    <div className="font-bold text-slate-900">{r.name}</div>
                    <div className="text-xs text-slate-500">{r.description}</div>
                  </div>
                )
              },
              {
                key: 'maxDisc',
                header: 'Max Discount',
                align: 'center',
                sortValue: (r) => Number(r.max_discount_percent),
                render: (r) => (
                  <span className="text-xs font-semibold text-orange-800 bg-orange-50 px-2.5 py-1 rounded-full">
                    {r.max_discount_percent}%{r.max_discount_amount ? ` / ₹${r.max_discount_amount}` : ''}
                  </span>
                )
              },
              {
                key: 'perms',
                header: 'Permissions',
                render: (r) => (
                  <div className="flex flex-wrap gap-1 max-w-md">
                    {(r.permissions || []).slice(0, 6).map((p: string) => (
                      <span key={p} className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                        {p}
                      </span>
                    ))}
                    {(r.permissions || []).length > 6 && (
                      <span className="text-[11px] text-slate-500 font-medium">
                        +{(r.permissions || []).length - 6} more
                      </span>
                    )}
                  </div>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) =>
                  canManage ? (
                    <RowActionsMenu
                      label={`Actions for ${r.name}`}
                      items={[
                        {
                          key: 'configure',
                          label: 'Configure Permissions',
                          icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
                          onClick: () => setEditingRole({ ...r })
                        }
                      ]}
                    />
                  ) : null
              }
            ]}
          />
        )}
      </div>

      {/* Add Staff Modal */}
      <Modal isOpen={userModalOpen} onClose={() => setUserModalOpen(false)} title="Create Staff Account">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={userForm.fullName}
                onChange={(e) => {
                  setUserForm({ ...userForm, fullName: e.target.value });
                  setUserErrors((prev) => ({ ...prev, fullName: undefined }));
                }}
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  userErrors.fullName ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {userErrors.fullName && <p className="mt-1 text-xs text-red-600">{userErrors.fullName}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Username *</label>
              <input
                type="text"
                required
                minLength={3}
                value={userForm.username}
                onChange={(e) => {
                  setUserForm({ ...userForm, username: e.target.value });
                  setUserErrors((prev) => ({ ...prev, username: undefined }));
                }}
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  userErrors.username ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {userErrors.username && <p className="mt-1 text-xs text-red-600">{userErrors.username}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Mobile (Optional)</label>
              <input
                type="tel"
                inputMode="tel"
                placeholder="e.g. 9876543210"
                value={userForm.mobile}
                onChange={(e) => {
                  setUserForm({ ...userForm, mobile: sanitizePhoneInput(e.target.value) });
                  setUserErrors((prev) => ({ ...prev, mobile: undefined }));
                }}
                onBlur={() =>
                  setUserErrors((prev) => ({ ...prev, mobile: validateIndianMobile(userForm.mobile) }))
                }
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  userErrors.mobile ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {userErrors.mobile && <p className="mt-1 text-xs text-red-600">{userErrors.mobile}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email (Optional)</label>
              <input
                type="email"
                placeholder="staff@restaurant.in"
                value={userForm.email}
                onChange={(e) => {
                  setUserForm({ ...userForm, email: e.target.value });
                  setUserErrors((prev) => ({ ...prev, email: undefined }));
                }}
                onBlur={() =>
                  setUserErrors((prev) => ({ ...prev, email: validateEmail(userForm.email) }))
                }
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  userErrors.email ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {userErrors.email && <p className="mt-1 text-xs text-red-600">{userErrors.email}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Role *</label>
              <select
                value={userForm.roleId}
                onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={userForm.password}
                onChange={(e) => {
                  setUserForm({ ...userForm, password: e.target.value });
                  setUserErrors((prev) => ({ ...prev, password: undefined }));
                }}
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  userErrors.password ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {userErrors.password && <p className="mt-1 text-xs text-red-600">{userErrors.password}</p>}
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setUserModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
              Create Staff
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password: ${resetTarget?.full_name || ''}`}
        size="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">New Password *</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
              Update Password
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Role Permissions Modal */}
      <Modal
        isOpen={Boolean(editingRole)}
        onClose={() => setEditingRole(null)}
        title={`Configure Role: ${editingRole?.name || ''}`}
        size="lg"
      >
        {editingRole && (
          <form onSubmit={handleSaveRole} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Max Discount %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={editingRole.max_discount_percent}
                  onChange={(e) => setEditingRole({ ...editingRole, max_discount_percent: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Max Discount ₹ (Optional)</label>
                <input
                  type="number"
                  min="0"
                  value={editingRole.max_discount_amount ?? ''}
                  onChange={(e) => setEditingRole({ ...editingRole, max_discount_amount: e.target.value })}
                  placeholder="Unlimited"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {editingRole.slug !== 'owner' && (
              <div>
                <div className="text-sm font-semibold text-slate-700 mb-2">Permissions</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto p-3 rounded-xl border border-slate-200 bg-slate-50">
                  {allPermissions.map((p) => {
                    const checked = editingRole.permissions.includes(p.code);
                    return (
                      <label key={p.id} className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const nextPerms = e.target.checked
                              ? [...editingRole.permissions, p.code]
                              : editingRole.permissions.filter((c: string) => c !== p.code);
                            setEditingRole({ ...editingRole, permissions: nextPerms });
                          }}
                          className="mt-0.5 rounded text-orange-600"
                        />
                        <span>
                          <strong className="block">{p.name}</strong>
                          <span className="text-slate-400 font-mono">{p.code}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setEditingRole(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
                Save Role
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Bulk Staff CSV Import Modal */}
      <Modal isOpen={csvModalOpen} onClose={() => setCsvModalOpen(false)} title="Upload Staff via CSV" size="lg">
        <form onSubmit={handleImportCsv} className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs text-slate-600">
              <div className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                <FileSpreadsheet className="w-4 h-4 text-orange-600" /> Staff CSV Format Guide
              </div>
              <p>
                Required: <strong>username</strong>, <strong>full_name</strong>, <strong>role</strong> (e.g. manager, cashier, captain, kitchen), and <strong>password</strong> (for new users). Optional: mobile, email, is_active, branch_code.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> Sample CSV
            </button>
          </div>

          <label className="block rounded-2xl border-2 border-dashed border-slate-300 hover:border-orange-400 bg-white p-5 text-center cursor-pointer transition-colors">
            <Upload className="w-7 h-7 text-orange-600 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-800">
              {csvFile ? csvFile.name : 'Click to choose a .csv file'}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              {csvFile
                ? `${csvTotalDetected} staff row(s) detected · ${(csvFile.size / 1024).toFixed(1)} KB`
                : 'Supports UTF-8 CSV up to 2 MB (max 100 staff rows)'}
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileChange}
              className="hidden"
            />
          </label>

          <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={csvUpdateExisting}
              onChange={(e) => setCsvUpdateExisting(e.target.checked)}
              className="rounded text-orange-600"
            />
            <span>Update existing staff accounts if username matches (leave password empty to keep existing password)</span>
          </label>

          {csvPreviewHeaders.length > 0 && csvPreviewRows.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-500">
                Preview (First {csvPreviewRows.length} of {csvTotalDetected} rows)
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-48">
                <table className="min-w-full text-xs text-left">
                  <thead className="bg-slate-50/70 border-b border-slate-200">
                    <tr>
                      {csvPreviewHeaders.map((h, i) => (
                        <th key={i} className="px-2.5 py-2 font-semibold text-slate-600 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {csvPreviewRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {csvPreviewHeaders.map((_, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-1.5 text-slate-700 whitespace-nowrap max-w-[160px] truncate">
                            {row[cIdx] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {csvResult && (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                csvResult.errors.length === 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {csvResult.errors.length === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>
                  Processed {csvResult.totalRows} rows: {csvResult.created} created · {csvResult.updated} updated · {csvResult.skipped} skipped
                </span>
              </div>

              {csvResult.errors.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg bg-white border border-amber-200 divide-y divide-amber-100">
                  {csvResult.errors.map((err, i) => (
                    <div key={i} className="px-3 py-1.5 text-red-700">
                      <strong>Row {err.row}</strong> ({err.name}): {err.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCsvModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!csvFile || csvImporting}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {csvImporting ? 'Importing...' : 'Import CSV'}
            </button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}
