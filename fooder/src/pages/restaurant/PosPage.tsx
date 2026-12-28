import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ChefHat,
  Receipt,
  ArrowRightLeft,
  XCircle,
  Tag,
  Ticket,
  ArrowLeft,
  Users,
  ShoppingCart,
  ShoppingBag,
  Truck,
  RefreshCw,
  X,
  Loader2,
  User,
  UserPlus,
  Phone,
  Ban,
  Lock,
  Unlock,
  PauseCircle,
  Clock,
  Banknote,
  SlidersHorizontal
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Modal } from '../../components/ui/Modal';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Select } from '../../components/ui/Select';
import { ResizeHandle, useResizablePanel } from '../../components/ui/Resizable';
import {
  PosMenuGridSkeleton,
  PosTerminalSkeleton,
  PosTicketSkeleton
} from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import { computeDisplayBillTotals, formatDateTimeIst, formatInr } from '../../utils/format';
import { usePlatformCapabilities } from '../../utils/platform';
import { PrintPreviewModal, type PrintDocType } from '../../components/print/PrintTemplates';
import { RecordPaymentModal } from '../../components/orders/RecordPaymentModal';
import { DiscountModal } from '../../components/orders/DiscountModal';
import { ORDER_STATUS_STYLE } from '../../components/orders/RefundModal';
import { CancelOrderModal } from '../../components/orders/CancelOrderModal';
import { PosCustomerModal, getCustomerTagClass, parseCustomerTags } from '../../components/pos/PosCustomerModal';
import { PosTransferMergeModal } from '../../components/pos/PosTransferMergeModal';
import { PosItemModal, type PosAddItemPayload } from '../../components/pos/PosItemModal';
import type { BillingSettingsConfig } from '../../types/api';

type PosPendingOp =
  | {
      opId: string;
      type: 'add';
      tempId: string;
      menuItemId: string;
      previewItem: any;
    }
  | {
      opId: string;
      type: 'qty';
      itemId: string;
      nextQty: number;
    }
  | {
      opId: string;
      type: 'remove';
      itemId: string;
    };

interface DraftLineItem {
  clientLineId: string;
  menuItemId: string;
  variantId: string | null;
  modifierOptionIds: string[];
  quantity: number;
  customUnitPrice: number | null;
  itemNotes: string | null;
  itemName: string;
  variantName: string | null;
  unitPrice: number;
  modifiersUnitTotal: number;
  modifiers: Array<{ id: string; modifier_name: string; option_name: string; price_delta: number }>;
  taxRatePercent: number;
  taxInclusive: boolean;
}

interface LocalDraftState {
  id: string | null;
  orderType: 'dine_in' | 'takeaway' | 'delivery';
  tableId: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  deliveryAddress: string;
  customerTags: string;
  orderNotes: string;
  taxMode: 'cgst_sgst' | 'igst';
  discountType: 'none' | 'percent' | 'fixed';
  discountValue: number;
  discountReason: string | null;
  serviceChargeOverride: boolean | null;
  serviceChargePercentOverride: number | null;
  packagingChargeOverride: number | null;
  deliveryChargeOverride: number | null;
  items: DraftLineItem[];
}

