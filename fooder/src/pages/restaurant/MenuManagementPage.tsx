import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Trash2,
  Upload,
  Edit2,
  UtensilsCrossed,
  FolderOpen,
  SlidersHorizontal,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  ChefHat,
  Power,
  Tag
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable } from '../../components/ui/DataTable';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { SummaryKpiCard, SummaryKpiSkeletonGrid } from '../../components/ui/SummaryKpiCard';
import { Tabs } from '../../components/ui/Tabs';
import { Modal } from '../../components/ui/Modal';
import { ImageCropResizeModal } from '../../components/ui/ImageCropResizeModal';
import { TableSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import { formatInr } from '../../utils/format';
import { parseCsvPreview } from '../../utils/csvPreview';

const FOOD_TYPE_STYLE: Record<string, string> = {
  veg: 'border-emerald-600 text-emerald-600',
  non_veg: 'border-red-600 text-red-600',
  egg: 'border-amber-600 text-amber-600'
};

export function MenuManagementPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission('menu:manage');
  const imageInputRef = useRef<HTMLInputElement>(null);
  const pendingImageItemIdRef = useRef<string | null>(null);
  const [cropTarget, setCropTarget] = useState<{ itemId: string; file: File } | null>(null);

  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<'items' | 'categories' | 'modifiers' | 'stations'>(
    initialTab === 'categories' || initialTab === 'modifiers' || initialTab === 'stations'
      ? initialTab
      : 'items'
  );
  const [loading, setLoading] = useState(
    () => !(api.peek('/menu/categories') && api.peek('/menu/items') && api.peek('/menu/modifiers'))
  );

  const [categories, setCategories] = useState<any[]>(() => api.peek<any[]>('/menu/categories') || []);
  const [items, setItems] = useState<any[]>(() => api.peek<any[]>('/menu/items') || []);
  const [modifiers, setModifiers] = useState<any[]>(() => api.peek<any[]>('/menu/modifiers') || []);
  const [kitchenStations, setKitchenStations] = useState<any[]>(
    () => api.peek<any[]>('/menu/kitchen-stations') || []
  );

  const [catFilter, setCatFilter] = useState('');
  const [stationFilter, setStationFilter] = useState('');
  const [foodFilter, setFoodFilter] = useState('');
  const [gstFilter, setGstFilter] = useState('');

  // Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<any>(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catSortOrder, setCatSortOrder] = useState('0');
  const [catIsActive, setCatIsActive] = useState(true);
  const [catSubmitting, setCatSubmitting] = useState(false);

  // Delete Category Modal
  const [deleteCatTarget, setDeleteCatTarget] = useState<any>(null);
  const [deleteItemAction, setDeleteItemAction] = useState<'move' | 'delete'>('move');
  const [deleteTargetCategoryId, setDeleteTargetCategoryId] = useState('');
  const [deleteCatSubmitting, setDeleteCatSubmitting] = useState(false);

  // Modifier Modal
  const [modModalOpen, setModModalOpen] = useState(false);
  const [modForm, setModForm] = useState({
    name: '',
    selectionType: 'multiple' as 'single' | 'multiple',
    options: [{ name: '', priceDelta: '0' }]
  });

  // Delete Item / Modifier / Station confirmation modal state
  const [deleteEntity, setDeleteEntity] = useState<{
    kind: 'item' | 'modifier' | 'station';
    id: string;
    name: string;
  } | null>(null);
  const [deletingEntity, setDeletingEntity] = useState(false);

  // Kitchen Station Modal
  const [stationModalOpen, setStationModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<any>(null);
  const [stationName, setStationName] = useState('');
  const [stationDesc, setStationDesc] = useState('');
  const [stationIsActive, setStationIsActive] = useState(true);
  const [stationSubmitting, setStationSubmitting] = useState(false);

  // CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvUpdateExisting, setCsvUpdateExisting] = useState(true);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvPreviewHeaders, setCsvPreviewHeaders] = useState<string[]>([]);
  const [csvPreviewRows, setCsvPreviewRows] = useState<Array<Array<string>>>([]);
  const [csvTotalDetected, setCsvTotalDetected] = useState(0);
  const [csvResult, setCsvResult] = useState<{
    totalRows: number;
    created: number;
    updated: number;
    skipped: number;
    categoriesCreated: number;
    errors: Array<{ row: number; name: string; error: string }>;
  } | null>(null);

  const loadAll = async (forceRefresh = false) => {
    const hasAllWarm = !forceRefresh && api.peek('/menu/categories') && api.peek('/menu/items') && api.peek('/menu/modifiers');
    if (!hasAllWarm) setLoading(true);
    try {
      const opts = forceRefresh ? { forceRefresh: true } : undefined;
      const [catsRes, itemsRes, modsRes, stationsRes] = await Promise.all([
        api.get<any[]>('/menu/categories', opts),
        api.get<any[]>('/menu/items', opts),
        api.get<any[]>('/menu/modifiers', opts),
        api.get<any[]>('/menu/kitchen-stations', opts)
      ]);
      setCategories(catsRes);
      setItems(itemsRes);
      setModifiers(modsRes);
      setKitchenStations(stationsRes || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load menu', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleAvailability = async (item: any) => {
    try {
      await api.patch(`/menu/items/${item.id}/availability`, { isAvailable: !item.is_available });
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, is_available: !item.is_available } : i))
      );
      showToast(`${item.name} marked ${!item.is_available ? 'Available' : 'Out of Stock'}`, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update stock', 'error');
    }
  };

  const toggleTaxInclusive = async (item: any) => {
    if (!canManage) return;
    try {
      const nextVal = !item.tax_inclusive;
      await api.patch(`/menu/items/${item.id}`, { taxInclusive: nextVal });
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, tax_inclusive: nextVal } : i))
      );
      showToast(`${item.name} set to GST ${nextVal ? 'Included' : 'Excluded'}`, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update GST mode', 'error');
    }
  };

  const handleItemImageUpload = async (itemId: string, file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    try {
      await api.upload(`/menu/items/${itemId}/image`, fd);
      showToast('Item image uploaded', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Image upload failed', 'error');
    }
  };

  const handleConfirmDeleteEntity = async () => {
    if (!deleteEntity || deletingEntity) return;
    setDeletingEntity(true);
    try {
      if (deleteEntity.kind === 'item') {
        await api.delete(`/menu/items/${deleteEntity.id}`);
        showToast(`Menu item "${deleteEntity.name}" archived`, 'success');
      } else if (deleteEntity.kind === 'station') {
        await api.delete(`/menu/kitchen-stations/${deleteEntity.id}`);
        showToast(`Kitchen station "${deleteEntity.name}" deleted (items moved to Main Kitchen)`, 'success');
      } else {
        await api.delete(`/menu/modifiers/${deleteEntity.id}`);
        showToast(`Modifier group "${deleteEntity.name}" archived`, 'success');
      }
      setDeleteEntity(null);
      loadAll(true);
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : `Failed to delete ${deleteEntity.kind}`,
        'error'
      );
    } finally {
      setDeletingEntity(false);
    }
  };

  const openNewStationModal = () => {
    setEditingStation(null);
    setStationName('');
    setStationDesc('');
    setStationIsActive(true);
    setStationModalOpen(true);
  };

  const openEditStationModal = (st: any) => {
    setEditingStation(st);
    setStationName(st.name || '');
    setStationDesc(st.description || '');
    setStationIsActive(st.is_active !== false);
    setStationModalOpen(true);
  };

  const handleSaveStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stationSubmitting) return;
    setStationSubmitting(true);
    try {
      const payload = {
        name: stationName.trim(),
        description: stationDesc.trim() || null,
        isActive: stationIsActive
      };
      if (editingStation) {
        await api.patch(`/menu/kitchen-stations/${editingStation.id}`, payload);
        showToast('Kitchen station updated', 'success');
      } else {
        await api.post('/menu/kitchen-stations', payload);
        showToast('Kitchen station added', 'success');
      }
      setStationModalOpen(false);
      await loadAll(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save kitchen station', 'error');
    } finally {
      setStationSubmitting(false);
    }
  };

  const openNewCategoryModal = () => {
    setEditingCategory(null);
    setCatName('');
    setCatDesc('');
    setCatSortOrder(String(categories.length));
    setCatIsActive(true);
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: any) => {
    setEditingCategory(cat);
    setCatName(cat.name || '');
    setCatDesc(cat.description || '');
    setCatSortOrder(String(cat.sort_order ?? 0));
    setCatIsActive(cat.is_active !== false);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (catSubmitting) return;
    setCatSubmitting(true);
    try {
      const cleanDesc = catDesc.trim();
      const payload = {
        name: catName.trim(),
        description: cleanDesc || (editingCategory ? '' : null),
        sortOrder: Number(catSortOrder || 0),
        isActive: catIsActive
      };
      if (editingCategory) {
        await api.patch(`/menu/categories/${editingCategory.id}`, payload);
        showToast('Category updated', 'success');
      } else {
        await api.post('/menu/categories', payload);
        showToast('Category added', 'success');
      }
      setCatModalOpen(false);
      setEditingCategory(null);
      setCatName('');
      setCatDesc('');
      setCatSortOrder('0');
      setCatIsActive(true);
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save category', 'error');
    } finally {
      setCatSubmitting(false);
    }
  };

  const handleToggleCategoryActive = async (cat: any) => {
    try {
      const nextActive = !cat.is_active;
      await api.patch(`/menu/categories/${cat.id}`, { isActive: nextActive });
      setCategories((prev) => prev.map((x) => (x.id === cat.id ? { ...x, is_active: nextActive } : x)));
      showToast(
        `${cat.name} marked ${nextActive ? 'Active (visible in POS)' : 'Inactive (hidden from POS)'}`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update category status', 'error');
    }
  };

  const openDeleteCategoryModal = (cat: any) => {
    const others = categories.filter((c) => c.id !== cat.id);
    setDeleteCatTarget(cat);
    setDeleteItemAction(others.length > 0 ? 'move' : 'delete');
    setDeleteTargetCategoryId(others[0]?.id || '');
  };

  const handleConfirmDeleteCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteCatTarget || deleteCatSubmitting) return;
    const hasItems = Number(deleteCatTarget.item_count || 0) > 0;
    if (hasItems && deleteItemAction === 'move' && !deleteTargetCategoryId) {
      showToast('Please select a destination category to move menu items', 'error');
      return;
    }

    setDeleteCatSubmitting(true);
    try {
      const body = hasItems
        ? {
            itemAction: deleteItemAction,
            ...(deleteItemAction === 'move' ? { targetCategoryId: deleteTargetCategoryId } : {})
          }
        : undefined;

      const res = await api.delete<{ archived: boolean; movedItems: number; archivedItems: number }>(
        `/menu/categories/${deleteCatTarget.id}`,
        body
      );

      if (res.movedItems > 0) {
        showToast(`Category deleted & ${res.movedItems} item(s) switched`, 'success');
      } else if (res.archivedItems > 0) {
        showToast(`Category & ${res.archivedItems} item(s) deleted`, 'success');
      } else {
        showToast('Category deleted', 'success');
      }

      setDeleteCatTarget(null);
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Cannot delete category', 'error');
    } finally {
      setDeleteCatSubmitting(false);
    }
  };

  const handleSaveModifier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/menu/modifiers', {
        name: modForm.name,
        selectionType: modForm.selectionType,
        options: modForm.options
          .filter((o) => o.name.trim())
          .map((o) => ({ name: o.name.trim(), priceDelta: Number(o.priceDelta || 0) }))
      });
      setModModalOpen(false);
      setModForm({ name: '', selectionType: 'multiple', options: [{ name: '', priceDelta: '0' }] });
      showToast('Modifier group created', 'success');
      loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to create modifier', 'error');
    }
  };

  const openCsvModal = () => {
    setCsvFile(null);
    setCsvPreviewHeaders([]);
    setCsvPreviewRows([]);
    setCsvTotalDetected(0);
    setCsvResult(null);
    setCsvUpdateExisting(true);
    setCsvModalOpen(true);
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setCsvFile(file);
    setCsvResult(null);
    if (!file) {
      setCsvPreviewHeaders([]);
      setCsvPreviewRows([]);
      setCsvTotalDetected(0);
      return;
    }

    try {
      const preview = await parseCsvPreview(file);
      setCsvPreviewHeaders(preview.headers);
      setCsvPreviewRows(preview.rows);
      setCsvTotalDetected(preview.totalDetected);
    } catch {
      showToast('Could not read CSV file preview', 'error');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) {
      showToast('Please choose a CSV file first', 'error');
      return;
    }
    setCsvImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      const res = await api.upload<{
        totalRows: number;
        created: number;
        updated: number;
        skipped: number;
        categoriesCreated: number;
        errors: Array<{ row: number; name: string; error: string }>;
      }>(`/menu/items/import-csv?updateExisting=${csvUpdateExisting}`, fd);
      setCsvResult(res);
      await loadAll();
      if (res.errors.length === 0) {
        showToast(
          `CSV imported: ${res.created} added, ${res.updated} updated`,
          'success'
        );
      } else {
        showToast(
          `Imported with ${res.errors.length} row issue(s). Check details in modal.`,
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to import CSV', 'error');
    } finally {
      setCsvImporting(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await api.downloadCsv('/menu/items/export', 'menu-items.csv');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to export CSV', 'error');
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await api.downloadCsv('/menu/items/import-template', 'menu-import-template.csv');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to download template', 'error');
    }
  };

  const stationFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const st of kitchenStations) {
      const name = String(st?.name || '').trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), name);
      }
    }
    for (const it of items) {
      const name = String(it?.kitchen_station || '').trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), name);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [kitchenStations, items]);

  const filteredItems = items.filter((it) => {
    if (catFilter && it.category_id !== catFilter) return false;
    if (
      stationFilter &&
      String(it.kitchen_station || '').trim().toLowerCase() !== stationFilter.toLowerCase()
    ) {
      return false;
    }
    if (foodFilter && it.food_type !== foodFilter) return false;
    if (gstFilter === 'inclusive' && !it.tax_inclusive) return false;
    if (gstFilter === 'exclusive' && Boolean(it.tax_inclusive)) return false;
    return true;
  });

  const activeCategoryCount = useMemo(
    () => categories.filter((c) => c.is_active !== false).length,
    [categories]
  );

  const menuItemStats = useMemo(() => {
    let veg = 0;
    let nonVeg = 0;
    let egg = 0;
    let available = 0;
    let outOfStock = 0;
    let inactive = 0;
    let taxIncl = 0;
    let taxExcl = 0;
    let withVariants = 0;
    let totalBasePrice = 0;
    const stations = new Set<string>();

    for (const it of filteredItems) {
      if (it.food_type === 'veg') veg += 1;
      else if (it.food_type === 'non_veg') nonVeg += 1;
      else if (it.food_type === 'egg') egg += 1;

      if (it.is_available) available += 1;
      else outOfStock += 1;
      if (it.is_active === false) inactive += 1;

      if (it.tax_inclusive) taxIncl += 1;
      else taxExcl += 1;

      if (Array.isArray(it.variants) && it.variants.length > 0) withVariants += 1;
      totalBasePrice += Number(it.base_price || 0);
      if (it.kitchen_station) stations.add(it.kitchen_station);
    }

    const total = filteredItems.length;
    return {
      total,
      veg,
      nonVeg,
      egg,
      available,
      outOfStock,
      inactive,
      taxIncl,
      taxExcl,
      withVariants,
      avgPrice: total > 0 ? totalBasePrice / total : 0,
      stationCount: stations.size
    };
  }, [filteredItems]);

  return (
    <AppLayout title="Menu">
      <div className="space-y-6">
        <Tabs
          size="sm"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'items', label: 'Items', count: items.length, icon: <UtensilsCrossed className="w-4 h-4" /> },
            { id: 'categories', label: 'Categories', count: categories.length, icon: <FolderOpen className="w-4 h-4" /> },
            { id: 'stations', label: 'Kitchen Stations', count: kitchenStations.length, icon: <ChefHat className="w-4 h-4" /> },
            { id: 'modifiers', label: 'Modifiers', count: modifiers.length, icon: <SlidersHorizontal className="w-4 h-4" /> }
          ]}
          rightSlot={
            <>
              {tab === 'items' && (
                <div className="flex flex-wrap items-center gap-2">
                  {items.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
                    >
                      <Download className="w-4 h-4" /> Export CSV
                    </button>
                  )}
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={openCsvModal}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs sm:text-sm font-semibold hover:bg-orange-100"
                      >
                        <Upload className="w-4 h-4" /> Upload CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/app/menu/new')}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-semibold hover:bg-orange-700"
                      >
                        <Plus className="w-4 h-4" /> Add Menu Item
                      </button>
                    </>
                  )}
                </div>
              )}
              {canManage && tab === 'categories' && (
                <button
                  type="button"
                  onClick={openNewCategoryModal}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  <Plus className="w-4 h-4" /> Add Category
                </button>
              )}
              {canManage && tab === 'stations' && (
                <button
                  type="button"
                  onClick={openNewStationModal}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  <Plus className="w-4 h-4" /> Add Kitchen Station
                </button>
              )}
              {canManage && tab === 'modifiers' && (
                <button
                  type="button"
                  onClick={() => setModModalOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  <Plus className="w-4 h-4" /> Add Modifier Group
                </button>
              )}
            </>
          }
        />

        {loading ? (
          <div className="space-y-4">
            {tab === 'items' && <SummaryKpiSkeletonGrid />}
            <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
              <TableSkeleton columns={6} rows={6} />
            </div>
          </div>
        ) : tab === 'items' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <SummaryKpiCard
                label="Total Menu Items"
                value={menuItemStats.total}
                subtext={`Veg ${menuItemStats.veg} · Non-Veg ${menuItemStats.nonVeg} · Egg ${menuItemStats.egg}`}
                icon={<UtensilsCrossed className="w-4 h-4 text-orange-600" />}
              />
              <SummaryKpiCard
                label="In Stock & POS"
                value={menuItemStats.available}
                subtext={`Out of Stock ${menuItemStats.outOfStock} · Hidden ${menuItemStats.inactive}`}
                icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
              />
              <SummaryKpiCard
                label="Categories & Kitchen"
                value={categories.length}
                subtext={`Active Cats ${activeCategoryCount} · Stations ${menuItemStats.stationCount} · Modifiers ${modifiers.length}`}
                icon={<FolderOpen className="w-4 h-4 text-blue-600" />}
              />
              <SummaryKpiCard
                label="Avg Price & GST"
                value={formatInr(menuItemStats.avgPrice)}
                subtext={`Incl. GST ${menuItemStats.taxIncl} · Excl. GST ${menuItemStats.taxExcl} · Variants ${menuItemStats.withVariants}`}
                icon={<Tag className="w-4 h-4 text-amber-600" />}
              />
            </div>

            <DataTable
            title="Menu Items"
            subtitle="Product Wise GST (uses each item's Included / Excluded setting)"
            rows={filteredItems}
            rowKey={(it) => it.id}
            searchable
            searchPlaceholder="Search item name, SKU, or category..."
            searchAccessor={(it) => `${it.name} ${it.sku || ''} ${it.category_name || ''} ${it.kitchen_station || ''}`}
            toolbarRight={
              <div className="flex flex-wrap gap-2">
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={stationFilter}
                  onChange={(e) => setStationFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="">All Stations</option>
                  {stationFilterOptions.map((stName) => (
                    <option key={stName} value={stName}>
                      {stName}
                    </option>
                  ))}
                </select>
                <select
                  value={foodFilter}
                  onChange={(e) => setFoodFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="">All Types</option>
                  <option value="veg">Veg</option>
                  <option value="non_veg">Non-Veg</option>
                  <option value="egg">Egg</option>
                </select>
                <select
                  value={gstFilter}
                  onChange={(e) => setGstFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
                >
                  <option value="">GST: All</option>
                  <option value="inclusive">GST Included</option>
                  <option value="exclusive">GST Excluded</option>
                </select>
              </div>
            }
            emptyTitle="No menu items found"
            emptyDescription="Create categories and add items to build your menu."
            columns={[
              {
                key: 'item',
                header: 'Menu Item',
                sortValue: (it) => it.name,
                render: (it) => (
                  <div className="flex items-center gap-3 min-w-[210px]">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 shrink-0 overflow-hidden flex items-center justify-center">
                      {it.image_url ? (
                        <img src={resolveAssetUrl(it.image_url)} alt={it.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[10px] text-slate-400">No img</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`w-3.5 h-3.5 border-2 rounded-sm flex items-center justify-center shrink-0 ${FOOD_TYPE_STYLE[it.food_type] || ''}`}>
                          <span className="w-1.5 h-1.5 rounded-full bg-current" />
                        </span>
                        <span className="font-bold text-slate-900 truncate">{it.name}</span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono">
                        {it.sku ? `SKU: ${it.sku}` : 'No SKU'}
                      </div>
                    </div>
                  </div>
                )
              },
              {
                key: 'category',
                header: 'Category & Station',
                sortValue: (it) => it.category_name,
                render: (it) => (
                  <div>
                    <div className="font-semibold text-slate-800">{it.category_name}</div>
                    <div className="text-xs text-slate-500">{it.kitchen_station}</div>
                  </div>
                )
              },
              {
                key: 'price',
                header: 'Price & Variants',
                align: 'right',
                sortValue: (it) => Number(it.base_price),
                render: (it) => (
                  <div>
                    <div className="font-bold text-slate-900">{formatInr(it.base_price)}</div>
                    {it.variants?.length > 0 && (
                      <div className="text-[11px] text-slate-500">
                        {it.variants.map((v: any) => `${v.name}: ₹${v.price}`).join(' · ')}
                      </div>
                    )}
                  </div>
                )
              },
              {
                key: 'gst',
                header: 'GST',
                sortValue: (it) => Number(it.tax_rate_percent),
                render: (it) => (
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="font-semibold text-slate-800">{it.tax_rate_percent}%</span>
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => toggleTaxInclusive(it)}
                      title={canManage ? 'Click to toggle GST Included / Excluded for this item' : undefined}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border transition ${
                        it.tax_inclusive
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
                      } disabled:cursor-default`}
                    >
                      {it.tax_inclusive ? 'Incl. GST' : 'Excl. GST'}
                    </button>
                  </div>
                )
              },
              {
                key: 'stock',
                header: 'Availability',
                sortValue: (it) => it.is_available,
                render: (it) => (
                  <button
                    type="button"
                    onClick={() => toggleAvailability(it)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                      it.is_available
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-red-100 text-red-700 hover:bg-red-200'
                    }`}
                  >
                    {it.is_available ? 'Available' : 'Out of Stock'}
                  </button>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (it) =>
                  canManage ? (
                    <RowActionsMenu
                      label={`Actions for ${it.name}`}
                      items={[
                        {
                          key: 'edit',
                          label: 'Edit Item',
                          icon: <Edit2 className="w-3.5 h-3.5" />,
                          onClick: () => navigate(`/app/menu/${it.id}/edit`)
                        },
                        {
                          key: 'upload',
                          label: it.image_url ? 'Change Image' : 'Upload Image',
                          icon: <Upload className="w-3.5 h-3.5" />,
                          onClick: () => {
                            pendingImageItemIdRef.current = it.id;
                            imageInputRef.current?.click();
                          }
                        },
                        {
                          key: 'stock',
                          label: it.is_available ? 'Mark Out of Stock' : 'Mark Available',
                          icon: <Power className="w-3.5 h-3.5" />,
                          onClick: () => toggleAvailability(it)
                        },
                        {
                          key: 'delete',
                          label: 'Archive Item',
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          variant: 'danger',
                          dividerBefore: true,
                          onClick: () => setDeleteEntity({ kind: 'item', id: it.id, name: it.name })
                        }
                      ]}
                    />
                  ) : null
              }
            ]}
          />
          </div>
        ) : tab === 'categories' ? (
          <DataTable
            title="Menu Categories"
            subtitle="Organize your menu into sections like Starters, Main Course, Beverages"
            rows={categories}
            rowKey={(c) => c.id}
            searchable
            searchPlaceholder="Search categories..."
            searchAccessor={(c) => `${c.name} ${c.description || ''}`}
            emptyTitle="No categories yet"
            emptyDescription="Click 'Add Category' above to create your first menu category."
            columns={[
              {
                key: 'name',
                header: 'Category Name',
                sortValue: (c) => c.name,
                render: (c) => <span className="font-bold text-slate-900">{c.name}</span>
              },
              {
                key: 'desc',
                header: 'Description',
                render: (c) => <span className="text-xs text-slate-500">{c.description || '—'}</span>
              },
              {
                key: 'items',
                header: 'Items',
                align: 'center',
                sortValue: (c) => Number(c.item_count || 0),
                render: (c) => (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold tabular-nums">
                    {c.item_count} item(s)
                  </span>
                )
              },
              {
                key: 'status',
                header: 'Status',
                align: 'center',
                sortValue: (c) => (c.is_active ? 1 : 0),
                render: (c) =>
                  canManage ? (
                    <button
                      type="button"
                      onClick={() => handleToggleCategoryActive(c)}
                      title={c.is_active ? 'Active — click to mark Inactive' : 'Inactive — click to mark Active'}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition ${
                        c.is_active
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          c.is_active ? 'bg-emerald-600' : 'bg-slate-500'
                        }`}
                      />
                      {c.is_active ? 'Active' : 'Inactive'}
                    </button>
                  ) : (
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
                        c.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {c.is_active ? 'Active' : 'Inactive'}
                    </span>
                  )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (c) =>
                  canManage ? (
                    <RowActionsMenu
                      label={`Actions for ${c.name}`}
                      items={[
                        {
                          key: 'edit',
                          label: 'Edit Category',
                          icon: <Edit2 className="w-3.5 h-3.5" />,
                          onClick: () => openEditCategoryModal(c)
                        },
                        {
                          key: 'toggle',
                          label: c.is_active ? 'Mark Inactive' : 'Mark Active',
                          icon: <Power className="w-3.5 h-3.5" />,
                          onClick: () => handleToggleCategoryActive(c)
                        },
                        {
                          key: 'delete',
                          label: 'Delete Category',
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          variant: 'danger',
                          dividerBefore: true,
                          onClick: () => openDeleteCategoryModal(c)
                        }
                      ]}
                    />
                  ) : null
              }
            ]}
          />
        ) : tab === 'stations' ? (
          <DataTable
            title="Kitchen Stations"
            subtitle="Route KOT tickets to dedicated kitchen counters; Main Kitchen is configured by default"
            rows={kitchenStations}
            rowKey={(st) => st.id}
            searchable
            searchPlaceholder="Search station name..."
            searchAccessor={(st) => `${st.name} ${st.description || ''}`}
            emptyTitle="No custom kitchen stations"
            emptyDescription="Main Kitchen is always available by default. Click Add Kitchen Station to create Tandoor, Bar, or Bakery stations."
            columns={[
              {
                key: 'name',
                header: 'Station Name',
                sortValue: (st) => st.name,
                render: (st) => (
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      <ChefHat className="w-4 h-4 text-orange-600" />
                      <span>{st.name}</span>
                      {st.is_default && (
                        <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-bold">
                          Default
                        </span>
                      )}
                    </div>
                    {st.description && (
                      <div className="text-xs text-slate-500 mt-0.5">{st.description}</div>
                    )}
                  </div>
                )
              },
              {
                key: 'items',
                header: 'Assigned Items',
                align: 'center',
                sortValue: (st) => Number(st.item_count || 0),
                render: (st) => (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold tabular-nums">
                    {st.item_count || 0} item(s)
                  </span>
                )
              },
              {
                key: 'status',
                header: 'Status',
                render: (st) => (
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
                      st.is_active !== false
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {st.is_active !== false ? 'Active' : 'Inactive'}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (st) =>
                  canManage ? (
                    <RowActionsMenu
                      label={`Actions for ${st.name}`}
                      items={[
                        {
                          key: 'edit',
                          label: 'Edit Station',
                          icon: <Edit2 className="w-3.5 h-3.5" />,
                          onClick: () => openEditStationModal(st)
                        },
                        ...(!st.is_default
                          ? [
                              {
                                key: 'delete',
                                label: 'Delete Station',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger' as const,
                                dividerBefore: true,
                                onClick: () =>
                                  setDeleteEntity({ kind: 'station', id: st.id, name: st.name })
                              }
                            ]
                          : [])
                      ]}
                    />
                  ) : null
              }
            ]}
          />
        ) : (
          <DataTable
            title="Modifiers & Add-ons"
            rows={modifiers}
            rowKey={(m) => m.id}
            searchable
            searchPlaceholder="Search modifier groups or options..."
            searchAccessor={(m) => `${m.name} ${(m.options || []).map((o: any) => o.name).join(' ')}`}
            columns={[
              {
                key: 'name',
                header: 'Modifier Group',
                sortValue: (m) => m.name,
                render: (m) => <span className="font-bold text-slate-900">{m.name}</span>
              },
              {
                key: 'type',
                header: 'Selection Type',
                sortValue: (m) => m.selection_type,
                render: (m) => (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 capitalize">
                    {m.selection_type}
                  </span>
                )
              },
              {
                key: 'options',
                header: 'Options',
                render: (m) => (
                  <div className="flex flex-wrap gap-1.5">
                    {(m.options || []).map((opt: any) => (
                      <span key={opt.id} className="px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-900 text-xs font-medium border border-orange-100">
                        {opt.name} {Number(opt.price_delta) > 0 ? `+₹${opt.price_delta}` : ''}
                      </span>
                    ))}
                  </div>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (m) =>
                  canManage ? (
                    <RowActionsMenu
                      label={`Actions for ${m.name}`}
                      items={[
                        {
                          key: 'delete',
                          label: 'Archive Modifier Group',
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          variant: 'danger',
                          onClick: () => setDeleteEntity({ kind: 'modifier', id: m.id, name: m.name })
                        }
                      ]}
                    />
                  ) : null
              }
            ]}
          />
        )}
      </div>

      {/* Shared hidden image upload input triggered from item row menu */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const itemId = pendingImageItemIdRef.current;
          e.target.value = '';
          pendingImageItemIdRef.current = null;
          if (!f || !itemId) return;
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) {
            showToast('Please select a PNG, JPG, or WEBP image', 'error');
            return;
          }
          setCropTarget({ itemId, file: f });
        }}
      />

      {/* Item Modal */}
      {/* Modifier Modal */}
      <Modal isOpen={modModalOpen} onClose={() => setModModalOpen(false)} title="Create Modifier Group">
        <form onSubmit={handleSaveModifier} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Group Name *</label>
              <input
                type="text"
                required
                value={modForm.name}
                onChange={(e) => setModForm({ ...modForm, name: e.target.value })}
                placeholder="e.g. Extra Toppings"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Selection Type</label>
              <select
                value={modForm.selectionType}
                onChange={(e) => setModForm({ ...modForm, selectionType: e.target.value as any })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="multiple">Multiple Choice</option>
                <option value="single">Single Choice</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium">Options</span>
              <button
                type="button"
                onClick={() =>
                  setModForm((f) => ({ ...f, options: [...f.options, { name: '', priceDelta: '0' }] }))
                }
                className="text-xs font-semibold text-orange-600"
              >
                + Add Option
              </button>
            </div>
            {modForm.options.map((opt, i) => (
              <div key={i} className="flex gap-2">
                <input
                  type="text"
                  required
                  placeholder="Option name"
                  value={opt.name}
                  onChange={(e) => {
                    const copy = [...modForm.options];
                    copy[i].name = e.target.value;
                    setModForm({ ...modForm, options: copy });
                  }}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Extra ₹"
                  value={opt.priceDelta}
                  onChange={(e) => {
                    const copy = [...modForm.options];
                    copy[i].priceDelta = e.target.value;
                    setModForm({ ...modForm, options: copy });
                  }}
                  className="w-28 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setModModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
              Create Group
            </button>
          </div>
        </form>
      </Modal>

      {/* CSV Upload Modal */}
      <Modal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="Bulk Upload Menu Items (CSV)"
        size="lg"
      >
        <form onSubmit={handleImportCsv} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 space-y-1">
              <div className="font-bold text-slate-900">CSV Format Instructions</div>
              <div>
                Required columns: <code className="font-mono text-orange-700">name, category, price</code>
              </div>
              <div>
                Optional: <code className="font-mono">food_type (veg/non_veg/egg), gst_percent, tax_inclusive, sku, kitchen_station, description, available</code>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Download className="w-3.5 h-3.5" /> Sample Template
            </button>
          </div>

          <label className="block rounded-2xl border-2 border-dashed border-slate-300 hover:border-orange-400 bg-white p-5 text-center cursor-pointer transition-colors">
            <FileSpreadsheet className="w-8 h-8 text-orange-600 mx-auto mb-2" />
            <div className="text-sm font-bold text-slate-900">
              {csvFile ? csvFile.name : 'Click to choose a .csv file'}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {csvFile
                ? `${csvTotalDetected} item row(s) detected · ${(csvFile.size / 1024).toFixed(1)} KB`
                : 'Max 500 items per upload · Missing categories are auto-created'}
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileChange}
              className="hidden"
            />
          </label>

          <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700">
            <input
              type="checkbox"
              checked={csvUpdateExisting}
              onChange={(e) => setCsvUpdateExisting(e.target.checked)}
            />
            <span>Update existing items if SKU or Name + Category already matches</span>
          </label>

          {csvPreviewHeaders.length > 0 && csvPreviewRows.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Preview (First {csvPreviewRows.length} of {csvTotalDetected} rows)
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      {csvPreviewHeaders.map((h, i) => (
                        <th key={i} className="px-3 py-2 text-left font-bold text-slate-600 whitespace-nowrap">
                          {h || `Col ${i + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {csvPreviewRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {csvPreviewHeaders.map((_, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                            {row[cIdx] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {csvResult && (
            <div
              className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                csvResult.errors.length === 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {csvResult.errors.length === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>
                  Processed {csvResult.totalRows} rows: {csvResult.created} created · {csvResult.updated} updated · {csvResult.skipped} skipped · {csvResult.categoriesCreated} new categories
                </span>
              </div>

              {csvResult.errors.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg bg-white/80 border border-amber-200 divide-y divide-amber-100">
                  {csvResult.errors.map((err, i) => (
                    <div key={i} className="px-3 py-1.5 text-red-700">
                      <strong>Row {err.row}</strong> ({err.name}): {err.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCsvModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!csvFile || csvImporting}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {csvImporting ? 'Importing...' : 'Import CSV'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Category Modal */}
      <Modal
        isOpen={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCategory ? 'Edit Category' : 'Add Category'}
        size="sm"
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Category Name *</label>
            <input
              type="text"
              required
              autoFocus
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. South Indian, Starters, Beverages"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Short Description (optional)
            </label>
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Brief description shown in menu catalog"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Display Order</label>
            <input
              type="number"
              min="0"
              value={catSortOrder}
              onChange={(e) => setCatSortOrder(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={catIsActive}
              onChange={(e) => setCatIsActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Active (visible in POS terminal)</span>
          </label>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={catSubmitting}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {catSubmitting
                ? 'Saving...'
                : editingCategory
                ? 'Save Category'
                : 'Add Category'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Category Options Modal */}
      <Modal
        isOpen={Boolean(deleteCatTarget)}
        onClose={() => setDeleteCatTarget(null)}
        title={`Delete Category — ${deleteCatTarget?.name || ''}`}
        size="md"
      >
        {deleteCatTarget && (() => {
          const itemCount = Number(deleteCatTarget.item_count || 0);
          const otherCategories = categories.filter((c) => c.id !== deleteCatTarget.id);
          return (
            <form onSubmit={handleConfirmDeleteCategory} className="space-y-4 text-sm">
              {itemCount === 0 ? (
                <p className="text-slate-600">
                  Are you sure you want to delete category <strong>{deleteCatTarget.name}</strong>? This category currently has no menu items.
                </p>
              ) : (
                <>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>{deleteCatTarget.name}</strong> has <strong>{itemCount}</strong> menu item(s). Choose what should happen to those menu items before deleting this category:
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <label
                      className={`block rounded-xl border p-3.5 transition ${
                        otherCategories.length === 0
                          ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50'
                          : deleteItemAction === 'move'
                          ? 'border-orange-500 bg-orange-50/50 cursor-pointer'
                          : 'border-slate-200 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="radio"
                          name="deleteCatOption"
                          disabled={otherCategories.length === 0}
                          checked={deleteItemAction === 'move'}
                          onChange={() => setDeleteItemAction('move')}
                          className="mt-1"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <ArrowRightLeft className="w-3.5 h-3.5 text-orange-600" />
                            <span>Switch items to another category</span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {otherCategories.length === 0
                              ? 'No other category available. Create another category first or choose Delete Menu Items below.'
                              : `Move all ${itemCount} item(s) to another category cleanly.`}
                          </div>
                          {otherCategories.length > 0 && deleteItemAction === 'move' && (
                            <select
                              value={deleteTargetCategoryId}
                              onChange={(e) => setDeleteTargetCategoryId(e.target.value)}
                              className="mt-2.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                            >
                              {otherCategories.map((oc) => (
                                <option key={oc.id} value={oc.id}>
                                  {oc.name} ({oc.is_active ? 'Active' : 'Inactive'})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </label>

                    <label
                      className={`block rounded-xl border p-3.5 cursor-pointer transition ${
                        deleteItemAction === 'delete'
                          ? 'border-red-500 bg-red-50/50'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="radio"
                          name="deleteCatOption"
                          checked={deleteItemAction === 'delete'}
                          onChange={() => setDeleteItemAction('delete')}
                          className="mt-1"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-red-700 flex items-center gap-1.5">
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete category & all {itemCount} menu item(s)</span>
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            Removes all items in this category from the active menu (past orders and invoices are preserved).
                          </div>
                        </div>
                      </div>
                    </label>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeleteCatTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleteCatSubmitting || (itemCount > 0 && deleteItemAction === 'move' && !deleteTargetCategoryId)}
                  className="px-5 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
                >
                  {deleteCatSubmitting
                    ? 'Processing...'
                    : itemCount === 0
                    ? 'Delete Category'
                    : deleteItemAction === 'move'
                    ? 'Switch Items & Delete Category'
                    : 'Delete Category & Items'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      <ImageCropResizeModal
        file={cropTarget?.file || null}
        title="Crop & Resize Item Photo (1:1)"
        subtitle="Frame your menu item cleanly in a 1:1 square and pick the output resolution."
        confirmLabel="Crop & Upload"
        defaultFitMode="cover"
        defaultBgColor="transparent"
        defaultOutputSize={800}
        onCancel={() => setCropTarget(null)}
        onConfirm={(croppedFile) => {
          const targetId = cropTarget?.itemId;
          setCropTarget(null);
          if (targetId) {
            void handleItemImageUpload(targetId, croppedFile);
          }
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteEntity)}
        onClose={() => setDeleteEntity(null)}
        onConfirm={handleConfirmDeleteEntity}
        loading={deletingEntity}
        title={
          deleteEntity?.kind === 'modifier'
            ? 'Delete Modifier Group'
            : deleteEntity?.kind === 'station'
            ? 'Delete Kitchen Station'
            : 'Delete / Archive Menu Item'
        }
        confirmLabel={
          deleteEntity?.kind === 'modifier'
            ? 'Yes, Delete Group'
            : deleteEntity?.kind === 'station'
            ? 'Yes, Delete Station'
            : 'Yes, Archive Item'
        }
        description={
          deleteEntity ? (
            deleteEntity.kind === 'station' ? (
              <>
                Delete kitchen station <strong>{deleteEntity.name}</strong>? Any menu items assigned to this station will move back to <strong>Main Kitchen</strong>.
              </>
            ) : (
              <>
                Are you sure you want to remove <strong>{deleteEntity.name}</strong> from your active POS menu?
              </>
            )
          ) : null
        }
      />

      <Modal
        isOpen={stationModalOpen}
        onClose={() => !stationSubmitting && setStationModalOpen(false)}
        title={editingStation ? 'Edit Kitchen Station' : 'Add Kitchen Station'}
        size="sm"
      >
        <form onSubmit={handleSaveStation} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Station Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={80}
              disabled={Boolean(editingStation?.is_default)}
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              placeholder="e.g. Tandoor, Chinese & Wok, Beverage Bar"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Description <span className="text-xs text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              maxLength={240}
              value={stationDesc}
              onChange={(e) => setStationDesc(e.target.value)}
              placeholder="Optional station counter notes"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          {!editingStation?.is_default && (
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={stationIsActive}
                onChange={(e) => setStationIsActive(e.target.checked)}
              />
              <span>Active on Menu & KOT routing</span>
            </label>
          )}
          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={stationSubmitting}
              onClick={() => setStationModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={stationSubmitting}
              className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-60"
            >
              {stationSubmitting ? 'Saving...' : editingStation ? 'Save Station' : 'Add Station'}
            </button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}
