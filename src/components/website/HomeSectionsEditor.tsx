import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Select } from '../ui/Select';

interface HomeSectionsEditorProps {
  value: Record<string, any>;
  onChange: (next: Record<string, any>) => void;
}

const SECTION_TABS = [
  { id: 'hero', label: 'Hero Banner' },
  { id: 'dashboardPreview', label: 'Product Preview Tabs' },
  { id: 'trustedLogos', label: 'Trusted Logos' },
  { id: 'features', label: 'Key Features' },
  { id: 'benefits', label: 'Benefits & Metrics' },
  { id: 'howItWorks', label: 'How It Works' },
  { id: 'screenshots', label: 'Screenshots Showcase' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'stats', label: 'Stats & Section Headers' },
  { id: 'ctaBanner', label: 'Bottom CTA Banner' }
] as const;

export function HomeSectionsEditor({ value, onChange }: HomeSectionsEditorProps) {
  const [active, setActive] = useState<(typeof SECTION_TABS)[number]['id']>('hero');
  const hs = value || {};

  const patchSection = (key: string, nextVal: any) => {
    onChange({ ...hs, [key]: nextVal });
  };

  const hero = hs.hero || {};
  const preview = hs.dashboardPreview || { tabs: [] };
  const trusted = hs.trustedLogos || { brands: [] };
  const features = hs.features || { items: [] };
  const benefits = hs.benefits || { items: [] };
  const how = hs.howItWorks || { steps: [] };
  const shots = hs.screenshots || { cards: [] };
  const integrations = hs.integrations || { items: [] };
  const stats = Array.isArray(hs.stats) ? hs.stats : [];
  const cta = hs.ctaBanner || {};

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-3 flex lg:flex-col gap-1.5 overflow-x-auto pb-1">
        {SECTION_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActive(t.id)}
            className={`text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold shrink-0 transition ${
              active === t.id
                ? 'bg-orange-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="lg:col-span-9 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        {active === 'hero' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Homepage Hero Section</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Eyebrow Badge</label>
                <input
                  type="text"
                  value={hero.eyebrow || ''}
                  onChange={(e) => patchSection('hero', { ...hero, eyebrow: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Main Headline</label>
                <input
                  type="text"
                  value={hero.headline || ''}
                  onChange={(e) => patchSection('hero', { ...hero, headline: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Subheadline</label>
                <textarea
                  rows={3}
                  value={hero.subheadline || ''}
                  onChange={(e) => patchSection('hero', { ...hero, subheadline: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Primary CTA Label</label>
                <input
                  type="text"
                  value={hero.primaryCtaLabel || ''}
                  onChange={(e) => patchSection('hero', { ...hero, primaryCtaLabel: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Primary CTA URL</label>
                <input
                  type="text"
                  value={hero.primaryCtaUrl || ''}
                  onChange={(e) => patchSection('hero', { ...hero, primaryCtaUrl: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Secondary CTA Label</label>
                <input
                  type="text"
                  value={hero.secondaryCtaLabel || ''}
                  onChange={(e) => patchSection('hero', { ...hero, secondaryCtaLabel: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Secondary CTA URL</label>
                <input
                  type="text"
                  value={hero.secondaryCtaUrl || ''}
                  onChange={(e) => patchSection('hero', { ...hero, secondaryCtaUrl: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">
                  Hero Bullet Highlights (one per line)
                </label>
                <textarea
                  rows={3}
                  value={Array.isArray(hero.highlights) ? hero.highlights.join('\n') : ''}
                  onChange={(e) =>
                    patchSection('hero', {
                      ...hero,
                      highlights: e.target.value.split('\n').filter((line) => line.trim() !== '')
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {active === 'dashboardPreview' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Product Dashboard Preview</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={preview.eyebrow || ''}
                onChange={(e) => patchSection('dashboardPreview', { ...preview, eyebrow: e.target.value })}
                placeholder="Eyebrow"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={preview.title || ''}
                onChange={(e) => patchSection('dashboardPreview', { ...preview, title: e.target.value })}
                placeholder="Section title"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={2}
                value={preview.subtitle || ''}
                onChange={(e) => patchSection('dashboardPreview', { ...preview, subtitle: e.target.value })}
                placeholder="Subtitle"
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {(preview.tabs || []).map((tab: any, idx: number) => (
              <div key={tab.id || idx} className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/70">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={tab.label || ''}
                    onChange={(e) => {
                      const nextTabs = [...preview.tabs];
                      nextTabs[idx] = { ...tab, label: e.target.value };
                      patchSection('dashboardPreview', { ...preview, tabs: nextTabs });
                    }}
                    placeholder="Tab label"
                    className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <input
                    type="text"
                    value={tab.heading || ''}
                    onChange={(e) => {
                      const nextTabs = [...preview.tabs];
                      nextTabs[idx] = { ...tab, heading: e.target.value };
                      patchSection('dashboardPreview', { ...preview, tabs: nextTabs });
                    }}
                    placeholder="Heading"
                    className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <textarea
                    rows={2}
                    value={tab.summary || ''}
                    onChange={(e) => {
                      const nextTabs = [...preview.tabs];
                      nextTabs[idx] = { ...tab, summary: e.target.value };
                      patchSection('dashboardPreview', { ...preview, tabs: nextTabs });
                    }}
                    placeholder="Summary"
                    className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {active === 'trustedLogos' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Trusted By / Client Logos</h3>
            <input
              type="text"
              value={trusted.label || ''}
              onChange={(e) => patchSection('trustedLogos', { ...trusted, label: e.target.value })}
              placeholder="Section caption"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="space-y-2">
              {(trusted.brands || []).map((b: any, idx: number) => (
                <div key={idx} className="flex gap-2">
                  <input
                    type="text"
                    value={b.name || ''}
                    onChange={(e) => {
                      const brands = [...(trusted.brands || [])];
                      brands[idx] = { ...b, name: e.target.value };
                      patchSection('trustedLogos', { ...trusted, brands });
                    }}
                    placeholder="Brand Name"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    value={b.city || ''}
                    onChange={(e) => {
                      const brands = [...(trusted.brands || [])];
                      brands[idx] = { ...b, city: e.target.value };
                      patchSection('trustedLogos', { ...trusted, brands });
                    }}
                    placeholder="City"
                    className="w-36 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchSection('trustedLogos', {
                        ...trusted,
                        brands: (trusted.brands || []).filter((_: any, i: number) => i !== idx)
                      })
                    }
                    className="p-2 text-red-600 hover:bg-red-50 rounded-xl"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  patchSection('trustedLogos', {
                    ...trusted,
                    brands: [...(trusted.brands || []), { name: 'New Hospitality Partner', city: 'India' }]
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> Add Brand
              </button>
            </div>
          </div>
        )}

        {active === 'features' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Key Features Grid</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={features.eyebrow || ''}
                onChange={(e) => patchSection('features', { ...features, eyebrow: e.target.value })}
                placeholder="Eyebrow"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={features.title || ''}
                onChange={(e) => patchSection('features', { ...features, title: e.target.value })}
                placeholder="Title"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={features.subtitle || ''}
                onChange={(e) => patchSection('features', { ...features, subtitle: e.target.value })}
                placeholder="Subtitle"
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {(features.items || []).map((item: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/70">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={item.title || ''}
                    onChange={(e) => {
                      const items = [...features.items];
                      items[idx] = { ...item, title: e.target.value };
                      patchSection('features', { ...features, items });
                    }}
                    placeholder="Feature Title"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <Select
                    size="sm"
                    value={item.icon || 'receipt'}
                    onChange={(val) => {
                      const items = [...features.items];
                      items[idx] = { ...item, icon: val };
                      patchSection('features', { ...features, items });
                    }}
                    ariaLabel="Feature Icon"
                    className="w-40 shrink-0"
                    options={[
                      { value: 'receipt', label: 'Receipt / GST' },
                      { value: 'chef-hat', label: 'Kitchen / KOT' },
                      { value: 'layout-grid', label: 'Floor Tables' },
                      { value: 'credit-card', label: 'Payments' },
                      { value: 'users', label: 'CRM & Staff' },
                      { value: 'bar-chart', label: 'Analytics' }
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchSection('features', {
                        ...features,
                        items: features.items.filter((_: any, i: number) => i !== idx)
                      })
                    }
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={item.description || ''}
                  onChange={(e) => {
                    const items = [...features.items];
                    items[idx] = { ...item, description: e.target.value };
                    patchSection('features', { ...features, items });
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                patchSection('features', {
                  ...features,
                  items: [
                    ...(features.items || []),
                    { icon: 'receipt', title: 'New Capability', description: 'Describe capability clearly' }
                  ]
                })
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Feature Card
            </button>
          </div>
        )}

        {active === 'benefits' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Product Benefits</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={benefits.eyebrow || ''}
                onChange={(e) => patchSection('benefits', { ...benefits, eyebrow: e.target.value })}
                placeholder="Eyebrow"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={benefits.title || ''}
                onChange={(e) => patchSection('benefits', { ...benefits, title: e.target.value })}
                placeholder="Title"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {(benefits.items || []).map((item: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/70">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={item.metric || ''}
                    onChange={(e) => {
                      const items = [...benefits.items];
                      items[idx] = { ...item, metric: e.target.value };
                      patchSection('benefits', { ...benefits, items });
                    }}
                    placeholder="Metric (e.g. 2.4x Faster)"
                    className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <input
                    type="text"
                    value={item.label || ''}
                    onChange={(e) => {
                      const items = [...benefits.items];
                      items[idx] = { ...item, label: e.target.value };
                      patchSection('benefits', { ...benefits, items });
                    }}
                    placeholder="Headline"
                    className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <textarea
                    rows={2}
                    value={item.detail || ''}
                    onChange={(e) => {
                      const items = [...benefits.items];
                      items[idx] = { ...item, detail: e.target.value };
                      patchSection('benefits', { ...benefits, items });
                    }}
                    className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {active === 'howItWorks' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">How It Works Steps</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={how.eyebrow || ''}
                onChange={(e) => patchSection('howItWorks', { ...how, eyebrow: e.target.value })}
                placeholder="Eyebrow"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={how.title || ''}
                onChange={(e) => patchSection('howItWorks', { ...how, title: e.target.value })}
                placeholder="Title"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {(how.steps || []).map((st: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/70">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={st.step || ''}
                    onChange={(e) => {
                      const steps = [...how.steps];
                      steps[idx] = { ...st, step: e.target.value };
                      patchSection('howItWorks', { ...how, steps });
                    }}
                    placeholder="01"
                    className="w-20 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white font-mono"
                  />
                  <input
                    type="text"
                    value={st.title || ''}
                    onChange={(e) => {
                      const steps = [...how.steps];
                      steps[idx] = { ...st, title: e.target.value };
                      patchSection('howItWorks', { ...how, steps });
                    }}
                    placeholder="Step title"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
                <textarea
                  rows={2}
                  value={st.description || ''}
                  onChange={(e) => {
                    const steps = [...how.steps];
                    steps[idx] = { ...st, description: e.target.value };
                    patchSection('howItWorks', { ...how, steps });
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                />
              </div>
            ))}
          </div>
        )}

        {active === 'screenshots' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Product Screenshots Showcase</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={shots.eyebrow || ''}
                onChange={(e) => patchSection('screenshots', { ...shots, eyebrow: e.target.value })}
                placeholder="Eyebrow"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={shots.title || ''}
                onChange={(e) => patchSection('screenshots', { ...shots, title: e.target.value })}
                placeholder="Title"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {(shots.cards || []).map((card: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/70">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={card.tag || ''}
                    onChange={(e) => {
                      const cards = [...shots.cards];
                      cards[idx] = { ...card, tag: e.target.value };
                      patchSection('screenshots', { ...shots, cards });
                    }}
                    placeholder="Tag"
                    className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <input
                    type="text"
                    value={card.title || ''}
                    onChange={(e) => {
                      const cards = [...shots.cards];
                      cards[idx] = { ...card, title: e.target.value };
                      patchSection('screenshots', { ...shots, cards });
                    }}
                    placeholder="Card Title"
                    className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <textarea
                    rows={2}
                    value={card.description || ''}
                    onChange={(e) => {
                      const cards = [...shots.cards];
                      cards[idx] = { ...card, description: e.target.value };
                      patchSection('screenshots', { ...shots, cards });
                    }}
                    className="sm:col-span-3 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {active === 'integrations' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Hardware & Ecosystem Integrations</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={integrations.eyebrow || ''}
                onChange={(e) => patchSection('integrations', { ...integrations, eyebrow: e.target.value })}
                placeholder="Eyebrow"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={integrations.title || ''}
                onChange={(e) => patchSection('integrations', { ...integrations, title: e.target.value })}
                placeholder="Title"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {(integrations.items || []).map((item: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50/70">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={item.name || ''}
                    onChange={(e) => {
                      const items = [...integrations.items];
                      items[idx] = { ...item, name: e.target.value };
                      patchSection('integrations', { ...integrations, items });
                    }}
                    placeholder="Integration Name"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                  <input
                    type="text"
                    value={item.category || ''}
                    onChange={(e) => {
                      const items = [...integrations.items];
                      items[idx] = { ...item, category: e.target.value };
                      patchSection('integrations', { ...integrations, items });
                    }}
                    placeholder="Category"
                    className="w-48 rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
                <input
                  type="text"
                  value={item.description || ''}
                  onChange={(e) => {
                    const items = [...integrations.items];
                    items[idx] = { ...item, description: e.target.value };
                    patchSection('integrations', { ...integrations, items });
                  }}
                  placeholder="Short description"
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
                />
              </div>
            ))}
          </div>
        )}

        {active === 'stats' && (
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Achievements Bar & Section Headings</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {stats.map((st: any, idx: number) => (
                <div key={idx} className="flex gap-2 rounded-xl border border-slate-200 p-2.5 bg-slate-50/60">
                  <input
                    type="text"
                    value={st.value || ''}
                    onChange={(e) => {
                      const next = [...stats];
                      next[idx] = { ...st, value: e.target.value };
                      patchSection('stats', next);
                    }}
                    placeholder="99.95%"
                    className="w-28 rounded-xl border border-slate-300 px-2.5 py-1.5 text-sm font-bold bg-white"
                  />
                  <input
                    type="text"
                    value={st.label || ''}
                    onChange={(e) => {
                      const next = [...stats];
                      next[idx] = { ...st, label: e.target.value };
                      patchSection('stats', next);
                    }}
                    placeholder="Label"
                    className="flex-1 rounded-xl border border-slate-300 px-2.5 py-1.5 text-sm bg-white"
                  />
                </div>
              ))}
            </div>

            {(['testimonialsHeader', 'pricingHeader', 'faqHeader'] as const).map((hdrKey) => {
              const hdr = hs[hdrKey] || {};
              return (
                <div key={hdrKey} className="rounded-xl border border-slate-200 p-3 space-y-2">
                  <div className="text-xs font-bold uppercase text-slate-600">{hdrKey}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={hdr.eyebrow || ''}
                      onChange={(e) => patchSection(hdrKey, { ...hdr, eyebrow: e.target.value })}
                      placeholder="Eyebrow"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={hdr.title || ''}
                      onChange={(e) => patchSection(hdrKey, { ...hdr, title: e.target.value })}
                      placeholder="Title"
                      className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={hdr.subtitle || ''}
                      onChange={(e) => patchSection(hdrKey, { ...hdr, subtitle: e.target.value })}
                      placeholder="Subtitle"
                      className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {active === 'ctaBanner' && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Homepage Closing CTA Section</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={cta.eyebrow || ''}
                onChange={(e) => patchSection('ctaBanner', { ...cta, eyebrow: e.target.value })}
                placeholder="Eyebrow"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={cta.title || ''}
                onChange={(e) => patchSection('ctaBanner', { ...cta, title: e.target.value })}
                placeholder="CTA Title"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                rows={2}
                value={cta.subtitle || ''}
                onChange={(e) => patchSection('ctaBanner', { ...cta, subtitle: e.target.value })}
                placeholder="Subtitle"
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={cta.primaryLabel || ''}
                onChange={(e) => patchSection('ctaBanner', { ...cta, primaryLabel: e.target.value })}
                placeholder="Primary Button Text"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={cta.primaryUrl || ''}
                onChange={(e) => patchSection('ctaBanner', { ...cta, primaryUrl: e.target.value })}
                placeholder="Primary URL"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              <input
                type="text"
                value={cta.secondaryLabel || ''}
                onChange={(e) => patchSection('ctaBanner', { ...cta, secondaryLabel: e.target.value })}
                placeholder="Secondary Button Text"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={cta.secondaryUrl || ''}
                onChange={(e) => patchSection('ctaBanner', { ...cta, secondaryUrl: e.target.value })}
                placeholder="Secondary URL"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
