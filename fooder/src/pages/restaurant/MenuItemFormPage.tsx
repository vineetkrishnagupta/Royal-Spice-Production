import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Check,
  ChefHat,
  ImagePlus,
  Layers,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  UtensilsCrossed,
  X
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ImageCropResizeModal } from '../../components/ui/ImageCropResizeModal';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/ToastContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import { formatInr } from '../../utils/format';

interface VariantFormRow {
  name: string;
  sku: string;
  price: string;
  isDefault: boolean;
  isAvailable: boolean;
}

interface ItemFormState {
  categoryId: string;
  name: string;
  description: string;
  sku: string;
  basePrice: string;
  taxRateId: string;
  taxInclusive: boolean;
  foodType: 'veg' | 'non_veg' | 'egg';
  kitchenStation: string;
  isAvailable: boolean;
  isActive: boolean;
  sortOrder: string;
  variants: VariantFormRow[];
  modifierIds: string[];
}

const FOOD_TYPE_OPTIONS: Array<{
  value: 'veg' | 'non_veg' | 'egg';
  label: string;
  borderClass: string;
  dotClass: string;
  activeBg: string;
}> = [
  {
    value: 'veg',
    label: 'Veg',
    borderClass: 'border-emerald-600 text-emerald-700',
    dotClass: 'bg-emerald-600',
    activeBg: 'bg-emerald-50 border-emerald-500 text-emerald-800'
  },
  {
    value: 'non_veg',
    label: 'Non-Veg',
    borderClass: 'border-red-600 text-red-700',
    dotClass: 'bg-red-600',
    activeBg: 'bg-red-50 border-red-500 text-red-800'
  },
  {
    value: 'egg',
    label: 'Egg',
    borderClass: 'border-amber-600 text-amber-700',
    dotClass: 'bg-amber-600',
    activeBg: 'bg-amber-50 border-amber-500 text-amber-800'
  }
];

const DEFAULT_STATIONS = ['Main Kitchen'];

function makeEmptyForm(defaultCategoryId = '', defaultTaxRateId = ''): ItemFormState {
  return {
    categoryId: defaultCategoryId,
    name: '',
    description: '',
    sku: '',
    basePrice: '',
    taxRateId: defaultTaxRateId,
    taxInclusive: false,
    foodType: 'veg',
    kitchenStation: 'Main Kitchen',
    isAvailable: true,
    isActive: true,
    sortOrder: '0',
    variants: [],
    modifierIds: []
  };
}

