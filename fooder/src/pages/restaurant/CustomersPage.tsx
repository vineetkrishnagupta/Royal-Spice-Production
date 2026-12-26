import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Contact,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  Phone,
  Plus,
  Power,
  Receipt,
  Repeat,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wallet
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Modal } from '../../components/ui/Modal';
import { Skeleton, TableSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateTimeIst, formatInr } from '../../utils/format';
import { parseCsvPreview } from '../../utils/csvPreview';
import {
  sanitizePhoneInput,
  validateEmail,
  validateGstin,
  validateIndianMobile
} from '../../utils/validators';

const QUICK_TAGS = ['VIP', 'Regular', 'Corporate', 'Family', 'Less Spicy'];

export function CustomersPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('customers:manage');
  const canRecordPayment = hasPermission('billing:record_payment');

  const [loading, setLoading] = useState(() => !api.peek('/customers?limit=500'));
  const [customers, setCustomers] = useState<any[]>(
    () => api.peek<{ items: any[] }>('/customers?limit=500')?.items || []
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [summary, setSummary] = useState<{
    totalCustomers: number;
    activeCustomers: number;
    repeatCustomers: number;
    totalRevenue: number;
    totalDue?: number;
  }>(
    () =>
      api.peek<{
        summary?: {
          totalCustomers: number;
          activeCustomers: number;
          repeatCustomers: number;
          totalRevenue: number;
          totalDue?: number;
        };
      }>('/customers?limit=500')?.summary || {
        totalCustomers: 0,
        activeCustomers: 0,
        repeatCustomers: 0,
        totalRevenue: 0,
        totalDue: 0
      }
  );

  // Add / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string | undefined>>({});
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    gstin: '',
    address: '',
    tags: '',
    notes: '',
    isActive: true
  });

  // Archive Confirmation Modal
  const [archiveTarget, setArchiveTarget] = useState<any>(null);
  const [archivingCustomer, setArchivingCustomer] = useState(false);

  // CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvUpdateExisting, setCsvUpdateExisting] = useState(true);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvPreviewHeaders, setCsvPreviewHeaders] = useState<string[]>([]);
  const [csvPreviewRows, setCsvPreviewRows] = useState<Array<Array<string>>>([]);
  const [csvTotalDetected, setCsvTotalDetected] = useState(0);
  const [csvResult, setCsvResult] = useState<{
    totalRows: number;
    created: number;
    updated: number;
    skipped: number;
    errors: Array<{ row: number; name: string; error: string }>;
  } | null>(null);

  const loadCustomers = useCallback(async () => {
    const params = new URLSearchParams({ limit: '500' });
    if (statusFilter !== 'all') params.set('status', statusFilter);
    const key = `/customers?${params.toString()}`;
    const cached = api.peek<{
      items: any[];
      summary?: { totalCustomers: number; activeCustomers: number; repeatCustomers: number; totalRevenue: number };
    }>(key);
    if (cached) {
      setCustomers(cached.items || []);
      if (cached.summary) setSummary(cached.summary);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const res = await api.get<{
        items: any[];
        total: number;
        summary: {
          totalCustomers: number;
          activeCustomers: number;
          repeatCustomers: number;
          totalRevenue: number;
        };
      }>(key);
      setCustomers(res.items || []);
      if (res.summary) setSummary(res.summary);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load customers', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, statusFilter]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openNewModal = () => {
    setEditingCustomer(null);
    setFormErrors({});
    setForm({
      name: '',
      phone: '',
      email: '',
      gstin: '',
      address: '',
      tags: '',
      notes: '',
      isActive: true
    });
    setFormOpen(true);
  };

  const openEditModal = (c: any) => {
    setEditingCustomer(c);
    setFormErrors({});
    setForm({
      name: c.name || '',
      phone: c.phone || '',
      email: c.email || '',
      gstin: c.gstin || '',
      address: c.address || '',
      tags: c.tags || '',
      notes: c.notes || '',
      isActive: c.is_active !== false
    });
    setFormOpen(true);
  };

  const toggleQuickTag = (tag: string) => {
    const existing = form.tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const hasTag = existing.some((t) => t.toLowerCase() === tag.toLowerCase());
    const next = hasTag
      ? existing.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : [...existing, tag];
    setForm({ ...form, tags: next.join(', ') });
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const errs: Record<string, string | undefined> = {};
    if (form.name.trim().length < 2) errs.name = 'Customer name must be at least 2 characters';
    const phoneErr = validateIndianMobile(form.phone, true);
    if (phoneErr) errs.phone = phoneErr;
    const emailErr = validateEmail(form.email);
    if (emailErr) errs.email = emailErr;
    const gstinErr = validateGstin(form.gstin);
    if (gstinErr) errs.gstin = gstinErr;
    setFormErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted customer fields', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        address: form.address.trim(),
        tags: form.tags.trim(),
        notes: form.notes.trim(),
        isActive: form.isActive
      };
      if (editingCustomer) {
        await api.patch(`/customers/${editingCustomer.id}`, payload);
        showToast('Customer updated', 'success');
      } else {
        await api.post('/customers', payload);
        showToast('Customer added', 'success');
      }
      setFormOpen(false);
      loadCustomers();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save customer', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (c: any) => {
    try {
      await api.patch(`/customers/${c.id}`, { isActive: !c.is_active });
      showToast(`${c.name} marked ${!c.is_active ? 'Active' : 'Inactive'}`, 'info');
      loadCustomers();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update status', 'error');
    }
  };

  const handleConfirmArchiveCustomer = async () => {
    if (!archiveTarget || archivingCustomer) return;
    setArchivingCustomer(true);
    try {
      await api.delete(`/customers/${archiveTarget.id}`);
      showToast(`Customer "${archiveTarget.name}" archived`, 'success');
      setArchiveTarget(null);
      loadCustomers();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to archive customer', 'error');
    } finally {
      setArchivingCustomer(false);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      await api.downloadCsv('/customers/export', 'customers.csv');
      showToast('Customers CSV downloaded', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Export failed', 'error');
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await api.downloadCsv('/customers/import-template', 'customers-import-template.csv');
      showToast('Sample template downloaded', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Template download failed', 'error');
    }
  };

  const openCsvModal = () => {
    setCsvFile(null);
    setCsvPreviewHeaders([]);
    setCsvPreviewRows([]);
    setCsvTotalDetected(0);
    setCsvResult(null);
    setCsvModalOpen(true);
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFile(file);
    setCsvResult(null);
    try {
      const preview = await parseCsvPreview(file);
      setCsvPreviewHeaders(preview.headers);
      setCsvPreviewRows(preview.rows);
      setCsvTotalDetected(preview.totalDetected);
    } catch {
      showToast('Could not read CSV file', 'error');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile || csvImporting) return;
    setCsvImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      const res = await api.upload<any>(
        `/customers/import-csv?updateExisting=${csvUpdateExisting}`,
        fd
      );
      setCsvResult(res);
      showToast(`Imported ${res.created} new, updated ${res.updated} customer(s)`, 'success');
      loadCustomers();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'CSV import failed', 'error');
    } finally {
      setCsvImporting(false);
    }
  };

  return (
    <AppLayout title="Customers">
      <div className="space-y-4 sm:space-y-5">
        <PageHeader
          title="Customer Directory"
          subtitle="Customers saved manually, imported via CSV, or auto-captured from POS & delivery orders"
          actions={
            <>
              {customers.length > 0 && (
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
                    onClick={openNewModal}
                    title="Add Customer"
                    aria-label="Add Customer"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-4 sm:py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 shadow-sm transition-colors"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline xl:hidden">Add</span>
                    <span className="hidden xl:inline">Add Customer</span>
                  </button>
                </>
              )}
            </>
          }
        />

        {/* Top Summary KPI Strip */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-4 rounded" />
                </div>
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-3 w-28" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-sm min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Total Customers</span>
                <Users className="w-4 h-4 text-orange-600 shrink-0" />
              </div>
              <div className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-1 sm:mt-1.5 tabular-nums">
                {summary.totalCustomers}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">Saved tenant contacts</div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-sm min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Active Profiles</span>
                <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              </div>
              <div className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-1 sm:mt-1.5 tabular-nums">
                {summary.activeCustomers}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">Available in POS selector</div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-sm min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Repeat Guests</span>
                <Repeat className="w-4 h-4 text-blue-600 shrink-0" />
              </div>
              <div className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-1 sm:mt-1.5 tabular-nums">
                {summary.repeatCustomers}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">2+ non-cancelled orders</div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-sm min-w-0">
              <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Customer Spend</span>
                <Receipt className="w-4 h-4 text-orange-600 shrink-0" />
              </div>
              <div className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-1 sm:mt-1.5 tabular-nums truncate">
                {formatInr(summary.totalRevenue)}
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                {Number(summary.totalDue || 0) > 0
                  ? `Hold Due: ${formatInr(summary.totalDue)}`
                  : 'Tracked across orders'}
              </div>
            </div>
          </div>
        )}

        {/* Status Filter Pills */}
        <div className="flex items-center">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {(['all', 'active', 'inactive'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  statusFilter === s
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Customers DataTable */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
            <TableSkeleton columns={6} rows={6} />
          </div>
        ) : (
          <DataTable
            rows={customers}
            rowKey={(c) => c.id}
            searchable
            searchPlaceholder="Search name, phone, email, GSTIN, or tags..."
            searchAccessor={(c) =>
              `${c.name} ${c.phone} ${c.email || ''} ${c.gstin || ''} ${c.tags || ''} ${c.address || ''}`
            }
            emptyTitle="No customers recorded yet"
            emptyDescription="Add customers manually, upload CSV, or enter customer phone numbers on POS orders."
            columns={[
              {
                key: 'customer',
                header: 'Customer',
                sortValue: (c) => c.name,
                render: (c) => (
                  <button
                    type="button"
                    onClick={() => navigate(`/app/customers/${c.id}`)}
                    className="text-left group"
                  >
                    <div className="font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                      {c.name}
                    </div>
                    <div className="text-xs text-slate-500 truncate max-w-[230px]">
                      {c.email || c.address || 'No email or address'}
                    </div>
                  </button>
                )
              },
              {
                key: 'phone',
                header: 'Phone & GSTIN',
                sortValue: (c) => c.phone,
                render: (c) => (
                  <div>
                    <div className="font-semibold text-slate-800 inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{c.phone}</span>
                    </div>
                    {c.gstin && (
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        GSTIN: {c.gstin}
                      </div>
                    )}
                  </div>
                )
              },
              {
                key: 'tags',
                header: 'Tags',
                render: (c) => {
                  const tagList = (c.tags || '')
                    .split(',')
                    .map((t: string) => t.trim())
                    .filter(Boolean);
                  return tagList.length > 0 ? (
                    <div className="flex flex-wrap gap-1 max-w-[180px]">
                      {tagList.map((tag: string) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200 text-[11px] font-semibold"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  );
                }
              },
              {
                key: 'orders',
                header: 'Orders & Last Visit',
                sortValue: (c) => Number(c.total_orders || 0),
                render: (c) => (
                  <div>
                    <div className="font-semibold text-slate-800 tabular-nums">
                      {Number(c.total_orders || 0)} order(s)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {c.last_order_at ? formatDateTimeIst(c.last_order_at) : 'No orders yet'}
                    </div>
                  </div>
                )
              },
              {
                key: 'spent',
                header: 'Spend & Due',
                align: 'right',
                sortValue: (c) => Number(c.total_spent || 0),
                render: (c) => {
                  const due = Number(c.total_due || 0);
                  const hasHoldOrders = Number(c.hold_orders || 0) > 0;
                  return (
                    <div className="tabular-nums">
                      <div className="font-bold text-slate-900">
                        {formatInr(c.total_spent || 0)}
                      </div>
                      {due > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/app/customers/${c.id}?tab=${hasHoldOrders ? 'hold' : 'orders'}`)
                          }
                          className="text-[11px] font-bold text-rose-600 hover:underline mt-0.5"
                        >
                          {hasHoldOrders ? 'Hold Due' : 'Due'}: {formatInr(due)}
                        </button>
                      )}
                    </div>
                  );
                }
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (c) => c.is_active,
                render: (c) => (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      c.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {c.is_active ? 'Active' : 'Inactive'}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (c) => (
                  <RowActionsMenu
                    label={`Actions for ${c.name}`}
                    items={[
                      {
                        key: 'view',
                        label: 'View Full Profile & Activity',
                        icon: <Eye className="w-3.5 h-3.5" />,
                        onClick: () => navigate(`/app/customers/${c.id}`)
                      },
                      {
                        key: 'hold',
                        label: 'View Hold Orders',
                        icon: <Wallet className="w-3.5 h-3.5" />,
                        variant: 'primary',
                        hidden: !(canRecordPayment && Number(c.hold_orders || 0) > 0),
                        onClick: () => navigate(`/app/customers/${c.id}?tab=hold`)
                      },
                      ...(canManage
                        ? [
                            {
                              key: 'edit',
                              label: 'Edit Customer',
                              icon: <Edit2 className="w-3.5 h-3.5" />,
                              onClick: () => openEditModal(c)
                            },
                            {
                              key: 'toggle',
                              label: c.is_active ? 'Mark Inactive' : 'Mark Active',
                              icon: <Power className="w-3.5 h-3.5" />,
                              onClick: () => handleToggleActive(c)
                            },
                            {
                              key: 'archive',
                              label: 'Archive Customer',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              variant: 'danger' as const,
                              dividerBefore: true,
                              onClick: () => setArchiveTarget(c)
                            }
                          ]
                        : [])
                    ]}
                  />
                )
              }
            ]}
          />
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingCustomer ? `Edit Customer — ${editingCustomer.name}` : 'Add New Customer'}
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Customer Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Ananya Sharma"
                value={form.name}
                onChange={(e) => {
                  setForm({ ...form, name: e.target.value });
                  setFormErrors((prev) => ({ ...prev, name: undefined }));
                }}
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  formErrors.name ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {formErrors.name && <p className="mt-1 text-xs text-red-600">{formErrors.name}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone / Mobile *</label>
              <input
                type="tel"
                inputMode="tel"
                required
                placeholder="e.g. 9876543210"
                value={form.phone}
                onChange={(e) => {
                  setForm({ ...form, phone: sanitizePhoneInput(e.target.value) });
                  setFormErrors((prev) => ({ ...prev, phone: undefined }));
                }}
                onBlur={() =>
                  setFormErrors((prev) => ({ ...prev, phone: validateIndianMobile(form.phone, true) }))
                }
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  formErrors.phone ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {formErrors.phone && <p className="mt-1 text-xs text-red-600">{formErrors.phone}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email (optional)</label>
              <input
                type="email"
                maxLength={160}
                placeholder="customer@example.com"
                value={form.email}
                onChange={(e) => {
                  setForm({ ...form, email: e.target.value });
                  setFormErrors((prev) => ({ ...prev, email: undefined }));
                }}
                onBlur={() =>
                  setFormErrors((prev) => ({ ...prev, email: validateEmail(form.email) }))
                }
                className={`w-full rounded-xl border px-3 py-2 text-sm ${
                  formErrors.email ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {formErrors.email && <p className="mt-1 text-xs text-red-600">{formErrors.email}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Customer GSTIN</label>
              <input
                type="text"
                maxLength={15}
                placeholder="Optional 15-char GSTIN"
                value={form.gstin}
                onChange={(e) => {
                  setForm({ ...form, gstin: e.target.value.toUpperCase() });
                  setFormErrors((prev) => ({ ...prev, gstin: undefined }));
                }}
                onBlur={() =>
                  setFormErrors((prev) => ({ ...prev, gstin: validateGstin(form.gstin) }))
                }
                className={`w-full rounded-xl border px-3 py-2 text-sm font-mono uppercase ${
                  formErrors.gstin ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              {formErrors.gstin && <p className="mt-1 text-xs text-red-600">{formErrors.gstin}</p>}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Delivery Address</label>
            <textarea
              rows={2}
              maxLength={500}
              placeholder="House / Flat, Street, Landmark..."
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Tags</label>
            <input
              type="text"
              maxLength={200}
              placeholder="VIP, Regular, Corporate"
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {QUICK_TAGS.map((tag) => {
                const selected = form.tags
                  .split(',')
                  .map((s) => s.trim().toLowerCase())
                  .includes(tag.toLowerCase());
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleQuickTag(tag)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      selected
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Customer Notes</label>
            <textarea
              rows={2}
              maxLength={500}
              placeholder="Dietary preferences, seating preference, etc."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
            <span>Active Customer Profile</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk Upload CSV Modal */}
      <Modal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="Bulk Upload Customers via CSV"
        size="lg"
      >
        <form onSubmit={handleImportCsv} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <FileSpreadsheet className="w-4 h-4 text-orange-600" />
                <span>CSV Format Instructions</span>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Download className="w-3.5 h-3.5" /> Sample CSV
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Required columns: <code className="px-1 py-0.5 rounded bg-white border">name</code>,{' '}
              <code className="px-1 py-0.5 rounded bg-white border">phone</code>. Optional:{' '}
              <code className="px-1 py-0.5 rounded bg-white border">email</code>,{' '}
              <code className="px-1 py-0.5 rounded bg-white border">gstin</code>,{' '}
              <code className="px-1 py-0.5 rounded bg-white border">address</code>,{' '}
              <code className="px-1 py-0.5 rounded bg-white border">tags</code>,{' '}
              <code className="px-1 py-0.5 rounded bg-white border">notes</code>,{' '}
              <code className="px-1 py-0.5 rounded bg-white border">is_active</code>.
            </p>
          </div>

          <label className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 hover:border-orange-400 bg-slate-50/50 p-5 text-center transition-colors">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileSelected}
              className="hidden"
            />
            <Contact className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
            <div className="text-sm font-semibold text-slate-800">
              {csvFile ? csvFile.name : 'Click to choose a .csv file'}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {csvFile
                ? `${csvTotalDetected} customer row(s) detected`
                : 'Up to 200 customers per upload'}
            </div>
          </label>

          {csvPreviewHeaders.length > 0 && csvPreviewRows.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b text-xs font-bold text-slate-700">
                Preview (first {csvPreviewRows.length} of {csvTotalDetected} rows)
              </div>
              <div className="overflow-x-auto max-h-44">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 border-b">
                    <tr>
                      {csvPreviewHeaders.map((h, i) => (
                        <th key={i} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {csvPreviewRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {csvPreviewHeaders.map((_, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-1.5 whitespace-nowrap text-slate-700">
                            {row[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={csvUpdateExisting}
              onChange={(e) => setCsvUpdateExisting(e.target.checked)}
            />
            <span>Update existing customer profiles when phone number already matches</span>
          </label>

          {csvResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 font-semibold">
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" /> Created: {csvResult.created}
                </span>
                <span className="text-blue-700">Updated: {csvResult.updated}</span>
                {csvResult.skipped > 0 && <span className="text-slate-600">Skipped: {csvResult.skipped}</span>}
                {csvResult.errors.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-red-700">
                    <AlertCircle className="w-4 h-4" /> Errors: {csvResult.errors.length}
                  </span>
                )}
              </div>
              {csvResult.errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto bg-white border border-red-200 rounded-lg p-2 space-y-1">
                  {csvResult.errors.map((err, i) => (
                    <div key={i} className="text-red-700">
                      Row {err.row} ({err.name}): {err.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCsvModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!csvFile || csvImporting}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {csvImporting ? 'Importing...' : 'Import Customers'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchiveCustomer}
        loading={archivingCustomer}
        title="Delete / Archive Customer"
        confirmLabel="Yes, Archive Customer"
        description={
          archiveTarget ? (
            <>
              Are you sure you want to archive customer <strong>{archiveTarget.name}</strong> (
              {archiveTarget.phone})? Past orders will remain intact in billing history.
            </>
          ) : null
        }
      />
    </AppLayout>
  );
}
