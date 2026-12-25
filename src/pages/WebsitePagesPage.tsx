import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  FileText,
  Globe,
  Plus,
  Scale,
  Trash2,
  XCircle
} from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { Select } from '../components/ui/Select';
import { RowActionsMenu } from '../components/ui/RowActionsMenu';
import { useToast } from '../components/ui/ToastContext';
import { ConfirmDeleteModal } from '../components/website/ConfirmDeleteModal';
import { ImageUrlInput } from '../components/website/ImageUrlInput';
import { RichTextEditor } from '../components/website/RichTextEditor';
import { SeoFormValues, SeoSchemaFields } from '../components/website/SeoSchemaFields';
import { api, ApiError } from '../services/api';

interface PageSectionItem {
  id: string;
  tag?: string;
  heading: string;
  body: string;
}

interface WebsitePageRow {
  id: string;
  slug: string;
  title: string;
  page_type: 'core' | 'legal' | 'custom';
  summary: string | null;
  content_html: string;
  hero_eyebrow: string | null;
  hero_subtitle: string | null;
  hero_image_url: string | null;
  sections_json: PageSectionItem[] | null;
  is_published: boolean;
  sort_order: number;
  seo_title: string | null;
  meta_description: string | null;
  meta_keywords: string | null;
  canonical_url: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image_url: string | null;
  twitter_title: string | null;
  twitter_description: string | null;
  twitter_image_url: string | null;
  robots_index: boolean;
  robots_follow: boolean;
  schema_json: Record<string, unknown> | null;
  updated_at: string;
}

const EMPTY_SEO: SeoFormValues = {
  seoTitle: '',
  metaDescription: '',
  metaKeywords: '',
  canonicalUrl: '',
  ogTitle: '',
  ogDescription: '',
  ogImageUrl: '',
  twitterTitle: '',
  twitterDescription: '',
  twitterImageUrl: '',
  robotsIndex: true,
  robotsFollow: true,
  schemaJsonText: ''
};

