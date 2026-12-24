import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Edit2,
  FolderPlus,
  Plus,
  Star,
  Tag,
  Trash2
} from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { RowActionsMenu } from '../components/ui/RowActionsMenu';
import { useToast } from '../components/ui/ToastContext';
import { ConfirmDeleteModal } from '../components/website/ConfirmDeleteModal';
import { ImageUrlInput } from '../components/website/ImageUrlInput';
import { RichTextEditor } from '../components/website/RichTextEditor';
import { SeoFormValues, SeoSchemaFields } from '../components/website/SeoSchemaFields';
import { api, ApiError } from '../services/api';

interface BlogCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  post_count?: number;
}

interface BlogTag {
  id: string;
  name: string;
  slug: string;
}

interface BlogPostRow {
  id: string;
  category_id: string | null;
  category_name: string | null;
  slug: string;
  title: string;
  excerpt: string;
  content_html: string;
  featured_image_url: string | null;
  featured_image_alt: string | null;
  author_name: string;
  author_role: string | null;
  author_avatar_url: string | null;
  tags: string[];
  reading_time_minutes: number;
  status: 'draft' | 'scheduled' | 'published';
  published_at: string | null;
  is_featured: boolean;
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
  schema_json: Record<string, unknown> | null;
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
  schemaJsonText: ''
};

