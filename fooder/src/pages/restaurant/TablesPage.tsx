import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  LayoutGrid,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Table as TableIcon,
  Trash2,
  Upload
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { Select } from '../../components/ui/Select';
import {
  downloadQrPng,
  printQrStickerSheet,
  QrCodeDisplay
} from '../../components/ui/QrCodeDisplay';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Tabs } from '../../components/ui/Tabs';
import { Modal } from '../../components/ui/Modal';
import { CardGridSkeleton, EmptyState } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatInr } from '../../utils/format';
import { parseCsvPreview } from '../../utils/csvPreview';

const STATUS_BADGE: Record<string, string> = {
  available: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  occupied: 'bg-rose-100 text-rose-800 border-rose-200',
  reserved: 'bg-blue-100 text-blue-800 border-blue-200',
  cleaning: 'bg-amber-100 text-amber-800 border-amber-200'
};

export function TablesPage() {
  const { session, hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('tables:manage');
  const restaurantName = session?.tenant?.displayName || session?.tenant?.name || 'Restaurant';

  const [tables, setTables] = useState<any[]>(() => api.peek<any[]>('/tables', { allowStale: false }) || []);
  const [loading, setLoading] = useState(() => !api.peek<any[]>('/tables', { allowStale: false }));
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ floorSection: 'Main Hall', tableNumber: '', capacity: '4' });

  // QR & Encrypted ID modal state
  const [qrTarget, setQrTarget] = useState<any>(null);
  const [allQrOpen, setAllQrOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

  // CSV Import modal state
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

  const buildTableQrUrl = (table: any) => {
    const token = table?.qr_token || table?.id || '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?table=${encodeURIComponent(token)}`;
  };

  const handleCopyEncryptedId = async (token: string, keyId: string) => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopiedId(keyId);
      showToast('Encrypted Table ID copied', 'success');
      window.setTimeout(() => setCopiedId((cur) => (cur === keyId ? null : cur)), 1800);
    } catch {
      showToast('Could not copy automatically', 'error');
    }
  };

  const loadTables = async (forceRefresh = false) => {
    if (forceRefresh || !api.peek('/tables', { allowStale: false })) {
      setLoading(true);
    }
    try {
      const data = await api.get<any[]>('/tables', forceRefresh ? { forceRefresh: true } : undefined);
      setTables(data);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load tables', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTables();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/tables', {
        floorSection: form.floorSection,
        tableNumber: form.tableNumber,
        capacity: Number(form.capacity)
      });
      setModalOpen(false);
      setForm({ floorSection: 'Main Hall', tableNumber: '', capacity: '4' });
      showToast('Table created', 'success');
      loadTables();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create table', 'error');
    }
  };

  const handleStatusChange = async (tableId: string, status: string) => {
    try {
      await api.patch(`/tables/${tableId}`, { status });
      showToast('Table status updated', 'success');
      loadTables();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Cannot change table status', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/tables/${deleteTarget.id}`);
      showToast(`Table ${deleteTarget.table_number} archived`, 'success');
      setDeleteTarget(null);
      loadTables();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to archive table', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleRegenerateQr = async (table: any) => {
    setRegeneratingId(table.id);
    try {
      const updated = await api.post<any>(`/tables/${table.id}/regenerate-qr`);
      setTables((prev) => prev.map((t) => (t.id === updated.id ? { ...t, qr_token: updated.qr_token } : t)));
      setQrTarget((prev: any) => (prev?.id === updated.id ? { ...prev, qr_token: updated.qr_token } : prev));
      showToast(`Regenerated encrypted QR ID for Table ${table.table_number}`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to regenerate QR ID', 'error');
    } finally {
      setRegeneratingId(null);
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
      showToast('Could not read CSV preview', 'error');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) {
      showToast('Please select a CSV file first', 'error');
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
      }>(`/tables/import-csv?updateExisting=${csvUpdateExisting}`, fd);
      setCsvResult(res);
      await loadTables();
      if (res.errors.length === 0) {
        showToast(`Tables CSV imported: ${res.created} added, ${res.updated} updated`, 'success');
      } else {
        showToast(`Imported with ${res.errors.length} row issue(s)`, 'info');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to import tables CSV', 'error');
    } finally {
      setCsvImporting(false);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      await api.downloadCsv('/tables/export-csv', 'dining-tables.csv');
      showToast('Tables CSV downloaded', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'CSV export failed', 'error');
    }
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      'table_number,floor_section,capacity,status,is_active',
      'T1,Main Hall,4,available,true',
      'T2,Main Hall,2,available,true',
      'P1,Patio,6,reserved,true'
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample-tables.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const sections = Array.from(new Set(tables.map((t) => t.floor_section || 'Main Hall')));

  return (
    <AppLayout title="Tables">
      <div className="space-y-4 sm:space-y-5">
        <PageHeader
          title="Dining Tables"
          subtitle="Manage floor sections, table capacity, and live occupancy"
          actions={
            <>
              {tables.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAllQrOpen(true)}
                  title="All QRs"
                  aria-label="All QRs"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3.5 sm:py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 shadow-2xs transition-colors"
                >
                  <QrCode className="w-4 h-4 shrink-0 text-slate-500" />
                  <span className="hidden sm:inline xl:hidden">QRs</span>
                  <span className="hidden xl:inline">All QRs</span>
                </button>
              )}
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
                    onClick={() => setModalOpen(true)}
                    title="Add Table"
                    aria-label="Add Table"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-4 sm:py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 shadow-sm transition-colors"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Add Table</span>
                  </button>
                </>
              )}
            </>
          }
        />

        <Tabs
          size="sm"
          value={viewMode}
          onChange={setViewMode}
          tabs={[
            { id: 'table', label: 'DataTable', shortLabel: 'List', icon: <TableIcon className="w-4 h-4" /> },
            { id: 'grid', label: 'Floor Grid', shortLabel: 'Grid', icon: <LayoutGrid className="w-4 h-4" /> }
          ]}
        />

        {viewMode === 'table' ? (
          <DataTable
            loading={loading}
            rows={tables}
            rowKey={(t) => t.id}
            searchable
            searchPlaceholder="Search table #, section, or order #..."
            searchAccessor={(t) => `${t.table_number} ${t.floor_section} ${t.status} ${t.active_order_number || ''}`}
            emptyTitle="No dining tables configured"
            emptyDescription="Add tables to enable dine-in floor tracking."
            columns={[
              {
                key: 'table',
                header: 'Table',
                sortValue: (t) => t.table_number,
                render: (t) => <span className="font-extrabold text-slate-900">{t.table_number}</span>
              },
              {
                key: 'section',
                header: 'Floor / Section',
                sortValue: (t) => t.floor_section,
                render: (t) => <span className="text-slate-700 font-medium">{t.floor_section}</span>
              },
              {
                key: 'encryptedId',
                header: 'Encrypted Table ID',
                render: (t) => {
                  const enc = t.qr_token || '';
                  if (!enc) return <span className="text-xs text-slate-400">—</span>;
                  const shortEnc = enc.length > 18 ? `${enc.slice(0, 11)}…${enc.slice(-5)}` : enc;
                  const isCopied = copiedId === t.id;
                  return (
                    <button
                      type="button"
                      onClick={() => handleCopyEncryptedId(enc, t.id)}
                      title={`Copy Encrypted ID: ${enc}`}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-mono text-slate-700"
                    >
                      <KeyRound className="w-3 h-3 text-orange-600 shrink-0" />
                      <span>{shortEnc}</span>
                      {isCopied ? (
                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </button>
                  );
                }
              },
              {
                key: 'qr',
                header: 'Table QR',
                align: 'center',
                render: (t) => (
                  <button
                    type="button"
                    onClick={() => setQrTarget(t)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-orange-50 hover:border-orange-300 text-xs font-semibold text-slate-700 transition-colors"
                    title={`View QR Code for Table ${t.table_number}`}
                  >
                    <QrCode className="w-3.5 h-3.5 text-orange-600" />
                    <span>QR</span>
                  </button>
                )
              },
              {
                key: 'capacity',
                header: 'Seats',
                align: 'center',
                sortValue: (t) => Number(t.capacity),
                render: (t) => <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-xs font-semibold">{t.capacity}</span>
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (t) => t.status,
                render: (t) => (
                  <Select
                    size="xs"
                    value={t.status}
                    onChange={(val) => handleStatusChange(t.id, val)}
                    ariaLabel={`Table ${t.table_number} status`}
                    className="w-28"
                    buttonClassName={`capitalize font-semibold ${STATUS_BADGE[t.status] || ''}`}
                    options={[
                      { value: 'available', label: 'Available' },
                      { value: 'occupied', label: 'Occupied' },
                      { value: 'reserved', label: 'Reserved' },
                      { value: 'cleaning', label: 'Cleaning' }
                    ]}
                  />
                )
              },
              {
                key: 'order',
                header: 'Active Order',
                render: (t) =>
                  t.active_order_number ? (
                    <div className="text-xs">
                      <span className="font-bold text-orange-800">{t.active_order_number}</span>
                      <span className="text-slate-500"> · {formatInr(t.active_order_total)}</span>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (t) => (
                  <RowActionsMenu
                    label={`Actions for Table ${t.table_number}`}
                    items={[
                      {
                        key: 'view-qr',
                        label: 'View & Print QR Code',
                        icon: <QrCode className="w-3.5 h-3.5" />,
                        variant: 'primary',
                        onClick: () => setQrTarget(t)
                      },
                      ...(canManage
                        ? [
                            {
                              key: 'regen-qr',
                              label: 'Regenerate Encrypted ID',
                              icon: <RefreshCw className="w-3.5 h-3.5" />,
                              onClick: () => handleRegenerateQr(t)
                            },
                            {
                              key: 'available',
                              label: 'Mark Available',
                              hidden: Boolean(t.active_order_id) || t.status === 'available',
                              onClick: () => handleStatusChange(t.id, 'available')
                            },
                            {
                              key: 'reserved',
                              label: 'Mark Reserved',
                              hidden: Boolean(t.active_order_id) || t.status === 'reserved',
                              onClick: () => handleStatusChange(t.id, 'reserved')
                            },
                            {
                              key: 'cleaning',
                              label: 'Mark Cleaning',
                              hidden: Boolean(t.active_order_id) || t.status === 'cleaning',
                              onClick: () => handleStatusChange(t.id, 'cleaning')
                            },
                            {
                              key: 'delete',
                              label: 'Delete / Archive Table',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              variant: 'danger' as const,
                              dividerBefore: !t.active_order_id,
                              hidden: Boolean(t.active_order_id),
                              onClick: () => setDeleteTarget(t)
                            }
                          ]
                        : [])
                    ]}
                  />
                )
              }
            ]}
          />
        ) : loading ? (
          <CardGridSkeleton count={10} columnsClass="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4" />
        ) : tables.length === 0 ? (
          <EmptyState title="No dining tables configured" description="Add tables to enable dine-in floor tracking." />
        ) : (
          sections.map((section) => (
            <div key={section} className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">{section}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {tables
                  .filter((t) => (t.floor_section || 'Main Hall') === section)
                  .map((t) => (
                    <div
                      key={t.id}
                      className={`rounded-2xl border p-4 bg-white shadow-sm flex flex-col justify-between ${
                        t.status === 'occupied' ? 'border-rose-300 ring-1 ring-rose-100' : 'border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="text-lg font-extrabold text-slate-900">{t.table_number}</div>
                            <div className="text-xs text-slate-500">{t.capacity} Seats</div>
                          </div>
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full capitalize border ${STATUS_BADGE[t.status] || ''}`}>
                            {t.status}
                          </span>
                        </div>
                        {t.active_order_number && (
                          <div className="mt-3 p-2.5 rounded-xl bg-rose-50 text-xs text-rose-950">
                            <div className="font-bold">{t.active_order_number}</div>
                            <div>Total: {formatInr(t.active_order_total)}</div>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <Select
                          size="xs"
                          value={t.status}
                          onChange={(val) => handleStatusChange(t.id, val)}
                          ariaLabel={`Table ${t.table_number} status`}
                          className="flex-1"
                          options={[
                            { value: 'available', label: 'Available' },
                            { value: 'occupied', label: 'Occupied' },
                            { value: 'reserved', label: 'Reserved' },
                            { value: 'cleaning', label: 'Cleaning' }
                          ]}
                        />
                        <button
                          type="button"
                          onClick={() => setQrTarget(t)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-orange-600 hover:border-orange-300"
                          title={`Table ${t.table_number} QR Code`}
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                        {canManage && !t.active_order_id && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            title="Delete / Archive table"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Dining Table" size="sm">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Floor / Section</label>
            <input
              type="text"
              required
              value={form.floorSection}
              onChange={(e) => setForm({ ...form, floorSection: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Table Number *</label>
            <input
              type="text"
              required
              value={form.tableNumber}
              onChange={(e) => setForm({ ...form, tableNumber: e.target.value })}
              placeholder="e.g. T9"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Seating Capacity</label>
            <input
              type="number"
              min="1"
              max="50"
              required
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
              Create Table
            </button>
          </div>
        </form>
      </Modal>

      {/* Single Table Encrypted ID & QR Modal */}
      <Modal
        isOpen={Boolean(qrTarget)}
        onClose={() => setQrTarget(null)}
        title={qrTarget ? `Table ${qrTarget.table_number} — QR & Encrypted ID` : 'Table QR'}
        size="sm"
      >
        {qrTarget && (
          <div className="space-y-4 text-center">
            <div className="text-xs text-slate-500">
              {qrTarget.floor_section} · {qrTarget.capacity} Seats
            </div>
            <div className="flex justify-center">
              <QrCodeDisplay value={buildTableQrUrl(qrTarget)} size={210} className="p-2 shadow-sm" />
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-orange-600" />
                  Unique Encrypted Table ID
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyEncryptedId(qrTarget.qr_token || '', 'modal-qr')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline"
                >
                  {copiedId === 'modal-qr' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'modal-qr' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="font-mono text-[11px] text-slate-800 break-all select-all">
                {qrTarget.qr_token || 'Generating...'}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {canManage && (
                <button
                  type="button"
                  disabled={regeneratingId === qrTarget.id}
                  onClick={() => handleRegenerateQr(qrTarget)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${regeneratingId === qrTarget.id ? 'animate-spin' : ''}`} />
                  <span>Regenerate ID</span>
                </button>
              )}
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() =>
                    downloadQrPng(
                      buildTableQrUrl(qrTarget),
                      `table-${qrTarget.table_number}-qr.png`,
                      `${restaurantName} · Table ${qrTarget.table_number}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> PNG
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printQrStickerSheet([
                      {
                        restaurantName,
                        tableNumber: qrTarget.table_number,
                        floorSection: qrTarget.floor_section || 'Main Hall',
                        capacity: Number(qrTarget.capacity || 4),
                        encryptedId: qrTarget.qr_token || '',
                        qrValue: buildTableQrUrl(qrTarget)
                      }
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Sticker
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk All Table QR Codes Modal */}
      <Modal
        isOpen={allQrOpen}
        onClose={() => setAllQrOpen(false)}
        title={`All Dining Table QR Codes (${tables.length})`}
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <span className="text-xs text-slate-500">
              Each table has its own AES-256-GCM encrypted QR ID for tamper-proof scanning.
            </span>
            <button
              type="button"
              onClick={() =>
                printQrStickerSheet(
                  tables.map((t) => ({
                    restaurantName,
                    tableNumber: t.table_number,
                    floorSection: t.floor_section || 'Main Hall',
                    capacity: Number(t.capacity || 4),
                    encryptedId: t.qr_token || '',
                    qrValue: buildTableQrUrl(t)
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
            >
              <Printer className="w-3.5 h-3.5" /> Print All Stickers
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[60dvh] overflow-y-auto pr-1">
            {tables.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-center space-y-2"
              >
                <div>
                  <div className="font-extrabold text-sm text-slate-900">Table {t.table_number}</div>
                  <div className="text-[11px] text-slate-500">
                    {t.floor_section} · {t.capacity} Seats
                  </div>
                </div>
                <div className="flex justify-center">
                  <QrCodeDisplay value={buildTableQrUrl(t)} size={136} className="p-1.5" />
                </div>
                <div className="font-mono text-[10px] text-slate-600 truncate px-2">
                  {t.qr_token || '—'}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* CSV Upload Modal */}
      <Modal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="Bulk Import Dining Tables via CSV"
        size="lg"
      >
        <form onSubmit={handleImportCsv} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4 text-orange-600" />
                CSV Columns Supported
              </div>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="text-orange-600 font-bold hover:underline"
              >
                Download Sample CSV
              </button>
            </div>
            <p className="font-mono text-[11px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700">
              table_number, floor_section, capacity, status, is_active
            </p>
            <p>
              New tables automatically receive a unique encrypted ID and scannable QR code.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Choose CSV File *</label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileChange}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-orange-50 file:px-3 file:py-1 file:text-xs file:font-bold file:text-orange-700"
            />
          </div>

          {csvPreviewHeaders.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-between">
                <span>Preview ({csvTotalDetected} row(s) detected)</span>
              </div>
              <div className="overflow-x-auto max-h-40">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      {csvPreviewHeaders.map((h, i) => (
                        <th key={i} className="px-3 py-1.5 font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {csvPreviewRows.slice(0, 5).map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 whitespace-nowrap text-slate-700">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={csvUpdateExisting}
              onChange={(e) => setCsvUpdateExisting(e.target.checked)}
              className="rounded border-slate-300 text-orange-600"
            />
            <span>Update existing tables with matching Table Number</span>
          </label>

          {csvResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center gap-3 font-bold text-slate-800">
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" /> Added: {csvResult.created}
                </span>
                <span>Updated: {csvResult.updated}</span>
                <span>Skipped: {csvResult.skipped}</span>
                {csvResult.errors.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-red-700">
                    <AlertCircle className="w-4 h-4" /> Errors: {csvResult.errors.length}
                  </span>
                )}
              </div>
              {csvResult.errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1 text-red-700">
                  {csvResult.errors.map((er, idx) => (
                    <div key={idx}>
                      Row {er.row} ({er.name}): {er.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCsvModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!csvFile || csvImporting}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {csvImporting ? 'Importing...' : 'Import Tables CSV'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete / Archive Table Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Delete / Archive Dining Table"
        confirmLabel="Yes, Delete Table"
        description={
          deleteTarget ? (
            <>
              Are you sure you want to delete table <strong>{deleteTarget.table_number}</strong> (
              {deleteTarget.floor_section})? Its encrypted QR code will stop working immediately.
            </>
          ) : null
        }
      />
    </AppLayout>
  );
}
