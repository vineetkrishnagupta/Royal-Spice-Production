import React, { useEffect, useState } from 'react';
import { Download, Eye, Inbox, Mail, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { RowActionsMenu } from '../components/ui/RowActionsMenu';
import { useToast } from '../components/ui/ToastContext';
import { ConfirmDeleteModal } from '../components/website/ConfirmDeleteModal';
import { api, ApiError } from '../services/api';

interface InquiryRow {
  id: string;
  inquiry_type: 'contact' | 'demo' | 'meeting' | 'support';
  name: string;
  email: string;
  phone: string | null;
  restaurant_name: string | null;
  city: string | null;
  subject: string | null;
  message: string;
  preferred_date: string | null;
  preferred_time: string | null;
  team_size: string | null;
  status: 'new' | 'in_review' | 'scheduled' | 'resolved' | 'archived';
  admin_notes: string | null;
  source: string | null;
  created_at: string;
}

interface SubscriberRow {
  id: string;
  email: string;
  name: string | null;
  status: 'active' | 'unsubscribed';
  source: string | null;
  created_at: string;
}

const STATUS_STYLE: Record<string, string> = {
  new: 'bg-orange-100 text-orange-800',
  in_review: 'bg-blue-100 text-blue-800',
  scheduled: 'bg-indigo-100 text-indigo-800',
  resolved: 'bg-emerald-100 text-emerald-800',
  archived: 'bg-slate-100 text-slate-600'
};

export function WebsiteLeadsPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'inquiries' | 'subscribers'>(
    searchParams.get('tab') === 'subscribers' ? 'subscribers' : 'inquiries'
  );
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [inquiries, setInquiries] = useState<InquiryRow[]>([]);
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeInquiry, setActiveInquiry] = useState<InquiryRow | null>(null);
  const [noteStatus, setNoteStatus] = useState<InquiryRow['status']>('in_review');
  const [adminNotes, setAdminNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'inquiry' | 'subscriber';
    id: string;
    label: string;
  } | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const qsInq = new URLSearchParams({ limit: '500' });
      if (typeFilter) qsInq.set('inquiryType', typeFilter);
      if (statusFilter) qsInq.set('status', statusFilter);
      if (search.trim()) qsInq.set('search', search.trim());

      const qsSub = new URLSearchParams({ limit: '500' });
      if (search.trim()) qsSub.set('search', search.trim());

      const [inqRes, subRes] = await Promise.all([
        api.get<{ items: InquiryRow[] }>(`/super-admin/website/inquiries?${qsInq.toString()}`, {
          forceRefresh: true
        }),
        api.get<{ items: SubscriberRow[] }>(`/super-admin/website/subscribers?${qsSub.toString()}`, {
          forceRefresh: true
        })
      ]);
      setInquiries(inqRes?.items || []);
      setSubscribers(subRes?.items || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load submissions', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [typeFilter, statusFilter]);

  const switchTab = (next: 'inquiries' | 'subscribers') => {
    setTab(next);
    setSearchParams(next === 'subscribers' ? { tab: 'subscribers' } : {});
  };

  const openInquiry = (row: InquiryRow) => {
    setActiveInquiry(row);
    setNoteStatus(row.status);
    setAdminNotes(row.admin_notes || '');
  };

  const saveInquiryUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInquiry) return;
    try {
      await api.patch(`/super-admin/website/inquiries/${activeInquiry.id}`, {
        status: noteStatus,
        adminNotes
      });
      setActiveInquiry(null);
      showToast('Inquiry status updated', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update inquiry', 'error');
    }
  };

  const toggleSubscriberStatus = async (sub: SubscriberRow) => {
    try {
      await api.patch(`/super-admin/website/subscribers/${sub.id}`, {
        status: sub.status === 'active' ? 'unsubscribed' : 'active'
      });
      showToast('Subscriber updated', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update subscriber', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyDelete(true);
    try {
      const path =
        deleteTarget.kind === 'inquiry'
          ? `/super-admin/website/inquiries/${deleteTarget.id}`
          : `/super-admin/website/subscribers/${deleteTarget.id}`;
      await api.delete(path);
      setDeleteTarget(null);
      showToast('Record deleted', 'info');
      await loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  const exportSubscribersCsv = () => {
    const header = ['Email', 'Name', 'Status', 'Source Page', 'Subscribed At'].join(',');
    const rows = subscribers.map((s) =>
      [s.email, s.name || '', s.status, s.source || '', s.created_at]
        .map((val) => `"${String(val).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `restokit-pos-newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <SuperAdminLayout title="Inquiries & Newsletter">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
            <button
              type="button"
              onClick={() => switchTab('inquiries')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
                tab === 'inquiries'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Inbox className="w-4 h-4 text-orange-600" />
              <span>Inquiries, Demos & Meetings ({inquiries.length})</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab('subscribers')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
                tab === 'subscribers'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mail className="w-4 h-4 text-orange-600" />
              <span>Newsletter Subscribers ({subscribers.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'inquiries' && (
              <>
                <Select
                  size="sm"
                  value={typeFilter}
                  onChange={(val) => setTypeFilter(val)}
                  ariaLabel="Filter by inquiry type"
                  className="w-36"
                  options={[
                    { value: '', label: 'All Types' },
                    { value: 'contact', label: 'Contact Us' },
                    { value: 'demo', label: 'Request Demo' },
                    { value: 'meeting', label: 'Book Meeting' },
                    { value: 'support', label: 'Support Ticket' }
                  ]}
                />
                <Select
                  size="sm"
                  value={statusFilter}
                  onChange={(val) => setStatusFilter(val)}
                  ariaLabel="Filter by inquiry status"
                  className="w-36"
                  options={[
                    { value: '', label: 'All Statuses' },
                    { value: 'new', label: 'New' },
                    { value: 'in_review', label: 'In Review' },
                    { value: 'scheduled', label: 'Scheduled' },
                    { value: 'resolved', label: 'Resolved' },
                    { value: 'archived', label: 'Archived' }
                  ]}
                />
              </>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadData()}
                placeholder="Search email, name, restaurant..."
                className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {tab === 'inquiries' ? (
          <DataTable
            title="Public Website Inquiries & Leads"
            subtitle="Manage contact forms, demo bookings, meeting slots & support messages"
            loading={loading}
            rows={inquiries}
            rowKey={(r) => r.id}
            defaultPageSize={25}
            columns={[
              {
                key: 'name',
                header: 'Contact & Outlet',
                sortValue: (r) => r.name,
                render: (r) => (
                  <div>
                    <div className="font-bold text-slate-900">{r.name}</div>
                    <div className="text-xs text-slate-500">
                      {r.email} {r.phone ? `· ${r.phone}` : ''}
                    </div>
                    {r.restaurant_name && (
                      <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                        {r.restaurant_name} {r.city ? `(${r.city})` : ''}
                      </div>
                    )}
                  </div>
                )
              },
              {
                key: 'type',
                header: 'Type',
                sortValue: (r) => r.inquiry_type,
                render: (r) => (
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold uppercase">
                    {r.inquiry_type}
                  </span>
                )
              },
              {
                key: 'message',
                header: 'Subject / Slot',
                render: (r) => (
                  <div className="max-w-sm">
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {r.subject || r.message}
                    </div>
                    {(r.preferred_date || r.preferred_time) && (
                      <div className="text-[11px] text-orange-700 font-medium mt-0.5">
                        Slot: {r.preferred_date || ''} {r.preferred_time || ''}
                      </div>
                    )}
                  </div>
                )
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (r) => r.status,
                render: (r) => (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      STATUS_STYLE[r.status] || 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {r.status.replace('_', ' ')}
                  </span>
                )
              },
              {
                key: 'created_at',
                header: 'Submitted',
                sortValue: (r) => new Date(r.created_at).getTime(),
                render: (r) => (
                  <span className="text-xs text-slate-500">
                    {new Date(r.created_at).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short'
                    })}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) => (
                  <RowActionsMenu
                    label={`Actions for ${r.name}`}
                    items={[
                      { key: 'view', label: 'Inspect & Update', icon: <Eye className="w-3.5 h-3.5" />, onClick: () => openInquiry(r) },
                      {
                        key: 'delete',
                        label: 'Delete',
                        variant: 'danger',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        onClick: () => setDeleteTarget({ kind: 'inquiry', id: r.id, label: r.email })
                      }
                    ]}
                  />
                )
              }
            ]}
          />
        ) : (
          <DataTable
            title="Newsletter Subscribers"
            subtitle="Readers subscribed from footer and blog newsletter widgets"
            loading={loading}
            rows={subscribers}
            rowKey={(r) => r.id}
            defaultPageSize={25}
            toolbarRight={
              <button
                type="button"
                onClick={exportSubscribersCsv}
                disabled={subscribers.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            }
            columns={[
              {
                key: 'email',
                header: 'Subscriber Email',
                sortValue: (r) => r.email,
                render: (r) => (
                  <div>
                    <div className="font-semibold text-slate-900">{r.email}</div>
                    {r.name && <div className="text-xs text-slate-500">{r.name}</div>}
                  </div>
                )
              },
              {
                key: 'source',
                header: 'Source',
                render: (r) => <span className="text-xs font-mono text-slate-600">{r.source || 'website'}</span>
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      r.status === 'active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {r.status}
                  </span>
                )
              },
              {
                key: 'created_at',
                header: 'Joined',
                sortValue: (r) => new Date(r.created_at).getTime(),
                render: (r) => (
                  <span className="text-xs text-slate-500">
                    {new Date(r.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) => (
                  <RowActionsMenu
                    label={`Actions for ${r.email}`}
                    items={[
                      {
                        key: 'toggle',
                        label: r.status === 'active' ? 'Mark Unsubscribed' : 'Reactivate',
                        icon: <Mail className="w-3.5 h-3.5" />,
                        onClick: () => void toggleSubscriberStatus(r)
                      },
                      {
                        key: 'delete',
                        label: 'Delete Subscriber',
                        variant: 'danger',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        onClick: () => setDeleteTarget({ kind: 'subscriber', id: r.id, label: r.email })
                      }
                    ]}
                  />
                )
              }
            ]}
          />
        )}
      </div>

      <Modal
        isOpen={Boolean(activeInquiry)}
        onClose={() => setActiveInquiry(null)}
        title="Submission Details"
        size="lg"
      >
        {activeInquiry && (
          <form onSubmit={saveInquiryUpdate} className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <div className="text-[11px] uppercase font-semibold text-slate-500">Contact Person</div>
                <div className="font-bold text-slate-900">{activeInquiry.name}</div>
                <div className="text-xs text-slate-600">{activeInquiry.email}</div>
                {activeInquiry.phone && <div className="text-xs text-slate-600">{activeInquiry.phone}</div>}
              </div>
              <div>
                <div className="text-[11px] uppercase font-semibold text-slate-500">Outlet & Context</div>
                <div className="font-semibold text-slate-800">{activeInquiry.restaurant_name || '—'}</div>
                <div className="text-xs text-slate-600">
                  Type: <strong className="uppercase">{activeInquiry.inquiry_type}</strong>
                  {activeInquiry.city ? ` · ${activeInquiry.city}` : ''}
                </div>
                {(activeInquiry.preferred_date || activeInquiry.preferred_time) && (
                  <div className="text-xs text-orange-700 font-semibold mt-0.5">
                    Requested Slot: {activeInquiry.preferred_date || ''} {activeInquiry.preferred_time || ''}
                    {activeInquiry.team_size ? ` · Team: ${activeInquiry.team_size}` : ''}
                  </div>
                )}
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-slate-200">
                <div className="text-[11px] uppercase font-semibold text-slate-500 mb-1">
                  {activeInquiry.subject ? `Subject: ${activeInquiry.subject}` : 'Message'}
                </div>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {activeInquiry.message}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Workflow Status</label>
                <Select
                  value={noteStatus}
                  onChange={(val) => setNoteStatus(val as InquiryRow['status'])}
                  ariaLabel="Workflow Status"
                  options={[
                    { value: 'new', label: 'New' },
                    { value: 'in_review', label: 'In Review' },
                    { value: 'scheduled', label: 'Scheduled' },
                    { value: 'resolved', label: 'Resolved' },
                    { value: 'archived', label: 'Archived' }
                  ]}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Internal Team Notes</label>
                <textarea
                  rows={3}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Call summary, follow-up link, onboarding status..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setActiveInquiry(null)} className="px-4 py-2 rounded-xl border text-sm">
                Close
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
                Save Update
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={busyDelete}
        itemName={deleteTarget?.label}
      />
    </SuperAdminLayout>
  );
}
