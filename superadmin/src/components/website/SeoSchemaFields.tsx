import React, { useMemo } from 'react';
import { CheckCircle2, Code2, Sparkles, XCircle } from 'lucide-react';
import { ImageUrlInput } from './ImageUrlInput';

export interface SeoFormValues {
  seoTitle: string;
  metaDescription: string;
  metaKeywords: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  twitterTitle: string;
  twitterDescription: string;
  twitterImageUrl: string;
  robotsIndex: boolean;
  robotsFollow?: boolean;
  schemaJsonText: string;
}

interface SeoSchemaFieldsProps {
  value: SeoFormValues;
  onChange: (next: SeoFormValues) => void;
  showRobotsFollow?: boolean;
  schemaKind?: 'page' | 'article';
  defaultTitleForSchema?: string;
  defaultDescriptionForSchema?: string;
}

export function SeoSchemaFields({
  value,
  onChange,
  showRobotsFollow = true,
  schemaKind = 'page',
  defaultTitleForSchema = '',
  defaultDescriptionForSchema = ''
}: SeoSchemaFieldsProps) {
  const schemaStatus = useMemo(() => {
    const raw = value.schemaJsonText.trim();
    if (!raw) return { empty: true, valid: true, message: 'No custom JSON-LD override set (automatic defaults apply)' };
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return { empty: false, valid: false, message: 'JSON-LD must be a JSON object or array' };
      }
      return { empty: false, valid: true, message: 'Valid JSON-LD structure' };
    } catch (err: any) {
      return { empty: false, valid: false, message: err?.message || 'Invalid JSON syntax' };
    }
  }, [value.schemaJsonText]);

  const insertSampleSchema = () => {
    const sample =
      schemaKind === 'article'
        ? {
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: value.seoTitle || defaultTitleForSchema || 'Article Headline',
            description: value.metaDescription || defaultDescriptionForSchema || 'Summary description'
          }
        : {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: value.seoTitle || defaultTitleForSchema || 'Page Title',
            description: value.metaDescription || defaultDescriptionForSchema || 'Page summary'
          };
    onChange({ ...value, schemaJsonText: JSON.stringify(sample, null, 2) });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-slate-700">SEO Title</label>
            <span className="text-[11px] text-slate-500">{value.seoTitle.length}/70 recommended</span>
          </div>
          <input
            type="text"
            value={value.seoTitle}
            onChange={(e) => onChange({ ...value, seoTitle: e.target.value })}
            placeholder={defaultTitleForSchema || 'Page SEO title for Google search results'}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          />
        </div>

        <div className="sm:col-span-2">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-slate-700">Meta Description</label>
            <span className="text-[11px] text-slate-500">{value.metaDescription.length}/160 recommended</span>
          </div>
          <textarea
            rows={2}
            value={value.metaDescription}
            onChange={(e) => onChange({ ...value, metaDescription: e.target.value })}
            placeholder={defaultDescriptionForSchema || 'Compelling search snippet (120-160 characters)'}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Meta Keywords (optional)</label>
          <input
            type="text"
            value={value.metaKeywords}
            onChange={(e) => onChange({ ...value, metaKeywords: e.target.value })}
            placeholder="restaurant pos, gst billing, kot"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Canonical URL (optional)</label>
          <input
            type="text"
            value={value.canonicalUrl}
            onChange={(e) => onChange({ ...value, canonicalUrl: e.target.value })}
            placeholder="https://restokitpos.com/features"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-600">Open Graph & Twitter Card</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Open Graph Title</label>
            <input
              type="text"
              value={value.ogTitle}
              onChange={(e) => onChange({ ...value, ogTitle: e.target.value })}
              placeholder="Defaults to SEO Title"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Twitter Card Title</label>
            <input
              type="text"
              value={value.twitterTitle}
              onChange={(e) => onChange({ ...value, twitterTitle: e.target.value })}
              placeholder="Defaults to OG / SEO Title"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Open Graph Description</label>
            <textarea
              rows={2}
              value={value.ogDescription}
              onChange={(e) => onChange({ ...value, ogDescription: e.target.value })}
              placeholder="Defaults to Meta Description"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Twitter Description</label>
            <textarea
              rows={2}
              value={value.twitterDescription}
              onChange={(e) => onChange({ ...value, twitterDescription: e.target.value })}
              placeholder="Defaults to OG / Meta Description"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div className="sm:col-span-2">
            <ImageUrlInput
              label="Open Graph Image"
              folder="seo"
              value={value.ogImageUrl}
              onChange={(url) => onChange({ ...value, ogImageUrl: url })}
              previewClass="w-16 h-12"
            />
          </div>
          <div className="sm:col-span-2">
            <ImageUrlInput
              label="Twitter Card Image (optional)"
              folder="seo"
              value={value.twitterImageUrl}
              onChange={(url) => onChange({ ...value, twitterImageUrl: url })}
              previewClass="w-16 h-12"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6 rounded-xl border border-slate-200 px-3.5 py-2.5 bg-white">
        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={value.robotsIndex}
            onChange={(e) => onChange({ ...value, robotsIndex: e.target.checked })}
            className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
          />
          <span>Robots: Allow Indexing (`index`)</span>
        </label>
        {showRobotsFollow && (
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={value.robotsFollow ?? true}
              onChange={(e) => onChange({ ...value, robotsFollow: e.target.checked })}
              className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
            />
            <span>Robots: Follow Links (`follow`)</span>
          </label>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Code2 className="w-4 h-4 text-orange-600" />
            <span>Custom JSON-LD Schema Markup (validated on save)</span>
          </label>
          <button
            type="button"
            onClick={insertSampleSchema}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            <Sparkles className="w-3.5 h-3.5 text-orange-600" />
            <span>Insert Sample Schema</span>
          </button>
        </div>
        <textarea
          rows={5}
          value={value.schemaJsonText}
          onChange={(e) => onChange({ ...value, schemaJsonText: e.target.value })}
          placeholder='{"@context": "https://schema.org", "@type": "WebPage", ...}'
          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs bg-white"
        />
        <div className="flex items-center gap-1.5 text-xs">
          {schemaStatus.valid ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span className={schemaStatus.valid ? 'text-slate-600' : 'text-red-600 font-semibold'}>
            {schemaStatus.message}
          </span>
        </div>
      </div>
    </div>
  );
}
