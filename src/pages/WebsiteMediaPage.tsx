import React, { useEffect, useState } from 'react';
import { Copy, Edit2, Image as ImageIcon, Loader2, Search, Trash2, Upload } from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/StateViews';
import { useToast } from '../components/ui/ToastContext';
import { ConfirmDeleteModal } from '../components/website/ConfirmDeleteModal';
import { WebsiteMediaItem } from '../components/website/MediaPickerModal';
import { api, ApiError, resolveAssetUrl } from '../services/api';

const FOLDERS = ['all', 'general', 'brand', 'pages', 'blog', 'seo', 'testimonials'];

export function WebsiteMediaPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<WebsiteMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [folder, setFolder] = useState('all');
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadFolder, setUploadFolder] = useState('general');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadAlt, setUploadAlt] = useState('');
  const [editing, setEditing] = useState<WebsiteMediaItem | null>(null);
  const [editForm, setEditForm] = useState({ title: '', altText: '', folder: 'general' });
  const [deleteTarget, setDeleteTarget] = useState<WebsiteMediaItem | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const loadMedia = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (folder !== 'all') qs.set('folder', folder);
      if (search.trim()) qs.set('search', search.trim());
      const rows = await api.get<WebsiteMediaItem[]>(
        `/super-admin/website/media${qs.toString() ? `?${qs.toString()}` : ''}`,
        { forceRefresh: true }
      );
      setItems(rows || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load media library', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMedia();
  }, [folder]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (uploadTitle.trim()) fd.append('title', uploadTitle.trim());
      if (uploadAlt.trim()) fd.append('altText', uploadAlt.trim());
      fd.append('folder', uploadFolder);
      await api.upload<WebsiteMediaItem>('/super-admin/website/media/upload', fd);
      setUploadTitle('');
      setUploadAlt('');
      showToast('Media uploaded successfully', 'success');
      await loadMedia();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await api.patch(`/super-admin/website/media/${editing.id}`, {
        title: editForm.title,
        altText: editForm.altText,
        folder: editForm.folder
      });
      setEditing(null);
      showToast('Media details updated', 'success');
      await loadMedia();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update media', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyDelete(true);
    try {
      await api.delete(`/super-admin/website/media/${deleteTarget.id}`);
      setDeleteTarget(null);
      showToast('Media deleted', 'info');
      await loadMedia();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Asset URL copied to clipboard', 'success');
    } catch {
      showToast(url, 'info');
    }
  };

  const displayed = items.filter((item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      (item.alt_text || '').toLowerCase().includes(q) ||
      item.file_name.toLowerCase().includes(q)
    );
  });

  return (
    <SuperAdminLayout title="Media Library">
      <div className="space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Upload Image Asset</h2>
              <p className="text-xs text-slate-500">
                Supports PNG, JPG, WebP, GIF, sanitized SVG, and ICO up to 8 MB.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Title (optional)</label>
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Dashboard Hero Mockup"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Alt Text</label>
              <input
                type="text"
                value={uploadAlt}
                onChange={(e) => setUploadAlt(e.target.value)}
                placeholder="Restaurant billing terminal"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Folder</label>
              <select
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {FOLDERS.filter((f) => f !== 'all').map((f) => (
                  <option key={f} value={f} className="capitalize">
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 cursor-pointer transition">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{uploading ? 'Uploading...' : 'Choose & Upload'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico"
                disabled={uploading}
                onChange={handleUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {FOLDERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFolder(f)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition ${
                    folder === f
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search media assets..."
                className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm bg-white"
              />
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div key={idx} className="aspect-square rounded-xl ui-shimmer" />
              ))}
            </div>
          ) : displayed.length === 0 ? (
            <EmptyState
              title="No media assets found"
              description="Upload your website logo, favicon, Open Graph banner, or blog artwork above."
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
              {displayed.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between shadow-sm"
                >
                  <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center p-2">
                    <img
                      src={resolveAssetUrl(item.public_url)}
                      alt={item.alt_text || item.title}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="p-3 space-y-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.folder} · {(item.size_bytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => void copyUrl(item.public_url)}
                        title="Copy URL"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                      >
                        <Copy className="w-3 h-3" />
                        <span>URL</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(item);
                            setEditForm({
                              title: item.title,
                              altText: item.alt_text || '',
                              folder: item.folder
                            });
                          }}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                          title="Edit metadata"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                          title="Delete asset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title="Edit Media Metadata" size="sm">
        <form onSubmit={handleSaveMeta} className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1">Title</label>
            <input
              type="text"
              required
              value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Alt Text</label>
            <input
              type="text"
              value={editForm.altText}
              onChange={(e) => setEditForm({ ...editForm, altText: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Folder</label>
            <select
              value={editForm.folder}
              onChange={(e) => setEditForm({ ...editForm, folder: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {FOLDERS.filter((f) => f !== 'all').map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
              Save
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        busy={busyDelete}
        itemName={deleteTarget?.title}
        description="Deleting this file removes it from Media Library. Any page referencing its URL will lose this asset."
      />
    </SuperAdminLayout>
  );
}