export function MenuItemFormPage() {
  const { itemId } = useParams<{ itemId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const isEdit = Boolean(itemId);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const topHeaderRef = useRef<HTMLDivElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [showFloatingActions, setShowFloatingActions] = useState(false);

  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [submittingMode, setSubmittingMode] = useState<'save' | 'save_another' | null>(null);

  const [categories, setCategories] = useState<any[]>([]);
  const [kitchenStations, setKitchenStations] = useState<any[]>([]);
  const [modifiers, setModifiers] = useState<any[]>([]);
  const [taxRates, setTaxRates] = useState<any[]>([]);
  const [form, setForm] = useState<ItemFormState>(() => makeEmptyForm());
  const [removeVariantIdx, setRemoveVariantIdx] = useState<number | null>(null);

  // Dish image state
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);

  // Quick inline category creator
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickCatBusy, setQuickCatBusy] = useState(false);

  // Quick Kitchen Station modal creator
  const [stationModalOpen, setStationModalOpen] = useState(false);
  const [stationName, setStationName] = useState('');
  const [stationDesc, setStationDesc] = useState('');
  const [stationBusy, setStationBusy] = useState(false);

  const clearSelectedFile = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setSelectedImageFile(null);
    setImagePreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const loadFormData = useCallback(async () => {
    const hasWarm = Boolean(
      api.peek('/menu/categories', { allowStale: false }) &&
        api.peek('/menu/kitchen-stations', { allowStale: false }) &&
        api.peek('/menu/modifiers', { allowStale: false }) &&
        api.peek('/restaurant/tax-rates', { allowStale: false }) &&
        (!itemId || api.peek('/menu/items', { allowStale: false }))
    );
    if (!hasWarm) setLoading(true);
    setNotFoundError(null);
    clearSelectedFile();

    try {
      const [catsRes, stationsRes, modsRes, taxRes, itemsRes] = await Promise.all([
        api.get<any[]>('/menu/categories'),
        api.get<any[]>('/menu/kitchen-stations'),
        api.get<any[]>('/menu/modifiers'),
        api.get<any[]>('/restaurant/tax-rates'),
        itemId ? api.get<any[]>('/menu/items') : Promise.resolve(null)
      ]);

      setCategories(catsRes);
      setKitchenStations(stationsRes || []);
      setModifiers(modsRes);
      setTaxRates(taxRes);

      const defaultTaxId = taxRes.find((t) => t.is_default)?.id || taxRes[0]?.id || '';
      const activeCatId = catsRes.find((c) => c.is_active !== false)?.id || catsRes[0]?.id || '';
      const requestedCat = searchParams.get('categoryId');
      const initialCatId =
        requestedCat && catsRes.some((c) => c.id === requestedCat) ? requestedCat : activeCatId;

      if (itemId && itemsRes) {
        const found = itemsRes.find((it) => it.id === itemId);
        if (!found) {
          setNotFoundError('This menu item could not be found or has been archived.');
          setLoading(false);
          return;
        }
        setExistingImageUrl(found.image_url || null);
        setForm({
          categoryId: found.category_id || activeCatId,
          name: found.name || '',
          description: found.description || '',
          sku: found.sku || '',
          basePrice: found.base_price !== undefined && found.base_price !== null ? String(found.base_price) : '',
          taxRateId: found.tax_rate_id || defaultTaxId,
          taxInclusive: Boolean(found.tax_inclusive),
          foodType: (['veg', 'non_veg', 'egg'].includes(found.food_type) ? found.food_type : 'veg') as
            | 'veg'
            | 'non_veg'
            | 'egg',
          kitchenStation: found.kitchen_station || 'Main Kitchen',
          isAvailable: found.is_available !== false,
          isActive: found.is_active !== false,
          sortOrder: String(found.sort_order ?? 0),
          variants: (found.variants || []).map((v: any) => ({
            name: v.name || '',
            sku: v.sku || '',
            price: String(v.price ?? ''),
            isDefault: Boolean(v.is_default),
            isAvailable: v.is_available !== false
          })),
          modifierIds: (found.modifiers || []).map((m: any) => m.id)
        });
      } else {
        setExistingImageUrl(null);
        setForm({
          ...makeEmptyForm(initialCatId, defaultTaxId),
          taxInclusive: false
        });
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load menu setup';
      showToast(msg, 'error');
      if (itemId) setNotFoundError(msg);
    } finally {
      setLoading(false);
    }
  }, [clearSelectedFile, itemId, searchParams, showToast]);

  useEffect(() => {
    loadFormData();
  }, [loadFormData]);

  useEffect(() => {
    if (loading || notFoundError) {
      setShowFloatingActions(false);
      return;
    }
    const target = topHeaderRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const scrolledPastTop = !entry.isIntersecting && entry.boundingClientRect.top < 200;
        setShowFloatingActions(scrolledPastTop);
      },
      { threshold: 0.1 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading, notFoundError]);

  const handleImagePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      showToast('Please select a PNG, JPG, or WEBP image', 'error');
      return;
    }
    setCropFile(file);
  };

  const handleCropConfirm = (croppedFile: File) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(croppedFile);
    objectUrlRef.current = url;
    setSelectedImageFile(croppedFile);
    setImagePreviewUrl(url);
    setCropFile(null);
  };

  const handleCreateQuickCategory = async () => {
    const clean = quickCatName.trim();
    if (!clean) {
      showToast('Enter a category name first', 'error');
      return;
    }
    setQuickCatBusy(true);
    try {
      const created = await api.post<any>('/menu/categories', {
        name: clean,
        description: null,
        sortOrder: categories.length,
        isActive: true
      });
      setCategories((prev) => [...prev, created]);
      setForm((prev) => ({ ...prev, categoryId: created.id }));
      setQuickCatName('');
      setQuickCatOpen(false);
      showToast(`Category "${created.name}" created`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create category', 'error');
    } finally {
      setQuickCatBusy(false);
    }
  };

  const handleCreateQuickStation = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = stationName.trim();
    if (!clean) {
      showToast('Enter a kitchen station name', 'error');
      return;
    }
    setStationBusy(true);
    try {
      const created = await api.post<any>('/menu/kitchen-stations', {
        name: clean,
        description: stationDesc.trim() || null,
        isActive: true
      });
      setKitchenStations((prev) => {
        if (prev.some((s) => s.name.toLowerCase() === created.name.toLowerCase())) return prev;
        return [...prev, created];
      });
      setForm((prev) => ({ ...prev, kitchenStation: created.name }));
      setStationName('');
      setStationDesc('');
      setStationModalOpen(false);
      showToast(`Kitchen station "${created.name}" created`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create kitchen station', 'error');
    } finally {
      setStationBusy(false);
    }
  };

  const stationOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of DEFAULT_STATIONS) map.set(d.toLowerCase(), d);
    for (const st of kitchenStations) {
      if (st?.is_active !== false && st?.name) {
        map.set(String(st.name).toLowerCase(), String(st.name));
      }
    }
    const cur = form.kitchenStation.trim();
    if (cur && !map.has(cur.toLowerCase())) {
      map.set(cur.toLowerCase(), cur);
    }
    return Array.from(map.values());
  }, [kitchenStations, form.kitchenStation]);

  const addVariantRow = () => {
    setForm((prev) => ({
      ...prev,
      variants: [
        ...prev.variants,
        {
          name: '',
          sku: '',
          price: prev.basePrice || '0',
          isDefault: prev.variants.length === 0,
          isAvailable: true
        }
      ]
    }));
  };

  const updateVariant = (idx: number, patch: Partial<VariantFormRow>) => {
    setForm((prev) => {
      const next = prev.variants.map((v, i) => {
        if (patch.isDefault) {
          return { ...v, ...(i === idx ? patch : {}), isDefault: i === idx };
        }
        return i === idx ? { ...v, ...patch } : v;
      });
      return { ...prev, variants: next };
    });
  };

  const removeVariant = (idx: number) => {
    setForm((prev) => {
      const filtered = prev.variants.filter((_, i) => i !== idx);
      if (filtered.length > 0 && !filtered.some((v) => v.isDefault)) {
        filtered[0] = { ...filtered[0], isDefault: true };
      }
      return { ...prev, variants: filtered };
    });
  };

  const toggleModifier = (modId: string) => {
    setForm((prev) => ({
      ...prev,
      modifierIds: prev.modifierIds.includes(modId)
        ? prev.modifierIds.filter((id) => id !== modId)
        : [...prev.modifierIds, modId]
    }));
  };

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === form.categoryId) || null,
    [categories, form.categoryId]
  );

  const selectedTaxRate = useMemo(
    () => taxRates.find((t) => t.id === form.taxRateId) || null,
    [taxRates, form.taxRateId]
  );

  const pricePreview = useMemo(() => {
    const raw = Number(form.basePrice);
    if (!Number.isFinite(raw) || raw < 0) return null;
    const rate = Number(selectedTaxRate?.rate_percent ?? 0);
    if (form.taxInclusive) {
      const taxable = rate > 0 ? raw / (1 + rate / 100) : raw;
      const tax = raw - taxable;
      return { taxable, tax, total: raw, rate };
    }
    const tax = (raw * rate) / 100;
    return { taxable: raw, tax, total: raw + tax, rate };
  }, [form.basePrice, form.taxInclusive, selectedTaxRate]);

  const submitForm = async (mode: 'save' | 'save_another') => {
    if (submittingMode) return;
    if (!form.categoryId) {
      showToast('Please select or create a category first', 'error');
      return;
    }
    if (!form.name.trim()) {
      showToast('Menu item name is required', 'error');
      nameInputRef.current?.focus();
      return;
    }
    const numericPrice = Number(form.basePrice);
    if (form.basePrice === '' || !Number.isFinite(numericPrice) || numericPrice < 0) {
      showToast('Enter a valid non-negative base price', 'error');
      return;
    }

    for (let i = 0; i < form.variants.length; i++) {
      const v = form.variants[i];
      if (!v.name.trim()) continue;
      const vp = Number(v.price);
      if (v.price === '' || !Number.isFinite(vp) || vp < 0) {
        showToast(`Variant "${v.name}" needs a valid non-negative price`, 'error');
        return;
      }
    }

    setSubmittingMode(mode);
    try {
      const payload = {
        categoryId: form.categoryId,
        name: form.name.trim(),
        description: form.description.trim() ? form.description.trim() : isEdit ? '' : null,
        sku: form.sku.trim() ? form.sku.trim() : isEdit ? '' : null,
        basePrice: numericPrice,
        taxRateId: form.taxRateId || null,
        taxInclusive: form.taxInclusive,
        foodType: form.foodType,
        kitchenStation: form.kitchenStation.trim() || 'Main Kitchen',
        isAvailable: form.isAvailable,
        isActive: form.isActive,
        sortOrder: Number.isFinite(Number(form.sortOrder)) ? Math.max(0, Math.trunc(Number(form.sortOrder))) : 0,
        variants: form.variants
          .filter((v) => v.name.trim())
          .map((v) => ({
            name: v.name.trim(),
            sku: v.sku.trim() || null,
            price: Number(v.price),
            isDefault: v.isDefault,
            isAvailable: v.isAvailable
          })),
        modifierIds: form.modifierIds
      };

      let savedId = itemId;
      if (isEdit && itemId) {
        await api.patch(`/menu/items/${itemId}`, payload);
      } else {
        const created = await api.post<any>('/menu/items', payload);
        savedId = created.id;
      }

      if (savedId && selectedImageFile) {
        try {
          const fd = new FormData();
          fd.append('image', selectedImageFile);
          await api.upload(`/menu/items/${savedId}/image`, fd);
        } catch (imgErr) {
          showToast(
            `Item saved, but image upload failed: ${imgErr instanceof ApiError ? imgErr.message : 'Upload error'}`,
            'error'
          );
          if (!isEdit) {
            navigate('/app/menu');
          }
          return;
        }
      }

      if (mode === 'save_another' && !isEdit) {
        showToast(`"${payload.name}" added! Ready for the next item.`, 'success');
        clearSelectedFile();
        setExistingImageUrl(null);
        setForm((prev) => ({
          ...makeEmptyForm(prev.categoryId, prev.taxRateId),
          kitchenStation: prev.kitchenStation,
          taxInclusive: prev.taxInclusive
        }));
        setTimeout(() => nameInputRef.current?.focus(), 60);
      } else {
        showToast(isEdit ? 'Menu item updated' : 'Menu item added', 'success');
        navigate('/app/menu');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save menu item', 'error');
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitForm('save');
  };

  const activePreviewImage = imagePreviewUrl || (existingImageUrl ? resolveAssetUrl(existingImageUrl) : null);
  const foodMeta = FOOD_TYPE_OPTIONS.find((f) => f.value === form.foodType) || FOOD_TYPE_OPTIONS[0];

  return (
    <AppLayout title={isEdit ? 'Edit Menu Item' : 'Add Menu Item'}>
      {loading ? (
        <div aria-busy="true" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="ui-shimmer h-4 w-36 rounded-lg" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="space-y-2">
                    <div className="ui-shimmer h-3.5 w-24 rounded" />
                    <div className="ui-shimmer h-10 w-full rounded-xl" />
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="ui-shimmer h-4 w-44 rounded-lg" />
              <div className="ui-shimmer h-20 w-full rounded-xl" />
            </div>
          </div>
          <div className="lg:col-span-4 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="ui-shimmer h-4 w-32 rounded-lg" />
              <div className="ui-shimmer h-48 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      ) : notFoundError ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center max-w-lg mx-auto my-8">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-900">Menu Item Unavailable</h2>
          <p className="text-sm text-slate-500 mt-1">{notFoundError}</p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              to="/app/menu"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Menu
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5 pb-6">
          {/* Header Bar */}
          <div
            ref={topHeaderRef}
            className="rounded-2xl border border-slate-200/90 bg-white shadow-sm px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Link
                to="/app/menu"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-100 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Menu</span>
              </Link>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {isEdit ? `Edit Menu Item — ${form.name || 'Menu Item'}` : 'Add New Menu Item'}
                </h1>
                <p className="text-xs text-slate-500">
                  {isEdit
                    ? 'Update item pricing, GST slab, portion variants, add-ons, or availability.'
                    : 'Configure item details, GST pricing, portion variants, add-ons, and item photo.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ml-auto">
              <Link
                to="/app/menu"
                className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
              >
                Cancel
              </Link>
              {!isEdit && (
                <button
                  type="button"
                  disabled={Boolean(submittingMode)}
                  onClick={() => submitForm('save_another')}
                  title="Save & Add Another"
                  aria-label="Save & Add Another"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs sm:text-sm font-semibold hover:bg-orange-100 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline xl:hidden">
                    {submittingMode === 'save_another' ? 'Saving...' : 'Add Another'}
                  </span>
                  <span className="hidden xl:inline">
                    {submittingMode === 'save_another' ? 'Saving...' : 'Save & Add Another'}
                  </span>
                </button>
              )}
              <button
                type="submit"
                disabled={Boolean(submittingMode)}
                title={isEdit ? 'Update Item' : 'Save Menu Item'}
                aria-label={isEdit ? 'Update Item' : 'Save Menu Item'}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span className="xl:hidden">
                  {submittingMode === 'save' ? 'Saving...' : isEdit ? 'Update' : 'Save'}
                </span>
                <span className="hidden xl:inline">
                  {submittingMode === 'save' ? 'Saving...' : isEdit ? 'Update Item' : 'Save Menu Item'}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Main Left Column */}
            <div className="lg:col-span-8 space-y-5">
              {/* 1. Basic Details */}
              <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <UtensilsCrossed className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm font-bold text-slate-900">Item Details</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Item Name *
                    </label>
                    <input
                      ref={nameInputRef}
                      type="text"
                      required
                      maxLength={150}
                      placeholder="e.g. Paneer Butter Masala, Masala Chai"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-sm font-medium text-slate-700">Category *</label>
                      <button
                        type="button"
                        onClick={() => setQuickCatOpen((o) => !o)}
                        className="text-xs font-semibold text-orange-600 hover:underline inline-flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" /> Quick Category
                      </button>
                    </div>
                    <Select
                      value={form.categoryId}
                      onChange={(val) => setForm({ ...form, categoryId: val })}
                      placeholder={categories.length === 0 ? 'No categories yet — create one' : 'Select category'}
                      ariaLabel="Menu Category"
                      options={categories.map((c) => ({
                        value: c.id,
                        label: `${c.name}${c.is_active === false ? ' (Inactive)' : ''}`
                      }))}
                    />

                    {(quickCatOpen || categories.length === 0) && (
                      <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="New category name (e.g. Starters)"
                          value={quickCatName}
                          onChange={(e) => setQuickCatName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleCreateQuickCategory();
                            }
                          }}
                          className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={quickCatBusy}
                          onClick={handleCreateQuickCategory}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50 shrink-0"
                        >
                          {quickCatBusy ? '...' : 'Add'}
                        </button>
                        {categories.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setQuickCatOpen(false)}
                            aria-label="Cancel quick category"
                            className="p-1 text-slate-400 hover:text-slate-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Dietary Type *</label>
                    <div className="grid grid-cols-3 gap-2">
                      {FOOD_TYPE_OPTIONS.map((opt) => {
                        const selected = form.foodType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setForm({ ...form, foodType: opt.value })}
                            className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                              selected
                                ? opt.activeBg
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 border-2 rounded-sm flex items-center justify-center shrink-0 ${opt.borderClass}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                            </span>
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">SKU / Item Code</label>
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="e.g. PBM-01"
                      value={form.sku}
                      onChange={(e) => setForm({ ...form, sku: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Kitchen Station</label>
                    <div className="flex items-center gap-2">
                      <Select
                        value={form.kitchenStation}
                        onChange={(val) => setForm({ ...form, kitchenStation: val })}
                        ariaLabel="Kitchen Station"
                        className="flex-1 min-w-0"
                        options={stationOptions.map((stName) => ({ value: stName, label: stName }))}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setStationName('');
                          setStationDesc('');
                          setStationModalOpen(true);
                        }}
                        title="Create Kitchen Station"
                        aria-label="Create Kitchen Station"
                        className="w-10 h-10 rounded-xl border border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100 flex items-center justify-center shrink-0 transition"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Description <span className="text-xs text-slate-400 font-normal">(optional)</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      placeholder="Short note shown in menu catalog or item details (e.g. Rich tomato-cashew gravy, serves 2)"
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm resize-y"
                    />
                  </div>
                </div>
              </section>

              {/* 2. Pricing, GST & Availability */}
              <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Tag className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm font-bold text-slate-900">Pricing, GST & Availability</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Base Price (₹) *</label>
                    <input
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={form.basePrice}
                      onChange={(e) => setForm({ ...form, basePrice: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">GST / Tax Slab</label>
                    <Select
                      value={form.taxRateId}
                      onChange={(val) => setForm({ ...form, taxRateId: val })}
                      ariaLabel="GST / Tax Slab"
                      options={[
                        { value: '', label: 'Default GST Slab' },
                        ...taxRates.map((tr) => ({
                          value: tr.id,
                          label: `${tr.name} (${tr.rate_percent}%)`
                        }))
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Display Sort Order</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.sortOrder}
                      onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div>
                    <div className="text-xs font-bold text-slate-700 mb-1.5">Item GST Pricing Mode</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, taxInclusive: false })}
                        className={`text-left rounded-xl border-2 px-3.5 py-2.5 transition ${
                          !form.taxInclusive
                            ? 'border-orange-600 bg-orange-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-extrabold text-slate-900">GST Excluded</div>
                        <div className="text-[11px] text-slate-500">
                          GST is calculated extra on top of item price
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setForm({ ...form, taxInclusive: true })}
                        className={`text-left rounded-xl border-2 px-3.5 py-2.5 transition ${
                          form.taxInclusive
                            ? 'border-emerald-600 bg-emerald-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-extrabold text-slate-900">GST Included</div>
                        <div className="text-[11px] text-slate-500">
                          Entered item price already includes GST
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isAvailable}
                        onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })}
                        className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-800">In Stock / Available</div>
                        <div className="text-[11px] text-slate-500">Orderable right away on POS</div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isActive}
                        onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                        className="mt-0.5 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-800">Active in POS Menu</div>
                        <div className="text-[11px] text-slate-500">Uncheck to hide temporarily</div>
                      </div>
                    </label>
                  </div>
                </div>

                {pricePreview && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="text-slate-600">
                      Estimated unit bill preview ({selectedTaxRate ? `${selectedTaxRate.name} · ` : ''}
                      {pricePreview.rate}% {form.taxInclusive ? 'Inclusive' : 'Exclusive'}):
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-semibold text-slate-800">
                      <span>Taxable: {formatInr(pricePreview.taxable)}</span>
                      <span>GST: {formatInr(pricePreview.tax)}</span>
                      <span className="text-emerald-700">Customer Price: {formatInr(pricePreview.total)}</span>
                    </div>
                  </div>
                )}
              </section>

              {/* 3. Portion Variants */}
              <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-orange-600" />
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Portion Variants</h2>
                      <p className="text-xs text-slate-500">Optional sizes like Half / Full or Regular / Large</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={addVariantRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs font-semibold hover:bg-orange-100"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Variant
                  </button>
                </div>

                {form.variants.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center text-xs text-slate-500">
                    No variants configured — POS will use the single Base Price above.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {form.variants.map((v, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                      >
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5 sm:hidden">
                            Variant Name
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Half / Regular / Large"
                            value={v.name}
                            onChange={(e) => updateVariant(idx, { name: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5 sm:hidden">
                            Price (₹)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Price ₹"
                            value={v.price}
                            onChange={(e) => updateVariant(idx, { price: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-500 mb-0.5 sm:hidden">
                            SKU (optional)
                          </label>
                          <input
                            type="text"
                            placeholder="Variant SKU"
                            value={v.sku}
                            onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                          />
                        </div>
                        <div className="sm:col-span-3 flex items-center gap-3 text-xs">
                          <label className="flex items-center gap-1 cursor-pointer text-slate-700 font-medium">
                            <input
                              type="radio"
                              name="default-variant"
                              checked={v.isDefault}
                              onChange={() => updateVariant(idx, { isDefault: true })}
                            />
                            Default
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer text-slate-600">
                            <input
                              type="checkbox"
                              checked={v.isAvailable}
                              onChange={(e) => updateVariant(idx, { isAvailable: e.target.checked })}
                            />
                            In Stock
                          </label>
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setRemoveVariantIdx(idx)}
                            title="Remove variant"
                            className="p-2 rounded-lg text-red-500 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Add-ons & Modifiers */}
              <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-orange-600" />
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Add-on & Modifier Groups</h2>
                      <p className="text-xs text-slate-500">
                        Attach customizable extras such as Extra Cheese, Spice Level, or Toppings
                      </p>
                    </div>
                  </div>
                </div>

                {modifiers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center text-xs text-slate-500">
                    No modifier groups created yet. You can create them anytime from{' '}
                    <Link to="/app/menu?tab=modifiers" className="text-orange-600 font-semibold hover:underline">
                      Menu → Modifiers
                    </Link>
                    .
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {modifiers.map((m) => {
                      const checked = form.modifierIds.includes(m.id);
                      const optionsPreview = (m.options || [])
                        .slice(0, 3)
                        .map((o: any) => o.name)
                        .join(', ');
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleModifier(m.id)}
                          className={`text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                            checked
                              ? 'border-orange-500 bg-orange-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                              checked
                                ? 'bg-orange-600 border-orange-600 text-white'
                                : 'border-slate-300 bg-white text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 truncate">{m.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold uppercase text-slate-600">
                                {m.selection_type}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              {optionsPreview || 'No options added'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Right Sidebar Column */}
            <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-4">
              {/* Item Image */}
              <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <ImagePlus className="w-4 h-4 text-orange-600" />
                    <h2 className="text-sm font-bold text-slate-900">Item Photo</h2>
                  </div>
                  {selectedImageFile && (
                    <button
                      type="button"
                      onClick={clearSelectedFile}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      Clear selection
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleImagePicked}
                />

                {activePreviewImage ? (
                  <div className="space-y-3">
                    <div className="aspect-square w-full max-w-[260px] mx-auto rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                      <img
                        src={activePreviewImage}
                        alt={form.name || 'Item preview'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                    >
                      <ImagePlus className="w-4 h-4" /> Change Image
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full aspect-square max-w-[260px] mx-auto rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 hover:border-orange-400 transition-colors flex flex-col items-center justify-center gap-2 p-4 text-center"
                  >
                    <ImagePlus className="w-7 h-7 text-slate-400" />
                    <div className="text-xs font-semibold text-slate-700">Click to upload item photo</div>
                    <div className="text-[11px] text-slate-400">PNG, JPG, or WEBP · 1:1 Crop & Resize</div>
                  </button>
                )}
              </section>

              {/* POS Card Preview */}
              <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm p-5 space-y-3">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <Sparkles className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm font-bold text-slate-900">POS Terminal Preview</h2>
                </div>

                <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/50 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-3.5 h-3.5 border-2 rounded-sm flex items-center justify-center shrink-0 ${foodMeta.borderClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${foodMeta.dotClass}`} />
                      </span>
                      <span className="font-bold text-sm text-slate-900 truncate">
                        {form.name.trim() || 'Sample Item Name'}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        form.isAvailable ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {form.isAvailable ? 'Available' : 'Out of Stock'}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span>{selectedCategory?.name || 'Uncategorized'}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <ChefHat className="w-3 h-3" /> {form.kitchenStation.trim() || 'Main Kitchen'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/80">
                    <span className="text-base font-extrabold text-slate-900">
                      {form.basePrice !== '' && Number.isFinite(Number(form.basePrice))
                        ? formatInr(Number(form.basePrice))
                        : '₹0.00'}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      {form.variants.filter((v) => v.name.trim()).length > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium">
                          {form.variants.filter((v) => v.name.trim()).length} variants
                        </span>
                      )}
                      {form.modifierIds.length > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-medium">
                          {form.modifierIds.length} add-on grp
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* Mobile view note or preview finishes cleanly above; unified animated floating action card sits at bottom of form */}
            </div>
          </div>

          {/* Sticky / Floating Bottom Action Card — animates in smoothly once top header card scrolls off-screen */}
          <div
            aria-hidden={!showFloatingActions}
            className={`sticky bottom-3 z-30 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
              showFloatingActions
                ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
                : 'opacity-0 translate-y-4 scale-[0.98] pointer-events-none'
            }`}
          >
            <div className="rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => topHeaderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  title="Scroll back to top"
                  aria-label="Scroll back to top"
                  className="p-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0 transition-colors"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {form.name.trim() || (isEdit ? 'Menu Item' : 'New Menu Item')}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span>{form.basePrice ? formatInr(Number(form.basePrice) || 0) : '₹0.00'}</span>
                    <span>•</span>
                    <span className={form.isActive && form.isAvailable ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                      {!form.isActive ? 'Hidden on POS' : form.isAvailable ? 'In Stock' : 'Out of Stock'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ml-auto">
                <Link
                  to="/app/menu"
                  tabIndex={showFloatingActions ? 0 : -1}
                  className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </Link>
                {!isEdit && (
                  <button
                    type="button"
                    tabIndex={showFloatingActions ? 0 : -1}
                    disabled={Boolean(submittingMode)}
                    onClick={() => submitForm('save_another')}
                    title="Save & Add Another"
                    aria-label="Save & Add Another"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs sm:text-sm font-semibold hover:bg-orange-100 disabled:opacity-50 transition-colors"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline xl:hidden">
                      {submittingMode === 'save_another' ? 'Saving...' : 'Add Another'}
                    </span>
                    <span className="hidden xl:inline">
                      {submittingMode === 'save_another' ? 'Saving...' : 'Save & Add Another'}
                    </span>
                  </button>
                )}
                <button
                  type="submit"
                  tabIndex={showFloatingActions ? 0 : -1}
                  disabled={Boolean(submittingMode)}
                  title={isEdit ? 'Update Item' : 'Save Menu Item'}
                  aria-label={isEdit ? 'Update Item' : 'Save Menu Item'}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm transition-colors"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span className="xl:hidden">
                    {submittingMode === 'save' ? 'Saving...' : isEdit ? 'Update' : 'Save'}
                  </span>
                  <span className="hidden xl:inline">
                    {submittingMode === 'save' ? 'Saving...' : isEdit ? 'Update Item' : 'Save Menu Item'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      <ImageCropResizeModal
        file={cropFile}
        title="Crop & Resize Item Photo (1:1)"
        subtitle="Frame your menu item cleanly in a 1:1 square and pick the output resolution."
        confirmLabel="Use Cropped Photo"
        defaultFitMode="cover"
        defaultBgColor="transparent"
        defaultOutputSize={800}
        onCancel={() => setCropFile(null)}
        onConfirm={handleCropConfirm}
      />

      <ConfirmDialog
        isOpen={removeVariantIdx !== null}
        onClose={() => setRemoveVariantIdx(null)}
        onConfirm={() => {
          if (removeVariantIdx !== null) {
            removeVariant(removeVariantIdx);
            setRemoveVariantIdx(null);
          }
        }}
        title="Remove Size / Variant"
        confirmLabel="Yes, Remove"
        description={
          removeVariantIdx !== null ? (
            <>
              Are you sure you want to remove variant{' '}
              <strong>{form.variants[removeVariantIdx]?.name || `#${removeVariantIdx + 1}`}</strong>?
            </>
          ) : null
        }
      />

      <Modal
        isOpen={stationModalOpen}
        onClose={() => !stationBusy && setStationModalOpen(false)}
        title="Create Kitchen Station"
        subtitle="Add a station (e.g. Tandoor, Chinese, Bar) to route KOTs separately"
        size="sm"
      >
        <form onSubmit={handleCreateQuickStation} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Station Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={80}
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              placeholder="e.g. Tandoor Counter"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              type="text"
              maxLength={240}
              value={stationDesc}
              onChange={(e) => setStationDesc(e.target.value)}
              placeholder="Handles naan, kebabs & tandoor platters"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={stationBusy}
              onClick={() => setStationModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={stationBusy}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-60"
            >
              {stationBusy ? 'Adding...' : 'Add Station'}
            </button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}
