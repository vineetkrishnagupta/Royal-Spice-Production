import React, { useEffect, useState } from 'react';
import { Edit2, HelpCircle, MessageSquareQuote, Plus, Star, Trash2 } from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DataTable } from '../components/ui/DataTable';
import { RowActionsMenu } from '../components/ui/RowActionsMenu';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/ToastContext';
import { ConfirmDeleteModal } from '../components/website/ConfirmDeleteModal';
import { ImageUrlInput } from '../components/website/ImageUrlInput';
import { api, ApiError } from '../services/api';

interface TestimonialRow {
  id: string;
  author_name: string;
  author_role: string;
  company_name: string;
  city: string | null;
  quote: string;
  rating: number;
  avatar_url: string | null;
  is_published: boolean;
  sort_order: number;
}

interface FaqRow {
  id: string;
  category: string;
  question: string;
  answer: string;
  is_published: boolean;
  sort_order: number;
}

export function WebsiteContentPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'testimonials' | 'faqs'>('testimonials');
  const [testimonials, setTestimonials] = useState<TestimonialRow[]>([]);
  const [faqs, setFaqs] = useState<FaqRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [testModal, setTestModal] = useState(false);
  const [editingTest, setEditingTest] = useState<TestimonialRow | null>(null);
  const [testForm, setTestForm] = useState({
    authorName: '',
    authorRole: '',
    companyName: '',
    city: '',
    quote: '',
    rating: '5',
    avatarUrl: '',
    isPublished: true,
    sortOrder: '0'
  });

  const [faqModal, setFaqModal] = useState(false);
  const [editingFaq, setEditingFaq] = useState<FaqRow | null>(null);
  const [faqForm, setFaqForm] = useState({
    category: 'General',
    question: '',
    answer: '',
    isPublished: true,
    sortOrder: '0'
  });

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'testimonial' | 'faq';
    id: string;
    label: string;
  } | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tData, fData] = await Promise.all([
        api.get<TestimonialRow[]>('/super-admin/website/testimonials', { forceRefresh: true }),
        api.get<FaqRow[]>('/super-admin/website/faqs', { forceRefresh: true })
      ]);
      setTestimonials(tData || []);
      setFaqs(fData || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load website content', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const openCreateTestimonial = () => {
    setEditingTest(null);
    setTestForm({
      authorName: '',
      authorRole: 'Owner',
      companyName: '',
      city: '',
      quote: '',
      rating: '5',
      avatarUrl: '',
      isPublished: true,
      sortOrder: String(testimonials.length + 1)
    });
    setTestModal(true);
  };

  const openEditTestimonial = (row: TestimonialRow) => {
    setEditingTest(row);
    setTestForm({
      authorName: row.author_name,
      authorRole: row.author_role,
      companyName: row.company_name,
      city: row.city || '',
      quote: row.quote,
      rating: String(row.rating),
      avatarUrl: row.avatar_url || '',
      isPublished: row.is_published,
      sortOrder: String(row.sort_order)
    });
    setTestModal(true);
  };

  const saveTestimonial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        authorName: testForm.authorName,
        authorRole: testForm.authorRole,
        companyName: testForm.companyName,
        city: testForm.city || null,
        quote: testForm.quote,
        rating: Number(testForm.rating),
        avatarUrl: testForm.avatarUrl || null,
        isPublished: testForm.isPublished,
        sortOrder: Number(testForm.sortOrder || 0)
      };
      if (editingTest) {
        await api.patch(`/super-admin/website/testimonials/${editingTest.id}`, payload);
        showToast('Testimonial updated', 'success');
      } else {
        await api.post('/super-admin/website/testimonials', payload);
        showToast('Testimonial created', 'success');
      }
      setTestModal(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save testimonial', 'error');
    }
  };

  const openCreateFaq = () => {
    setEditingFaq(null);
    setFaqForm({
      category: 'General',
      question: '',
      answer: '',
      isPublished: true,
      sortOrder: String(faqs.length + 1)
    });
    setFaqModal(true);
  };

  const openEditFaq = (row: FaqRow) => {
    setEditingFaq(row);
    setFaqForm({
      category: row.category,
      question: row.question,
      answer: row.answer,
      isPublished: row.is_published,
      sortOrder: String(row.sort_order)
    });
    setFaqModal(true);
  };

  const saveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        category: faqForm.category,
        question: faqForm.question,
        answer: faqForm.answer,
        isPublished: faqForm.isPublished,
        sortOrder: Number(faqForm.sortOrder || 0)
      };
      if (editingFaq) {
        await api.patch(`/super-admin/website/faqs/${editingFaq.id}`, payload);
        showToast('FAQ updated', 'success');
      } else {
        await api.post('/super-admin/website/faqs', payload);
        showToast('FAQ added', 'success');
      }
      setFaqModal(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save FAQ', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyDelete(true);
    try {
      const path =
        deleteTarget.kind === 'testimonial'
          ? `/super-admin/website/testimonials/${deleteTarget.id}`
          : `/super-admin/website/faqs/${deleteTarget.id}`;
      await api.delete(path);
      setDeleteTarget(null);
      showToast('Deleted successfully', 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  return (
    <SuperAdminLayout title="Testimonials & FAQs">
      <div className="space-y-4">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('testimonials')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              tab === 'testimonials'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquareQuote className="w-4 h-4 text-orange-600" />
            <span>Testimonials ({testimonials.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('faqs')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              tab === 'faqs'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <HelpCircle className="w-4 h-4 text-orange-600" />
            <span>FAQs ({faqs.length})</span>
          </button>
        </div>

        {tab === 'testimonials' ? (
          <DataTable
            title="Customer Testimonials"
            subtitle="Reviews displayed on Homepage, About, Pricing, and Solutions"
            loading={loading}
            rows={testimonials}
            rowKey={(r) => r.id}
            searchable
            searchPlaceholder="Search customer, company, city or quote..."
            searchAccessor={(r) => `${r.author_name} ${r.company_name} ${r.city || ''} ${r.quote}`}
            toolbarRight={
              <button
                type="button"
                onClick={openCreateTestimonial}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
              >
                <Plus className="w-4 h-4" /> Add Testimonial
              </button>
            }
            columns={[
              {
                key: 'author',
                header: 'Customer & Outlet',
                sortValue: (r) => r.author_name,
                render: (r) => (
                  <div>
                    <div className="font-bold text-slate-900">{r.author_name}</div>
                    <div className="text-xs text-slate-500">
                      {r.author_role}, {r.company_name} {r.city ? `· ${r.city}` : ''}
                    </div>
                  </div>
                )
              },
              {
                key: 'quote',
                header: 'Quote',
                render: (r) => <p className="text-xs text-slate-700 max-w-md line-clamp-2">{r.quote}</p>
              },
              {
                key: 'rating',
                header: 'Rating',
                align: 'center',
                sortValue: (r) => r.rating,
                render: (r) => (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    {r.rating}/5
                  </span>
                )
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      r.is_published ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {r.is_published ? 'Published' : 'Hidden'}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) => (
                  <RowActionsMenu
                    label={`Actions for ${r.author_name}`}
                    items={[
                      { key: 'edit', label: 'Edit', icon: <Edit2 className="w-3.5 h-3.5" />, onClick: () => openEditTestimonial(r) },
                      {
                        key: 'delete',
                        label: 'Delete',
                        variant: 'danger',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        onClick: () =>
                          setDeleteTarget({ kind: 'testimonial', id: r.id, label: r.author_name })
                      }
                    ]}
                  />
                )
              }
            ]}
          />
        ) : (
          <DataTable
            title="Frequently Asked Questions"
            subtitle="Questions surfaced on the public /faq page and Homepage FAQ accordion"
            loading={loading}
            rows={faqs}
            rowKey={(r) => r.id}
            searchable
            searchPlaceholder="Search category, question, or answer..."
            searchAccessor={(r) => `${r.category} ${r.question} ${r.answer}`}
            toolbarRight={
              <button
                type="button"
                onClick={openCreateFaq}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
              >
                <Plus className="w-4 h-4" /> Add FAQ
              </button>
            }
            columns={[
              {
                key: 'category',
                header: 'Category',
                sortValue: (r) => r.category,
                render: (r) => (
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                    {r.category}
                  </span>
                )
              },
              {
                key: 'question',
                header: 'Question & Answer',
                sortValue: (r) => r.sort_order,
                render: (r) => (
                  <div className="max-w-xl">
                    <div className="font-semibold text-slate-900">{r.question}</div>
                    <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">{r.answer}</div>
                  </div>
                )
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      r.is_published ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {r.is_published ? 'Published' : 'Hidden'}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (r) => (
                  <RowActionsMenu
                    label={`Actions for ${r.question}`}
                    items={[
                      { key: 'edit', label: 'Edit', icon: <Edit2 className="w-3.5 h-3.5" />, onClick: () => openEditFaq(r) },
                      {
                        key: 'delete',
                        label: 'Delete',
                        variant: 'danger',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        onClick: () => setDeleteTarget({ kind: 'faq', id: r.id, label: r.question })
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
        isOpen={testModal}
        onClose={() => setTestModal(false)}
        title={editingTest ? 'Edit Testimonial' : 'Add Testimonial'}
        size="lg"
      >
        <form onSubmit={saveTestimonial} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Author Name *</label>
              <input type="text" required value={testForm.authorName} onChange={(e) => setTestForm({ ...testForm, authorName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Role / Title *</label>
              <input type="text" required value={testForm.authorRole} onChange={(e) => setTestForm({ ...testForm, authorRole: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Restaurant / Brand Name *</label>
              <input type="text" required value={testForm.companyName} onChange={(e) => setTestForm({ ...testForm, companyName: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">City</label>
              <input type="text" value={testForm.city} onChange={(e) => setTestForm({ ...testForm, city: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Rating (1–5)</label>
              <input type="number" min="1" max="5" value={testForm.rating} onChange={(e) => setTestForm({ ...testForm, rating: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Sort Order</label>
              <input type="number" min="0" value={testForm.sortOrder} onChange={(e) => setTestForm({ ...testForm, sortOrder: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <ImageUrlInput
                label="Avatar Photo (optional)"
                folder="testimonials"
                value={testForm.avatarUrl}
                onChange={(url) => setTestForm({ ...testForm, avatarUrl: url })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Testimonial Quote *</label>
              <textarea required rows={3} value={testForm.quote} onChange={(e) => setTestForm({ ...testForm, quote: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={testForm.isPublished} onChange={(e) => setTestForm({ ...testForm, isPublished: e.target.checked })} />
              <span>Published on public website</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTestModal(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">Save Testimonial</button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={faqModal}
        onClose={() => setFaqModal(false)}
        title={editingFaq ? 'Edit FAQ' : 'Add FAQ'}
        size="lg"
      >
        <form onSubmit={saveFaq} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category *</label>
              <input type="text" required value={faqForm.category} onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })} placeholder="Billing & GST, KOT, Hardware..." className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Sort Order</label>
              <input type="number" min="0" value={faqForm.sortOrder} onChange={(e) => setFaqForm({ ...faqForm, sortOrder: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Question *</label>
              <input type="text" required value={faqForm.question} onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Answer *</label>
              <textarea required rows={4} value={faqForm.answer} onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={faqForm.isPublished} onChange={(e) => setFaqForm({ ...faqForm, isPublished: e.target.checked })} />
              <span>Published on public website</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFaqModal(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">Save FAQ</button>
          </div>
        </form>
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
