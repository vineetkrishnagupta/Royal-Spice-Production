import React, { useEffect, useState } from 'react';
import { Check, Image as ImageIcon, Loader2, Search, Upload } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';

export interface WebsiteMediaItem {
  id: string;
  title: string;
  alt_text: string | null;
  folder: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  public_url: string;
  created_at: string;
}

interface MediaPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (media: { url: string; alt: string; item: WebsiteMediaItem }) => void;
  folder?: string;
  title?: string;
}

export function MediaPickerModal({
  isOpen,
  onClose,
  onSelect,
  folder = 'general',
  title = 'Select or Upload Media'
}: MediaPickerModalProps) {
  const { showToast } = useToast();
  const [items, setItems] = useState<WebsiteMediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadAlt, setUploadAlt] = useState('');

  const loadMedia = async () => {
    setLoading(true);
    try {
      const data = await api.get<WebsiteMediaItem[]>('/super-admin/website/media', {
        forceRefresh: true
      });
      setItems(data || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load media library', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadMedia();
    }
  }, [isOpen]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (uploadTitle.trim()) fd.append('title', uploadTitle.trim());
      if (uploadAlt.trim()) fd.append('altText', uploadAlt.trim());
      fd.append('folder', folder);

      const created = await api.upload<WebsiteMediaItem>('/super-admin/website/media/upload', fd);
      setItems((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setUploadTitle('');
      setUploadAlt('');
      showToast('Media uploaded to library', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const filtered = items.filter((item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      (item.alt_text || '').toLowerCase().includes(q) ||
      item.folder.toLowerCase().includes(q)
    );
  });

  const selected = items.find((i) => i.id === selectedId) || null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="xl">
      <div className="space-y-4">
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Asset Title (optional)
              </label>
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g. Brand Logo Dark"
                className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Alt Text for SEO (optional)
              </label>
              <input
                type="text"
                value={uploadAlt}
                onChange={(e) => setUploadAlt(e.target.value)}
                placeholder="Describe image cleanly"
                className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm bg-white"
              />
            </div>
          </div>
          <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 cursor-pointer shrink-0 transition">
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico"
              disabled={uploading}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search uploaded assets by title, alt text, or folder..."
            className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm bg-white"
          />
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-6">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="aspect-square rounded-xl ui-shimmer" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
            <ImageIcon className="w-8 h-8 mx-auto mb-2 text-slate-400" />
            No matching media assets. Upload one above!
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[320px] overflow-y-auto p-0.5">
            {filtered.map((item) => {
              const isSelected = item.id === selectedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`group text-left rounded-xl border p-2 transition ${
                    isSelected
                      ? 'border-orange-500 ring-2 ring-orange-500/30 bg-orange-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center">
                    <img
                      src={resolveAssetUrl(item.public_url)}
                      alt={item.alt_text || item.title}
                      className="w-full h-full object-contain"
                    />
                    {isSelected && (
                      <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <div className="mt-2 truncate text-xs font-semibold text-slate-800">{item.title}</div>
                  <div className="truncate text-[11px] text-slate-500">{item.folder}</div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex justify-between items-center gap-3 pt-2 border-t border-slate-100">
          <span className="text-xs text-slate-500 truncate">
            {selected ? `Selected: ${selected.title} (${selected.public_url})` : 'Click an asset to select it'}
          </span>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selected}
              onClick={() => {
                if (!selected) return;
                onSelect({
                  url: selected.public_url,
                  alt: selected.alt_text || selected.title,
                  item: selected
                });
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              Use Selected Media
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
