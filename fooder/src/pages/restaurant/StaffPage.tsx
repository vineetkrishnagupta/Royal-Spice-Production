import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
  AlertCircle,
  Eye,
  Edit2,
  FileText
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Tabs } from '../../components/ui/Tabs';
import { Modal } from '../../components/ui/Modal';
import { StaffResetPasswordModal } from '../../components/staff/StaffProfileHeaderCard';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import { parseCsvPreview } from '../../utils/csvPreview';
import { downloadStaffBiodataPdf, getStaffInitials } from '../../utils/biodataPdf';

export function StaffPage() {
  const navigate = useNavigate();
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

  const [resetTarget, setResetTarget] = useState<any>(null);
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
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load staff', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleDownloadBiodataPdf = async (u: any) => {
    try {
      const fullStaff = await api.get<any>(`/staff/users/${u.id}`);
      await downloadStaffBiodataPdf(fullStaff, fullStaff.restaurant);
      showToast(`Biodata PDF downloaded for ${u.full_name}`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to download Biodata PDF', 'error');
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
    <AppLayout title="Staff">
      <div className="space-y-4 sm:space-y-5">
        <PageHeader
          title={tab === 'roles' ? 'Roles & Discount Limits' : 'Staff Accounts'}
          subtitle={
            tab === 'roles'
              ? 'Configure role permissions and maximum allowed POS discounts'
              : 'Manage staff profiles, biodata photos, roles, and logins'
          }
          actions={
            tab === 'users' ? (
              <>
                {users.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    title="Download CSV"
                    aria-label="Download CSV"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3.5 sm:py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 shadow-2xs transition-colors"
                  >
                    <Download className="w-4 h-4 shrink-0 text-slate-500" />
                    <span className="hidden sm:inline xl:hidden">Download</span>
                    <span className="hidden xl:inline">Download CSV</span>
                  </button>
                )}
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={openCsvModal}
                      title="Upload CSV"
                      aria-label="Upload CSV"
                      className="inline-flex items-center gap-1.5 p-2 sm:px-3.5 sm:py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 shadow-2xs transition-colors"
                    >
                      <Upload className="w-4 h-4 shrink-0 text-slate-500" />
                      <span className="hidden sm:inline xl:hidden">Upload</span>
                      <span className="hidden xl:inline">Upload CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/app/staff/new')}
                      title="Add Staff Member"
                      aria-label="Add Staff Member"
                      className="inline-flex items-center gap-1.5 p-2 sm:px-4 sm:py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 shadow-sm transition-colors"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline xl:hidden">Add Staff</span>
                      <span className="hidden xl:inline">Add Staff Member</span>
                    </button>
                  </>
                )}
              </>
            ) : undefined
          }
        />

        <Tabs
          size="sm"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'users', label: 'Staff Accounts', shortLabel: 'Staff', count: users.length, icon: <Users className="w-4 h-4" /> },
            { id: 'roles', label: 'Roles & Permissions', shortLabel: 'Roles', count: roles.length, icon: <ShieldCheck className="w-4 h-4" /> }
          ]}
        />

        {tab === 'users' ? (
          <DataTable
            loading={loading}
            rows={users}
            rowKey={(u) => u.id}
            searchable
            searchPlaceholder="Search staff name, username, mobile, or code..."
            searchAccessor={(u) =>
              `${u.full_name} ${u.username} ${u.mobile || ''} ${u.employee_code || ''} ${u.designation || ''} ${(u.roles || []).map((r: any) => r.name).join(' ')}`
            }
            columns={[
              {
                key: 'name',
                header: 'Staff Member',
                sortValue: (u) => u.full_name,
                render: (u) => (
                  <Link
                    to={`/app/staff/${u.id}`}
                    className="flex items-center gap-3 group"
                  >
                    {u.photo_url ? (
                      <img
                        src={resolveAssetUrl(u.photo_url)}
                        alt={u.full_name}
                        className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-50"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-700 font-bold text-xs flex items-center justify-center shrink-0">
                        {getStaffInitials(u.full_name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 group-hover:text-orange-600 transition-colors">
                        {u.full_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        @{u.username}
                        {u.employee_code ? ` · ${u.employee_code}` : ''}
                        {u.designation ? ` · ${u.designation}` : ''}
                      </div>
                    </div>
                  </Link>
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
                render: (u) => (
                  <RowActionsMenu
                    label={`Actions for ${u.full_name}`}
                    items={[
                      {
                        key: 'view',
                        label: 'View Profile & Biodata',
                        icon: <Eye className="w-3.5 h-3.5" />,
                        onClick: () => navigate(`/app/staff/${u.id}`)
                      },
                      {
                        key: 'pdf',
                        label: 'Download Biodata PDF',
                        icon: <FileText className="w-3.5 h-3.5" />,
                        variant: 'primary',
                        onClick: () => handleDownloadBiodataPdf(u)
                      },
                      ...(canManage
                        ? [
                            {
                              key: 'edit',
                              label: 'Edit Staff Profile',
                              icon: <Edit2 className="w-3.5 h-3.5" />,
                              onClick: () => navigate(`/app/staff/${u.id}/edit`)
                            },
                            {
                              key: 'reset',
                              label: 'Reset Password',
                              icon: <KeyRound className="w-3.5 h-3.5" />,
                              onClick: () => setResetTarget(u)
                            },
                            {
                              key: 'toggle',
                              label: u.is_active ? 'Deactivate Staff' : 'Activate Staff',
                              icon: <Power className="w-3.5 h-3.5" />,
                              onClick: () => toggleActive(u)
                            }
                          ]
                        : [])
                    ]}
                  />
                )
              }
            ]}
          />
        ) : (
          <DataTable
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

      {/* Reset Password Modal */}
      <StaffResetPasswordModal staff={resetTarget} onClose={() => setResetTarget(null)} />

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
                Required: <strong>username</strong>, <strong>full_name</strong>, <strong>role</strong> (e.g. manager, cashier, captain, kitchen), and <strong>password</strong> (for new users). Optional biodata columns: mobile, email, is_active, branch_code, employee_code, gender, date_of_birth (YYYY-MM-DD), blood_group, father_or_spouse_name, marital_status, aadhaar_number, pan_number, address, city, state, pin_code, designation, department, joining_date, employment_type, shift_timing, monthly_salary, bank details, emergency contact, qualifications, experience_summary, notes.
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
