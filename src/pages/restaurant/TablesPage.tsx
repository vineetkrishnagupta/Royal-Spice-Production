import React, { useEffect, useState } from 'react';
import { LayoutGrid, Plus, Table as TableIcon, Trash2 } from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Tabs } from '../../components/ui/Tabs';
import { Modal } from '../../components/ui/Modal';
import { CardGridSkeleton, EmptyState } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatInr } from '../../utils/format';

const STATUS_BADGE: Record<string, string> = {
  available: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  occupied: 'bg-rose-100 text-rose-800 border-rose-200',
  reserved: 'bg-blue-100 text-blue-800 border-blue-200',
  cleaning: 'bg-amber-100 text-amber-800 border-amber-200'
};

export function TablesPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('tables:manage');

  const [tables, setTables] = useState<any[]>(() => api.peek<any[]>('/tables') || []);
  const [loading, setLoading] = useState(() => !api.peek<any[]>('/tables'));
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ floorSection: 'Main Hall', tableNumber: '', capacity: '4' });

  const loadTables = async () => {
    if (!api.peek('/tables')) setLoading(true);
    try {
      const data = await api.get<any[]>('/tables');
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

  const handleDelete = async (tableId: string) => {
    try {
      await api.delete(`/tables/${tableId}`);
      showToast('Table archived', 'success');
      loadTables();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to archive table', 'error');
    }
  };

  const sections = Array.from(new Set(tables.map((t) => t.floor_section || 'Main Hall')));

  return (
    <AppLayout title="Tables & Floor Plan">
      <div className="space-y-5">
        <Tabs
          size="sm"
          value={viewMode}
          onChange={setViewMode}
          tabs={[
            { id: 'table', label: 'DataTable', icon: <TableIcon className="w-4 h-4" /> },
            { id: 'grid', label: 'Floor Grid', icon: <LayoutGrid className="w-4 h-4" /> }
          ]}
          rightSlot={
            canManage ? (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm"
              >
                <Plus className="w-4 h-4" /> Add Table
              </button>
            ) : undefined
          }
        />

        {viewMode === 'table' ? (
          <DataTable
            title="Dining Tables"
            subtitle="Manage floor sections, table capacity, and live occupancy"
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
                  <select
                    value={t.status}
                    onChange={(e) => handleStatusChange(t.id, e.target.value)}
                    className={`text-xs font-semibold rounded-lg px-2.5 py-1 border capitalize ${STATUS_BADGE[t.status] || ''}`}
                  >
                    <option value="available">Available</option>
                    <option value="occupied">Occupied</option>
                    <option value="reserved">Reserved</option>
                    <option value="cleaning">Cleaning</option>
                  </select>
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
                render: (t) =>
                  canManage ? (
                    <RowActionsMenu
                      label={`Actions for Table ${t.table_number}`}
                      items={[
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
                          label: 'Archive Table',
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          variant: 'danger',
                          dividerBefore: !t.active_order_id,
                          hidden: Boolean(t.active_order_id),
                          onClick: () => handleDelete(t.id)
                        }
                      ]}
                    />
                  ) : null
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
                        <select
                          value={t.status}
                          onChange={(e) => handleStatusChange(t.id, e.target.value)}
                          className="text-xs rounded-lg border border-slate-300 px-2 py-1.5 bg-white flex-1"
                        >
                          <option value="available">Available</option>
                          <option value="occupied">Occupied</option>
                          <option value="reserved">Reserved</option>
                          <option value="cleaning">Cleaning</option>
                        </select>
                        {canManage && !t.active_order_id && (
                          <button
                            type="button"
                            onClick={() => handleDelete(t.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            title="Archive table"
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
    </AppLayout>
  );
}