function makeClientLineId() {
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeCheckoutIdempKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `chk-${crypto.randomUUID()}`;
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function hydrateLocalDraftFromServer(srv: any, fallbackTaxMode: 'cgst_sgst' | 'igst' = 'cgst_sgst'): LocalDraftState {
  const rawItems = Array.isArray(srv?.items) ? srv.items : [];
  return {
    id: srv?.id || null,
    orderType: srv?.order_type || 'dine_in',
    tableId: srv?.table_id || null,
    customerId: srv?.customer_id || '',
    customerName: srv?.customer_name || '',
    customerPhone: srv?.customer_phone || '',
    customerGstin: srv?.customer_gstin || '',
    deliveryAddress: srv?.delivery_address || '',
    customerTags: srv?.customer_tags || '',
    orderNotes: srv?.order_notes || '',
    taxMode: srv?.tax_mode === 'igst' ? 'igst' : fallbackTaxMode,
    discountType:
      srv?.discount_type === 'percent' || srv?.discount_type === 'fixed' ? srv.discount_type : 'none',
    discountValue: Number(srv?.discount_value || 0),
    discountReason: srv?.discount_reason || null,
    serviceChargeOverride:
      srv?.service_charge_override === true || srv?.service_charge_override === false
        ? srv.service_charge_override
        : null,
    serviceChargePercentOverride:
      srv?.service_charge_percent_override !== null &&
      srv?.service_charge_percent_override !== undefined
        ? Number(srv.service_charge_percent_override)
        : null,
    packagingChargeOverride:
      srv?.packaging_charge_override !== null && srv?.packaging_charge_override !== undefined
        ? Number(srv.packaging_charge_override)
        : null,
    deliveryChargeOverride:
      srv?.delivery_charge_override !== null && srv?.delivery_charge_override !== undefined
        ? Number(srv.delivery_charge_override)
        : null,
    items: rawItems.map((it: any) => ({
      clientLineId: it.id || makeClientLineId(),
      menuItemId: it.menu_item_id,
      variantId: it.variant_id || null,
      modifierOptionIds: Array.isArray(it.modifiers) ? it.modifiers.map((m: any) => m.id).filter(Boolean) : [],
      quantity: Number(it.quantity || 1),
      customUnitPrice: null,
      itemNotes: it.item_notes || null,
      itemName: it.item_name_snapshot,
      variantName: it.variant_name_snapshot || null,
      unitPrice: Number(it.unit_price || 0),
      modifiersUnitTotal: Number(it.modifiers_unit_total || 0),
      modifiers: Array.isArray(it.modifiers) ? it.modifiers : [],
      taxRatePercent: Number(it.tax_rate_percent || 0),
      taxInclusive: Boolean(it.tax_inclusive)
    }))
  };
}

function getInitialPosWorkspace() {
  const cats = api.peek<any[]>('/menu/categories?activeOnly=true');
  const items = api.peek<any[]>('/menu/items?available=true');
  const tbls = api.peek<any[]>('/tables');
  const activeOrds = api.peek<{ items: any[] }>('/orders?activeOnly=true&limit=100');
  const draftsPeek = api.peek<any[]>('/pos-drafts');
  const heldOrds = api.peek<{ items: any[] }>('/orders?heldOnly=true&limit=100');
  const takeawayRes = api.peek<{ items: any[]; total?: number }>('/orders?orderType=takeaway&activeOnly=true&limit=100');
  const deliveryRes = api.peek<{ items: any[]; total?: number }>('/orders?orderType=delivery&activeOnly=true&limit=100');
  const custs = api.peek<{ items: any[]; total?: number }>('/customers?status=active&limit=40');

  const takeawayItems = takeawayRes?.items || [];
  const deliveryItems = deliveryRes?.items || [];
  const combinedTd = [...takeawayItems, ...deliveryItems].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const takeawayCount = Number(takeawayRes?.total ?? takeawayItems.length);
  const deliveryCount = Number(deliveryRes?.total ?? deliveryItems.length);

  return {
    ready: Boolean(cats && items && tbls),
    categories: cats || [],
    menuItems: items || [],
    tables: tbls || [],
    activeOrders: activeOrds?.items || [],
    posDrafts: draftsPeek || [],
    heldOrders: heldOrds?.items || [],
    tdOrders: combinedTd,
    tdSummary: {
      totalOrders: takeawayCount + deliveryCount,
      takeawayOrders: takeawayCount,
      deliveryOrders: deliveryCount
    },
    customers: custs?.items || [],
    totalCustomers: Number(custs?.total ?? custs?.items?.length ?? 0)
  };
}

function getApplicableOrderCharges(
  order: any,
  billingSettings: BillingSettingsConfig | undefined | null
) {
  const orderType = order?.order_type || 'dine_in';
  const showService =
    (Boolean(billingSettings?.serviceChargeEnabled) &&
      (!billingSettings?.serviceChargeDineInOnly || orderType === 'dine_in')) ||
    order?.service_charge_override === true ||
    order?.service_charge_override === false ||
    (order?.service_charge_percent_override !== null &&
      order?.service_charge_percent_override !== undefined);
  const showPackaging =
    (Boolean(billingSettings?.packagingChargeEnabled) &&
      (billingSettings?.packagingChargeApplyTo === 'all' ||
        orderType === 'takeaway' ||
        orderType === 'delivery')) ||
    (order?.packaging_charge_override !== null &&
      order?.packaging_charge_override !== undefined);
  const showDelivery =
    orderType === 'delivery' &&
    (Boolean(billingSettings?.deliveryChargeEnabled) ||
      (order?.delivery_charge_override !== null &&
        order?.delivery_charge_override !== undefined));

  const tags: string[] = [];
  if (showPackaging) tags.push('Pkg');
  if (showDelivery) tags.push('Del');
  if (showService) tags.push('Svc');

  return {
    orderType,
    showService,
    showPackaging,
    showDelivery,
    tags,
    hasAny: tags.length > 0
  };
}

export function PosPage() {
  const navigate = useNavigate();
  const { session, publicConfig, hasPermission } = useAuth();
  const { showToast } = useToast();
  const posSettings = session?.tenant?.posSettings;
  const billingSettings = session?.tenant?.billingSettings;
  const platformCaps = usePlatformCapabilities();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const floorSplitRef = useRef<HTMLDivElement>(null);
  const floorResize = useResizablePanel({
    storageKey: 'pos-floor-split-pct',
    defaultSize: 64,
    min: 42,
    max: 78,
    direction: 'right',
    unit: 'percent',
    containerRef: floorSplitRef
  });
  const categoryResize = useResizablePanel({
    storageKey: 'pos-category-width',
    defaultSize: 196,
    min: 156,
    max: 340,
    direction: 'right'
  });
  const orderRequestSeqRef = useRef(0);
  const orderSessionRef = useRef(0);
  const sessionCommittedRef = useRef<{ sessionId: number; order: any | null }>({
    sessionId: 0,
    order: null
  });
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeSyncOpsRef = useRef(0);
  const activeDraftRef = useRef<LocalDraftState | null>(null);
  const draftSyncTimerRef = useRef<number | null>(null);
  const draftVersionRef = useRef(0);
  const checkoutKeyRef = useRef<string | null>(null);

  const [initialWarm] = useState(getInitialPosWorkspace);
  const [loading, setLoading] = useState(!initialWarm.ready);
  const [refreshing, setRefreshing] = useState(false);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderLoadError, setOrderLoadError] = useState<{ orderId: string; message: string } | null>(null);
  const [pendingOrderLabel, setPendingOrderLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState<'kot' | 'bill' | null>(null);

  const [categories, setCategories] = useState<any[]>(initialWarm.categories);
  const [menuItems, setMenuItems] = useState<any[]>(initialWarm.menuItems);
  const [tables, setTables] = useState<any[]>(initialWarm.tables);
  const [activeOrders, setActiveOrders] = useState<any[]>(initialWarm.activeOrders);
  const [posDrafts, setPosDrafts] = useState<any[]>(initialWarm.posDrafts);
  const [heldOrders, setHeldOrders] = useState<any[]>(initialWarm.heldOrders);
  const [collectingOrderId, setCollectingOrderId] = useState<string | null>(null);
  const [tdOrders, setTdOrders] = useState<any[]>(initialWarm.tdOrders);
  const [tdSummary, setTdSummary] = useState(initialWarm.tdSummary);
  const [tdFilter, setTdFilter] = useState<'all' | 'takeaway' | 'delivery' | 'hold'>('all');
  const [tdSearch, setTdSearch] = useState('');
  const [customers, setCustomers] = useState<any[]>(initialWarm.customers);
  const [totalCustomers, setTotalCustomers] = useState<number>(initialWarm.totalCustomers);

  const [committedOrder, setCommittedOrderState] = useState<any>(null);
  const [activeDraft, setActiveDraftState] = useState<LocalDraftState | null>(null);
  const [draftSaveState, setDraftSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [deleteDraftTarget, setDeleteDraftTarget] = useState<any>(null);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const [pendingOps, setPendingOps] = useState<PosPendingOp[]>([]);
  const [syncingCount, setSyncingCount] = useState(0);
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
    () => posSettings?.defaultOrderType || 'dine_in'
  );
  const [posView, setPosView] = useState<'tables' | 'menu'>(() =>
    posSettings?.defaultLandingView === 'menu' &&
    (posSettings?.defaultOrderType || 'dine_in') !== 'dine_in'
      ? 'menu'
      : 'tables'
  );
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerTags, setCustomerTags] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Customer Picker / Edit Modal in POS
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSaving, setCustomerSaving] = useState(false);
  const [custForm, setCustForm] = useState({
    customerId: '',
    customerName: '',
    customerPhone: '',
    customerGstin: '',
    deliveryAddress: '',
    customerTags: '',
    orderNotes: ''
  });

  const [catFilter, setCatFilter] = useState('');
  const [stationFilter, setStationFilter] = useState('');
  const [foodFilter, setFoodFilter] = useState('');
  const [search, setSearch] = useState('');
  const [floorFilter, setFloorFilter] = useState('');

  // Item customization / quantity / price override modal
  const [customizingItem, setCustomizingItem] = useState<any>(null);

  // Discount Modal
  const [discountModalOpen, setDiscountModalOpen] = useState(false);

  // Order Charges Override Modal (Service, Packaging & Delivery)
  const [chargesModalOpen, setChargesModalOpen] = useState(false);
  const [chargesSaving, setChargesSaving] = useState(false);
  const [chargeForm, setChargeForm] = useState<{
    servicePercentOverride: string;
    packagingOverride: string;
    deliveryOverride: string;
  }>({ servicePercentOverride: '', packagingOverride: '', deliveryOverride: '' });
  const [chargeErrors, setChargeErrors] = useState<{
    service?: string;
    packaging?: string;
    delivery?: string;
  }>({});

  // Transfer / Merge Table Modal
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferTargetTableId, setTransferTargetTableId] = useState('');
  const [mergeSourceOrderId, setMergeSourceOrderId] = useState('');

  // Cancel Order Modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);

  // Void kitchen-sent item Modal & Unsent item remove confirm dialog
  const [voidItemTarget, setVoidItemTarget] = useState<any>(null);
  const [voidItemReason, setVoidItemReason] = useState('');
  const [removeItemTarget, setRemoveItemTarget] = useState<any>(null);

  // Payment Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<any>(null);

  // Print Modal
  const [printState, setPrintState] = useState<{ open: boolean; type: PrintDocType; data: any }>({
    open: false,
    type: 'invoice',
    data: null
  });

  const setSelectedOrder = (order: any | null) => {
    sessionCommittedRef.current = {
      sessionId: orderSessionRef.current,
      order
    };
    setCommittedOrderState(order);
    if (order) {
      if (draftSyncTimerRef.current !== null) {
        window.clearTimeout(draftSyncTimerRef.current);
        draftSyncTimerRef.current = null;
      }
      activeDraftRef.current = null;
      setActiveDraftState(null);
      setDraftSaveState('idle');
    }
  };

  const setLocalDraft = (draft: LocalDraftState | null) => {
    activeDraftRef.current = draft;
    setActiveDraftState(draft);
    if (!draft) {
      setDraftSaveState('idle');
    }
  };

  const resetOrderSession = (initialOrder: any | null = null, initialDraft: LocalDraftState | null = null) => {
    if (draftSyncTimerRef.current !== null) {
      window.clearTimeout(draftSyncTimerRef.current);
      draftSyncTimerRef.current = null;
    }
    const sid = ++orderSessionRef.current;
    draftVersionRef.current += 1;
    checkoutKeyRef.current = null;
    sessionCommittedRef.current = { sessionId: sid, order: initialOrder };
    setCommittedOrderState(initialOrder);
    setLocalDraft(initialOrder ? null : initialDraft);
    setPendingOps([]);
    return sid;
  };

  const syncTempDraftToServer = async (sessionId: number, version: number, snapshot: LocalDraftState) => {
    if (orderSessionRef.current !== sessionId || sessionCommittedRef.current.order) return;
    const hasContent =
      snapshot.items.length > 0 ||
      Boolean(snapshot.customerId || snapshot.customerName.trim() || snapshot.customerPhone.trim() || snapshot.orderNotes.trim() || snapshot.deliveryAddress.trim()) ||
      (snapshot.discountType !== 'none' && snapshot.discountValue > 0);

    setDraftSaveState('saving');
    try {
      if (!hasContent) {
        if (snapshot.id) {
          await api.delete(`/pos-drafts/${snapshot.id}`);
          setPosDrafts((prev) => prev.filter((d) => d.id !== snapshot.id));
        }
        if (orderSessionRef.current === sessionId && activeDraftRef.current && draftVersionRef.current === version) {
          const cleared = { ...activeDraftRef.current, id: null };
          activeDraftRef.current = cleared;
          setActiveDraftState(cleared);
          setDraftSaveState('idle');
        }
        return;
      }

      const saved = await api.put<any>('/pos-drafts', {
        id: snapshot.id || null,
        orderType: snapshot.orderType,
        tableId: snapshot.orderType === 'dine_in' ? snapshot.tableId : null,
        customerId: snapshot.customerId || null,
        customerName: snapshot.customerName.trim() || null,
        customerPhone: snapshot.customerPhone.trim() || null,
        customerGstin: snapshot.customerGstin.trim().toUpperCase() || null,
        deliveryAddress: snapshot.deliveryAddress.trim() || null,
        customerTags: snapshot.customerTags.trim() || null,
        orderNotes: snapshot.orderNotes.trim() || null,
        taxMode: snapshot.taxMode,
        discountType: snapshot.discountType,
        discountValue: snapshot.discountValue,
        discountReason: snapshot.discountReason,
        serviceChargeOverride: snapshot.serviceChargeOverride,
        serviceChargePercentOverride: snapshot.serviceChargePercentOverride,
        packagingChargeOverride: snapshot.packagingChargeOverride,
        deliveryChargeOverride: snapshot.deliveryChargeOverride,
        items: snapshot.items.map((it) => ({
          clientLineId: it.clientLineId,
          menuItemId: it.menuItemId,
          variantId: it.variantId,
          modifierOptionIds: it.modifierOptionIds,
          quantity: it.quantity,
          customUnitPrice: it.customUnitPrice,
          itemNotes: it.itemNotes
        }))
      });

      if (saved && saved.id) {
        setPosDrafts((prev) => {
          const others = prev.filter(
            (d) =>
              d.id !== saved.id &&
              !(saved.order_type === 'dine_in' && saved.table_id && d.table_id === saved.table_id)
          );
          return [saved, ...others];
        });
        if (orderSessionRef.current === sessionId && activeDraftRef.current && !sessionCommittedRef.current.order) {
          const updatedDraft = { ...activeDraftRef.current, id: saved.id };
          activeDraftRef.current = updatedDraft;
          setActiveDraftState(updatedDraft);
        }
      }
      if (orderSessionRef.current === sessionId) {
        setDraftSaveState('saved');
      }
    } catch {
      if (orderSessionRef.current === sessionId && !sessionCommittedRef.current.order) {
        setDraftSaveState('error');
      }
    }
  };

  const mutateActiveDraft = (
    updater: (cur: LocalDraftState) => LocalDraftState,
    immediate = false
  ) => {
    const cur: LocalDraftState = activeDraftRef.current || {
      id: null,
      orderType,
      tableId: orderType === 'dine_in' ? selectedTableId || null : null,
      customerId: selectedCustomerId,
      customerName,
      customerPhone,
      customerGstin,
      deliveryAddress,
      customerTags,
      orderNotes,
      taxMode: 'cgst_sgst',
      discountType: 'none',
      discountValue: 0,
      discountReason: null,
      serviceChargeOverride: null,
      serviceChargePercentOverride: null,
      packagingChargeOverride: null,
      deliveryChargeOverride: null,
      items: []
    };
    const next = updater(cur);
    const sid = orderSessionRef.current;
    const nextVersion = ++draftVersionRef.current;
    checkoutKeyRef.current = null;
    activeDraftRef.current = next;
    setActiveDraftState(next);

    if (draftSyncTimerRef.current !== null) {
      window.clearTimeout(draftSyncTimerRef.current);
      draftSyncTimerRef.current = null;
    }

    if (immediate) {
      void syncTempDraftToServer(sid, nextVersion, next);
    } else {
      draftSyncTimerRef.current = window.setTimeout(() => {
        draftSyncTimerRef.current = null;
        void syncTempDraftToServer(sid, nextVersion, next);
      }, 220);
    }
  };

  const isOrderSyncing = syncingCount > 0 || pendingOps.length > 0;
  const canChangePrice =
    hasPermission('pos:apply_discount') || Boolean(session?.roles.some((r) => r.slug === 'owner'));

  const enqueueOrderMutation = (fn: () => Promise<void>) => {
    activeSyncOpsRef.current += 1;
    setSyncingCount(activeSyncOpsRef.current);
    const nextTask = mutationQueueRef.current
      .catch(() => undefined)
      .then(fn)
      .finally(() => {
        activeSyncOpsRef.current = Math.max(0, activeSyncOpsRef.current - 1);
        setSyncingCount(activeSyncOpsRef.current);
        if (activeSyncOpsRef.current === 0) {
          void loadWorkspace(undefined, true);
        }
      });
    mutationQueueRef.current = nextTask;
    return nextTask;
  };

  const loadWorkspace = async (preserveOrderId?: string, silentError = false, forceRefresh = false) => {
    try {
      const liveOpts = forceRefresh ? { forceRefresh: true } : { staleTimeMs: 5_000 };
      const staticOpts = forceRefresh ? { forceRefresh: true } : undefined;
      const [cats, items, tbls, ords, draftsRes, heldRes, takeawayRes, deliveryRes, custs] = await Promise.all([
        api.get<any[]>('/menu/categories?activeOnly=true', staticOpts),
        api.get<any[]>('/menu/items?available=true', staticOpts),
        api.get<any[]>('/tables', liveOpts),
        api.get<{ items: any[] }>('/orders?activeOnly=true&limit=100', liveOpts),
        api.get<any[]>('/pos-drafts', liveOpts).catch(() => []),
        api.get<{ items: any[] }>('/orders?heldOnly=true&limit=100', liveOpts).catch(() => ({ items: [] })),
        api.get<{ items: any[]; total?: number }>('/orders?orderType=takeaway&activeOnly=true&limit=100', liveOpts),
        api.get<{ items: any[]; total?: number }>('/orders?orderType=delivery&activeOnly=true&limit=100', liveOpts),
        api.get<{ items: any[]; total?: number }>('/customers?status=active&limit=40', staticOpts).catch(() => ({
          items: [],
          total: 0
        }))
      ]);
      setCategories(cats);
      setMenuItems(items);
      setTables(tbls);
      setActiveOrders(ords.items || []);
      setPosDrafts(Array.isArray(draftsRes) ? draftsRes : []);
      setHeldOrders(heldRes.items || []);
      const takeawayItems = takeawayRes.items || [];
      const deliveryItems = deliveryRes.items || [];
      const combinedTd = [...takeawayItems, ...deliveryItems].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      setTdOrders(combinedTd);
      const takeawayCount = Number(takeawayRes.total ?? takeawayItems.length);
      const deliveryCount = Number(deliveryRes.total ?? deliveryItems.length);
      setTdSummary({
        totalOrders: takeawayCount + deliveryCount,
        takeawayOrders: takeawayCount,
        deliveryOrders: deliveryCount
      });
      setCustomers(custs.items || []);
      setTotalCustomers(Number(custs.total ?? custs.items?.length ?? 0));

      if (preserveOrderId) {
        try {
          const fresh = await api.get<any>(
            `/orders/${preserveOrderId}`,
            forceRefresh ? { forceRefresh: true } : undefined
          );
          setSelectedOrder(fresh);
        } catch {
          setSelectedOrder(null);
        }
      }
    } catch (err) {
      if (!silentError) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load POS workspace', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace(undefined, initialWarm.ready);
    return () => {
      if (draftSyncTimerRef.current !== null) {
        window.clearTimeout(draftSyncTimerRef.current);
      }
    };
  }, []);

  // Build live view of either committed order OR temp draft so UI updates instantaneously at 0ms
  const selectedOrder = useMemo(() => {
    if (!committedOrder) {
      if (!activeDraft && posView !== 'menu') return null;
      const draftObj: LocalDraftState = activeDraft || {
        id: null,
        orderType,
        tableId: orderType === 'dine_in' ? selectedTableId || null : null,
        customerId: selectedCustomerId,
        customerName,
        customerPhone,
        customerGstin,
        deliveryAddress,
        customerTags,
        orderNotes,
        taxMode: 'cgst_sgst',
        discountType: 'none',
        discountValue: 0,
        discountReason: null,
        serviceChargeOverride: null,
        serviceChargePercentOverride: null,
        packagingChargeOverride: null,
        deliveryChargeOverride: null,
        items: []
      };

      const hasAnyDraftState =
        draftObj.items.length > 0 ||
        Boolean(draftObj.id || draftObj.customerName.trim() || draftObj.customerPhone.trim() || draftObj.orderNotes.trim());
      if (!hasAnyDraftState) return null;

      const currentTable = tables.find((t) => t.id === draftObj.tableId);
      const effectiveOrderType = draftObj.orderType;
      const gstPricingMode = billingSettings?.gstPricingMode || 'product_wise';

      let subtotal = 0;
      const computedItems = draftObj.items.map((it) => {
        const lineGross = (Number(it.unitPrice || 0) + Number(it.modifiersUnitTotal || 0)) * Number(it.quantity || 0);
        subtotal += lineGross;
        const rate = Number(it.taxRatePercent || 0);
        const itemTaxIncl =
          gstPricingMode === 'included'
            ? true
            : gstPricingMode === 'excluded'
            ? false
            : Boolean(it.taxInclusive);
        const lineTotal = itemTaxIncl ? lineGross : lineGross * (1 + rate / 100);
        return {
          id: it.clientLineId,
          _isDraftItem: true,
          menu_item_id: it.menuItemId,
          variant_id: it.variantId,
          item_name_snapshot: it.itemName,
          variant_name_snapshot: it.variantName,
          modifiers: it.modifiers || [],
          unit_price: Number(it.unitPrice || 0).toFixed(2),
          modifiers_unit_total: Number(it.modifiersUnitTotal || 0).toFixed(2),
          tax_rate_percent: String(rate),
          tax_inclusive: itemTaxIncl,
          quantity: it.quantity,
          kot_sent_qty: 0,
          prep_status: 'pending',
          item_notes: it.itemNotes,
          line_total: lineTotal.toFixed(2)
        };
      });

      const billDiscAmt =
        draftObj.discountType === 'percent'
          ? Math.min(subtotal, (subtotal * Number(draftObj.discountValue || 0)) / 100)
          : draftObj.discountType === 'fixed'
          ? Math.min(subtotal, Math.max(0, Number(draftObj.discountValue || 0)))
          : 0;
      const discRatio = subtotal > 0 ? Math.max(0, subtotal - billDiscAmt) / subtotal : 1;

      let taxableAmt = 0;
      let taxTotal = 0;
      for (const it of computedItems) {
        const lineGross =
          (Number(it.unit_price || 0) + Number(it.modifiers_unit_total || 0)) * Number(it.quantity || 0);
        const netLine = lineGross * discRatio;
        const rate = Number(it.tax_rate_percent || 0);
        if (it.tax_inclusive && rate > 0) {
          const baseLine = Number((netLine / (1 + rate / 100)).toFixed(2));
          const taxLine = Number((netLine - baseLine).toFixed(2));
          taxableAmt += baseLine;
          taxTotal += taxLine;
          it.line_total = (baseLine + taxLine).toFixed(2);
        } else {
          const baseLine = Number(netLine.toFixed(2));
          const taxLine = Number(((baseLine * rate) / 100).toFixed(2));
          taxableAmt += baseLine;
          taxTotal += taxLine;
          it.line_total = (baseLine + taxLine).toFixed(2);
        }
      }

      const postDiscBase = Math.max(0, subtotal - billDiscAmt);
      let serviceChargeAmt = 0;
      if (subtotal > 0) {
        const hasSvcPctOv =
          draftObj.serviceChargePercentOverride !== null &&
          draftObj.serviceChargePercentOverride !== undefined;
        const svcPct = hasSvcPctOv
          ? Math.max(0, Number(draftObj.serviceChargePercentOverride))
          : Number(billingSettings?.serviceChargePercent || 0);
        const svcAllowed = hasSvcPctOv
          ? svcPct > 0
          : draftObj.serviceChargeOverride === true
          ? true
          : draftObj.serviceChargeOverride === false
          ? false
          : Boolean(billingSettings?.serviceChargeEnabled) &&
            (!billingSettings?.serviceChargeDineInOnly || effectiveOrderType === 'dine_in');
        if (svcAllowed && svcPct > 0 && postDiscBase > 0) {
          serviceChargeAmt = Number(((postDiscBase * svcPct) / 100).toFixed(2));
        }
      }

      let packagingChargeAmt = 0;
      if (subtotal > 0) {
        if (draftObj.packagingChargeOverride !== null && draftObj.packagingChargeOverride !== undefined) {
          packagingChargeAmt = Math.max(0, Number(draftObj.packagingChargeOverride));
        } else if (billingSettings?.packagingChargeEnabled) {
          const pkgApplies =
            billingSettings.packagingChargeApplyTo === 'all' ||
            effectiveOrderType === 'takeaway' ||
            effectiveOrderType === 'delivery';
          const val = Number(billingSettings.packagingChargeValue || 0);
          if (pkgApplies && val > 0) {
            packagingChargeAmt =
              billingSettings.packagingChargeType === 'percent'
                ? Number(((postDiscBase * val) / 100).toFixed(2))
                : val;
          }
        }
      }

      let deliveryChargeAmt = 0;
      if (subtotal > 0) {
        if (draftObj.deliveryChargeOverride !== null && draftObj.deliveryChargeOverride !== undefined) {
          deliveryChargeAmt = Math.max(0, Number(draftObj.deliveryChargeOverride));
        } else if (billingSettings?.deliveryChargeEnabled && effectiveOrderType === 'delivery') {
          const freeAbove = billingSettings.deliveryChargeFreeAbove;
          const isFree = freeAbove !== null && freeAbove > 0 && postDiscBase >= freeAbove;
          const val = Number(billingSettings.deliveryChargeValue || 0);
          if (!isFree && val > 0) {
            deliveryChargeAmt =
              billingSettings.deliveryChargeType === 'percent'
                ? Number(((postDiscBase * val) / 100).toFixed(2))
                : val;
          }
        }
      }

      const estRawGrand = Math.max(
        0,
        taxableAmt + taxTotal + serviceChargeAmt + packagingChargeAmt + deliveryChargeAmt
      );
      const estGrand =
        billingSettings?.enableRoundOff !== false ? Math.round(estRawGrand) : Number(estRawGrand.toFixed(2));
      const estRoundOff = estGrand - estRawGrand;
      const draftCgst = Number((taxTotal / 2).toFixed(2));
      const draftSgst = Number((taxTotal - draftCgst).toFixed(2));

      return {
        id: draftObj.id || '__temp_draft__',
        _isTempDraft: true,
        order_number: null,
        order_serial_number: null,
        order_type: effectiveOrderType,
        status: 'draft',
        table_id: draftObj.tableId,
        table_number: currentTable?.table_number || null,
        customer_id: draftObj.customerId || null,
        customer_name: draftObj.customerName.trim() || null,
        customer_phone: draftObj.customerPhone.trim() || null,
        customer_gstin: draftObj.customerGstin.trim() || null,
        delivery_address: draftObj.deliveryAddress.trim() || null,
        customer_tags: draftObj.customerTags.trim() || null,
        order_notes: draftObj.orderNotes.trim() || null,
        tax_mode: draftObj.taxMode,
        discount_type: draftObj.discountType,
        discount_value: String(draftObj.discountValue || 0),
        discount_reason: draftObj.discountReason || null,
        item_discount_total: '0.00',
        bill_discount_total: billDiscAmt.toFixed(2),
        discount_amount: billDiscAmt.toFixed(2),
        service_charge_override: draftObj.serviceChargeOverride,
        service_charge_percent_override: draftObj.serviceChargePercentOverride,
        packaging_charge_override: draftObj.packagingChargeOverride,
        delivery_charge_override: draftObj.deliveryChargeOverride,
        subtotal: subtotal.toFixed(2),
        taxable_amount: taxableAmt.toFixed(2),
        tax_amount: taxTotal.toFixed(2),
        cgst_amount: draftCgst.toFixed(2),
        sgst_amount: draftSgst.toFixed(2),
        igst_amount: taxTotal.toFixed(2),
        service_charge_amount: serviceChargeAmt.toFixed(2),
        packaging_charge_amount: packagingChargeAmt.toFixed(2),
        delivery_charge_amount: deliveryChargeAmt.toFixed(2),
        round_off: estRoundOff.toFixed(2),
        grand_total: estGrand.toFixed(2),
        items: computedItems
      };
    }

    if (pendingOps.length === 0) return committedOrder;

    const currentTable = tables.find((t) => t.id === selectedTableId);
    const base = { ...committedOrder, items: [...(committedOrder.items || [])] };

    let items = [...(base.items || [])];

    for (const op of pendingOps) {
      if (op.type === 'add') {
        items.push(op.previewItem);
      } else if (op.type === 'qty') {
        if (op.nextQty <= 0) {
          items = items.filter((it: any) => it.id !== op.itemId);
        } else {
          items = items.map((it: any) => {
            if (it.id !== op.itemId) return it;
            const unitGross = Number(it.unit_price || 0) + Number(it.modifiers_unit_total || 0);
            const rate = Number(it.tax_rate_percent || 0);
            const estLine = it.tax_inclusive
              ? unitGross * op.nextQty
              : unitGross * op.nextQty * (1 + rate / 100);
            return {
              ...it,
              quantity: op.nextQty,
              line_total: estLine.toFixed(2),
              _syncing: true
            };
          });
        }
      } else if (op.type === 'remove') {
        items = items.filter((it: any) => it.id !== op.itemId);
      }
    }

    const effectiveOrderType = (base.order_type || orderType) as 'dine_in' | 'takeaway' | 'delivery';
    const gstPricingMode = billingSettings?.gstPricingMode || 'product_wise';

    let subtotal = 0;
    let taxableTotal = 0;
    let taxTotal = 0;
    let itemLevelDisc = 0;
    const rawItems = items.filter((it: any) => it.prep_status !== 'cancelled');
    const rawSubtotal = rawItems.reduce(
      (sum: number, it: any) =>
        sum + (Number(it.unit_price || 0) + Number(it.modifiers_unit_total || 0)) * Number(it.quantity || 0),
      0
    );
    const rawItemDisc = rawItems.reduce((sum: number, it: any) => sum + Number(it.discount_amount || 0), 0);
    const billDiscAmt = Number(base.bill_discount_total || 0);
    const afterItemDiscTotal = Math.max(0, rawSubtotal - rawItemDisc);
    const billDiscRatio =
      afterItemDiscTotal > 0 ? Math.max(0, afterItemDiscTotal - billDiscAmt) / afterItemDiscTotal : 1;

    for (const it of rawItems) {
      const lineGross =
        (Number(it.unit_price || 0) + Number(it.modifiers_unit_total || 0)) *
        Number(it.quantity || 0);
      const rate = Number(it.tax_rate_percent || 0);
      const disc = Number(it.discount_amount || 0);
      itemLevelDisc += disc;
      const netAmt = Math.max(0, lineGross - disc) * billDiscRatio;
      const itemTaxIncl =
        gstPricingMode === 'included'
          ? true
          : gstPricingMode === 'excluded'
          ? false
          : Boolean(it.tax_inclusive);
      subtotal += lineGross;
      if (itemTaxIncl && rate > 0) {
        const baseAmt = Number((netAmt / (1 + rate / 100)).toFixed(2));
        const taxLine = Number((netAmt - baseAmt).toFixed(2));
        taxableTotal += baseAmt;
        taxTotal += taxLine;
      } else {
        const baseAmt = Number(netAmt.toFixed(2));
        const taxLine = Number(((baseAmt * rate) / 100).toFixed(2));
        taxableTotal += baseAmt;
        taxTotal += taxLine;
      }
    }

    const discountAmt = Number(base.discount_amount || itemLevelDisc + billDiscAmt || 0);
    const postDiscBase = Math.max(0, subtotal - discountAmt);
    const taxable = Math.max(0, taxableTotal);

    // Live Service Charge preview
    let serviceChargeAmt = 0;
    if (subtotal > 0) {
      if (base._optimistic || pendingOps.length > 0) {
        const hasSvcPctOv =
          base.service_charge_percent_override !== null &&
          base.service_charge_percent_override !== undefined;
        const svcPct = hasSvcPctOv
          ? Math.max(0, Number(base.service_charge_percent_override))
          : Number(billingSettings?.serviceChargePercent || 0);
        const svcAllowed = hasSvcPctOv
          ? svcPct > 0
          : base.service_charge_override === true
          ? true
          : base.service_charge_override === false
          ? false
          : Boolean(billingSettings?.serviceChargeEnabled) &&
            (!billingSettings?.serviceChargeDineInOnly || effectiveOrderType === 'dine_in');
        if (svcAllowed && svcPct > 0 && postDiscBase > 0) {
          serviceChargeAmt = Number(((postDiscBase * svcPct) / 100).toFixed(2));
        }
      } else {
        serviceChargeAmt = Number(base.service_charge_amount || 0);
      }
    }

    // Live Packaging Charge preview
    let packagingChargeAmt = 0;
    if (subtotal > 0) {
      if (base._optimistic || pendingOps.length > 0) {
        if (base.packaging_charge_override !== undefined && base.packaging_charge_override !== null) {
          packagingChargeAmt = Math.max(0, Number(base.packaging_charge_override));
        } else if (billingSettings?.packagingChargeEnabled) {
          const pkgApplies =
            billingSettings.packagingChargeApplyTo === 'all' ||
            effectiveOrderType === 'takeaway' ||
            effectiveOrderType === 'delivery';
          const val = Number(billingSettings.packagingChargeValue || 0);
          if (pkgApplies && val > 0) {
            packagingChargeAmt =
              billingSettings.packagingChargeType === 'percent'
                ? Number(((postDiscBase * val) / 100).toFixed(2))
                : val;
          }
        }
      } else {
        packagingChargeAmt = Number(base.packaging_charge_amount || 0);
      }
    }

    // Live Delivery Charge preview
    let deliveryChargeAmt = 0;
    if (subtotal > 0) {
      if (base._optimistic || pendingOps.length > 0) {
        if (base.delivery_charge_override !== undefined && base.delivery_charge_override !== null) {
          deliveryChargeAmt = Math.max(0, Number(base.delivery_charge_override));
        } else if (billingSettings?.deliveryChargeEnabled && effectiveOrderType === 'delivery') {
          const freeAbove = billingSettings.deliveryChargeFreeAbove;
          const isFree = freeAbove !== null && freeAbove > 0 && postDiscBase >= freeAbove;
          const val = Number(billingSettings.deliveryChargeValue || 0);
          if (!isFree && val > 0) {
            deliveryChargeAmt =
              billingSettings.deliveryChargeType === 'percent'
                ? Number(((postDiscBase * val) / 100).toFixed(2))
                : val;
          }
        }
      } else {
        deliveryChargeAmt = Number(base.delivery_charge_amount || 0);
      }
    }

    const estRawGrand = Math.max(0, taxable + taxTotal + serviceChargeAmt + packagingChargeAmt + deliveryChargeAmt);
    const estGrand =
      billingSettings?.enableRoundOff !== false ? Math.round(estRawGrand) : Number(estRawGrand.toFixed(2));
    const estRoundOff = estGrand - estRawGrand;
    const optCgst = Number((taxTotal / 2).toFixed(2));
    const optSgst = Number((taxTotal - optCgst).toFixed(2));

    return {
      ...base,
      items,
      subtotal: subtotal.toFixed(2),
      taxable_amount: taxable.toFixed(2),
      tax_amount: taxTotal.toFixed(2),
      cgst_amount: optCgst.toFixed(2),
      sgst_amount: optSgst.toFixed(2),
      igst_amount: taxTotal.toFixed(2),
      service_charge_amount: serviceChargeAmt.toFixed(2),
      packaging_charge_amount: packagingChargeAmt.toFixed(2),
      delivery_charge_amount: deliveryChargeAmt.toFixed(2),
      round_off: estRoundOff.toFixed(2),
      grand_total: estGrand.toFixed(2),
      _optimistic: true
    };
  }, [
    committedOrder,
    activeDraft,
    posView,
    pendingOps,
    tables,
    selectedTableId,
    orderType,
    selectedCustomerId,
    customerName,
    customerPhone,
    customerGstin,
    deliveryAddress,
    customerTags,
    billingSettings,
    orderNotes
  ]);

  // OS-aware keyboard shortcuts:
  // Desktop Windows/Linux: F2 Search, F9 Send KOT, F10 Bill & Pay
  // Desktop Mac: ⌘/ (or F2) Search, ⌥K (or F9) Send KOT, ⌥P (or F10) Bill & Pay
  // Phones & tablets: shortcuts disabled cleanly
  useEffect(() => {
    if (!platformCaps.showShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const hasCheckoutItems = Boolean(selectedOrder && (selectedOrder.items || []).some((i: any) => i.prep_status !== 'cancelled'));
      const ticketLocked = Boolean(committedOrder && ['paid', 'cancelled', 'partially_paid'].includes(committedOrder.status));
      if (e.key === 'F2' || ((e.metaKey || e.ctrlKey) && e.key === '/')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        (e.key === 'F9' || (e.altKey && e.code === 'KeyK')) &&
        hasCheckoutItems &&
        !busy &&
        !isOrderSyncing &&
        !ticketLocked &&
        hasPermission('kot:send')
      ) {
        e.preventDefault();
        handleSendKot();
      } else if (
        (e.key === 'F10' || (e.altKey && e.code === 'KeyP')) &&
        hasCheckoutItems &&
        !busy &&
        !isOrderSyncing &&
        !ticketLocked &&
        hasPermission('billing:generate_invoice')
      ) {
        e.preventDefault();
        handleOpenBilling();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [committedOrder, activeDraft, selectedOrder, busy, isOrderSyncing, platformCaps.showShortcuts]);

  const handleManualRefresh = async () => {
    if (refreshing || isOrderSyncing) return;
    setRefreshing(true);
    try {
      await loadWorkspace(posView === 'menu' ? committedOrder?.id : undefined, false, true);
    } finally {
      setRefreshing(false);
    }
  };

  const selectOrderById = async (
    orderId: string,
    preview?: {
      orderType?: 'dine_in' | 'takeaway' | 'delivery';
      tableId?: string | null;
      orderNumber?: string;
    }
  ) => {
    const reqSeq = ++orderRequestSeqRef.current;
    const cachedFull = api.peek<any>(`/orders/${orderId}`);
    resetOrderSession(cachedFull || null);
    setOrderLoadError(null);
    if (cachedFull) {
      setOrderType(cachedFull.order_type);
      setSelectedTableId(cachedFull.table_id || '');
      setPendingOrderLabel('');
      setOrderLoading(false);
    } else {
      if (preview?.orderType) setOrderType(preview.orderType);
      if (preview?.tableId !== undefined) setSelectedTableId(preview.tableId || '');
      setPendingOrderLabel(preview?.orderNumber || 'Loading order...');
      setOrderLoading(true);
    }
    setPosView('menu');

    try {
      const full = await api.get<any>(`/orders/${orderId}`, { staleTimeMs: 5_000 });
      if (reqSeq !== orderRequestSeqRef.current) return;
      setSelectedOrder(full);
      setOrderType(full.order_type);
      setSelectedTableId(full.table_id || '');
      setPendingOrderLabel('');
    } catch (err) {
      if (reqSeq !== orderRequestSeqRef.current) return;
      const msg = err instanceof ApiError ? err.message : 'Failed to open order';
      if (!cachedFull) {
        setOrderLoadError({ orderId, message: msg });
      }
      showToast(msg, 'error');
    } finally {
      if (reqSeq === orderRequestSeqRef.current) {
        setOrderLoading(false);
      }
    }
  };

  const clearDraftCustomer = () => {
    setSelectedCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerGstin('');
    setDeliveryAddress('');
    setCustomerTags('');
    setOrderNotes('');
  };

  const handleTableClick = (table: any) => {
    if (table.active_order_id) {
      void selectOrderById(table.active_order_id, {
        orderType: 'dine_in',
        tableId: table.id,
        orderNumber: table.active_order_number
      });
      return;
    }
    ++orderRequestSeqRef.current;
    setOrderLoading(false);
    setOrderLoadError(null);
    setPendingOrderLabel('');
    const existingTableDraft = posDrafts.find(
      (d) => d.order_type === 'dine_in' && d.table_id === table.id
    );
    const hydratedDraft: LocalDraftState = existingTableDraft
      ? hydrateLocalDraftFromServer(existingTableDraft)
      : {
          id: null,
          orderType: 'dine_in',
          tableId: table.id,
          customerId: '',
          customerName: '',
          customerPhone: '',
          customerGstin: '',
          deliveryAddress: '',
          customerTags: '',
          orderNotes: '',
          taxMode: 'cgst_sgst',
          discountType: 'none',
          discountValue: 0,
          discountReason: null,
          serviceChargeOverride: null,
          serviceChargePercentOverride: null,
          packagingChargeOverride: null,
          deliveryChargeOverride: null,
          items: []
        };
    resetOrderSession(null, hydratedDraft);
    setSelectedCustomerId(hydratedDraft.customerId);
    setCustomerName(hydratedDraft.customerName);
    setCustomerPhone(hydratedDraft.customerPhone);
    setCustomerGstin(hydratedDraft.customerGstin);
    setDeliveryAddress(hydratedDraft.deliveryAddress);
    setCustomerTags(hydratedDraft.customerTags);
    setOrderNotes(hydratedDraft.orderNotes);
    setOrderType('dine_in');
    setSelectedTableId(table.id);
    setPosView('menu');
  };

  const startNewOrderType = (type: 'dine_in' | 'takeaway' | 'delivery') => {
    ++orderRequestSeqRef.current;
    setOrderLoading(false);
    setOrderLoadError(null);
    setPendingOrderLabel('');
    const freshDraft: LocalDraftState | null =
      type === 'dine_in'
        ? null
        : {
            id: null,
            orderType: type,
            tableId: null,
            customerId: '',
            customerName: '',
            customerPhone: '',
            customerGstin: '',
            deliveryAddress: '',
            customerTags: '',
            orderNotes: '',
            taxMode: 'cgst_sgst',
            discountType: 'none',
            discountValue: 0,
            discountReason: null,
            serviceChargeOverride: null,
            serviceChargePercentOverride: null,
            packagingChargeOverride: null,
            deliveryChargeOverride: null,
            items: []
          };
    resetOrderSession(null, freshDraft);
    clearDraftCustomer();
    setOrderType(type);
    if (type !== 'dine_in') {
      setSelectedTableId('');
      setPosView('menu');
    } else {
      setPosView('tables');
    }
  };

  const handleConfirmDeleteDraft = async () => {
    if (!deleteDraftTarget || deletingDraft) return;
    setDeletingDraft(true);
    try {
      const targetId = deleteDraftTarget.id && deleteDraftTarget.id !== '__temp_draft__' ? deleteDraftTarget.id : null;
      if (targetId) {
        await api.delete(`/pos-drafts/${targetId}`);
        setPosDrafts((prev) => prev.filter((d) => d.id !== targetId));
      }
      if (
        !committedOrder &&
        activeDraftRef.current &&
        ((targetId && activeDraftRef.current.id === targetId) ||
          deleteDraftTarget.id === '__temp_draft__' ||
          (activeDraftRef.current.tableId && activeDraftRef.current.tableId === deleteDraftTarget.table_id))
      ) {
        resetOrderSession(null, null);
        clearDraftCustomer();
        setSelectedTableId('');
        setMobileCartOpen(false);
        setPosView('tables');
      }
      showToast('Draft removed', 'success');
      setDeleteDraftTarget(null);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to remove draft', 'error');
    } finally {
      setDeletingDraft(false);
    }
  };

  const handleAddItemClick = (item: any) => {
    if (orderLoading) return;
    if (selectedOrder && ['paid', 'cancelled', 'partially_paid'].includes(selectedOrder.status)) {
      showToast(`Order is ${selectedOrder.status.replace('_', ' ')} and cannot be modified`, 'error');
      return;
    }
    if (selectedOrder && selectedOrder.status === 'billed') {
      showToast('Bill already generated. Click "Reopen to Edit" on the ticket to add items.', 'info');
      return;
    }
    const hasOptions = item.variants?.length > 0 || item.modifiers?.length > 0;
    if (posSettings?.itemClickBehavior === 'quick_add' && !hasOptions) {
      handleModalAddItem(
        {
          menuItemId: item.id,
          variantId: null,
          modifierOptionIds: [],
          quantity: 1
        },
        {
          itemName: item.name,
          variantName: null,
          unitPrice: Number(item.base_price || 0),
          modifiersUnitTotal: 0,
          selectedModifiers: [],
          taxRatePercent: Number(item.tax_rate_percent || 0),
          taxInclusive: Boolean(item.tax_inclusive),
          kitchenStation: item.kitchen_station || 'Main Kitchen'
        }
      );
      return;
    }
    setCustomizingItem(item);
  };

  const handleModalAddItem = (
    itemPayload: PosAddItemPayload,
    previewMeta: {
      itemName: string;
      variantName: string | null;
      unitPrice: number;
      modifiersUnitTotal: number;
      selectedModifiers: Array<{ id: string; modifier_name: string; option_name: string; price_delta: number }>;
      taxRatePercent: number;
      taxInclusive: boolean;
      kitchenStation: string;
    }
  ) => {
    if (orderLoading) return;

    const currentSessionId = orderSessionRef.current;
    const hasCommittedForSession =
      sessionCommittedRef.current.sessionId === currentSessionId &&
      Boolean(sessionCommittedRef.current.order);

    if (!hasCommittedForSession && orderType === 'dine_in' && !selectedTableId) {
      showToast('Please select a dining table first (or switch to Takeaway/Delivery)', 'error');
      return;
    }

    // Close modal immediately for instant 0ms touch response
    setCustomizingItem(null);

    const gstMode = billingSettings?.gstPricingMode || 'product_wise';
    const effectiveInclusive =
      gstMode === 'included' ? true : gstMode === 'excluded' ? false : previewMeta.taxInclusive;

    // 1. Draft Mode (no official Order # yet — saves into pos_drafts temp table!)
    if (!hasCommittedForSession) {
      mutateActiveDraft((cur) => {
        const modSig = [...(itemPayload.modifierOptionIds || [])].sort().join(',');
        const existingIdx = cur.items.findIndex(
          (it) =>
            it.menuItemId === itemPayload.menuItemId &&
            (it.variantId || null) === (itemPayload.variantId || null) &&
            [...it.modifierOptionIds].sort().join(',') === modSig &&
            (it.itemNotes || null) === (itemPayload.itemNotes || null) &&
            (it.customUnitPrice ?? null) === (itemPayload.customUnitPrice ?? null)
        );
        if (existingIdx >= 0) {
          const nextItems = cur.items.map((it, idx) =>
            idx === existingIdx ? { ...it, quantity: it.quantity + itemPayload.quantity } : it
          );
          return { ...cur, items: nextItems };
        }
        const nextLine: DraftLineItem = {
          clientLineId: makeClientLineId(),
          menuItemId: itemPayload.menuItemId,
          variantId: itemPayload.variantId || null,
          modifierOptionIds: itemPayload.modifierOptionIds || [],
          quantity: itemPayload.quantity,
          customUnitPrice: itemPayload.customUnitPrice ?? null,
          itemNotes: itemPayload.itemNotes || null,
          itemName: previewMeta.itemName,
          variantName: previewMeta.variantName,
          unitPrice: previewMeta.unitPrice,
          modifiersUnitTotal: previewMeta.modifiersUnitTotal,
          modifiers: previewMeta.selectedModifiers,
          taxRatePercent: previewMeta.taxRatePercent,
          taxInclusive: effectiveInclusive
        };
        return { ...cur, items: [...cur.items, nextLine] };
      });
      return;
    }

    // 2. Existing Official Order Mode (adding extra items onto already-active order)
    setCustomizingItem(null);

    const opId = `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempId = `temp-${opId}`;
    const unitGross = previewMeta.unitPrice + previewMeta.modifiersUnitTotal;
    const estLineTotal = effectiveInclusive
      ? unitGross * itemPayload.quantity
      : unitGross * itemPayload.quantity * (1 + previewMeta.taxRatePercent / 100);

    const previewItem = {
      id: tempId,
      _optimistic: true,
      menu_item_id: itemPayload.menuItemId,
      variant_id: itemPayload.variantId || null,
      item_name_snapshot: previewMeta.itemName,
      variant_name_snapshot: previewMeta.variantName,
      modifiers: previewMeta.selectedModifiers,
      unit_price: previewMeta.unitPrice.toFixed(2),
      modifiers_unit_total: previewMeta.modifiersUnitTotal.toFixed(2),
      tax_rate_percent: String(previewMeta.taxRatePercent),
      tax_inclusive: effectiveInclusive,
      quantity: itemPayload.quantity,
      kot_sent_qty: 0,
      prep_status: 'pending',
      item_notes: itemPayload.itemNotes || null,
      line_total: estLineTotal.toFixed(2)
    };

    setPendingOps((prev) => [
      ...prev,
      {
        opId,
        type: 'add',
        tempId,
        menuItemId: itemPayload.menuItemId,
        previewItem
      }
    ]);

    void enqueueOrderMutation(async () => {
      try {
        const latestCommitted =
          sessionCommittedRef.current.sessionId === currentSessionId
            ? sessionCommittedRef.current.order
            : null;
        if (!latestCommitted) return;

        const updatedOrder = await api.post<any>(`/orders/${latestCommitted.id}/items`, {
          items: [itemPayload]
        });

        if (orderSessionRef.current === currentSessionId) {
          sessionCommittedRef.current = { sessionId: currentSessionId, order: updatedOrder };
          setCommittedOrderState(updatedOrder);
        }
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to add item', 'error');
      } finally {
        if (orderSessionRef.current === currentSessionId) {
          setPendingOps((prev) => prev.filter((p) => p.opId !== opId));
        }
      }
    });
  };

  const handleQtyDelta = (orderItem: any, delta: number) => {
    if (!orderItem || orderItem._optimistic) return;
    if (orderItem._isDraftItem || !sessionCommittedRef.current.order) {
      const nextQty = Number(orderItem.quantity) + delta;
      mutateActiveDraft((cur) => ({
        ...cur,
        items:
          nextQty <= 0
            ? cur.items.filter((it) => it.clientLineId !== orderItem.id)
            : cur.items.map((it) =>
                it.clientLineId === orderItem.id ? { ...it, quantity: nextQty } : it
              )
      }));
      return;
    }

    const currentSessionId = orderSessionRef.current;
    const latestCommitted =
      sessionCommittedRef.current.sessionId === currentSessionId
        ? sessionCommittedRef.current.order
        : null;
    if (!latestCommitted) return;

    if (['paid', 'cancelled', 'partially_paid'].includes(latestCommitted.status)) {
      showToast(`Order is ${latestCommitted.status.replace('_', ' ')} and locked`, 'error');
      return;
    }
    if (latestCommitted.status === 'billed') {
      showToast('Bill already issued. Click "Reopen to Edit" first.', 'info');
      return;
    }

    const sentQty = Number(orderItem.kot_sent_qty || 0);
    const nextQty = Number(orderItem.quantity) + delta;
    if (sentQty > 0 && nextQty < sentQty) {
      showToast(
        `Already sent to kitchen (KOT ${sentQty}/${orderItem.quantity}). Use the Cancel/Void icon to void.`,
        'error'
      );
      return;
    }

    const opId = `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setPendingOps((prev) => [
      ...prev,
      nextQty <= 0
        ? { opId, type: 'remove', itemId: orderItem.id }
        : { opId, type: 'qty', itemId: orderItem.id, nextQty }
    ]);

    void enqueueOrderMutation(async () => {
      try {
        const orderId =
          sessionCommittedRef.current.sessionId === currentSessionId
            ? sessionCommittedRef.current.order?.id
            : null;
        if (!orderId) return;

        const updated =
          nextQty <= 0
            ? await api.delete<any>(`/orders/${orderId}/items/${orderItem.id}`)
            : await api.patch<any>(`/orders/${orderId}/items/${orderItem.id}`, {
                quantity: nextQty
              });

        if (orderSessionRef.current === currentSessionId) {
          sessionCommittedRef.current = { sessionId: currentSessionId, order: updated };
          setCommittedOrderState(updated);
        }
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Could not update item', 'error');
      } finally {
        if (orderSessionRef.current === currentSessionId) {
          setPendingOps((prev) => prev.filter((p) => p.opId !== opId));
        }
      }
    });
  };

  const executeRemoveItem = (orderItem: any, reason?: string) => {
    const itemId = orderItem?.id;
    if (!itemId || orderItem?._optimistic) return;
    if (orderItem._isDraftItem || !sessionCommittedRef.current.order) {
      mutateActiveDraft((cur) => ({
        ...cur,
        items: cur.items.filter((it) => it.clientLineId !== itemId)
      }));
      return;
    }

    const currentSessionId = orderSessionRef.current;
    const latestCommitted =
      sessionCommittedRef.current.sessionId === currentSessionId
        ? sessionCommittedRef.current.order
        : null;
    if (!latestCommitted) return;

    const opId = `op-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setPendingOps((prev) => [...prev, { opId, type: 'remove', itemId }]);

    void enqueueOrderMutation(async () => {
      try {
        const orderId =
          sessionCommittedRef.current.sessionId === currentSessionId
            ? sessionCommittedRef.current.order?.id
            : null;
        if (!orderId) return;

        const updated = await api.delete<any>(
          `/orders/${orderId}/items/${itemId}`,
          reason ? { reason } : undefined
        );
        if (orderSessionRef.current === currentSessionId) {
          sessionCommittedRef.current = { sessionId: currentSessionId, order: updated };
          setCommittedOrderState(updated);
        }
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Could not remove item', 'error');
      } finally {
        if (orderSessionRef.current === currentSessionId) {
          setPendingOps((prev) => prev.filter((p) => p.opId !== opId));
        }
      }
    });
  };

  const handleRemoveItem = (orderItem: any) => {
    if (!orderItem || orderItem._optimistic) return;
    if (!orderItem._isDraftItem) {
      const latestCommitted = sessionCommittedRef.current.order;
      if (latestCommitted && ['paid', 'cancelled', 'partially_paid'].includes(latestCommitted.status)) {
        showToast(`Order is ${latestCommitted.status.replace('_', ' ')} and locked`, 'error');
        return;
      }
      if (latestCommitted?.status === 'billed') {
        showToast('Bill already issued. Click "Reopen to Edit" first.', 'info');
        return;
      }
      if (Number(orderItem.kot_sent_qty || 0) > 0) {
        setVoidItemReason('');
        setVoidItemTarget(orderItem);
        return;
      }
    }
    setRemoveItemTarget(orderItem);
  };

  const handleConfirmVoidItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidItemTarget) return;
    const target = voidItemTarget;
    const reason = voidItemReason.trim() || 'Cancelled from POS';
    setVoidItemTarget(null);
    setVoidItemReason('');
    executeRemoveItem(target, reason);
  };

  const handleReopenBilledOrder = async () => {
    if (!committedOrder || busy || isOrderSyncing) return;
    setBusy(true);
    try {
      const updated = await api.post<any>(`/orders/${committedOrder.id}/reopen`, {});
      setSelectedOrder(updated);
      showToast('Bill reopened — you can now add or edit items', 'success');
      void loadWorkspace(undefined, true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not reopen billed order', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTaxMode = async () => {
    if (busy || isOrderSyncing) return;
    if (!committedOrder) {
      const curMode = activeDraftRef.current?.taxMode || 'cgst_sgst';
      const nextMode = curMode === 'cgst_sgst' ? 'igst' : 'cgst_sgst';
      mutateActiveDraft((cur) => ({ ...cur, taxMode: nextMode }), true);
      showToast(`Tax mode switched to ${nextMode === 'igst' ? 'IGST' : 'CGST + SGST'}`, 'info');
      return;
    }
    const nextMode = committedOrder.tax_mode === 'cgst_sgst' ? 'igst' : 'cgst_sgst';
    setBusy(true);
    try {
      const updated = await api.patch<any>(`/orders/${committedOrder.id}/details`, { taxMode: nextMode });
      setSelectedOrder(updated);
      showToast(`Tax mode switched to ${nextMode === 'igst' ? 'IGST' : 'CGST + SGST'}`, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to change tax mode', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openCustomerModal = () => {
    setCustomerSearch('');
    const ord = selectedOrder;
    if (ord) {
      setCustForm({
        customerId: ord.customer_id || '',
        customerName: ord.customer_name || '',
        customerPhone: ord.customer_phone || '',
        customerGstin: ord.customer_gstin || '',
        deliveryAddress: ord.delivery_address || '',
        customerTags: ord.customer_tags || '',
        orderNotes: ord.order_notes || ''
      });
    } else {
      setCustForm({
        customerId: selectedCustomerId,
        customerName,
        customerPhone,
        customerGstin,
        deliveryAddress,
        customerTags,
        orderNotes
      });
    }
    setCustomerModalOpen(true);
  };

  const handleSavePosCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customerSaving) return;

    setCustomerSaving(true);
    try {
      if (isOrderSyncing) {
        await mutationQueueRef.current.catch(() => undefined);
      }
      const targetOrder = sessionCommittedRef.current.order;

      if (!targetOrder) {
        setSelectedCustomerId(custForm.customerId);
        setCustomerName(custForm.customerName);
        setCustomerPhone(custForm.customerPhone);
        setCustomerGstin(custForm.customerGstin);
        setDeliveryAddress(custForm.deliveryAddress);
        setCustomerTags(custForm.customerTags);
        setOrderNotes(custForm.orderNotes);
        mutateActiveDraft(
          (cur) => ({
            ...cur,
            customerId: custForm.customerId,
            customerName: custForm.customerName.trim(),
            customerPhone: custForm.customerPhone.trim(),
            customerGstin: custForm.customerGstin.trim().toUpperCase(),
            deliveryAddress: custForm.deliveryAddress.trim(),
            customerTags: custForm.customerTags.trim(),
            orderNotes: custForm.orderNotes.trim()
          }),
          true
        );
        setCustomerModalOpen(false);
        showToast('Customer updated on draft', 'success');
        return;
      }

      const phoneChanged =
        custForm.customerPhone.trim() !== (targetOrder.customer_phone || '').trim();
      const updated = await api.patch<any>(`/orders/${targetOrder.id}/details`, {
        customerId: custForm.customerId || (phoneChanged ? null : targetOrder.customer_id || null),
        customerName: custForm.customerName.trim(),
        customerPhone: custForm.customerPhone.trim(),
        customerGstin: custForm.customerGstin.trim().toUpperCase(),
        deliveryAddress: custForm.deliveryAddress.trim(),
        customerTags: custForm.customerTags.trim() || null,
        orderNotes: custForm.orderNotes.trim()
      });
      setSelectedOrder(updated);
      setCustomerModalOpen(false);
      showToast('Customer details saved to order', 'success');
      loadWorkspace(updated.id);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save customer', 'error');
    } finally {
      setCustomerSaving(false);
    }
  };

  /**
   * Single atomic transactional checkout for BOTH KOT and Bill & Pay.
   * Commits official order + KOT tickets + Invoice (if billing) and deletes pos_drafts row
   * inside 1 PostgreSQL transaction. Opens Payment modal ONLY after valid server response.
   */
  const runAtomicCheckout = async (action: 'kot' | 'bill') => {
    if (busy || isOrderSyncing) return;

    const currentOrder = sessionCommittedRef.current.order;
    const currentDraft = activeDraftRef.current;

    if (!currentOrder) {
      if (!currentDraft || currentDraft.items.length === 0) {
        showToast('Add at least one item before proceeding', 'error');
        return;
      }
      if (currentDraft.orderType === 'dine_in' && !currentDraft.tableId) {
        showToast('Please select a dining table first', 'error');
        return;
      }
    } else if (['paid', 'cancelled', 'partially_paid'].includes(currentOrder.status)) {
      return;
    }

    if (action === 'kot' && !hasPermission('kot:send', 'pos:create_order')) return;
    if (action === 'bill' && !hasPermission('billing:generate_invoice')) return;

    if (draftSyncTimerRef.current !== null) {
      window.clearTimeout(draftSyncTimerRef.current);
      draftSyncTimerRef.current = null;
    }

    if (!checkoutKeyRef.current) {
      checkoutKeyRef.current = makeCheckoutIdempKey();
    }
    const idempotencyKey = checkoutKeyRef.current;

    setBusy(true);
    setCheckoutMode(action);
    try {
      const payload = currentOrder
        ? {
            action,
            idempotencyKey,
            existingOrderId: currentOrder.id
          }
        : {
            action,
            idempotencyKey,
            draftId: currentDraft!.id || null,
            orderType: currentDraft!.orderType,
            tableId: currentDraft!.orderType === 'dine_in' ? currentDraft!.tableId : null,
            customerId: currentDraft!.customerId || null,
            customerName: currentDraft!.customerName.trim() || null,
            customerPhone: currentDraft!.customerPhone.trim() || null,
            customerGstin: currentDraft!.customerGstin.trim().toUpperCase() || null,
            deliveryAddress: currentDraft!.deliveryAddress.trim() || null,
            customerTags: currentDraft!.customerTags.trim() || null,
            orderNotes: currentDraft!.orderNotes.trim() || null,
            taxMode: currentDraft!.taxMode,
            discountType: currentDraft!.discountType,
            discountValue: currentDraft!.discountValue,
            discountReason: currentDraft!.discountReason,
            serviceChargeOverride: currentDraft!.serviceChargeOverride,
            serviceChargePercentOverride: currentDraft!.serviceChargePercentOverride,
            packagingChargeOverride: currentDraft!.packagingChargeOverride,
            deliveryChargeOverride: currentDraft!.deliveryChargeOverride,
            items: currentDraft!.items.map((it) => ({
              menuItemId: it.menuItemId,
              variantId: it.variantId,
              modifierOptionIds: it.modifierOptionIds,
              quantity: it.quantity,
              customUnitPrice: it.customUnitPrice,
              itemNotes: it.itemNotes
            }))
          };

      const res = await api.post<{
        order: any;
        kotTickets: any[];
        invoice: any | null;
        draftDeleted?: boolean;
        deletedDraftId?: string | null;
      }>('/orders/checkout', payload, { 'Idempotency-Key': idempotencyKey });

      checkoutKeyRef.current = null;

      // Clear local temp draft cleanly since server already deleted pos_drafts in the same TX
      if (!currentOrder) {
        const deletedId = res.deletedDraftId || currentDraft?.id || null;
        setPosDrafts((prev) =>
          prev.filter(
            (d) =>
              d.id !== deletedId &&
              !(res.order.order_type === 'dine_in' && res.order.table_id && d.table_id === res.order.table_id)
          )
        );
        clearDraftCustomer();
      }

      if (res.order.order_type === 'dine_in' && res.order.table_id) {
        setTables((prev) =>
          prev.map((t) =>
            t.id === res.order.table_id
              ? {
                  ...t,
                  status: 'occupied',
                  active_order_id: res.order.id,
                  active_order_number: res.order.order_number,
                  active_order_serial_number: res.order.order_serial_number,
                  active_order_total: res.order.grand_total
                }
              : t
          )
        );
      }

      setSelectedOrder(res.order);

      if (action === 'kot') {
        const kotCount = Array.isArray(res.kotTickets) ? res.kotTickets.length : 0;
        showToast(
          !currentOrder
            ? `Order ${res.order.order_number} created · Sent ${kotCount} KOT ticket(s)`
            : `Sent ${kotCount} KOT ticket(s) to kitchen`,
          'success'
        );
        if (res.kotTickets?.[0] && posSettings?.autoPrintKot !== false) {
          setPrintState({ open: true, type: 'kot', data: res.kotTickets[0] });
        }
      } else if (res.invoice) {
        const kotCount = Array.isArray(res.kotTickets) ? res.kotTickets.length : 0;
        if (kotCount > 0) {
          showToast(
            `${kotCount} KOT ticket(s) sent · Bill ${res.invoice.invoice_number} ready`,
            'success'
          );
        }
        // Only open Bill Payment popup AFTER full atomic server response succeeds!
        setActiveInvoice(res.invoice);
        setPayModalOpen(true);
      }

      await loadWorkspace(res.order.id, true, true);
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : 'Connection interrupted — draft is safe, please retry.',
        'error'
      );
    } finally {
      setBusy(false);
      setCheckoutMode(null);
    }
  };

  const handleSendKot = async () => {
    await runAtomicCheckout('kot');
  };

  const handleOpenBilling = async () => {
    await runAtomicCheckout('bill');
  };

  const handlePaymentSettled = async (
    settledInv: any,
    shouldPrint = true,
    meta?: { releasedTable?: boolean }
  ) => {
    setPayModalOpen(false);
    setActiveInvoice(null);
    if (shouldPrint && posSettings?.autoPrintBill !== false) {
      setPrintState({ open: true, type: 'invoice', data: settledInv });
    }
    const detachedFromTicket = settledInv.status === 'paid' || Boolean(meta?.releasedTable);
    if (detachedFromTicket) {
      const settledType = committedOrder?.order_type || orderType;
      resetOrderSession(null, null);
      setSelectedTableId('');
      clearDraftCustomer();
      setMobileCartOpen(false);
      if (posView === 'menu') {
        if (settledType === 'dine_in' || meta?.releasedTable) {
          setPosView('tables');
        } else {
          setOrderType(settledType);
          setPosView('menu');
        }
      }
    }
    await loadWorkspace(detachedFromTicket ? undefined : posView === 'menu' ? committedOrder?.id : undefined);
  };

  const handlePaymentHeld = async (_heldInv: any, meta: { releaseTable: boolean }) => {
    setPayModalOpen(false);
    setActiveInvoice(null);
    if (meta.releaseTable) {
      resetOrderSession(null, null);
      setSelectedTableId('');
      clearDraftCustomer();
      setMobileCartOpen(false);
      setPosView('tables');
      await loadWorkspace();
    } else {
      await loadWorkspace(posView === 'menu' ? committedOrder?.id : undefined);
    }
  };

  const handleCollectOrderPayment = async (orderId: string) => {
    if (collectingOrderId) return;
    setCollectingOrderId(orderId);
    try {
      // Check for an existing active invoice first so billed/partially_paid/held orders
      // open payment directly instead of failing in /orders/checkout.
      const detail = await api.get<any>(`/orders/${orderId}`);
      if (['paid', 'cancelled'].includes(detail?.status)) {
        showToast(`Order is already ${String(detail.status).replace('_', ' ')}`, 'error');
        await loadWorkspace();
        return;
      }
      const existingInv = Array.isArray(detail?.invoices)
        ? detail.invoices.find((inv: any) => inv.status !== 'void')
        : null;
      if (existingInv) {
        const hydratedInv = await api.get<any>(`/billing/invoices/${existingInv.id}`);
        setActiveInvoice(hydratedInv);
        setPayModalOpen(true);
        return;
      }

      const idempKey = makeCheckoutIdempKey();
      const res = await api.post<{ order: any; kotTickets: any[]; invoice: any }>(
        '/orders/checkout',
        {
          action: 'bill',
          existingOrderId: orderId,
          idempotencyKey: idempKey
        },
        { 'Idempotency-Key': idempKey }
      );
      if (Array.isArray(res.kotTickets) && res.kotTickets.length > 0) {
        showToast(`Sent ${res.kotTickets.length} pending KOT ticket(s) to kitchen`, 'success');
        if (posView === 'menu' && committedOrder?.id === orderId) {
          await loadWorkspace(orderId, true, true);
        }
      }
      if (res.invoice) {
        setActiveInvoice(res.invoice);
        setPayModalOpen(true);
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not open payment for bill', 'error');
    } finally {
      setCollectingOrderId(null);
    }
  };

  const handleTransferTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!committedOrder || !transferTargetTableId || isOrderSyncing) return;
    try {
      const updated = await api.post<any>(`/orders/${committedOrder.id}/transfer-table`, {
        targetTableId: transferTargetTableId
      });
      setTransferModalOpen(false);
      setSelectedTableId(transferTargetTableId);
      setSelectedOrder(updated);
      showToast('Order transferred to new table', 'success');
      loadWorkspace(updated.id);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Transfer failed', 'error');
    }
  };

  const handleMergeOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!committedOrder || !mergeSourceOrderId || isOrderSyncing) return;
    try {
      const updated = await api.post<any>(`/orders/${committedOrder.id}/merge`, {
        sourceOrderId: mergeSourceOrderId
      });
      setTransferModalOpen(false);
      setSelectedOrder(updated);
      showToast('Orders merged successfully', 'success');
      loadWorkspace(updated.id);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Merge failed', 'error');
    }
  };

  const submitCancelReason = async (reasonText: string) => {
    if (!committedOrder || isOrderSyncing) return;
    try {
      await api.post(`/orders/${committedOrder.id}/cancel`, { reason: reasonText });
      setCancelModalOpen(false);
      resetOrderSession(null);
      setSelectedTableId('');
      setMobileCartOpen(false);
      setPosView('tables');
      showToast('Order cancelled', 'info');
      loadWorkspace();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not cancel order', 'error');
    }
  };

  const showStationFilter = Boolean(posSettings?.showStationFilterOnPos);

  const stationFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const it of menuItems) {
      const name = String(it?.kitchen_station || '').trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), name);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [menuItems]);

  const filteredMenu = useMemo(() => {
    return menuItems.filter((it) => {
      if (catFilter && it.category_id !== catFilter) return false;
      if (
        showStationFilter &&
        stationFilter &&
        String(it.kitchen_station || '').trim().toLowerCase() !== stationFilter.toLowerCase()
      ) {
        return false;
      }
      if (foodFilter && it.food_type !== foodFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return it.name.toLowerCase().includes(q) || (it.sku || '').toLowerCase().includes(q);
      }
      return true;
    });
  }, [menuItems, catFilter, showStationFilter, stationFilter, foodFilter, search]);

  const holdBills = useMemo(() => {
    const map = new Map<string, any>();
    for (const o of heldOrders) {
      if (!['paid', 'cancelled'].includes(o.status)) {
        map.set(o.id, o);
      }
    }
    for (const o of activeOrders) {
      if ((o.is_payment_held || o.status === 'partially_paid') && !['paid', 'cancelled'].includes(o.status)) {
        map.set(o.id, o);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        new Date(b.payment_held_at || b.updated_at || b.created_at).getTime() -
        new Date(a.payment_held_at || a.updated_at || a.created_at).getTime()
    );
  }, [heldOrders, activeOrders]);

  const filteredHoldBills = useMemo(() => {
    const q = tdSearch.trim().toLowerCase();
    if (!q) return holdBills;
    const serialQ = q.replace(/^#/, '');
    return holdBills.filter(
      (o) =>
        (o.order_number || '').toLowerCase().includes(q) ||
        (o.order_serial_number != null && `#${o.order_serial_number}` === q) ||
        (o.order_serial_number != null && String(o.order_serial_number) === serialQ) ||
        (o.table_number || '').toLowerCase().includes(q) ||
        (o.customer_name || '').toLowerCase().includes(q) ||
        (o.customer_phone || '').toLowerCase().includes(q) ||
        (o.payment_hold_note || '').toLowerCase().includes(q)
    );
  }, [holdBills, tdSearch]);

  const filteredTdOrders = useMemo(() => {
    const q = tdSearch.trim().toLowerCase();
    const serialQ = q.replace(/^#/, '');
    return tdOrders.filter((o) => {
      if (['paid', 'cancelled'].includes(o.status)) return false;
      if (tdFilter === 'takeaway' && o.order_type !== 'takeaway') return false;
      if (tdFilter === 'delivery' && o.order_type !== 'delivery') return false;
      if (q) {
        return (
          (o.order_number || '').toLowerCase().includes(q) ||
          (o.order_serial_number != null && `#${o.order_serial_number}` === q) ||
          (o.order_serial_number != null && String(o.order_serial_number) === serialQ) ||
          (o.customer_name || '').toLowerCase().includes(q) ||
          (o.customer_phone || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tdOrders, tdFilter, tdSearch]);

  if (loading) {
    return (
      <AppLayout title="POS Terminal">
        <PosTerminalSkeleton />
      </AppLayout>
    );
  }

  const visibleItems = (selectedOrder?.items || []).filter((i: any) => i.prep_status !== 'cancelled');
  const pendingKotCount = visibleItems.filter((i: any) => i.quantity > i.kot_sent_qty).length;
  const orderClosed = Boolean(
    selectedOrder && ['paid', 'cancelled', 'partially_paid'].includes(selectedOrder.status)
  );
  const orderBilled = Boolean(selectedOrder && selectedOrder.status === 'billed');
  const canEditTicketItems =
    !orderClosed && !orderBilled && (!selectedOrder || hasPermission('pos:update_order'));
  const activeUnpaidInvoice =
    (selectedOrder?.invoices || []).find((inv: any) => inv.status === 'issued') || null;

  const selectedTableObj = tables.find((t) => t.id === (selectedOrder?.table_id || selectedTableId));
  const tableSections = Array.from(new Set(tables.map((t) => t.floor_section || 'Main Hall')));
  const activeFloorFilter = floorFilter && tableSections.includes(floorFilter) ? floorFilter : '';
  const visibleSections = activeFloorFilter ? [activeFloorFilter] : tableSections;
  const availableTableCount = tables.filter((t) => !t.active_order_id && t.status === 'available').length;
  const occupiedTableCount = tables.filter((t) => Boolean(t.active_order_id) || t.status === 'occupied').length;

  const posTicketPanel =
    posView === 'menu' ? (
      <>
        {/* Ticket Header (2 aligned rows: Title + Actions on row 1, Meta + Loading on row 2) */}
        <div className="min-h-[60px] lg:h-16 lg:py-0 px-3.5 py-2 sm:px-4 border-b border-slate-200 bg-slate-50/60 flex flex-col justify-center gap-0.5 shrink-0">
          {/* Row 1: Order # / Draft + Status Badge | Quick Icons + 3-dot Menu */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="font-extrabold text-[15px] sm:text-base text-slate-900 truncate leading-tight">
                {committedOrder
                  ? committedOrder.order_number
                  : pendingOrderLabel
                  ? pendingOrderLabel
                  : `${
                      (selectedOrder?.order_type || orderType) === 'dine_in'
                        ? selectedTableObj
                          ? `Table ${selectedTableObj.table_number}`
                          : 'Dine-In'
                        : (selectedOrder?.order_type || orderType) === 'delivery'
                        ? 'Delivery'
                        : 'Takeaway'
                    } Draft`}
              </span>
              {committedOrder ? (
                <>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-orange-100 text-orange-800 shrink-0 leading-none">
                    {String(committedOrder.status || '').replace('_', ' ')}
                  </span>
                  {committedOrder.is_payment_held &&
                    committedOrder.status !== 'partially_paid' &&
                    Number(committedOrder.paid_amount || 0) <= 0.009 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800 shrink-0 leading-none">
                      <PauseCircle className="w-3 h-3" /> Hold
                    </span>
                  )}
                </>
              ) : (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-200 text-slate-700 shrink-0 leading-none"
                  title="Temp draft — order number and invoice are generated only on KOT / Bill"
                >
                  Draft
                </span>
              )}
              {!committedOrder && draftSaveState === 'error' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 shrink-0 leading-none">
                  Local Draft
                </span>
              )}
            </div>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              {selectedOrder &&
                (() => {
                  const chargeVis = getApplicableOrderCharges(selectedOrder, billingSettings);
                  const canOpenCharges =
                    hasPermission('pos:update_order', 'pos:create_order') &&
                    canEditTicketItems &&
                    chargeVis.hasAny;
                  const canEditCust = !orderClosed && hasPermission('pos:update_order');
                  const hasPayments = Boolean(
                    committedOrder && Number(committedOrder.paid_amount || 0) > 0.009
                  );
                  const canCancelCommitted = Boolean(
                    committedOrder &&
                      !isOrderSyncing &&
                      hasPermission('pos:cancel_order') &&
                      committedOrder.status !== 'cancelled' &&
                      (!hasPayments || hasPermission('billing:refund_void'))
                  );
                  const canTransfer = Boolean(
                    committedOrder &&
                      !isOrderSyncing &&
                      committedOrder.order_type === 'dine_in' &&
                      hasPermission('pos:transfer_merge_table')
                  );
                  const hasDisc = Number(selectedOrder.discount_amount) > 0;

                  return (
                    <>
                      {committedOrder && !isOrderSyncing && (
                        <button
                          type="button"
                          onClick={() =>
                            setPrintState({ open: true, type: 'token', data: committedOrder })
                          }
                          title="Print Order Token"
                          aria-label="Print Order Token"
                          className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 transition-colors"
                        >
                          <Ticket className="w-4 h-4" />
                        </button>
                      )}

                      {canCancelCommitted && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!hasPayments && posSettings?.confirmBeforeCancelOrder === false) {
                              void submitCancelReason('Cancelled from POS');
                            } else {
                              setCancelModalOpen(true);
                            }
                          }}
                          title={hasPayments ? 'Cancel Order & Refund' : 'Cancel Order'}
                          aria-label={hasPayments ? 'Cancel Order & Refund' : 'Cancel Order'}
                          className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}

                      {!committedOrder && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setDeleteDraftTarget({
                              id: activeDraft?.id || '__temp_draft__',
                              order_type: activeDraft?.orderType || orderType,
                              table_id: activeDraft?.tableId || selectedTableId || null,
                              table_number: selectedTableObj?.table_number || null,
                              grand_total: selectedOrder.grand_total
                            })
                          }
                          title="Discard Draft"
                          aria-label="Discard Draft"
                          className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-red-500 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}

                      <RowActionsMenu
                        label="Order options"
                        orientation="vertical"
                        triggerClassName="w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                        items={[
                          {
                            key: 'customer',
                            label:
                              selectedOrder.customer_id || selectedOrder.customer_name
                                ? 'Change Customer / Note'
                                : 'Add Customer / Note',
                            icon: <UserPlus className="w-3.5 h-3.5" />,
                            disabled: busy || isOrderSyncing,
                            hidden: !canEditCust,
                            onClick: openCustomerModal
                          },
                          {
                            key: 'discount',
                            label: hasDisc
                              ? `Edit Discount (-${formatInr(selectedOrder.discount_amount)})`
                              : 'Add Discount',
                            icon: <Tag className="w-3.5 h-3.5" />,
                            disabled: busy || isOrderSyncing || !canEditTicketItems,
                            hidden: !hasPermission('pos:apply_discount'),
                            onClick: () => setDiscountModalOpen(true)
                          },
                          {
                            key: 'charges',
                            label: `Order Charges (${chargeVis.tags.join('/')})`,
                            icon: <SlidersHorizontal className="w-3.5 h-3.5" />,
                            disabled: busy || isOrderSyncing,
                            hidden: !canOpenCharges,
                            onClick: () => {
                              setChargeForm({
                                servicePercentOverride:
                                  selectedOrder?.service_charge_percent_override !== null &&
                                  selectedOrder?.service_charge_percent_override !== undefined
                                    ? String(Number(selectedOrder.service_charge_percent_override))
                                    : selectedOrder?.service_charge_override === false
                                    ? '0'
                                    : '',
                                packagingOverride:
                                  selectedOrder?.packaging_charge_override !== null &&
                                  selectedOrder?.packaging_charge_override !== undefined
                                    ? String(selectedOrder.packaging_charge_override)
                                    : '',
                                deliveryOverride:
                                  selectedOrder?.delivery_charge_override !== null &&
                                  selectedOrder?.delivery_charge_override !== undefined
                                    ? String(selectedOrder.delivery_charge_override)
                                    : ''
                              });
                              setChargeErrors({});
                              setChargesModalOpen(true);
                            }
                          },
                          {
                            key: 'tax',
                            label: `Switch Tax to ${selectedOrder.tax_mode === 'igst' ? 'CGST+SGST' : 'IGST'}`,
                            icon: <Receipt className="w-3.5 h-3.5" />,
                            disabled: busy || isOrderSyncing || !canEditTicketItems,
                            hidden: !canEditTicketItems,
                            onClick: handleToggleTaxMode
                          },
                          {
                            key: 'transfer',
                            label: 'Change / Merge Table',
                            icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
                            hidden: !canTransfer,
                            dividerBefore: true,
                            onClick: () => {
                              setTransferTargetTableId('');
                              setMergeSourceOrderId('');
                              setTransferModalOpen(true);
                            }
                          },
                          {
                            key: 'token',
                            label: 'Print Order Token',
                            icon: <Ticket className="w-3.5 h-3.5" />,
                            hidden: !(committedOrder && !isOrderSyncing),
                            onClick: () =>
                              setPrintState({ open: true, type: 'token', data: committedOrder })
                          },
                          {
                            key: 'cancel',
                            label: hasPayments ? 'Cancel Order & Refund' : 'Cancel Order',
                            icon: <XCircle className="w-3.5 h-3.5" />,
                            variant: 'danger',
                            dividerBefore: true,
                            hidden: !canCancelCommitted,
                            onClick: () => {
                              if (!hasPayments && posSettings?.confirmBeforeCancelOrder === false) {
                                void submitCancelReason('Cancelled from POS');
                              } else {
                                setCancelModalOpen(true);
                              }
                            }
                          },
                          {
                            key: 'discard',
                            label: 'Discard Draft',
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            variant: 'danger',
                            dividerBefore: true,
                            disabled: busy,
                            hidden: Boolean(committedOrder),
                            onClick: () =>
                              setDeleteDraftTarget({
                                id: activeDraft?.id || '__temp_draft__',
                                order_type: activeDraft?.orderType || orderType,
                                table_id: activeDraft?.tableId || selectedTableId || null,
                                table_number: selectedTableObj?.table_number || null,
                                grand_total: selectedOrder.grand_total
                              })
                          }
                        ]}
                      />
                    </>
                  );
                })()}

              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="lg:hidden w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
                aria-label="Close order ticket"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: Order Meta (left) | Loading / Sync Status Pill (right) */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="text-[11px] font-semibold text-slate-500 uppercase truncate leading-tight">
              {(selectedOrder?.order_type || orderType).replace('_', ' ')}
              {selectedOrder?.table_number
                ? ` · Table ${selectedOrder.table_number}`
                : selectedTableId
                ? ` · Table ${tables.find((t) => t.id === selectedTableId)?.table_number || ''}`
                : ''}
              {visibleItems.length > 0
                ? ` · ${visibleItems.reduce((s: number, i: any) => s + Number(i.quantity || 0), 0)} items`
                : ''}
              {!committedOrder ? ' · No Order # Yet' : ''}
            </div>

            {(orderLoading || busy || isOrderSyncing || draftSaveState === 'saving') && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 shrink-0 leading-none">
                <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" />
                <span>
                  {orderLoading
                    ? 'Loading...'
                    : checkoutMode === 'kot'
                    ? 'Sending KOT...'
                    : checkoutMode === 'bill'
                    ? 'Creating Bill...'
                    : 'Saving...'}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Ticket Body + Footer (shows skeleton screen inside ticket while order loads) */}
        {orderLoading ? (
          <PosTicketSkeleton />
        ) : orderLoadError ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-3">
            <div className="text-sm font-bold text-slate-800">Could not load order</div>
            <p className="text-xs text-slate-500 max-w-[240px]">{orderLoadError.message}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  selectOrderById(orderLoadError.orderId, {
                    orderType,
                    tableId: selectedTableId || null,
                    orderNumber: pendingOrderLabel
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrderLoadError(null);
                  setPosView('tables');
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to Tables
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* POS Customer Strip inside Ticket (all order types: Dine-In, Takeaway, Delivery) */}
            {(() => {
              const displayCustName = selectedOrder
                ? selectedOrder.customer_name || 'Walk-in Customer'
                : customerName.trim() || 'Walk-in Customer';
              const displayCustPhone = selectedOrder ? selectedOrder.customer_phone : customerPhone.trim();
              const displayCustTags = parseCustomerTags(
                selectedOrder ? selectedOrder.customer_tags : customerTags
              );
              const displayNote = selectedOrder ? selectedOrder.order_notes : orderNotes.trim();
              const isWalkIn =
                !selectedOrder?.customer_id &&
                !(selectedOrder ? selectedOrder.customer_name : customerName.trim()) &&
                !displayCustPhone;
              const locked = Boolean(selectedOrder && ['paid', 'cancelled'].includes(selectedOrder.status));
              const canEditTicketCustomer =
                !selectedOrder || (!locked && hasPermission('pos:update_order'));

              return (
                <div className="px-3.5 py-2 sm:px-4 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isWalkIn ? 'bg-slate-100 text-slate-500' : 'bg-orange-50 text-orange-600'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {displayCustName}
                        </span>
                        {displayCustTags.slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold leading-none shrink-0 ${getCustomerTagClass(
                              tag
                            )}`}
                          >
                            {tag}
                          </span>
                        ))}
                        {displayCustTags.length > 2 && (
                          <span className="text-[9px] font-bold text-slate-500 shrink-0">
                            +{displayCustTags.length - 2}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate flex items-center gap-2">
                        {displayCustPhone ? (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {displayCustPhone}
                          </span>
                        ) : (
                          <span>Tap to link guest / GSTIN / note</span>
                        )}
                        {displayNote && (
                          <span className="text-orange-700 font-medium truncate">• Note</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {canEditTicketCustomer && (
                    <button
                      type="button"
                      onClick={openCustomerModal}
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                        isWalkIn
                          ? 'bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{isWalkIn ? 'Add Customer' : 'Change'}</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Billed / Closed Lock Banner */}
            {orderBilled && (
              <div className="px-3.5 py-2 sm:px-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0 text-xs text-amber-900">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span className="font-semibold truncate">
                    {activeUnpaidInvoice?.invoice_number
                      ? `Bill ${activeUnpaidInvoice.invoice_number} issued`
                      : 'Bill issued'}
                  </span>
                </div>
                {hasPermission('pos:update_order') && Number(selectedOrder?.paid_amount || 0) <= 0 && (
                  <button
                    type="button"
                    disabled={busy || isOrderSyncing}
                    onClick={handleReopenBilledOrder}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-40 shrink-0 transition-colors"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Reopen to Edit</span>
                  </button>
                )}
              </div>
            )}

            {/* Hold / Partial Balance Status Banner */}
            {selectedOrder &&
              (selectedOrder.is_payment_held ||
                selectedOrder.status === 'partially_paid' ||
                Number(selectedOrder.paid_amount || 0) > 0) &&
              selectedOrder.status !== 'paid' && (
                <div className="px-3.5 py-2 sm:px-4 bg-amber-50/90 border-b border-amber-200 flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0 text-xs text-amber-900 space-y-0.5">
                    <div className="flex items-center gap-1.5 font-bold">
                      <PauseCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>
                        {selectedOrder.status === 'partially_paid' ||
                        Number(selectedOrder.paid_amount || 0) > 0.009
                          ? 'Partially Paid'
                          : selectedOrder.is_payment_held
                          ? 'Payment On Hold'
                          : 'Partially Paid'}
                      </span>
                      {Number(selectedOrder.due_amount ?? selectedOrder.grand_total) > 0 && (
                        <span className="text-rose-700 tabular-nums">
                          · Due {formatInr(selectedOrder.due_amount ?? selectedOrder.grand_total)}
                        </span>
                      )}
                    </div>
                    {(Number(selectedOrder.paid_amount || 0) > 0 || selectedOrder.payment_hold_note) && (
                      <div className="text-[11px] text-amber-800 truncate">
                        {Number(selectedOrder.paid_amount || 0) > 0
                          ? `Paid ${formatInr(selectedOrder.paid_amount)}`
                          : ''}
                        {Number(selectedOrder.paid_amount || 0) > 0 && selectedOrder.payment_hold_note ? ' · ' : ''}
                        {selectedOrder.payment_hold_note || ''}
                      </div>
                    )}
                  </div>
                  {hasPermission('pos:record_payment') && !selectedOrder._optimistic && (
                    <button
                      type="button"
                      disabled={collectingOrderId === selectedOrder.id || busy}
                      onClick={() => handleCollectOrderPayment(selectedOrder.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 disabled:opacity-40 shrink-0 transition-colors"
                    >
                      <Banknote className="w-3 h-3" />
                      <span>Collect</span>
                    </button>
                  )}
                </div>
              )}

            {orderClosed && (
              <div className="px-3.5 py-2 sm:px-4 bg-slate-100 border-b border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-600 shrink-0">
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Order {String(selectedOrder?.status || '').replace('_', ' ')} · Read-only</span>
              </div>
            )}

            {/* Compact Items List (high-density receipt rows so many dishes stay visible) */}
            <div
              className={`flex-1 min-h-0 overflow-y-auto ${
                !selectedOrder || visibleItems.length === 0 ? 'px-3.5 py-4 min-h-[160px]' : 'divide-y divide-slate-100'
              }`}
            >
              {!selectedOrder || visibleItems.length === 0 ? (
                <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center py-6 px-4 text-slate-400 gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
                    <ShoppingCart className="w-4 h-4" />
                  </div>
                  <div className="text-sm font-bold text-slate-600">No items added yet</div>
                  <p className="text-xs text-slate-400 max-w-[220px]">
                    Tap any menu item on the left to add it to this ticket.
                  </p>
                </div>
              ) : (
                (() => {
                  const renderModifiersLine = (oi: any) => {
                    if (!(oi.modifiers?.length > 0 || oi.item_notes)) return null;
                    return (
                      <div className="text-[11px] text-slate-500 truncate mt-0.5 leading-snug">
                        {oi.modifiers?.length > 0 &&
                          oi.modifiers.map((m: any, mIdx: number) => (
                            <React.Fragment key={m.id || mIdx}>
                              {mIdx > 0 && <span className="text-slate-300"> · </span>}
                              {m.modifier_name ? (
                                <>
                                  <span className="font-semibold text-slate-700">{m.modifier_name}:</span>{' '}
                                  <span>{m.option_name}</span>
                                </>
                              ) : (
                                <span>{m.option_name}</span>
                              )}
                            </React.Fragment>
                          ))}
                        {oi.modifiers?.length > 0 && oi.item_notes ? ' · ' : ''}
                        {oi.item_notes && <span className="text-orange-700 italic">{oi.item_notes}</span>}
                      </div>
                    );
                  };

                  const renderItemRow = (
                    oi: any,
                    opts?: {
                      rowKey?: string;
                      displayQty?: number;
                      displayTotal?: number;
                      isSplitFiredSlice?: boolean;
                      isUnsentDeltaSlice?: boolean;
                    }
                  ) => {
                    const sentQty = Number(oi.kot_sent_qty || 0);
                    const currentQty = Number(oi.quantity || 0);
                    const isKitchenFired = sentQty > 0;
                    const displayQty = opts?.displayQty ?? currentQty;
                    const displayTotal = opts?.displayTotal ?? Number(oi.line_total || 0);
                    const unitWithMods = Number(oi.unit_price) + Number(oi.modifiers_unit_total || 0);
                    const rowPending = Boolean(oi._optimistic);
                    const rowSyncing = Boolean(oi._syncing);
                    const canDec =
                      !opts?.isSplitFiredSlice &&
                      canEditTicketItems &&
                      !rowPending &&
                      (opts?.isUnsentDeltaSlice
                        ? displayQty >= 1
                        : isKitchenFired
                        ? currentQty > sentQty
                        : currentQty >= 1);
                    const canInc = !opts?.isSplitFiredSlice && canEditTicketItems && !rowPending;
                    const canRemove = canEditTicketItems && !rowPending;
                    const removeIsVoid = isKitchenFired && !opts?.isUnsentDeltaSlice;

                    return (
                      <div
                        key={opts?.rowKey || oi.id}
                        className={`px-3 py-1.5 flex items-center justify-between gap-2 transition-colors ${
                          rowPending ? 'bg-orange-50/50' : 'bg-white hover:bg-slate-50/70'
                        }`}
                      >
                        {/* Left: Dish Title + Sub-rate (+ modifiers/notes) */}
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs sm:text-[13px] text-slate-900 leading-tight truncate">
                            {oi.item_name_snapshot}
                            {oi.variant_name_snapshot ? ` (${oi.variant_name_snapshot})` : ''}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                            <span className="text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap">
                              {formatInr(unitWithMods)}
                            </span>
                            {(rowPending || rowSyncing) && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-px rounded border bg-amber-50 border-amber-200 text-amber-800 whitespace-nowrap">
                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                Save
                              </span>
                            )}
                          </div>
                          {renderModifiersLine(oi)}
                        </div>

                        {/* Right: Compact Stepper + Line Total + Void/Remove */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!orderClosed && (
                            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 gap-0.5">
                              <button
                                type="button"
                                disabled={!canDec}
                                onClick={() => handleQtyDelta(oi, -1)}
                                className="w-6 h-6 rounded-md bg-white text-slate-700 hover:bg-slate-50 shadow-2xs disabled:bg-transparent disabled:shadow-none disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
                                aria-label="Decrease quantity"
                                title={
                                  orderBilled
                                    ? 'Reopen bill to modify quantity'
                                    : opts?.isSplitFiredSlice || (isKitchenFired && currentQty <= sentQty)
                                    ? 'Already sent to kitchen — use Void button to cancel'
                                    : 'Decrease quantity'
                                }
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="min-w-[20px] text-center text-xs font-extrabold tabular-nums text-slate-900">
                                {displayQty}
                              </span>
                              <button
                                type="button"
                                disabled={!canInc}
                                onClick={() => handleQtyDelta(oi, 1)}
                                className="w-6 h-6 rounded-md bg-white text-slate-700 hover:bg-slate-50 shadow-2xs disabled:bg-transparent disabled:shadow-none disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
                                aria-label="Increase quantity"
                                title={orderBilled ? 'Reopen bill to add quantity' : 'Add 1 more'}
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}

                          <div className="min-w-[58px] text-right font-extrabold text-xs text-slate-900 tabular-nums">
                            {formatInr(displayTotal)}
                          </div>

                          {!orderClosed && (
                            <button
                              type="button"
                              disabled={!canRemove}
                              onClick={() =>
                                opts?.isUnsentDeltaSlice
                                  ? handleQtyDelta(oi, -displayQty)
                                  : handleRemoveItem(oi)
                              }
                              className={`w-6 h-6 rounded-lg border transition-colors flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed ${
                                removeIsVoid
                                  ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100'
                                  : 'border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50'
                              }`}
                              title={
                                orderBilled
                                  ? 'Reopen bill to remove item'
                                  : removeIsVoid
                                  ? 'Void / Cancel kitchen-fired item'
                                  : opts?.isUnsentDeltaSlice
                                  ? 'Remove unsent extra quantity'
                                  : 'Remove unsent item'
                              }
                              aria-label={removeIsVoid ? 'Void kitchen item' : 'Remove item'}
                            >
                              {removeIsVoid ? (
                                <Ban className="w-3 h-3" />
                              ) : (
                                <Trash2 className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  };

                  const activeKots = Array.isArray(committedOrder?.kotTickets)
                    ? committedOrder.kotTickets.filter((kt: any) => kt.status !== 'cancelled')
                    : [];

                  if (activeKots.length === 0) {
                    return visibleItems.map((oi: any) => renderItemRow(oi));
                  }

                  const itemById = new Map<string, any>(visibleItems.map((oi: any) => [oi.id, oi]));
                  const kotSliceCounts = new Map<string, number>();
                  const latestKotIndexByItem = new Map<string, number>();

                  activeKots.forEach((kt: any, ktIdx: number) => {
                    for (const ki of kt.items || []) {
                      if (ki.status === 'cancelled' || !ki.order_item_id) continue;
                      if (!itemById.has(ki.order_item_id)) continue;
                      kotSliceCounts.set(
                        ki.order_item_id,
                        (kotSliceCounts.get(ki.order_item_id) || 0) + 1
                      );
                      latestKotIndexByItem.set(ki.order_item_id, ktIdx);
                    }
                  });

                  const referencedItemIds = new Set<string>(kotSliceCounts.keys());

                  const pendingRows = visibleItems.filter((oi: any) => {
                    const unsent = Number(oi.quantity || 0) - Number(oi.kot_sent_qty || 0);
                    return unsent > 0 || !referencedItemIds.has(oi.id);
                  });

                  const groups = activeKots
                    .map((kt: any, ktIdx: number) => {
                      const rows = (kt.items || [])
                        .filter(
                          (ki: any) =>
                            ki.status !== 'cancelled' &&
                            ki.order_item_id &&
                            itemById.has(ki.order_item_id)
                        )
                        .map((ki: any) => {
                          const oi = itemById.get(ki.order_item_id);
                          const currentQty = Number(oi.quantity || 0);
                          const kotQty = Number(ki.quantity || 0);
                          const hasUnsentExtra = currentQty > Number(oi.kot_sent_qty || 0);
                          const isMultiKotItem = (kotSliceCounts.get(oi.id) || 0) > 1;
                          const isLatestKotSlice = latestKotIndexByItem.get(oi.id) === ktIdx;
                          const unitShare =
                            currentQty > 0 ? Number(oi.line_total || 0) / currentQty : 0;
                          const isSplitFiredSlice = hasUnsentExtra || (isMultiKotItem && !isLatestKotSlice);
                          return {
                            oi,
                            rowKey: `${kt.id}-${ki.id}`,
                            displayQty: kotQty,
                            displayTotal:
                              isMultiKotItem || hasUnsentExtra
                                ? unitShare * kotQty
                                : Number(oi.line_total || 0),
                            isSplitFiredSlice
                          };
                        });

                      return {
                        id: kt.id,
                        label: `KOT-${ktIdx + 1}`,
                        meta: [kt.kot_number, kt.station_name].filter(Boolean).join(' · '),
                        rows
                      };
                    })
                    .filter((g: any) => g.rows.length > 0);

                  if (groups.length === 0) {
                    return visibleItems.map((oi: any) => renderItemRow(oi));
                  }

                  return (
                    <>
                      {groups.map((group: any) => (
                        <React.Fragment key={group.id}>
                          <div className="px-3 py-1.5 bg-slate-50 border-y first:border-t-0 border-slate-200/80 flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold tracking-tight text-slate-800">
                              {group.label}
                            </span>
                            {group.meta && (
                              <span className="text-[10px] font-medium text-slate-400 truncate">
                                {group.meta}
                              </span>
                            )}
                          </div>
                          {group.rows.map((r: any) =>
                            renderItemRow(r.oi, {
                              rowKey: r.rowKey,
                              displayQty: r.displayQty,
                              displayTotal: r.displayTotal,
                              isSplitFiredSlice: r.isSplitFiredSlice
                            })
                          )}
                        </React.Fragment>
                      ))}

                      {pendingRows.length > 0 && (
                        <>
                          <div className="px-3 py-1.5 bg-amber-50/80 border-y border-amber-200/70 flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold tracking-tight text-amber-900">
                              Pending KOT
                            </span>
                            <span className="text-[10px] font-semibold text-amber-700">
                              Not sent yet
                            </span>
                          </div>
                          {pendingRows.map((oi: any) => {
                            const sentQty = Number(oi.kot_sent_qty || 0);
                            const currentQty = Number(oi.quantity || 0);
                            const isDeltaSlice = sentQty > 0 && referencedItemIds.has(oi.id);
                            const unsentQty = isDeltaSlice ? Math.max(0, currentQty - sentQty) : currentQty;
                            const unitShare =
                              currentQty > 0 ? Number(oi.line_total || 0) / currentQty : 0;
                            return renderItemRow(oi, {
                              rowKey: isDeltaSlice ? `pending-${oi.id}` : oi.id,
                              displayQty: unsentQty,
                              displayTotal: isDeltaSlice
                                ? unitShare * unsentQty
                                : Number(oi.line_total || 0),
                              isUnsentDeltaSlice: isDeltaSlice
                            });
                          })}
                        </>
                      )}
                    </>
                  );
                })()
              )}
            </div>

            {/* Totals & Actions */}
            {selectedOrder ? (
              <div className="px-3 py-2.5 border-t border-slate-200 bg-slate-50/70 space-y-1.5 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {hasPermission('pos:apply_discount') && (
                      <button
                        type="button"
                        disabled={busy || isOrderSyncing || !canEditTicketItems}
                        onClick={() => setDiscountModalOpen(true)}
                        className="inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline disabled:opacity-40"
                      >
                        <Tag className="w-3 h-3" />
                        {Number(selectedOrder.discount_amount) > 0
                          ? `Edit Disc (-${formatInr(selectedOrder.discount_amount)})`
                          : 'Discount'}
                      </button>
                    )}
                    {hasPermission('pos:update_order', 'pos:create_order') &&
                      (() => {
                        const chargeVis = getApplicableOrderCharges(selectedOrder, billingSettings);
                        if (!chargeVis.hasAny) return null;
                        return (
                          <button
                            type="button"
                            disabled={busy || isOrderSyncing || !canEditTicketItems}
                            onClick={() => {
                              setChargeForm({
                                servicePercentOverride:
                                  selectedOrder?.service_charge_percent_override !== null &&
                                  selectedOrder?.service_charge_percent_override !== undefined
                                    ? String(Number(selectedOrder.service_charge_percent_override))
                                    : selectedOrder?.service_charge_override === false
                                    ? '0'
                                    : '',
                                packagingOverride:
                                  selectedOrder?.packaging_charge_override !== null &&
                                  selectedOrder?.packaging_charge_override !== undefined
                                    ? String(selectedOrder.packaging_charge_override)
                                    : '',
                                deliveryOverride:
                                  selectedOrder?.delivery_charge_override !== null &&
                                  selectedOrder?.delivery_charge_override !== undefined
                                    ? String(selectedOrder.delivery_charge_override)
                                    : ''
                              });
                              setChargeErrors({});
                              setChargesModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:underline disabled:opacity-40"
                          >
                            Charges ({chargeVis.tags.join('/')})
                          </button>
                        );
                      })()}
                  </div>
                  <button
                    type="button"
                    disabled={busy || isOrderSyncing || !canEditTicketItems}
                    onClick={handleToggleTaxMode}
                    className="font-semibold text-slate-600 hover:underline ml-auto disabled:opacity-40"
                  >
                    Tax: {selectedOrder.tax_mode === 'igst' ? 'IGST' : 'CGST+SGST'}
                  </button>
                </div>

                {(() => {
                  const totals = computeDisplayBillTotals(selectedOrder);
                  return (
                    <div className="space-y-0.5 text-[11px] text-slate-600 tabular-nums leading-tight">
                      {totals.discountAmount > 0 && (
                        <>
                          <div className="flex justify-between">
                            <span>Subtotal</span>
                            <span>{formatInr(totals.subtotal)}</span>
                          </div>
                          <div className="flex justify-between text-emerald-700 font-semibold">
                            <span>Discount</span>
                            <span>-{formatInr(totals.discountAmount)}</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between font-semibold text-slate-800">
                        <span>Item Total</span>
                        <span>{formatInr(totals.itemTotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Taxable Amount</span>
                        <span>{formatInr(totals.taxableAmount)}</span>
                      </div>
                      {selectedOrder.tax_mode === 'igst' ? (
                        <div className="flex justify-between">
                          <span>IGST</span>
                          <span>{formatInr(totals.gstAmount)}</span>
                        </div>
                      ) : (
                        <div className="flex justify-between">
                          <span>GST (CGST + SGST)</span>
                          <span>{formatInr(totals.gstAmount)}</span>
                        </div>
                      )}
                      {Number(selectedOrder.service_charge_amount) > 0 && (
                        <div className="flex justify-between">
                          <span>{billingSettings?.serviceChargeLabel || 'Service Charge'}</span>
                          <span>{formatInr(selectedOrder.service_charge_amount)}</span>
                        </div>
                      )}
                      {Number(selectedOrder.packaging_charge_amount) > 0 && (
                        <div className="flex justify-between">
                          <span>{billingSettings?.packagingChargeLabel || 'Packaging Charge'}</span>
                          <span>{formatInr(selectedOrder.packaging_charge_amount)}</span>
                        </div>
                      )}
                      {Number(selectedOrder.delivery_charge_amount) > 0 && (
                        <div className="flex justify-between">
                          <span>{billingSettings?.deliveryChargeLabel || 'Delivery Charge'}</span>
                          <span>{formatInr(selectedOrder.delivery_charge_amount)}</span>
                        </div>
                      )}
                      {Number(selectedOrder.round_off || 0) !== 0 && (
                        <div className="flex justify-between">
                          <span>Round Off</span>
                          <span>
                            {Number(selectedOrder.round_off) > 0 ? '+' : ''}
                            {formatInr(selectedOrder.round_off)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm sm:text-base font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
                        <span className="inline-flex items-center gap-1.5">
                          <span>Grand Total</span>
                          {isOrderSyncing && (
                            <span className="text-[10px] font-semibold text-amber-700">(saving...)</span>
                          )}
                        </span>
                        <span>{formatInr(selectedOrder.grand_total)}</span>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  {hasPermission('kot:send', 'pos:create_order') && (
                    <button
                      type="button"
                      disabled={busy || isOrderSyncing || orderClosed || pendingKotCount === 0}
                      onClick={handleSendKot}
                      className="min-h-[46px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold hover:bg-slate-800 disabled:opacity-40 active:scale-[0.98] transition-all"
                    >
                      {busy && checkoutMode === 'kot' ? (
                        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                      ) : (
                        <ChefHat className="w-4 h-4 shrink-0" />
                      )}
                      <span>{busy && checkoutMode === 'kot' ? 'Sending...' : `KOT (${pendingKotCount})`}</span>
                    </button>
                  )}
                  {hasPermission('billing:generate_invoice') && (
                    <button
                      type="button"
                      disabled={busy || isOrderSyncing || orderClosed || visibleItems.length === 0}
                      onClick={handleOpenBilling}
                      className="min-h-[46px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 disabled:opacity-40 active:scale-[0.98] transition-all"
                    >
                      {busy && checkoutMode === 'bill' ? (
                        <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                      ) : (
                        <Receipt className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {busy && checkoutMode === 'bill'
                          ? 'Generating...'
                          : isOrderSyncing
                          ? 'Saving...'
                          : orderBilled
                          ? 'Collect Payment'
                          : 'Bill & Pay'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-center text-xs text-slate-400 shrink-0">
                Add items to stage a draft — Order # and Bill generate only on KOT / Bill &amp; Pay.
              </div>
            )}
          </>
        )}
      </>
    ) : undefined;

  return (
    <AppLayout title="POS Terminal" rightPanel={posTicketPanel}>
      {posView === 'tables' ? (
        <div className="space-y-4">
          {/* 2-Zone Resizable Workspace: Dining Floor + Takeaway/Delivery Hub */}
          <div
            ref={floorSplitRef}
            style={{ '--pos-floor-width': `${floorResize.size}%` } as React.CSSProperties}
            className="flex flex-col lg:flex-row gap-4 lg:gap-1.5 items-start"
          >
            {/* Left Zone: Floor & Tables */}
            <div className="w-full lg:w-[var(--pos-floor-width)] lg:shrink-0 min-w-0 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/60 space-y-3">
                {/* Row 1: Title, Live Counts & Refresh */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h2 className="text-sm font-extrabold text-slate-900 tracking-tight">Dining Floor</h2>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                      {availableTableCount} Free
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                      {occupiedTableCount} Occupied
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {hasPermission('settings:manage') && (
                      <Link
                        to="/app/settings?tab=pos"
                        title="Customize POS Settings"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">POS Settings</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleManualRefresh}
                      disabled={refreshing}
                      title="Refresh POS tables and orders"
                      className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 shrink-0 shadow-2xs"
                      aria-label="Refresh POS"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">Refresh</span>
                    </button>
                  </div>
                </div>

                {/* Row 2: Floor Section Filter Tabs + Semantic Status Legend */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-200/70">
                  {tableSections.length > 1 ? (
                    <div className="flex flex-wrap items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 max-w-full">
                      <button
                        type="button"
                        onClick={() => setFloorFilter('')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                          activeFloorFilter === ''
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                        }`}
                      >
                        All ({tables.length})
                      </button>
                      {tableSections.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setFloorFilter(sec)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                            activeFloorFilter === sec
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                          }`}
                        >
                          {sec}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-slate-600 font-medium">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" /> Available
                    </span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full bg-rose-500" /> Occupied
                    </span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full bg-amber-500" /> Partial / Hold
                    </span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span className="w-2 h-2 rounded-full bg-blue-500" /> Reserved
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-5">
                {tables.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
                    <div className="text-base font-bold text-slate-800">No dining tables configured yet</div>
                    <p className="text-sm text-slate-500">
                      Use Takeaway / Delivery above or add tables in Tables & Floor management.
                    </p>
                  </div>
                ) : (
                  visibleSections.map((section) => (
                    <div key={section} className="space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          {section}
                        </h3>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {tables.filter((t) => (t.floor_section || 'Main Hall') === section).length} table(s)
                        </span>
                      </div>

                      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,170px),1fr))] sm:grid-cols-[repeat(auto-fill,minmax(196px,1fr))] gap-3.5">
                        {tables
                          .filter((t) => (t.floor_section || 'Main Hall') === section)
                          .map((t) => {
                            const isOccupied = Boolean(t.active_order_id) || t.status === 'occupied';
                            const isReserved = !isOccupied && t.status === 'reserved';
                            const isCleaning = !isOccupied && t.status === 'cleaning';
                            const tableDraft = !isOccupied
                              ? posDrafts.find((d) => d.order_type === 'dine_in' && d.table_id === t.id)
                              : null;
                            const hasDraft = Boolean(tableDraft && (tableDraft.items?.length || 0) > 0);
                            const linkedOrder = t.active_order_id
                              ? activeOrders.find((o) => o.id === t.active_order_id)
                              : null;
                            const isPartial = linkedOrder?.status === 'partially_paid' || Number(linkedOrder?.paid_amount || 0) > 0.009;
                            const isHeld =
                              !isPartial &&
                              Boolean(linkedOrder?.is_payment_held ?? t.active_order_payment_held);
                            const isBilled = linkedOrder?.status === 'billed';
                            const paidAmt = Number(linkedOrder?.paid_amount || 0);
                            const dueAmt = Number(linkedOrder?.due_amount ?? t.active_order_total ?? 0);
                            const holdNote = linkedOrder?.payment_hold_note || t.active_order_hold_note || '';
                            const useAmberSurface = isOccupied && (isPartial || isHeld);

                            const elapsedMins =
                              isOccupied &&
                              posSettings?.showTableElapsedTimer !== false &&
                              linkedOrder?.created_at
                                ? Math.max(
                                    1,
                                    Math.floor(
                                      (Date.now() - new Date(linkedOrder.created_at).getTime()) / 60000
                                    )
                                  )
                                : 0;
                            const elapsedLabel =
                              elapsedMins >= 60
                                ? `${Math.floor(elapsedMins / 60)}h ${String(elapsedMins % 60).padStart(2, '0')}m`
                                : `${elapsedMins}m`;

                            const statusLabel = isOccupied
                              ? isHeld
                                ? 'On Hold'
                                : isPartial
                                ? 'Partial'
                                : isBilled
                                ? 'Billed'
                                : 'Running'
                              : hasDraft
                              ? 'Draft'
                              : isReserved
                              ? 'Reserved'
                              : isCleaning
                              ? 'Cleaning'
                              : 'Free';

                            const cardSurface = isOccupied
                              ? useAmberSurface
                                ? 'bg-amber-50/90 border-amber-200 hover:bg-amber-100/70 hover:border-amber-300'
                                : isBilled
                                ? 'bg-rose-50 border-rose-200 hover:bg-rose-100/75 hover:border-rose-300'
                                : 'bg-rose-50/60 border-rose-200/90 hover:bg-rose-50 hover:border-rose-300'
                              : hasDraft
                              ? 'bg-orange-50/80 border-orange-200 hover:bg-orange-100/60 hover:border-orange-300'
                              : isReserved
                              ? 'bg-blue-50/80 border-blue-200 hover:bg-blue-100/60 hover:border-blue-300'
                              : isCleaning
                              ? 'bg-slate-50 border-dashed border-slate-300 hover:bg-amber-50/40 hover:border-amber-300'
                              : 'bg-white border-slate-200 hover:bg-emerald-50/35 hover:border-emerald-300';

                            const statusTagClass = isOccupied
                              ? useAmberSurface
                                ? 'bg-amber-600 text-white'
                                : isBilled
                                ? 'bg-rose-600 text-white'
                                : 'bg-rose-100 text-rose-700'
                              : '';

                            const dotColor = hasDraft
                              ? 'bg-orange-500'
                              : isReserved
                              ? 'bg-blue-500'
                              : isCleaning
                              ? 'bg-amber-500'
                              : 'bg-emerald-500';

                            const dotTextColor = hasDraft
                              ? 'text-orange-700'
                              : isReserved
                              ? 'text-blue-700'
                              : isCleaning
                              ? 'text-amber-700'
                              : 'text-emerald-700';

                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => handleTableClick(t)}
                                className={`group w-full min-w-0 text-left rounded-xl border p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_4px_12px_rgba(15,23,42,0.07)] transition-all duration-150 active:scale-[0.98] flex flex-col justify-between min-h-[132px] text-slate-900 ${cardSurface}`}
                              >
                                {/* Top Zone: Table # + Quiet Status / Timer */}
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[22px] font-extrabold leading-none tracking-tight text-slate-900 truncate min-w-0">
                                      {t.table_number}
                                    </span>

                                    {isOccupied ? (
                                      elapsedMins > 0 ? (
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 border text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                                            useAmberSurface
                                              ? 'border-amber-200/80 text-amber-800'
                                              : 'border-rose-200/80 text-rose-700'
                                          }`}
                                        >
                                          <Clock className="w-3 h-3 shrink-0 opacity-75" />
                                          {elapsedLabel}
                                        </span>
                                      ) : null
                                    ) : (
                                      <span
                                        className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${dotTextColor}`}
                                      >
                                        <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                                        {statusLabel}
                                      </span>
                                    )}
                                  </div>

                                  {/* Meta Line */}
                                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 min-w-0">
                                    {t.active_order_id ? (
                                      <>
                                        <span className="font-mono text-slate-600 truncate">
                                          {t.active_order_number}
                                        </span>
                                        <span className="text-slate-300 shrink-0">·</span>
                                        <span className="inline-flex items-center gap-1 shrink-0">
                                          <Users className="w-3.5 h-3.5 text-slate-400" />
                                          {t.capacity}
                                        </span>
                                      </>
                                    ) : hasDraft && tableDraft ? (
                                      <span className="truncate text-orange-700/80">
                                        {tableDraft.items.reduce(
                                          (s: number, it: any) => s + Number(it.quantity || 0),
                                          0
                                        )}{' '}
                                        items · {t.capacity} seats
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 text-slate-400">
                                        <Users className="w-3.5 h-3.5 shrink-0" />
                                        <span>{t.capacity} seats</span>
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Bottom Zone: Amount + Status OR Quiet Action */}
                                <div className="mt-auto pt-3.5">
                                  {t.active_order_id ? (
                                    <div className="space-y-1.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <span
                                          className={`text-[18px] font-extrabold leading-none tabular-nums tracking-tight shrink-0 ${
                                            useAmberSurface
                                              ? 'text-amber-900'
                                              : isBilled
                                              ? 'text-rose-700'
                                              : 'text-slate-900'
                                          }`}
                                        >
                                          {formatInr(t.active_order_total)}
                                        </span>
                                        <span
                                          className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded whitespace-nowrap shrink-0 leading-tight ${statusTagClass}`}
                                        >
                                          {statusLabel}
                                        </span>
                                      </div>

                                      {(paidAmt > 0 || isPartial) && (
                                        <div className="pt-1.5 border-t border-amber-200/70 flex items-center justify-between gap-1 text-[11px] font-bold tabular-nums">
                                          <span className="text-emerald-700 truncate">
                                            Paid {formatInr(paidAmt)}
                                          </span>
                                          <span className="text-rose-700 whitespace-nowrap shrink-0">
                                            Due {formatInr(dueAmt)}
                                          </span>
                                        </div>
                                      )}

                                      {isHeld && paidAmt <= 0 && (
                                        <div className="pt-1.5 border-t border-amber-200/70 text-[11px] font-semibold text-amber-800 truncate flex items-center gap-1">
                                          <Clock className="w-3 h-3 shrink-0" />
                                          <span className="truncate">{holdNote || 'Payment On Hold'}</span>
                                        </div>
                                      )}
                                    </div>
                                  ) : hasDraft && tableDraft ? (
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[18px] font-extrabold leading-none tabular-nums text-orange-700 shrink-0">
                                        {formatInr(tableDraft.grand_total)}
                                      </span>
                                      <span className="text-xs font-semibold text-orange-700/90 group-hover:underline">
                                        Resume
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex items-center justify-between gap-2">
                                      <span
                                        className={`text-xs font-medium transition-colors ${
                                          isReserved
                                            ? 'text-blue-700/90'
                                            : isCleaning
                                            ? 'text-slate-600 group-hover:text-amber-700'
                                            : 'text-slate-400 group-hover:text-emerald-700'
                                        }`}
                                      >
                                        {isReserved
                                          ? 'Seat guests'
                                          : isCleaning
                                          ? 'Mark ready'
                                          : 'New order'}
                                      </span>
                                      <span
                                        className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
                                          isReserved
                                            ? 'bg-blue-100 text-blue-700 group-hover:bg-blue-600 group-hover:text-white'
                                            : isCleaning
                                            ? 'bg-slate-200/70 text-slate-600 group-hover:bg-amber-500 group-hover:text-white'
                                            : 'bg-slate-100 text-slate-400 group-hover:bg-emerald-600 group-hover:text-white'
                                        }`}
                                      >
                                        <Plus className="w-4 h-4" />
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <ResizeHandle
              variant="gap"
              className="hidden lg:flex"
              isDragging={floorResize.isDragging}
              label="Resize Dining Floor and Takeaway/Hold panels (drag or double-click to reset)"
              {...floorResize.handleProps}
            />

            {/* Right Zone: All Takeaway & Delivery Orders, Create & Hold Bills */}
            <div className="w-full lg:flex-1 min-w-0 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              {/* Header + Create Order Buttons */}
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900">
                    {publicConfig?.features.enableDelivery !== false ? 'Takeaway & Delivery' : 'Takeaway Orders'}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 tabular-nums mt-0.5">
                    Total Orders: <span className="font-extrabold text-slate-900">{tdSummary.totalOrders}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startNewOrderType('takeaway')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 shadow-sm active:scale-[0.98] transition-transform whitespace-nowrap"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                    <span>+ Takeaway</span>
                  </button>
                  {publicConfig?.features.enableDelivery !== false && (
                    <button
                      type="button"
                      onClick={() => startNewOrderType('delivery')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 shadow-sm active:scale-[0.98] transition-transform whitespace-nowrap"
                    >
                      <Truck className="w-3.5 h-3.5 shrink-0" />
                      <span>+ Delivery</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Tabs & Search */}
              <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/40 space-y-2">
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-slate-200">
                  {[
                    { id: 'all' as const, label: `All (${tdSummary.totalOrders})` },
                    { id: 'takeaway' as const, label: `Takeaway (${tdSummary.takeawayOrders})` },
                    ...(publicConfig?.features.enableDelivery !== false
                      ? [{ id: 'delivery' as const, label: `Delivery (${tdSummary.deliveryOrders})` }]
                      : []),
                    { id: 'hold' as const, label: `Hold / Due (${holdBills.length})` }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTdFilter(tab.id)}
                      className={`sm:flex-1 px-2 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                        tdFilter === tab.id
                          ? tab.id === 'hold'
                            ? 'bg-amber-600 text-white'
                            : 'bg-slate-900 text-white'
                          : tab.id === 'hold' && holdBills.length > 0
                          ? 'text-amber-700 bg-amber-50/70 hover:bg-amber-100/70'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {(tdFilter === 'hold' ? holdBills.length > 0 : tdOrders.length > 0) && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={tdSearch}
                      onChange={(e) => setTdSearch(e.target.value)}
                      placeholder={
                        tdFilter === 'hold'
                          ? 'Search held bill #, table, guest, note...'
                          : 'Search order #, guest, mobile...'
                      }
                      className="w-full pl-8 pr-8 py-1.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                    />
                    {tdSearch && (
                      <button
                        type="button"
                        onClick={() => setTdSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                        title="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Orders List or Hold / Due List */}
              {tdFilter === 'hold' ? (
                filteredHoldBills.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <PauseCircle className="w-7 h-7 text-slate-300 mx-auto" />
                    <div className="text-sm font-bold text-slate-700">
                      {holdBills.length === 0 ? 'No held or partially paid bills' : 'No bills match this search'}
                    </div>
                    <p className="text-xs text-slate-500 max-w-[260px] mx-auto">
                      Bills saved via Hold Pay or Partially Paid appear here for quick collection even when a table is released.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[480px] lg:max-h-[calc(100dvh-20rem)] overflow-y-auto">
                    {filteredHoldBills.map((ao) => {
                      const paidAmt = Number(ao.paid_amount || 0);
                      const dueAmt = Number(ao.due_amount ?? ao.grand_total ?? 0);
                      const isPartialBill = ao.status === 'partially_paid' || paidAmt > 0.009;
                      const isHeldBill = Boolean(ao.is_payment_held) && !isPartialBill;
                      return (
                        <div key={ao.id} className="px-4 py-3 hover:bg-amber-50/40 transition-colors space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-900 text-white">
                                  {ao.order_type === 'dine_in'
                                    ? ao.table_number
                                      ? `Table ${ao.table_number}`
                                      : 'Dine-In · Freed'
                                    : ao.order_type}
                                </span>
                                <span className="text-xs font-extrabold text-slate-900">{ao.order_number}</span>
                                {isHeldBill && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                    <PauseCircle className="w-3 h-3" /> On Hold
                                  </span>
                                )}
                                {isPartialBill && (
                                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                                    Partial
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-700 font-medium truncate">
                                {ao.customer_name || 'Walk-in Customer'}
                                {ao.customer_phone ? ` · ${ao.customer_phone}` : ''}
                              </div>
                              {isHeldBill && ao.payment_hold_note && (
                                <div className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2 py-1 truncate">
                                  {ao.payment_hold_note}
                                </div>
                              )}
                            </div>

                            <div className="text-right shrink-0">
                              <div className="text-sm font-extrabold text-rose-700 tabular-nums">
                                Due {formatInr(dueAmt)}
                              </div>
                              {paidAmt > 0 ? (
                                <div className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                                  Paid {formatInr(paidAmt)} of {formatInr(ao.grand_total)}
                                </div>
                              ) : (
                                <div className="text-[11px] text-slate-400">
                                  {formatDateTimeIst(ao.payment_held_at || ao.created_at)}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                selectOrderById(ao.id, {
                                  orderType: ao.order_type,
                                  tableId: ao.table_id,
                                  orderNumber: ao.order_number
                                })
                              }
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Open
                            </button>
                            {hasPermission('pos:record_payment') && (
                              <button
                                type="button"
                                disabled={collectingOrderId === ao.id}
                                onClick={() => handleCollectOrderPayment(ao.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 shadow-sm"
                              >
                                {collectingOrderId === ao.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Banknote className="w-3.5 h-3.5" />
                                )}
                                <span>Collect {formatInr(dueAmt)}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : filteredTdOrders.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <ShoppingBag className="w-7 h-7 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-slate-700">
                    {tdOrders.length === 0
                      ? 'No active Takeaway or Delivery orders'
                      : 'No orders match this filter'}
                  </div>
                  <p className="text-xs text-slate-500">
                    Use + Takeaway or + Delivery above to create a new order.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[480px] lg:max-h-[calc(100dvh-20rem)] overflow-y-auto">
                  {filteredTdOrders.map((ao) => {
                    const isClosed = ['paid', 'cancelled'].includes(ao.status);
                    return (
                      <button
                        key={ao.id}
                        type="button"
                        onClick={() => {
                          if (isClosed) {
                            navigate(`/app/orders/${ao.id}`);
                          } else {
                            selectOrderById(ao.id, {
                              orderType: ao.order_type,
                              tableId: ao.table_id,
                              orderNumber: ao.order_number
                            });
                          }
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                ao.order_type === 'delivery'
                                  ? 'bg-orange-100 text-orange-800'
                                  : 'bg-slate-900 text-white'
                              }`}
                            >
                              {ao.order_type}
                            </span>
                            <span className="text-xs font-extrabold text-slate-900">{ao.order_number}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                                ORDER_STATUS_STYLE[ao.status] || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {String(ao.status || '').replace('_', ' ')}
                            </span>
                            {ao.is_payment_held &&
                              !isClosed &&
                              ao.status !== 'partially_paid' &&
                              Number(ao.paid_amount || 0) <= 0.009 && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                Hold
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 truncate">
                            {ao.customer_name || 'Walk-in Customer'}
                            {ao.customer_phone ? ` · ${ao.customer_phone}` : ''}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {ao.item_count ?? 0} item(s) · {formatDateTimeIst(ao.created_at)}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                            {formatInr(ao.grand_total)}
                          </div>
                          <div
                            className={`text-[11px] font-semibold mt-0.5 ${
                              isClosed ? 'text-slate-500' : 'text-orange-600'
                            }`}
                          >
                            {isClosed ? 'View Bill →' : 'Open →'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {tdFilter !== 'hold' && tdSummary.totalOrders > tdOrders.length && (
                <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Showing latest {tdOrders.length} of {tdSummary.totalOrders}
                  </span>
                  <Link to="/app/orders" className="font-bold text-orange-600 hover:underline">
                    View all →
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
      <>
      <div className="pb-24 lg:pb-0 min-w-0 lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
        {/* Unified Menu Browser Card (3 independent scroll containers on desktop: Categories, Menu, Cart Ticket) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col lg:flex-1 lg:min-h-0">
            {/* Top Touch Menu Toolbar (pinned above Categories & Menu) */}
            <div className="shrink-0 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 bg-slate-50/60">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    ++orderRequestSeqRef.current;
                    setOrderLoading(false);
                    setOrderLoadError(null);
                    setPendingOrderLabel('');
                    setMobileCartOpen(false);
                    setPosView('tables');
                  }}
                  title="Back to Tables"
                  aria-label="Back to Tables"
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold hover:bg-slate-800 shrink-0 transition-colors active:scale-[0.98]"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Tables</span>
                </button>

                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      platformCaps.showShortcuts
                        ? `Search item or SKU (${platformCaps.shortcuts.search})...`
                        : 'Search item or SKU...'
                    }
                    className="w-full min-h-[42px] pl-9 pr-9 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1.5"
                      title="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {showStationFilter && (
                  <Select
                    value={stationFilter}
                    onChange={(val) => setStationFilter(val)}
                    ariaLabel="Filter by Kitchen Station"
                    className="w-44 shrink-0"
                    buttonClassName="min-h-[42px] text-xs sm:text-sm font-semibold"
                    options={[
                      { value: '', label: 'All Stations' },
                      ...stationFilterOptions.map((stName) => ({ value: stName, label: stName }))
                    ]}
                  />
                )}

                <div className="w-full sm:w-auto inline-flex items-center p-1 rounded-xl bg-white border border-slate-200 max-w-full overflow-x-auto">
                  {[
                    { value: '', label: 'All', dot: '' },
                    { value: 'veg', label: 'Veg', dot: 'bg-emerald-600' },
                    { value: 'non_veg', label: 'Non-Veg', dot: 'bg-red-600' },
                    { value: 'egg', label: 'Egg', dot: 'bg-amber-600' }
                  ].map((ft) => (
                    <button
                      key={ft.value || 'all'}
                      type="button"
                      onClick={() => setFoodFilter(ft.value)}
                      className={`min-h-[34px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                        foodFilter === ft.value
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      {ft.dot && (
                        <span
                          className={`w-2 h-2 rounded-full ${
                            foodFilter === ft.value ? 'bg-white' : ft.dot
                          }`}
                        />
                      )}
                      {ft.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Split Category Rail + Menu Grid (Independent Scroll #1 Categories + Scroll #2 Menu) */}
            {orderLoading ? (
              <PosMenuGridSkeleton />
            ) : (
            <div className="flex-1 flex flex-col xl:flex-row min-h-0 overflow-hidden">
              {/* Scroll #1: Resizable Categories Sidebar */}
              <aside
                style={{ '--pos-cat-width': `${categoryResize.size}px` } as React.CSSProperties}
                className="xl:w-[var(--pos-cat-width)] shrink-0 border-b xl:border-b-0 xl:border-r border-slate-200 bg-slate-50/60 p-2 xl:py-2.5 xl:pl-2.5 xl:pr-0 flex flex-col xl:h-full min-h-0"
              >
                <div className="hidden xl:flex items-center justify-between px-2 pr-3 pb-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0">
                  <span>Categories</span>
                  <span>{categories.length}</span>
                </div>
                <div className="flex xl:flex-col gap-1.5 overflow-x-auto xl:overflow-x-hidden xl:overflow-y-auto xl:flex-1 min-h-0 xl:pr-1">
                  <button
                    type="button"
                    onClick={() => setCatFilter('')}
                    className={`shrink-0 min-h-[40px] xl:min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                      catFilter === ''
                        ? 'bg-orange-600 text-white shadow-sm'
                        : 'bg-white xl:bg-transparent border xl:border-0 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate">All Items</span>
                    <span
                      className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                        catFilter === ''
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {menuItems.length}
                    </span>
                  </button>

                  {categories.map((c) => {
                    const count = menuItems.filter((it) => it.category_id === c.id).length;
                    const active = catFilter === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCatFilter(c.id)}
                        className={`shrink-0 min-h-[40px] xl:min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                          active
                            ? 'bg-orange-600 text-white shadow-sm'
                            : 'bg-white xl:bg-transparent border xl:border-0 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{c.name}</span>
                        <span
                          className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </aside>

              <ResizeHandle
                className="hidden xl:flex"
                isDragging={categoryResize.isDragging}
                label="Resize menu categories sidebar (drag or double-click to reset)"
                {...categoryResize.handleProps}
              />

              {/* Scroll #2: Dish Cards Area */}
              <div className="flex-1 pl-2.5 sm:pl-3 py-2.5 sm:py-3 pr-0 flex flex-col min-w-0 min-h-0 overflow-hidden">
                <div className="flex items-center justify-between gap-2 mb-2.5 pr-2.5 sm:pr-3 shrink-0">
                  <div className="text-xs font-semibold text-slate-500">
                    <span className="font-bold text-slate-800">
                      {catFilter ? categories.find((c) => c.id === catFilter)?.name || 'Category' : 'All Items'}
                    </span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="tabular-nums">
                      {filteredMenu.length} {filteredMenu.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  {platformCaps.showShortcuts && posSettings?.showKeyboardHints !== false && (
                    <div className="hidden lg:block text-[11px] text-slate-400">
                      {platformCaps.shortcuts.search} Search · {platformCaps.shortcuts.kot} KOT ·{' '}
                      {platformCaps.shortcuts.pay} Pay
                    </div>
                  )}
                </div>

                <div className="flex-1 min-h-0 lg:overflow-y-auto pr-1.5">
                {filteredMenu.length === 0 ? (
                  <div className="flex-1 rounded-2xl border border-dashed border-slate-200 p-8 text-center flex flex-col items-center justify-center gap-2 min-h-[220px]">
                    <Search className="w-6 h-6 text-slate-300" />
                    <div className="text-sm font-bold text-slate-700">No items match your filter</div>
                    {(search || catFilter || (showStationFilter && stationFilter) || foodFilter) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setCatFilter('');
                          setStationFilter('');
                          setFoodFilter('');
                        }}
                        className="mt-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div
                    className={`grid ${
                      posSettings?.menuGridDensity === 'large'
                        ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4'
                        : posSettings?.menuGridDensity === 'comfortable'
                        ? 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4'
                        : 'grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3'
                    }`}
                  >
                    {filteredMenu.map((item) => {
                      const hasOptions = item.variants?.length > 0 || item.modifiers?.length > 0;
                      const cartMatches = visibleItems.filter((oi: any) => oi.menu_item_id === item.id);
                      const inCartQty = cartMatches.reduce(
                        (sum: number, oi: any) => sum + Number(oi.quantity || 0),
                        0
                      );
                      const cardSyncing = cartMatches.some((oi: any) => oi._optimistic || oi._syncing);
                      const lastSimpleCartRow =
                        !hasOptions && canEditTicketItems
                          ? [...cartMatches]
                              .reverse()
                              .find(
                                (oi: any) =>
                                  !oi._optimistic &&
                                  Number(oi.quantity || 0) > Number(oi.kot_sent_qty || 0)
                              )
                          : null;
                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleAddItemClick(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleAddItemClick(item);
                            }
                          }}
                          className={`group cursor-pointer select-none min-w-0 overflow-hidden text-left bg-white rounded-2xl border-2 p-3 hover:border-orange-500 hover:shadow-md active:scale-[0.98] transition-all flex flex-col justify-between ${
                            posSettings?.menuGridDensity === 'large'
                              ? 'min-h-[144px]'
                              : posSettings?.menuGridDensity === 'comfortable'
                              ? 'min-h-[130px]'
                              : 'min-h-[118px]'
                          } ${
                            inCartQty > 0 ? 'border-orange-500 bg-orange-50/20' : 'border-slate-200'
                          }`}
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2 min-w-0">
                                {posSettings?.showItemImagesOnPos && item.image_url && (
                                  <img
                                    src={resolveAssetUrl(item.image_url)}
                                    alt={item.name}
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                  />
                                )}
                                <span className="font-bold text-xs sm:text-sm text-slate-900 leading-snug line-clamp-2 min-w-0">
                                  {item.name}
                                </span>
                              </div>
                              <span
                                className={`w-3.5 h-3.5 mt-0.5 border-2 rounded-sm shrink-0 flex items-center justify-center ${
                                  item.food_type === 'veg'
                                    ? 'border-emerald-600 text-emerald-600'
                                    : item.food_type === 'non_veg'
                                    ? 'border-red-600 text-red-600'
                                    : 'border-amber-600 text-amber-600'
                                }`}
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1 min-w-0">
                              <span className="text-[11px] text-slate-400 truncate">
                                {item.category_name}
                                {posSettings?.showSkuOnTiles && item.sku ? ` · ${item.sku}` : ''}
                              </span>
                              {hasOptions && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                  Options
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 min-w-0">
                            <span className="font-extrabold text-xs sm:text-sm text-orange-700 tabular-nums whitespace-nowrap">
                              {formatInr(item.base_price)}
                            </span>
                            {inCartQty > 0 ? (
                              <div className="flex items-center gap-1 shrink-0">
                                {lastSimpleCartRow && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleQtyDelta(lastSimpleCartRow, -1);
                                    }}
                                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-extrabold flex items-center justify-center shrink-0"
                                    aria-label={`Decrease ${item.name}`}
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                )}
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 sm:py-1 rounded-lg bg-orange-600 text-white tabular-nums whitespace-nowrap shrink-0">
                                  {cardSyncing && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                                  <span>{inCartQty}×</span>
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-orange-50 text-orange-700 group-hover:bg-orange-600 group-hover:text-white whitespace-nowrap shrink-0 transition-colors">
                                + Add
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                </div>
              </div>
            </div>
            )}
        </div>
      </div>

      {/* Mobile & Tablet Order Ticket Drawer Modal */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileCartOpen(false);
          }}
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden">
            {posTicketPanel}
          </div>
        </div>
      )}

      {/* Mobile & Tablet Sticky Bottom Order Bar */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-3 py-2.5 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] flex items-center justify-between gap-2">
        <div className="min-w-0">
          {orderLoading ? (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin text-orange-600" />
                <span>Loading {pendingOrderLabel || 'order'}...</span>
              </div>
              <div className="h-4 w-20 rounded ui-shimmer" />
            </div>
          ) : (
            <>
              <div className="text-[11px] font-semibold text-slate-500 truncate">
                {visibleItems.reduce((sum: number, it: any) => sum + Number(it.quantity || 0), 0)} item(s)
                {selectedTableObj ? ` · Table ${selectedTableObj.table_number}` : ''}
              </div>
              <div className="text-base font-extrabold text-slate-900 tabular-nums">
                {formatInr(selectedOrder?.grand_total || 0)}
              </div>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {selectedOrder && pendingKotCount > 0 && hasPermission('kot:send') && (
            <button
              type="button"
              disabled={busy || isOrderSyncing}
              onClick={handleSendKot}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-40"
            >
              <ChefHat className="w-4 h-4" />
              <span>KOT ({pendingKotCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 shadow-sm"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{isOrderSyncing ? 'Saving...' : 'View Order'}</span>
          </button>
        </div>
      </div>
      </>
      )}

      {/* Dish Modal (Quantity, Variants, Addons, Price Override & Notes) */}
      <PosItemModal
        item={customizingItem}
        canChangePrice={canChangePrice}
        showQuickNotesBar={posSettings?.showQuickNotesBar !== false}
        onClose={() => setCustomizingItem(null)}
        onAdd={handleModalAddItem}
      />

      {/* Enhanced Bill Discount Modal */}
      <DiscountModal
        order={selectedOrder}
        isOpen={discountModalOpen}
        isOwner={Boolean(session?.roles.some((r) => r.slug === 'owner'))}
        maxDiscountPercent={session?.maxDiscountPercent ?? 0}
        maxDiscountAmount={session?.maxDiscountAmount ?? null}
        onClose={() => setDiscountModalOpen(false)}
        onApplied={(updated) => setSelectedOrder(updated)}
        onDraftDiscount={async ({ discountType, discountValue, discountReason }) => {
          mutateActiveDraft(
            (cur) => ({
              ...cur,
              discountType,
              discountValue,
              discountReason
            }),
            true
          );
        }}
      />

      {/* Transfer / Merge Table Modal */}
      <PosTransferMergeModal
        isOpen={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        selectedOrder={selectedOrder}
        tables={tables}
        activeOrders={activeOrders}
        transferTargetTableId={transferTargetTableId}
        setTransferTargetTableId={setTransferTargetTableId}
        mergeSourceOrderId={mergeSourceOrderId}
        setMergeSourceOrderId={setMergeSourceOrderId}
        onTransfer={handleTransferTable}
        onMerge={handleMergeOrder}
      />

      {/* Void Kitchen-Fired Item Modal */}
      <Modal
        isOpen={Boolean(voidItemTarget)}
        onClose={() => setVoidItemTarget(null)}
        title="Void Kitchen Item"
        subtitle={
          voidItemTarget
            ? `${voidItemTarget.item_name_snapshot} · KOT ${voidItemTarget.kot_sent_qty}/${voidItemTarget.quantity} already sent`
            : undefined
        }
        size="sm"
      >
        {voidItemTarget && (
          <form onSubmit={handleConfirmVoidItem} className="space-y-4">
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900">
              This item was already sent to the kitchen. Voiding cancels it from the bill, updates Kitchen Display, and logs an audit record.
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">Reason for Void / Cancel</label>
              <div className="flex flex-wrap gap-1.5">
                {['Guest cancelled', 'Wrong entry', 'Out of stock', 'Kitchen delay'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setVoidItemReason(preset)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      voidItemReason === preset
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                minLength={2}
                maxLength={300}
                value={voidItemReason}
                onChange={(e) => setVoidItemReason(e.target.value)}
                placeholder="e.g. Guest cancelled"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setVoidItemTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Keep Item
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 shadow-sm inline-flex items-center gap-1.5"
              >
                <Ban className="w-4 h-4" />
                Confirm Void
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Cancel Order & Optional Refund Modal */}
      <CancelOrderModal
        order={
          cancelModalOpen && committedOrder
            ? {
                ...committedOrder,
                refunded_total: (committedOrder.refunds || []).reduce(
                  (sum: number, r: any) => sum + Number(r.amount || 0),
                  0
                )
              }
            : null
        }
        onClose={() => setCancelModalOpen(false)}
        onSuccess={(updatedOrder) => {
          setCancelModalOpen(false);
          if (updatedOrder?.status === 'cancelled') {
            resetOrderSession(null);
            setSelectedTableId('');
            setMobileCartOpen(false);
            setPosView('tables');
            loadWorkspace();
          } else {
            loadWorkspace(updatedOrder?.id || committedOrder?.id);
          }
        }}
      />

      {/* POS Customer Picker & Details Modal */}
      <PosCustomerModal
        isOpen={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        orderNumber={selectedOrder?.order_number}
        orderType={selectedOrder?.order_type || orderType}
        customers={customers}
        totalCustomers={totalCustomers}
        customerSearch={customerSearch}
        setCustomerSearch={setCustomerSearch}
        custForm={custForm}
        setCustForm={setCustForm}
        saving={customerSaving}
        onSubmit={handleSavePosCustomer}
      />

      {/* Payment Modal (Supports Single, Split & Hold Payments) */}
      <RecordPaymentModal
        invoice={payModalOpen ? activeInvoice : null}
        enableSplitPayments={publicConfig?.features.enableSplitPayments !== false}
        hasActiveTable={
          activeInvoice?.has_active_table !== undefined
            ? Boolean(activeInvoice.has_active_table)
            : committedOrder?.has_active_table !== undefined
            ? Boolean(committedOrder.has_active_table)
            : false
        }
        defaultPaymentMethod={posSettings?.defaultPaymentMethod || 'upi'}
        onClose={() => setPayModalOpen(false)}
        onPreviewBill={(inv) => setPrintState({ open: true, type: 'invoice', data: inv })}
        onSuccess={handlePaymentSettled}
        onHold={handlePaymentHeld}
      />

      <PrintPreviewModal
        isOpen={printState.open}
        onClose={() => setPrintState({ ...printState, open: false })}
        docType={printState.type}
        data={printState.data}
        defaultPaperWidth={publicConfig?.printing.defaultPaperWidth}
      />

      {/* Order Charges Override Modal */}
      <Modal
        isOpen={chargesModalOpen}
        onClose={() => {
          setChargesModalOpen(false);
          setChargeErrors({});
        }}
        title="Order Charges"
        subtitle={
          committedOrder
            ? `Customize extra charges for ${committedOrder.order_number}`
            : 'Customize extra charges for this order'
        }
        size="md"
      >
        {(() => {
          const chargeVis = getApplicableOrderCharges(selectedOrder, billingSettings);
          const svcPct = Number(billingSettings?.serviceChargePercent ?? 0);
          const svcLabel = billingSettings?.serviceChargeLabel || 'Service Charge';
          const pkgLabel = billingSettings?.packagingChargeLabel || 'Packaging Charge';
          const delLabel = billingSettings?.deliveryChargeLabel || 'Delivery Charge';
          const pkgVal = Number(billingSettings?.packagingChargeValue ?? 0);
          const delVal = Number(billingSettings?.deliveryChargeValue ?? 0);
          const pkgRuleText = billingSettings?.packagingChargeEnabled && pkgVal > 0
            ? `Default: ${billingSettings.packagingChargeType === 'percent' ? `${pkgVal}%` : formatInr(pkgVal)} (${billingSettings.packagingChargeApplyTo === 'all' ? 'All orders' : 'Takeaway & Delivery'})`
            : 'Default: Off (₹0)';
          const delFreeAbove = billingSettings?.deliveryChargeFreeAbove;
          const delRuleText = billingSettings?.deliveryChargeEnabled && delVal > 0
            ? `Default: ${billingSettings.deliveryChargeType === 'percent' ? `${delVal}%` : formatInr(delVal)} (Delivery${delFreeAbove && delFreeAbove > 0 ? ` · Free above ${formatInr(delFreeAbove)}` : ''})`
            : 'Default: Off (₹0)';

          const svcTrim = chargeForm.servicePercentOverride.trim();
          const svcNum = svcTrim === '' ? null : Number(svcTrim);
          const svcInvalid = svcNum !== null && (!Number.isFinite(svcNum) || svcNum < 0 || svcNum > 50);
          const svcStatus =
            svcTrim === ''
              ? `Default (${svcPct}%)`
              : svcInvalid
              ? 'Invalid %'
              : svcNum === 0
              ? 'Free (0%)'
              : `Custom: ${svcNum}%`;
          const pkgTrim = chargeForm.packagingOverride.trim();
          const pkgNum = pkgTrim === '' ? null : Number(pkgTrim);
          const pkgInvalid = pkgNum !== null && (!Number.isFinite(pkgNum) || pkgNum < 0 || pkgNum > 50000);
          const delTrim = chargeForm.deliveryOverride.trim();
          const delNum = delTrim === '' ? null : Number(delTrim);
          const delInvalid = delNum !== null && (!Number.isFinite(delNum) || delNum < 0 || delNum > 50000);
          const pkgStatus =
            pkgTrim === ''
              ? 'Default'
              : pkgInvalid
              ? 'Invalid ₹'
              : pkgNum === 0
              ? 'Free (₹0)'
              : `Custom: ${formatInr(pkgNum!)}`;
          const delStatus =
            delTrim === ''
              ? 'Default'
              : delInvalid
              ? 'Invalid ₹'
              : delNum === 0
              ? 'Free (₹0)'
              : `Custom: ${formatInr(delNum!)}`;

          return (
            <form
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                if (chargesSaving) return;

                const nextErrors: { service?: string; packaging?: string; delivery?: string } = {};
                if (chargeVis.showService && svcInvalid) {
                  nextErrors.service = 'Service charge must be between 0% and 50%.';
                }
                if (chargeVis.showPackaging && pkgInvalid) {
                  nextErrors.packaging = 'Packaging charge must be between ₹0 and ₹50,000.';
                }
                if (chargeVis.showDelivery && delInvalid) {
                  nextErrors.delivery = 'Delivery charge must be between ₹0 and ₹50,000.';
                }
                if (Object.keys(nextErrors).length > 0) {
                  setChargeErrors(nextErrors);
                  return;
                }
                setChargeErrors({});

                const serviceChargePercentOverride = svcNum;
                const serviceChargeOverride =
                  svcNum === null ? null : svcNum === 0 ? false : true;
                const packagingChargeOverride = pkgNum;
                const deliveryChargeOverride = delNum;

                if (!committedOrder) {
                  mutateActiveDraft(
                    (cur) => ({
                      ...cur,
                      ...(chargeVis.showService
                        ? { serviceChargeOverride, serviceChargePercentOverride }
                        : {}),
                      ...(chargeVis.showPackaging ? { packagingChargeOverride } : {}),
                      ...(chargeVis.showDelivery ? { deliveryChargeOverride } : {})
                    }),
                    true
                  );
                  setChargesModalOpen(false);
                  showToast('Charges updated on draft', 'success');
                  return;
                }

                setChargesSaving(true);
                try {
                  const res = await api.patch<any>(`/orders/${committedOrder.id}/charges`, {
                    ...(chargeVis.showService
                      ? { serviceChargeOverride, serviceChargePercentOverride }
                      : {}),
                    ...(chargeVis.showPackaging ? { packagingChargeOverride } : {}),
                    ...(chargeVis.showDelivery ? { deliveryChargeOverride } : {})
                  });
                  setSelectedOrder(res);
                  setChargesModalOpen(false);
                  showToast('Order charges updated', 'success');
                  void loadWorkspace(committedOrder.id, true);
                } catch (err) {
                  showToast(err instanceof ApiError ? err.message : 'Failed to update charges', 'error');
                } finally {
                  setChargesSaving(false);
                }
              }}
              className="space-y-3"
            >
              {/* 1. Service Charge */}
              {chargeVis.showService && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{svcLabel}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {svcPct > 0
                        ? `Store Default: ${svcPct}% (${billingSettings?.serviceChargeEnabled ? (billingSettings?.serviceChargeDineInOnly ? 'Dine-In only' : 'All orders') : 'Off'})`
                        : 'Store Default: 0% (Change in Settings → Billing & Tax)'}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${
                      chargeErrors.service || svcInvalid
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : svcTrim === ''
                        ? 'bg-white border-slate-200 text-slate-600'
                        : svcNum === 0
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-orange-50 border-orange-200 text-orange-700'
                    }`}
                  >
                    {svcStatus}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <span
                        className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold pointer-events-none ${
                          chargeErrors.service ? 'text-red-500' : 'text-slate-400'
                        }`}
                      >
                        %
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="50"
                        aria-invalid={Boolean(chargeErrors.service)}
                        placeholder={`Custom % (default ${svcPct}%)`}
                        value={chargeForm.servicePercentOverride}
                        onChange={(e) => {
                          setChargeForm({ ...chargeForm, servicePercentOverride: e.target.value });
                          if (chargeErrors.service) {
                            setChargeErrors((prev) => ({ ...prev, service: undefined }));
                          }
                        }}
                        className={`w-full min-h-[38px] rounded-lg border bg-white pl-7 pr-3 py-1.5 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                          chargeErrors.service
                            ? 'border-red-500 ring-2 ring-red-500/15 focus:border-red-500 focus:ring-red-500/20'
                            : 'border-slate-300 focus:ring-slate-900/10 focus:border-slate-900'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChargeForm({ ...chargeForm, servicePercentOverride: '' });
                        if (chargeErrors.service) {
                          setChargeErrors((prev) => ({ ...prev, service: undefined }));
                        }
                      }}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
                        svcTrim === ''
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Default
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChargeForm({ ...chargeForm, servicePercentOverride: '0' });
                        if (chargeErrors.service) {
                          setChargeErrors((prev) => ({ ...prev, service: undefined }));
                        }
                      }}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
                        svcTrim !== '' && svcNum === 0
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Free (0%)
                    </button>
                  </div>
                  {chargeErrors.service && (
                    <p className="text-[11px] font-medium text-red-600">{chargeErrors.service}</p>
                  )}
                </div>
              </div>
              )}

              {/* 2. Packaging Charge */}
              {chargeVis.showPackaging && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{pkgLabel}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{pkgRuleText}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${
                      chargeErrors.packaging || pkgInvalid
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : pkgTrim === ''
                        ? 'bg-white border-slate-200 text-slate-600'
                        : pkgNum === 0
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-orange-50 border-orange-200 text-orange-700'
                    }`}
                  >
                    {pkgStatus}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <span
                        className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold pointer-events-none ${
                          chargeErrors.packaging ? 'text-red-500' : 'text-slate-400'
                        }`}
                      >
                        ₹
                      </span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="50000"
                        aria-invalid={Boolean(chargeErrors.packaging)}
                        placeholder="Custom amount"
                        value={chargeForm.packagingOverride}
                        onChange={(e) => {
                          setChargeForm({ ...chargeForm, packagingOverride: e.target.value });
                          if (chargeErrors.packaging) {
                            setChargeErrors((prev) => ({ ...prev, packaging: undefined }));
                          }
                        }}
                        className={`w-full min-h-[38px] rounded-lg border bg-white pl-7 pr-3 py-1.5 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                          chargeErrors.packaging
                            ? 'border-red-500 ring-2 ring-red-500/15 focus:border-red-500 focus:ring-red-500/20'
                            : 'border-slate-300 focus:ring-slate-900/10 focus:border-slate-900'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChargeForm({ ...chargeForm, packagingOverride: '' });
                        if (chargeErrors.packaging) {
                          setChargeErrors((prev) => ({ ...prev, packaging: undefined }));
                        }
                      }}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
                        pkgTrim === ''
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Default
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChargeForm({ ...chargeForm, packagingOverride: '0' });
                        if (chargeErrors.packaging) {
                          setChargeErrors((prev) => ({ ...prev, packaging: undefined }));
                        }
                      }}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
                        pkgTrim !== '' && pkgNum === 0
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Free (₹0)
                    </button>
                  </div>
                  {chargeErrors.packaging && (
                    <p className="text-[11px] font-medium text-red-600">{chargeErrors.packaging}</p>
                  )}
                </div>
              </div>
              )}

              {/* 3. Delivery Charge (Delivery orders only) */}
              {chargeVis.showDelivery && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{delLabel}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{delRuleText}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${
                      chargeErrors.delivery || delInvalid
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : delTrim === ''
                        ? 'bg-white border-slate-200 text-slate-600'
                        : delNum === 0
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-orange-50 border-orange-200 text-orange-700'
                    }`}
                  >
                    {delStatus}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <span
                        className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold pointer-events-none ${
                          chargeErrors.delivery ? 'text-red-500' : 'text-slate-400'
                        }`}
                      >
                        ₹
                      </span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="50000"
                        aria-invalid={Boolean(chargeErrors.delivery)}
                        placeholder="Custom amount"
                        value={chargeForm.deliveryOverride}
                        onChange={(e) => {
                          setChargeForm({ ...chargeForm, deliveryOverride: e.target.value });
                          if (chargeErrors.delivery) {
                            setChargeErrors((prev) => ({ ...prev, delivery: undefined }));
                          }
                        }}
                        className={`w-full min-h-[38px] rounded-lg border bg-white pl-7 pr-3 py-1.5 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                          chargeErrors.delivery
                            ? 'border-red-500 ring-2 ring-red-500/15 focus:border-red-500 focus:ring-red-500/20'
                            : 'border-slate-300 focus:ring-slate-900/10 focus:border-slate-900'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChargeForm({ ...chargeForm, deliveryOverride: '' });
                        if (chargeErrors.delivery) {
                          setChargeErrors((prev) => ({ ...prev, delivery: undefined }));
                        }
                      }}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
                        delTrim === ''
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Default
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChargeForm({ ...chargeForm, deliveryOverride: '0' });
                        if (chargeErrors.delivery) {
                          setChargeErrors((prev) => ({ ...prev, delivery: undefined }));
                        }
                      }}
                      className={`min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
                        delTrim !== '' && delNum === 0
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Free (₹0)
                    </button>
                  </div>
                  {chargeErrors.delivery && (
                    <p className="text-[11px] font-medium text-red-600">{chargeErrors.delivery}</p>
                  )}
                </div>
              </div>
              )}

              {!chargeVis.hasAny && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                  No extra charges are enabled for{' '}
                  <strong className="capitalize">{chargeVis.orderType.replace('_', ' ')}</strong>{' '}
                  orders in Settings → Billing &amp; Tax.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setChargesModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={chargesSaving}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-50"
                >
                  {chargesSaving ? 'Applying...' : 'Apply Charges'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(removeItemTarget)}
        onClose={() => setRemoveItemTarget(null)}
        onConfirm={() => {
          if (removeItemTarget) {
            executeRemoveItem(removeItemTarget);
            setRemoveItemTarget(null);
          }
        }}
        title="Remove Item from Order"
        confirmLabel="Yes, Remove"
        description={
          removeItemTarget ? (
            <>
              Are you sure you want to remove{' '}
              <strong>
                {removeItemTarget.quantity}× {removeItemTarget.item_name_snapshot}
              </strong>{' '}
              from this ticket?
            </>
          ) : null
        }
      />

      <ConfirmDialog
        isOpen={Boolean(deleteDraftTarget)}
        onClose={() => !deletingDraft && setDeleteDraftTarget(null)}
        onConfirm={handleConfirmDeleteDraft}
        loading={deletingDraft}
        title="Discard Temporary Draft"
        confirmLabel="Yes, Discard Draft"
        description={
          deleteDraftTarget ? (
            <>
              Are you sure you want to discard this draft
              {deleteDraftTarget.table_number ? (
                <> for <strong>Table {deleteDraftTarget.table_number}</strong></>
              ) : null}{' '}
              ({formatInr(deleteDraftTarget.grand_total || 0)})? No Order # or Invoice was generated.
            </>
          ) : null
        }
      />
    </AppLayout>
  );
}