export function WebsiteBlogPage() {
  const { showToast } = useToast();
  const [posts, setPosts] = useState<BlogPostRow[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [tags, setTags] = useState<BlogTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');

  const [postModal, setPostModal] = useState(false);
  const [postTab, setPostTab] = useState<'article' | 'seo'>('article');
  const [editing, setEditing] = useState<BlogPostRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    title: '',
    slug: '',
    categoryId: '',
    excerpt: '',
    contentHtml: '',
    featuredImageUrl: '',
    featuredImageAlt: '',
    authorName: 'VyaparBite Editorial Team',
    authorRole: 'Hospitality Product Team',
    authorAvatarUrl: '',
    selectedTags: [] as string[],
    readingTimeMinutes: '',
    status: 'draft' as 'draft' | 'scheduled' | 'published',
    publishedAt: '',
    isFeatured: false
  });
  const [seoForm, setSeoForm] = useState<SeoFormValues>(EMPTY_SEO);

  const [taxModal, setTaxModal] = useState(false);
  const [newCat, setNewCat] = useState({ name: '', slug: '', description: '' });
  const [newTag, setNewTag] = useState({ name: '', slug: '' });

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'post' | 'category' | 'tag';
    id: string;
    label: string;
  } | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const slugify = (v: string) =>
    v
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

  const loadData = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '500' });
      if (statusFilter) qs.set('status', statusFilter);
      if (catFilter) qs.set('categoryId', catFilter);
      const [pRes, cRes, tRes] = await Promise.all([
        api.get<{ items: BlogPostRow[] }>(`/super-admin/website/blog/posts?${qs.toString()}`, {
          forceRefresh: true
        }),
        api.get<BlogCategory[]>('/super-admin/website/blog/categories', { forceRefresh: true }),
        api.get<BlogTag[]>('/super-admin/website/blog/tags', { forceRefresh: true })
      ]);
      setPosts(pRes?.items || []);
      setCategories(cRes || []);
      setTags(tRes || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load blog data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [statusFilter, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setPostTab('article');
    setForm({
      title: '',
      slug: '',
      categoryId: categories[0]?.id || '',
      excerpt: '',
      contentHtml: '<h2>Key Takeaway</h2><p>Write your restaurant operations article here...</p>',
      featuredImageUrl: '',
      featuredImageAlt: '',
      authorName: 'VyaparBite Editorial Team',
      authorRole: 'Hospitality Product Team',
      authorAvatarUrl: '',
      selectedTags: [],
      readingTimeMinutes: '',
      status: 'draft',
      publishedAt: '',
      isFeatured: false
    });
    setSeoForm(EMPTY_SEO);
    setPostModal(true);
  };

  const openEdit = (p: BlogPostRow) => {
    setEditing(p);
    setPostTab('article');
    setForm({
      title: p.title,
      slug: p.slug,
      categoryId: p.category_id || '',
      excerpt: p.excerpt || '',
      contentHtml: p.content_html || '',
      featuredImageUrl: p.featured_image_url || '',
      featuredImageAlt: p.featured_image_alt || '',
      authorName: p.author_name || 'VyaparBite Editorial Team',
      authorRole: p.author_role || '',
      authorAvatarUrl: p.author_avatar_url || '',
      selectedTags: Array.isArray(p.tags) ? p.tags : [],
      readingTimeMinutes: p.reading_time_minutes ? String(p.reading_time_minutes) : '',
      status: p.status,
      publishedAt: p.published_at ? new Date(p.published_at).toISOString().slice(0, 16) : '',
      isFeatured: p.is_featured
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
      schemaJsonText: p.schema_json ? JSON.stringify(p.schema_json, null, 2) : ''
    });
    setPostModal(true);
  };

  const toggleTagSelection = (tagSlug: string) => {
    setForm((prev) => ({
      ...prev,
      selectedTags: prev.selectedTags.includes(tagSlug)
        ? prev.selectedTags.filter((t) => t !== tagSlug)
        : [...prev.selectedTags, tagSlug]
    }));
  };

  const savePost = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsedSchema: Record<string, unknown> | null = null;
    if (seoForm.schemaJsonText.trim()) {
      try {
        parsedSchema = JSON.parse(seoForm.schemaJsonText);
      } catch {
        setPostTab('seo');
        showToast('Fix JSON syntax in Schema Markup before saving', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        categoryId: form.categoryId || null,
        slug: form.slug.trim().toLowerCase(),
        title: form.title.trim(),
        excerpt: form.excerpt.trim(),
        contentHtml: form.contentHtml,
        featuredImageUrl: form.featuredImageUrl || null,
        featuredImageAlt: form.featuredImageAlt || null,
        authorName: form.authorName.trim(),
        authorRole: form.authorRole || null,
        authorAvatarUrl: form.authorAvatarUrl || null,
        tags: form.selectedTags,
        ...(form.readingTimeMinutes ? { readingTimeMinutes: Number(form.readingTimeMinutes) } : {}),
        status: form.status,
        publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : null,
        isFeatured: form.isFeatured,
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
        schemaJson: parsedSchema
      };

      if (editing) {
        await api.patch(`/super-admin/website/blog/posts/${editing.id}`, payload);
        showToast('Article updated', 'success');
      } else {
        await api.post('/super-admin/website/blog/posts', payload);
        showToast('Article created', 'success');
      }
      setPostModal(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save blog post', 'error');
    } finally {
      setSaving(false);
    }
  };

  const createCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/super-admin/website/blog/categories', {
        name: newCat.name,
        slug: newCat.slug || slugify(newCat.name),
        description: newCat.description || null
      });
      setNewCat({ name: '', slug: '', description: '' });
      showToast('Category added', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add category', 'error');
    }
  };

  const createTag = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/super-admin/website/blog/tags', {
        name: newTag.name,
        slug: newTag.slug || slugify(newTag.name)
      });
      setNewTag({ name: '', slug: '' });
      showToast('Tag added', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add tag', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyDelete(true);
    try {
      const path =
        deleteTarget.kind === 'post'
          ? `/super-admin/website/blog/posts/${deleteTarget.id}`
          : deleteTarget.kind === 'category'
          ? `/super-admin/website/blog/categories/${deleteTarget.id}`
          : `/super-admin/website/blog/tags/${deleteTarget.id}`;
      await api.delete(path);
      setDeleteTarget(null);
      showToast('Deleted successfully', 'info');
      await loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  return (
    <SuperAdminLayout title="Blog & Articles">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="">All Statuses</option>
              <option value="published">Published</option>
              <option value="scheduled">Scheduled</option>
              <option value="draft">Draft</option>
            </select>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTaxModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <Tag className="w-4 h-4 text-orange-600" />
              <span>Categories ({categories.length}) & Tags ({tags.length})</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
            >
              <Plus className="w-4 h-4" /> Write New Article
            </button>
          </div>
        </div>

        <DataTable
          title="Blog Posts & Hospitality Playbooks"
          subtitle="Publish, schedule, assign categories/tags, featured artwork, and custom Schema per post"
          loading={loading}
          rows={posts}
          rowKey={(r) => r.id}
          searchable
          searchPlaceholder="Search post title, slug, or author..."
          searchAccessor={(r) => `${r.title} ${r.slug} ${r.author_name} ${r.category_name || ''}`}
          defaultPageSize={25}
          columns={[
            {
              key: 'title',
              header: 'Article',
              sortValue: (r) => r.title,
              render: (r) => (
                <div className="max-w-md">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    {r.is_featured && <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />}
                    <span className="truncate">{r.title}</span>
                  </div>
                  <div className="text-xs font-mono text-slate-500 truncate mt-0.5">/blog/{r.slug}</div>
                </div>
              )
            },
            {
              key: 'category',
              header: 'Category & Author',
              render: (r) => (
                <div>
                  <div className="text-xs font-semibold text-slate-800">{r.category_name || 'Uncategorized'}</div>
                  <div className="text-[11px] text-slate-500">{r.author_name} · {r.reading_time_minutes} min read</div>
                </div>
              )
            },
            {
              key: 'status',
              header: 'Status',
              sortValue: (r) => r.status,
              render: (r) => (
                <div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      r.status === 'published'
                        ? 'bg-emerald-100 text-emerald-800'
                        : r.status === 'scheduled'
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {r.status === 'published' ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : r.status === 'scheduled' ? (
                      <CalendarClock className="w-3 h-3" />
                    ) : null}
                    {r.status}
                  </span>
                  {r.published_at && (
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {new Date(r.published_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                    </div>
                  )}
                </div>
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
                    { key: 'edit', label: 'Edit Post & SEO', icon: <Edit2 className="w-3.5 h-3.5" />, onClick: () => openEdit(r) },
                    {
                      key: 'delete',
                      label: 'Delete Post',
                      variant: 'danger',
                      icon: <Trash2 className="w-3.5 h-3.5" />,
                      onClick: () => setDeleteTarget({ kind: 'post', id: r.id, label: r.title })
                    }
                  ]}
                />
              )
            }
          ]}
        />
      </div>

      <Modal
        isOpen={postModal}
        onClose={() => setPostModal(false)}
        title={editing ? `Edit Article: ${editing.title}` : 'Create Blog Article'}
        size="xl"
      >
        <form onSubmit={savePost} className="space-y-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
            <button
              type="button"
              onClick={() => setPostTab('article')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                postTab === 'article' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Article & Publishing
            </button>
            <button
              type="button"
              onClick={() => setPostTab('seo')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                postTab === 'seo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              SEO & BlogPosting Schema
            </button>
          </div>

          {postTab === 'article' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Article Title *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => {
                      const title = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        title,
                        slug: !editing ? slugify(title) : prev.slug
                      }));
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">URL Slug *</label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Category</label>
                  <select
                    value={form.categoryId}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Publishing Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="draft">Draft</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="published">Published</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Publish / Schedule Date-Time
                  </label>
                  <input
                    type="datetime-local"
                    value={form.publishedAt}
                    onChange={(e) => setForm({ ...form, publishedAt: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Author Name *</label>
                  <input
                    type="text"
                    required
                    value={form.authorName}
                    onChange={(e) => setForm({ ...form, authorName: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Author Role</label>
                  <input
                    type="text"
                    value={form.authorRole}
                    onChange={(e) => setForm({ ...form, authorRole: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Reading Time (mins)</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    placeholder="Auto from word count"
                    value={form.readingTimeMinutes}
                    onChange={(e) => setForm({ ...form, readingTimeMinutes: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold mb-1">Excerpt / Summary</label>
                  <textarea
                    rows={2}
                    value={form.excerpt}
                    onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <ImageUrlInput
                    label="Featured Image"
                    folder="blog"
                    value={form.featuredImageUrl}
                    onChange={(url) => setForm({ ...form, featuredImageUrl: url })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Featured Image Alt Text</label>
                  <input
                    type="text"
                    value={form.featuredImageAlt}
                    onChange={(e) => setForm({ ...form, featuredImageAlt: e.target.value })}
                    placeholder="Describe featured photo for SEO"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  />
                </div>
                {tags.length > 0 && (
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-semibold mb-1.5">Tags</label>
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => {
                        const active = form.selectedTags.includes(tag.slug);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => toggleTagSelection(tag.slug)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                              active
                                ? 'bg-orange-600 text-white border-orange-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            #{tag.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Article Body</label>
                <RichTextEditor
                  value={form.contentHtml}
                  onChange={(html) => setForm({ ...form, contentHtml: html })}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                />
                <span>Pin as Featured Article at top of /blog</span>
              </label>
            </div>
          ) : (
            <SeoSchemaFields
              value={seoForm}
              onChange={setSeoForm}
              showRobotsFollow={false}
              schemaKind="article"
              defaultTitleForSchema={form.title}
              defaultDescriptionForSchema={form.excerpt}
            />
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setPostModal(false)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Update Article' : 'Save Article'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={taxModal}
        onClose={() => setTaxModal(false)}
        title="Manage Blog Categories & Tags"
        size="lg"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <FolderPlus className="w-4 h-4 text-orange-600" /> Categories
            </h4>
            <form onSubmit={createCategory} className="space-y-2 rounded-xl border border-slate-200 p-3 bg-slate-50/70">
              <input
                type="text"
                required
                value={newCat.name}
                onChange={(e) => setNewCat({ ...newCat, name: e.target.value, slug: slugify(e.target.value) })}
                placeholder="Category name (e.g. GST & Finance)"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
              <input
                type="text"
                required
                value={newCat.slug}
                onChange={(e) => setNewCat({ ...newCat, slug: e.target.value.toLowerCase() })}
                placeholder="slug (e.g. gst-finance)"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono bg-white"
              />
              <button type="submit" className="w-full py-1.5 rounded-xl bg-orange-600 text-white text-xs font-semibold">
                Add Category
              </button>
            </form>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white max-h-56 overflow-y-auto">
              {categories.map((c) => (
                <div key={c.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-800">{c.name}</div>
                    <div className="text-slate-500 font-mono">/{c.slug} ({c.post_count || 0})</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: 'category', id: c.id, label: c.name })}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-orange-600" /> Tags
            </h4>
            <form onSubmit={createTag} className="space-y-2 rounded-xl border border-slate-200 p-3 bg-slate-50/70">
              <input
                type="text"
                required
                value={newTag.name}
                onChange={(e) => setNewTag({ ...newTag, name: e.target.value, slug: slugify(e.target.value) })}
                placeholder="Tag name (e.g. Thermal Printing)"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
              />
              <input
                type="text"
                required
                value={newTag.slug}
                onChange={(e) => setNewTag({ ...newTag, slug: e.target.value.toLowerCase() })}
                placeholder="slug (e.g. thermal-printing)"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono bg-white"
              />
              <button type="submit" className="w-full py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold">
                Add Tag
              </button>
            </form>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white max-h-56 overflow-y-auto">
              {tags.map((t) => (
                <div key={t.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-800">#{t.name}</div>
                    <div className="text-slate-500 font-mono">{t.slug}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: 'tag', id: t.id, label: t.name })}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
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