export function WebsitePagesPage() {
  const { showToast } = useToast();
  const [pages, setPages] = useState<WebsitePageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'core' | 'legal' | 'custom'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'content' | 'sections' | 'seo'>('content');
  const [editing, setEditing] = useState<WebsitePageRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    slug: '',
    title: '',
    pageType: 'custom' as 'core' | 'legal' | 'custom',
    summary: '',
    heroEyebrow: '',
    heroSubtitle: '',
    heroImageUrl: '',
    contentHtml: '',
    isPublished: true,
    sortOrder: '100',
    sections: [] as PageSectionItem[]
  });
  const [seoForm, setSeoForm] = useState<SeoFormValues>(EMPTY_SEO);
  const [deleteTarget, setDeleteTarget] = useState<WebsitePageRow | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const loadPages = async () => {
    setLoading(true);
    try {
      const rows = await api.get<WebsitePageRow[]>('/super-admin/website/pages', { forceRefresh: true });
      setPages(rows || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load pages', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPages();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setModalTab('content');
    setForm({
      slug: '',
      title: '',
      pageType: 'custom',
      summary: '',
      heroEyebrow: '',
      heroSubtitle: '',
      heroImageUrl: '',
      contentHtml: '<h2>Overview</h2><p>Write page details here...</p>',
      isPublished: true,
      sortOrder: '100',
      sections: []
    });
    setSeoForm(EMPTY_SEO);
    setModalOpen(true);
  };

  const openEdit = (p: WebsitePageRow) => {
    setEditing(p);
    setModalTab('content');
    setForm({
      slug: p.slug,
      title: p.title,
      pageType: p.page_type,
      summary: p.summary || '',
      heroEyebrow: p.hero_eyebrow || '',
      heroSubtitle: p.hero_subtitle || '',
      heroImageUrl: p.hero_image_url || '',
      contentHtml: p.content_html || '',
      isPublished: p.is_published,
      sortOrder: String(p.sort_order ?? 100),
      sections: Array.isArray(p.sections_json) ? p.sections_json : []
    });
    setSeoForm({
      seoTitle: p.seo_title || '',
      metaDescription: p.meta_description || '',
      metaKeywords: p.meta_keywords || '',
      canonicalUrl: p.canonical_url || '',
      ogTitle: p.og_title || '',
      ogDescription: p.og_description || '',
      ogImageUrl: p.og_image_url || '',
      twitterTitle: p.twitter_title || '',
      twitterDescription: p.twitter_description || '',
      twitterImageUrl: p.twitter_image_url || '',
      robotsIndex: p.robots_index ?? true,
      robotsFollow: p.robots_follow ?? true,
      schemaJsonText: p.schema_json ? JSON.stringify(p.schema_json, null, 2) : ''
    });
    setModalOpen(true);
  };

  const autoSlug = (title: string) =>
    title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsedSchema: Record<string, unknown> | null = null;
    if (seoForm.schemaJsonText.trim()) {
      try {
        parsedSchema = JSON.parse(seoForm.schemaJsonText);
      } catch {
        setModalTab('seo');
        showToast('Fix JSON syntax in Schema Markup before saving', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        slug: form.slug.trim().toLowerCase(),
        title: form.title.trim(),
        pageType: form.pageType,
        summary: form.summary || null,
        heroEyebrow: form.heroEyebrow || null,
        heroSubtitle: form.heroSubtitle || null,
        heroImageUrl: form.heroImageUrl || null,
        contentHtml: form.contentHtml,
        sectionsJson: form.sections,
        isPublished: form.isPublished,
        sortOrder: Number(form.sortOrder || 100),
        seoTitle: seoForm.seoTitle || null,
        metaDescription: seoForm.metaDescription || null,
        metaKeywords: seoForm.metaKeywords || null,
        canonicalUrl: seoForm.canonicalUrl || null,
        ogTitle: seoForm.ogTitle || null,
        ogDescription: seoForm.ogDescription || null,
        ogImageUrl: seoForm.ogImageUrl || null,
        twitterTitle: seoForm.twitterTitle || null,
        twitterDescription: seoForm.twitterDescription || null,
        twitterImageUrl: seoForm.twitterImageUrl || null,
        robotsIndex: seoForm.robotsIndex,
        robotsFollow: seoForm.robotsFollow ?? true,
        schemaJson: parsedSchema
      };

      if (editing) {
        await api.patch(`/super-admin/website/pages/${editing.id}`, payload);
        showToast(`Saved "/${form.slug}"`, 'success');
      } else {
        await api.post('/super-admin/website/pages', payload);
        showToast(`Created "/${form.slug}"`, 'success');
      }
      setModalOpen(false);
      await loadPages();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save page', 'error');
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (p: WebsitePageRow) => {
    try {
      await api.patch(`/super-admin/website/pages/${p.id}`, { isPublished: !p.is_published });
      showToast(`"${p.title}" ${p.is_published ? 'unpublished' : 'published'}`, 'info');
      await loadPages();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to toggle visibility', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyDelete(true);
    try {
      await api.delete(`/super-admin/website/pages/${deleteTarget.id}`);
      setDeleteTarget(null);
      showToast('Page deleted', 'info');
      await loadPages();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  const filtered = pages.filter((p) => (typeFilter === 'all' ? true : p.page_type === typeFilter));

  return (
    <SuperAdminLayout title="Pages, Legal & SEO">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 gap-1">
            {[
              { id: 'all', label: `All Pages (${pages.length})` },
              { id: 'core', label: `Main Pages (${pages.filter((p) => p.page_type === 'core').length})` },
              { id: 'legal', label: `Legal Policies (${pages.filter((p) => p.page_type === 'legal').length})` },
              { id: 'custom', label: `Custom CMS (${pages.filter((p) => p.page_type === 'custom').length})` }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id as any)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  typeFilter === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
          >
            <Plus className="w-4 h-4" /> Create New Page
          </button>
        </div>

        <DataTable
          title="Dynamic Website Pages & Legal Policies"
          subtitle="Manage rich-text bodies, page hero copy, structured content blocks, and complete SEO/JSON-LD per URL"
          loading={loading}
          rows={filtered}
          rowKey={(r) => r.id}
          searchable
          searchPlaceholder="Search page title, slug, or SEO title..."
          searchAccessor={(r) => `${r.title} ${r.slug} ${r.seo_title || ''} ${r.page_type}`}
          defaultPageSize={25}
          columns={[
            {
              key: 'title',
              header: 'Page Title & URL',
              sortValue: (r) => r.sort_order,
              render: (r) => (
                <div>
                  <div className="font-bold text-slate-900 flex items-center gap-2">
                    {r.page_type === 'legal' ? (
                      <Scale className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    ) : r.page_type === 'core' ? (
                      <Globe className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                    <span>{r.title}</span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 mt-0.5">
                    {r.slug === 'home' ? '/' : `/${r.slug}`}
                  </div>
                </div>
              )
            },
            {
              key: 'type',
              header: 'Type',
              sortValue: (r) => r.page_type,
              render: (r) => (
                <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold capitalize">
                  {r.page_type}
                </span>
              )
            },
            {
              key: 'seo',
              header: 'SEO Title & Indexing',
              render: (r) => (
                <div className="max-w-xs">
                  <div className="text-xs text-slate-700 truncate">{r.seo_title || 'Using page title'}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {r.robots_index ? 'index' : 'noindex'} · {r.schema_json ? 'Schema attached' : 'Auto schema'}
                  </div>
                </div>
              )
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    r.is_published ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {r.is_published ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                  {r.is_published ? 'Published' : 'Draft'}
                </span>
              )
            },
            {
              key: 'actions',
              header: 'Actions',
              align: 'right',
              render: (r) => (
                <RowActionsMenu
                  label={`Actions for ${r.title}`}
                  items={[
                    { key: 'edit', label: 'Edit Content & SEO', icon: <Edit2 className="w-3.5 h-3.5" />, onClick: () => openEdit(r) },
                    {
                      key: 'toggle',
                      label: r.is_published ? 'Unpublish' : 'Publish',
                      icon: <Globe className="w-3.5 h-3.5" />,
                      onClick: () => void togglePublish(r)
                    },
                    ...(r.slug !== 'home'
                      ? [
                          {
                            key: 'delete',
                            label: 'Delete Page',
                            variant: 'danger' as const,
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            onClick: () => setDeleteTarget(r)
                          }
                        ]
                      : [])
                  ]}
                />
              )
            }
          ]}
        />
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Page: ${editing.title}` : 'Create CMS Page'}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
            {[
              { id: 'content', label: 'Content & Rich Text' },
              { id: 'sections', label: `Structured Sections (${form.sections.length})` },
              { id: 'seo', label: 'SEO & JSON-LD Schema' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setModalTab(t.id as any)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  modalTab === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {modalTab === 'content' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Page Title *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => {
                      const nextTitle = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        title: nextTitle,
                        slug: !editing ? autoSlug(nextTitle) : prev.slug
                      }));
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Slug (URL Path) *</label>
                  <input
                    type="text"
                    required
                    disabled={editing?.slug === 'home'}
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
                    placeholder="privacy-policy"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Page Category</label>
                  <Select
                    value={form.pageType}
                    onChange={(val) => setForm({ ...form, pageType: val as any })}
                    ariaLabel="Page Category"
                    options={[
                      { value: 'core', label: 'Main Page' },
                      { value: 'legal', label: 'Legal Document' },
                      { value: 'custom', label: 'Custom CMS Page' }
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Hero Eyebrow</label>
                  <input
                    type="text"
                    value={form.heroEyebrow}
                    onChange={(e) => setForm({ ...form, heroEyebrow: e.target.value })}
                    placeholder="e.g. Transparency & Security"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Sort Order</label>
                  <input
                    type="number"
                    min="0"
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold mb-1">Hero Subtitle / Summary</label>
                  <textarea
                    rows={2}
                    value={form.heroSubtitle}
                    onChange={(e) => setForm({ ...form, heroSubtitle: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <ImageUrlInput
                    label="Hero Banner Image (optional)"
                    folder="pages"
                    value={form.heroImageUrl}
                    onChange={(url) => setForm({ ...form, heroImageUrl: url })}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Page Body Content (Sanitized Rich Text / HTML)
                </label>
                <RichTextEditor
                  value={form.contentHtml}
                  onChange={(html) => setForm({ ...form, contentHtml: html })}
                  placeholder="Write formatted policy clauses, documentation guides, or custom page prose..."
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                />
                <span>Published (visible on public website and included in sitemap.xml)</span>
              </label>
            </div>
          )}

          {modalTab === 'sections' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-600">
                  Optional modular cards or highlight blocks rendered alongside this page.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      sections: [
                        ...prev.sections,
                        { id: `sec-${Date.now()}`, tag: 'Section', heading: '', body: '' }
                      ]
                    }))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Section Block
                </button>
              </div>
              {form.sections.length === 0 ? (
                <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                  No structured section blocks added yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {form.sections.map((sec, idx) => (
                    <div key={sec.id || idx} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/60">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-600">Block #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              sections: prev.sections.filter((_, i) => i !== idx)
                            }))
                          }
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          value={sec.tag || ''}
                          onChange={(e) => {
                            const next = [...form.sections];
                            next[idx] = { ...sec, tag: e.target.value };
                            setForm({ ...form, sections: next });
                          }}
                          placeholder="Badge / Tag"
                          className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                        />
                        <input
                          type="text"
                          value={sec.heading}
                          onChange={(e) => {
                            const next = [...form.sections];
                            next[idx] = { ...sec, heading: e.target.value };
                            setForm({ ...form, sections: next });
                          }}
                          placeholder="Block Heading"
                          className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                        />
                        <textarea
                          rows={2}
                          value={sec.body}
                          onChange={(e) => {
                            const next = [...form.sections];
                            next[idx] = { ...sec, body: e.target.value };
                            setForm({ ...form, sections: next });
                          }}
                          placeholder="Section body description..."
                          className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {modalTab === 'seo' && (
            <SeoSchemaFields
              value={seoForm}
              onChange={setSeoForm}
              schemaKind="page"
              defaultTitleForSchema={form.title}
              defaultDescriptionForSchema={form.heroSubtitle || form.summary}
            />
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Page Changes' : 'Create Page'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={busyDelete}
        itemName={deleteTarget?.title}
      />
    </SuperAdminLayout>
  );
}
