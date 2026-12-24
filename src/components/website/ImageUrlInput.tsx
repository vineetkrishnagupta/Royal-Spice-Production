import React, { useState } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import { resolveAssetUrl } from '../../services/api';
import { MediaPickerModal } from './MediaPickerModal';

interface ImageUrlInputProps {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  folder?: string;
  placeholder?: string;
  helperText?: string;
  previewClass?: string;
}

export function ImageUrlInput({
  label,
  value,
  onChange,
  folder = 'general',
  placeholder = '/api/v1/public/website/media/... or https://...',
  helperText,
  previewClass = 'w-14 h-14'
}: ImageUrlInputProps) {
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-slate-700">{label}</label>
      <div className="flex items-start gap-3">
        {value ? (
          <div className={`${previewClass} rounded-xl border border-slate-200 bg-slate-50 p-1 shrink-0 relative group overflow-hidden flex items-center justify-center`}>
            <img
              src={resolveAssetUrl(value)}
              alt={label}
              className="w-full h-full object-contain rounded-lg"
            />
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label={`Clear ${label}`}
              className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ) : null}

        <div className="flex-1 space-y-1.5 min-w-0">
          <div className="flex gap-2">
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder={placeholder}
              className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold shrink-0 transition"
            >
              <ImageIcon className="w-4 h-4 text-orange-600" />
              <span>Browse / Upload</span>
            </button>
          </div>
          {helperText ? <p className="text-[11px] text-slate-500">{helperText}</p> : null}
        </div>
      </div>

      <MediaPickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        folder={folder}
        title={`Select ${label}`}
        onSelect={({ url }) => onChange(url)}
      />
    </div>
  );
}
