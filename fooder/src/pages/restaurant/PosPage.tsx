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
  Phone
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { Modal } from '../../components/ui/Modal';
import {
  PosMenuGridSkeleton,
  PosTerminalSkeleton,
  PosTicketSkeleton
} from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import { formatDateTimeIst, formatInr } from '../../utils/format';
import { PrintPreviewModal, type PrintDocType } from '../../components/print/PrintTemplates';
import { RecordPaymentModal } from '../../components/orders/RecordPaymentModal';
import { DiscountModal } from '../../components/orders/DiscountModal';
import { ORDER_STATUS_STYLE } from '../../components/orders/RefundModal';
import { PosCustomerModal } from '../../components/pos/PosCustomerModal';
import { PosTransferMergeModal } from '../../components/pos/PosTransferMergeModal';

export function PosPage() {
  const navigate = useNavigate();
  const { session, publicConfig, hasPermission } = useAuth();
  const { showToast } = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const orderRequestSeqRef = useRef(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderLoadError, setOrderLoadError] = useState<{ orderId: string; message: string } | null>(null);
  const [pendingOrderLabel, setPendingOrderLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const [categories, setCategories] = useState<any[]>([]);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [activeOrders, setActiveOrders] = useState<any[]>([]);
  const [tdOrders, setTdOrders] = useState<any[]>([]);
  const [tdSummary, setTdSummary] = useState({
    totalOrders: 0,
    takeawayOrders: 0,
    deliveryOrders: 0
  });
  const [tdFilter, setTdFilter] = useState<'all' | 'takeaway' | 'delivery'>('all');
  const [tdSearch, setTdSearch] = useState('');
  const [customers, setCustomers] = useState<any[]>([]);

  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [posView, setPosView] = useState<'tables' | 'menu'>('tables');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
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
    orderNotes: ''
  });

  const [catFilter, setCatFilter] = useState('');
  const [foodFilter, setFoodFilter] = useState('');
  const [search, setSearch] = useState('');
  const [floorFilter, setFloorFilter] = useState('');

  // Variant & Modifier picker modal
  const [customizingItem, setCustomizingItem] = useState<any>(null);
  const [chosenVariantId, setChosenVariantId] = useState<string>('');
  const [chosenModifierOptionIds, setChosenModifierOptionIds] = useState<string[]>([]);
  const [customNotes, setCustomNotes] = useState('');
  const [customQty, setCustomQty] = useState(1);

  // Discount Modal
  const [discountModalOpen, setDiscountModalOpen] = useState(false);

  // Transfer / Merge Table Modal
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferTargetTableId, setTransferTargetTableId] = useState('');
  const [mergeSourceOrderId, setMergeSourceOrderId] = useState('');

  // Cancel Order Modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Payment Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<any>(null);

  // Print Modal
  const [printState, setPrintState] = useState<{ open: boolean; type: PrintDocType; data: any }>({
    open: false,
    type: 'invoice',
    data: null
  });

  const loadWorkspace = async (preserveOrderId?: string) => {
    try {
      const [cats, items, tbls, ords, takeawayRes, deliveryRes, custs] = await Promise.all([
        api.get<any[]>('/menu/categories?activeOnly=true'),
        api.get<any[]>('/menu/items?available=true'),
        api.get<any[]>('/tables'),
        api.get<{ items: any[] }>('/orders?activeOnly=true&limit=100'),
        api.get<{ items: any[]; total?: number }>('/orders?orderType=takeaway&limit=100'),
        api.get<{ items: any[]; total?: number }>('/orders?orderType=delivery&limit=100'),
        api.get<{ items: any[] }>('/customers?status=active&limit=100').catch(() => ({ items: [] }))
      ]);
      setCategories(cats);
      setMenuItems(items);
      setTables(tbls);
      setActiveOrders(ords.items || []);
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

      if (preserveOrderId) {
        try {
          const fresh = await api.get<any>(`/orders/${preserveOrderId}`);
          setSelectedOrder(fresh);
        } catch {
          setSelectedOrder(null);
        }
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load POS workspace', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, []);

  // Keyboard shortcuts: F2 search, F9 Send KOT, F10 Bill & Pay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F9' && selectedOrder) {
        e.preventDefault();
        handleSendKot();
      } else if (e.key === 'F10' && selectedOrder) {
        e.preventDefault();
        handleOpenBilling();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder]);

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadWorkspace(posView === 'menu' ? selectedOrder?.id : undefined);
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
    setSelectedOrder(null);
    setOrderLoadError(null);
    if (preview?.orderType) setOrderType(preview.orderType);
    if (preview?.tableId !== undefined) setSelectedTableId(preview.tableId || '');
    setPendingOrderLabel(preview?.orderNumber || 'Loading order...');
    setOrderLoading(true);
    setPosView('menu');

    try {
      const full = await api.get<any>(`/orders/${orderId}`);
      if (reqSeq !== orderRequestSeqRef.current) return;
      setSelectedOrder(full);
      setOrderType(full.order_type);
      setSelectedTableId(full.table_id || '');
      setPendingOrderLabel('');
    } catch (err) {
      if (reqSeq !== orderRequestSeqRef.current) return;
      const msg = err instanceof ApiError ? err.message : 'Failed to open order';
      setOrderLoadError({ orderId, message: msg });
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
    setSelectedOrder(null);
    clearDraftCustomer();
    setOrderType('dine_in');
    setSelectedTableId(table.id);
    setPosView('menu');
  };

  const startNewOrderType = (type: 'dine_in' | 'takeaway' | 'delivery') => {
    ++orderRequestSeqRef.current;
    setOrderLoading(false);
    setOrderLoadError(null);
    setPendingOrderLabel('');
    setSelectedOrder(null);
    clearDraftCustomer();
    setOrderType(type);
    if (type !== 'dine_in') {
      setSelectedTableId('');
      setPosView('menu');
    } else {
      setPosView('tables');
    }
  };

  const handleAddItemClick = (item: any) => {
    if (busy || orderLoading) return;
    const hasVariants = (item.variants || []).length > 0;
    const hasModifiers = (item.modifiers || []).length > 0;
    if (hasVariants || hasModifiers) {
      const defVar = item.variants?.find((v: any) => v.is_default) || item.variants?.[0];
      setCustomizingItem(item);
      setChosenVariantId(defVar?.id || '');
      setChosenModifierOptionIds([]);
      setCustomNotes('');
      setCustomQty(1);
      return;
    }
    submitAddItem({ menuItemId: item.id, quantity: 1 });
  };

  const submitAddItem = async (itemPayload: {
    menuItemId: string;
    variantId?: string | null;
    modifierOptionIds?: string[];
    quantity: number;
    itemNotes?: string | null;
  }) => {
    if (busy || orderLoading) return;
    setBusy(true);
    try {
      if (!selectedOrder) {
        if (orderType === 'dine_in' && !selectedTableId) {
          showToast('Please select a dining table first (or switch to Takeaway/Delivery)', 'error');
          return;
        }
        const created = await api.post<any>('/orders', {
          orderType,
          tableId: orderType === 'dine_in' ? selectedTableId : null,
          customerId: selectedCustomerId || null,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          customerGstin: customerGstin.trim().toUpperCase() || null,
          deliveryAddress: deliveryAddress.trim() || null,
          orderNotes: orderNotes.trim() || null,
          items: [itemPayload]
        });
        setSelectedOrder(created);
        clearDraftCustomer();
        await loadWorkspace(created.id);
      } else {
        const updated = await api.post<any>(`/orders/${selectedOrder.id}/items`, {
          items: [itemPayload]
        });
        setSelectedOrder(updated);
        await loadWorkspace(updated.id);
      }
      setCustomizingItem(null);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to add item', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQtyDelta = async (orderItem: any, delta: number) => {
    if (!selectedOrder || busy) return;
    const nextQty = orderItem.quantity + delta;
    setBusy(true);
    try {
      if (nextQty <= 0) {
        const updated = await api.delete<any>(`/orders/${selectedOrder.id}/items/${orderItem.id}`);
        setSelectedOrder(updated);
        await loadWorkspace(updated.id);
      } else {
        const updated = await api.patch<any>(`/orders/${selectedOrder.id}/items/${orderItem.id}`, {
          quantity: nextQty
        });
        setSelectedOrder(updated);
        await loadWorkspace(updated.id);
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update item', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveItem = async (orderItemId: string) => {
    if (!selectedOrder || busy) return;
    setBusy(true);
    try {
      const updated = await api.delete<any>(`/orders/${selectedOrder.id}/items/${orderItemId}`);
      setSelectedOrder(updated);
      await loadWorkspace(updated.id);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not remove item', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTaxMode = async () => {
    if (!selectedOrder || busy) return;
    const nextMode = selectedOrder.tax_mode === 'cgst_sgst' ? 'igst' : 'cgst_sgst';
    setBusy(true);
    try {
      const updated = await api.patch<any>(`/orders/${selectedOrder.id}/details`, { taxMode: nextMode });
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
    if (selectedOrder) {
      setCustForm({
        customerId: selectedOrder.customer_id || '',
        customerName: selectedOrder.customer_name || '',
        customerPhone: selectedOrder.customer_phone || '',
        customerGstin: selectedOrder.customer_gstin || '',
        deliveryAddress: selectedOrder.delivery_address || '',
        orderNotes: selectedOrder.order_notes || ''
      });
    } else {
      setCustForm({
        customerId: selectedCustomerId,
        customerName,
        customerPhone,
        customerGstin,
        deliveryAddress,
        orderNotes
      });
    }
    setCustomerModalOpen(true);
  };

  const handleSavePosCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customerSaving) return;

    if (!selectedOrder) {
      setSelectedCustomerId(custForm.customerId);
      setCustomerName(custForm.customerName);
      setCustomerPhone(custForm.customerPhone);
      setCustomerGstin(custForm.customerGstin);
      setDeliveryAddress(custForm.deliveryAddress);
      setOrderNotes(custForm.orderNotes);
      setCustomerModalOpen(false);
      showToast('Customer updated for this order', 'success');
      return;
    }

    setCustomerSaving(true);
    try {
      const phoneChanged =
        custForm.customerPhone.trim() !== (selectedOrder.customer_phone || '').trim();
      const updated = await api.patch<any>(`/orders/${selectedOrder.id}/details`, {
        customerId: custForm.customerId || (phoneChanged ? null : selectedOrder.customer_id || null),
        customerName: custForm.customerName.trim(),
        customerPhone: custForm.customerPhone.trim(),
        customerGstin: custForm.customerGstin.trim().toUpperCase(),
        deliveryAddress: custForm.deliveryAddress.trim(),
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

  const handleSendKot = async () => {
    if (!selectedOrder || busy) return;
    setBusy(true);
    try {
      const tickets = await api.post<any[]>('/kot/send', { orderId: selectedOrder.id });
      showToast(`Sent ${tickets.length} KOT ticket(s) to kitchen`, 'success');
      await loadWorkspace(selectedOrder.id);
      if (tickets[0]) {
        setPrintState({ open: true, type: 'kot', data: tickets[0] });
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to send KOT', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenBilling = async () => {
    if (!selectedOrder || busy) return;
    setBusy(true);
    try {
      const inv = await api.post<any>(
        '/billing/invoices',
        { orderId: selectedOrder.id, idempotencyKey: `inv-${selectedOrder.id}` },
        { 'Idempotency-Key': `inv-${selectedOrder.id}` }
      );
      setActiveInvoice(inv);
      setPayModalOpen(true);
      await loadWorkspace(selectedOrder.id);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not generate bill', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePaymentSettled = async (settledInv: any, shouldPrint = true) => {
    setPayModalOpen(false);
    if (shouldPrint) {
      setPrintState({ open: true, type: 'invoice', data: settledInv });
    }
    if (settledInv.status === 'paid') {
      const settledType = selectedOrder?.order_type || orderType;
      setSelectedOrder(null);
      setSelectedTableId('');
      clearDraftCustomer();
      setMobileCartOpen(false);
      // Keep counter staff right on the menu for continuous Takeaway / Delivery orders; return to floor only for Dine-In
      if (settledType === 'dine_in') {
        setPosView('tables');
      } else {
        setOrderType(settledType);
        setPosView('menu');
      }
    }
    await loadWorkspace(settledInv.status === 'paid' ? undefined : selectedOrder?.id);
  };

  const handleTransferTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !transferTargetTableId) return;
    try {
      const updated = await api.post<any>(`/orders/${selectedOrder.id}/transfer-table`, {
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
    if (!selectedOrder || !mergeSourceOrderId) return;
    try {
      const updated = await api.post<any>(`/orders/${selectedOrder.id}/merge`, {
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

  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    try {
      await api.post(`/orders/${selectedOrder.id}/cancel`, { reason: cancelReason });
      setCancelModalOpen(false);
      setCancelReason('');
      setSelectedOrder(null);
      setSelectedTableId('');
      setMobileCartOpen(false);
      setPosView('tables');
      showToast('Order cancelled', 'info');
      loadWorkspace();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not cancel order', 'error');
    }
  };

  const filteredMenu = useMemo(() => {
    return menuItems.filter((it) => {
      if (catFilter && it.category_id !== catFilter) return false;
      if (foodFilter && it.food_type !== foodFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return it.name.toLowerCase().includes(q) || (it.sku || '').toLowerCase().includes(q);
      }
      return true;
    });
  }, [menuItems, catFilter, foodFilter, search]);

  const filteredTdOrders = useMemo(() => {
    const q = tdSearch.trim().toLowerCase();
    return tdOrders.filter((o) => {
      if (tdFilter === 'takeaway' && o.order_type !== 'takeaway') return false;
      if (tdFilter === 'delivery' && o.order_type !== 'delivery') return false;
      if (q) {
        return (
          (o.order_number || '').toLowerCase().includes(q) ||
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

  const selectedTableObj = tables.find((t) => t.id === (selectedOrder?.table_id || selectedTableId));
  const tableSections = Array.from(new Set(tables.map((t) => t.floor_section || 'Main Hall')));
  const activeFloorFilter = floorFilter && tableSections.includes(floorFilter) ? floorFilter : '';
  const visibleSections = activeFloorFilter ? [activeFloorFilter] : tableSections;
  const availableTableCount = tables.filter((t) => !t.active_order_id && t.status === 'available').length;
  const occupiedTableCount = tables.filter((t) => Boolean(t.active_order_id) || t.status === 'occupied').length;

  const posTicketPanel =
    posView === 'menu' ? (
      <>
        {/* Ticket Header */}
        <div className="min-h-[58px] px-3.5 py-2.5 sm:px-4 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-base text-slate-900 truncate">
                {selectedOrder ? selectedOrder.order_number : pendingOrderLabel || 'New Order'}
              </span>
              {selectedOrder && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-orange-100 text-orange-800 shrink-0">
                  {selectedOrder.status}
                </span>
              )}
              {(orderLoading || busy) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200/80 text-slate-700 shrink-0">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {orderLoading ? 'Loading' : 'Syncing'}
                </span>
              )}
            </div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase truncate mt-0.5">
              {(selectedOrder?.order_type || orderType).replace('_', ' ')}
              {selectedOrder?.table_number
                ? ` · Table ${selectedOrder.table_number}`
                : selectedTableId
                ? ` · Table ${tables.find((t) => t.id === selectedTableId)?.table_number || ''}`
                : ''}
              {visibleItems.length > 0
                ? ` · ${visibleItems.reduce((s: number, i: any) => s + Number(i.quantity || 0), 0)} items`
                : ''}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {selectedOrder && (
              <>
                <button
                  type="button"
                  onClick={() => setPrintState({ open: true, type: 'token', data: selectedOrder })}
                  title="Print Order Token"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 border border-transparent hover:border-slate-200 transition-colors"
                >
                  <Ticket className="w-4 h-4" />
                </button>
                {selectedOrder.order_type === 'dine_in' && hasPermission('pos:transfer_merge_table') && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferTargetTableId('');
                      setMergeSourceOrderId('');
                      setTransferModalOpen(true);
                    }}
                    title="Transfer or Merge Table"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 border border-transparent hover:border-slate-200 transition-colors"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                  </button>
                )}
                {hasPermission('pos:cancel_order') && !['paid', 'cancelled'].includes(selectedOrder.status) && (
                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(true)}
                    title="Cancel Order"
                    className="p-2 rounded-lg text-red-500 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors"
                  >
                    <XCircle className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="Close order ticket"
            >
              <X className="w-5 h-5" />
            </button>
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
                      <div className="text-xs font-bold text-slate-900 truncate">{displayCustName}</div>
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

            {/* Items list */}
            <div
              className={`flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 space-y-2 ${
                !selectedOrder || visibleItems.length === 0 ? 'min-h-[160px]' : ''
              }`}
            >
              {!selectedOrder || visibleItems.length === 0 ? (
                <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center py-8 px-4 text-slate-400 gap-2">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
                    <ShoppingCart className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-bold text-slate-600">No items added yet</div>
                  <p className="text-xs text-slate-400 max-w-[220px]">
                    Tap any dish from the menu on the left to add it to this ticket.
                  </p>
                </div>
              ) : (
                visibleItems.map((oi: any) => {
                  const kotComplete = Number(oi.kot_sent_qty) >= Number(oi.quantity);
                  const unitWithMods = Number(oi.unit_price) + Number(oi.modifiers_unit_total || 0);
                  return (
                    <div
                      key={oi.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 flex items-start justify-between gap-2.5"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-slate-900 leading-snug">
                          {oi.item_name_snapshot}
                          {oi.variant_name_snapshot ? ` (${oi.variant_name_snapshot})` : ''}
                        </div>
                        {oi.modifiers?.length > 0 && (
                          <div className="text-xs text-slate-500 mt-0.5">
                            + {oi.modifiers.map((m: any) => m.option_name).join(', ')}
                          </div>
                        )}
                        {oi.item_notes && (
                          <div className="text-xs text-orange-700 italic mt-0.5">Note: {oi.item_notes}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="text-xs font-medium text-slate-500 tabular-nums">
                            {formatInr(unitWithMods)} each
                          </span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border tabular-nums ${
                              kotComplete
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                          >
                            KOT {oi.kot_sent_qty}/{oi.quantity}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="font-extrabold text-sm text-slate-900 tabular-nums">
                          {formatInr(oi.line_total)}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQtyDelta(oi, -1)}
                              className="w-9 h-9 sm:w-10 sm:h-10 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700 active:bg-slate-200"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-8 text-center text-sm font-extrabold tabular-nums text-slate-900">
                              {oi.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQtyDelta(oi, 1)}
                              className="w-9 h-9 sm:w-10 sm:h-10 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700 active:bg-slate-200"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemoveItem(oi.id)}
                            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors flex items-center justify-center"
                            title="Remove / Cancel item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Totals & Actions */}
            {selectedOrder ? (
              <div className="p-3 sm:p-3.5 border-t border-slate-200 bg-slate-50/70 space-y-2 shrink-0">
                <div className="flex items-center justify-between text-xs">
                  {hasPermission('pos:apply_discount') && (
                    <button
                      type="button"
                      onClick={() => setDiscountModalOpen(true)}
                      className="inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      {Number(selectedOrder.discount_amount) > 0
                        ? `Edit Discount (-${formatInr(selectedOrder.discount_amount)})`
                        : 'Apply Discount'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleTaxMode}
                    className="font-semibold text-slate-600 hover:underline ml-auto"
                  >
                    Tax: {selectedOrder.tax_mode === 'igst' ? 'IGST' : 'CGST+SGST'}
                  </button>
                </div>

                <div className="space-y-1 text-xs text-slate-600 tabular-nums">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>{formatInr(selectedOrder.subtotal)}</span>
                  </div>
                  {Number(selectedOrder.discount_amount) > 0 && (
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Discount</span>
                      <span>-{formatInr(selectedOrder.discount_amount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Taxable Amount</span>
                    <span>{formatInr(selectedOrder.taxable_amount)}</span>
                  </div>
                  {selectedOrder.tax_mode === 'igst' ? (
                    <div className="flex justify-between">
                      <span>IGST</span>
                      <span>{formatInr(selectedOrder.igst_amount)}</span>
                    </div>
                  ) : (
                    <div className="flex justify-between">
                      <span>CGST + SGST</span>
                      <span>{formatInr(Number(selectedOrder.cgst_amount) + Number(selectedOrder.sgst_amount))}</span>
                    </div>
                  )}
                  {Number(selectedOrder.service_charge_amount) > 0 && (
                    <div className="flex justify-between">
                      <span>Service Charge</span>
                      <span>{formatInr(selectedOrder.service_charge_amount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                    <span>Grand Total</span>
                    <span>{formatInr(selectedOrder.grand_total)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  {hasPermission('kot:send') && (
                    <button
                      type="button"
                      disabled={busy || pendingKotCount === 0}
                      onClick={handleSendKot}
                      className="min-h-[46px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold hover:bg-slate-800 disabled:opacity-40 active:scale-[0.98] transition-all"
                    >
                      <ChefHat className="w-4 h-4 shrink-0" />
                      <span>KOT ({pendingKotCount})</span>
                    </button>
                  )}
                  {hasPermission('billing:generate_invoice') && (
                    <button
                      type="button"
                      disabled={busy || visibleItems.length === 0}
                      onClick={handleOpenBilling}
                      className="min-h-[46px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 disabled:opacity-40 active:scale-[0.98] transition-all"
                    >
                      <Receipt className="w-4 h-4 shrink-0" />
                      <span>Bill & Pay</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-center text-xs text-slate-400 shrink-0">
                Add an item to create this order and enable KOT / Billing.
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
          {/* 2-Zone Workspace: Dining Floor + Takeaway/Delivery Hub */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-5 items-start">
            {/* Left Zone: Floor & Tables */}
            <div className="lg:col-span-7 xl:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">Dining Floor</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap">
                    {availableTableCount} Free
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 whitespace-nowrap">
                    {occupiedTableCount} Occupied
                  </span>
                  {tableSections.length > 1 && (
                    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-white border border-slate-200 p-1">
                      <button
                        type="button"
                        onClick={() => setFloorFilter('')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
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
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                            activeFloorFilter === sec
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                          }`}
                        >
                          {sec}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Single Semantic Legend + Refresh */}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Occupied
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500" /> Reserved
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Cleaning
                  </span>
                  <button
                    type="button"
                    onClick={handleManualRefresh}
                    disabled={refreshing}
                    title="Refresh POS tables and orders"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 shrink-0"
                    aria-label="Refresh POS"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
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

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-4">
                        {tables
                          .filter((t) => (t.floor_section || 'Main Hall') === section)
                          .map((t) => {
                            const isOccupied = Boolean(t.active_order_id) || t.status === 'occupied';
                            const isReserved = !isOccupied && t.status === 'reserved';
                            const isCleaning = !isOccupied && t.status === 'cleaning';
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => handleTableClick(t)}
                                className={`text-left rounded-2xl border-2 p-3.5 sm:p-4 transition-all hover:shadow-md active:scale-[0.98] flex flex-col justify-between min-h-[124px] sm:min-h-[136px] ${
                                  isOccupied
                                    ? 'bg-rose-50 border-rose-300 hover:border-rose-500 text-rose-950'
                                    : isReserved
                                    ? 'bg-blue-50 border-blue-300 hover:border-blue-500 text-blue-950'
                                    : isCleaning
                                    ? 'bg-amber-50 border-amber-300 hover:border-amber-500 text-amber-950'
                                    : 'bg-white border-emerald-300 hover:border-emerald-500 text-slate-900'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-xl sm:text-2xl font-extrabold truncate">{t.table_number}</div>
                                    <div className="text-xs text-slate-500 inline-flex items-center gap-1 mt-0.5">
                                      <Users className="w-3.5 h-3.5 shrink-0" /> {t.capacity} Seats
                                    </div>
                                  </div>
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase shrink-0 ${
                                      isOccupied
                                        ? 'bg-rose-600 text-white'
                                        : isReserved
                                        ? 'bg-blue-600 text-white'
                                        : isCleaning
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    {isOccupied ? 'Occupied' : t.status}
                                  </span>
                                </div>

                                <div className="mt-3 pt-2.5 border-t border-black/10">
                                  {t.active_order_id ? (
                                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                                      <span className="truncate">{t.active_order_number}</span>
                                      <span className="text-sm text-rose-700 tabular-nums shrink-0">
                                        {formatInr(t.active_order_total)}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="text-xs font-semibold text-emerald-700">
                                      Tap to open menu →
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

            {/* Right Zone: All Takeaway & Delivery Orders, Create & Total Orders */}
            <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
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
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 overflow-x-auto">
                  {[
                    { id: 'all' as const, label: `All (${tdSummary.totalOrders})` },
                    { id: 'takeaway' as const, label: `Takeaway (${tdSummary.takeawayOrders})` },
                    ...(publicConfig?.features.enableDelivery !== false
                      ? [{ id: 'delivery' as const, label: `Delivery (${tdSummary.deliveryOrders})` }]
                      : [])
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTdFilter(tab.id)}
                      className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                        tdFilter === tab.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {tdOrders.length > 0 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={tdSearch}
                      onChange={(e) => setTdSearch(e.target.value)}
                      placeholder="Search order #, guest, mobile..."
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

              {/* Orders List */}
              {filteredTdOrders.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <ShoppingBag className="w-7 h-7 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-slate-700">
                    {tdOrders.length === 0
                      ? 'No Takeaway or Delivery orders yet'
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

              {tdSummary.totalOrders > tdOrders.length && (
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
      <div className="pb-24 lg:pb-0 min-w-0">
        {/* Unified Menu Browser Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col lg:min-h-[calc(100dvh-5.5rem)]">
            {/* Top Touch Menu Toolbar (above Categories & Menu) */}
            <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 bg-slate-50/60">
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
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-bold hover:bg-slate-800 shrink-0 transition-colors active:scale-[0.98]"
                >
                  <ArrowLeft className="w-4 h-4" /> Tables
                </button>

                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search dish or SKU (F2)..."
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

            {/* Split Category Rail + Menu Grid (shows skeleton inside table when active order is fetching) */}
            {orderLoading ? (
              <PosMenuGridSkeleton />
            ) : (
            <div className="flex-1 flex flex-col xl:flex-row min-h-0">
              {/* Categories Sidebar (horizontal pill bar on mobile/tablet/compact lg, vertical rail on xl+) */}
              <aside className="xl:w-48 shrink-0 border-b xl:border-b-0 xl:border-r border-slate-200 bg-slate-50/60 p-2.5 sm:p-3">
                <div className="hidden xl:flex items-center justify-between px-2 pb-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  <span>Categories</span>
                  <span>{categories.length}</span>
                </div>
                <div className="flex xl:flex-col gap-1.5 overflow-x-auto xl:overflow-y-auto xl:max-h-[calc(100dvh-13rem)]">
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

              {/* Dish Cards Area */}
              <div className="flex-1 p-3.5 sm:p-4 flex flex-col min-w-0">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="text-xs font-semibold text-slate-500">
                    <span className="font-bold text-slate-800">
                      {catFilter ? categories.find((c) => c.id === catFilter)?.name || 'Category' : 'All Items'}
                    </span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="tabular-nums">
                      {filteredMenu.length} {filteredMenu.length === 1 ? 'dish' : 'dishes'}
                    </span>
                  </div>
                  <div className="hidden xl:block text-[11px] text-slate-400">
                    F2 Search · F9 KOT · F10 Pay
                  </div>
                </div>

                {filteredMenu.length === 0 ? (
                  <div className="flex-1 rounded-2xl border border-dashed border-slate-200 p-8 text-center flex flex-col items-center justify-center gap-2 min-h-[220px]">
                    <Search className="w-6 h-6 text-slate-300" />
                    <div className="text-sm font-bold text-slate-700">No dishes match your filter</div>
                    {(search || catFilter || foodFilter) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch('');
                          setCatFilter('');
                          setFoodFilter('');
                        }}
                        className="mt-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
                    {filteredMenu.map((item) => {
                      const imgUrl = resolveAssetUrl(item.image_url);
                      const hasOptions = item.variants?.length > 0 || item.modifiers?.length > 0;
                      const cartMatches = visibleItems.filter((oi: any) => oi.menu_item_id === item.id);
                      const inCartQty = cartMatches.reduce(
                        (sum: number, oi: any) => sum + Number(oi.quantity || 0),
                        0
                      );
                      const lastSimpleCartRow = !hasOptions ? cartMatches[cartMatches.length - 1] : null;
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
                          className={`group cursor-pointer select-none min-w-0 overflow-hidden text-left bg-white rounded-2xl border-2 p-3 hover:border-orange-500 hover:shadow-md active:scale-[0.98] transition-all flex flex-col justify-between min-h-[118px] ${
                            inCartQty > 0 ? 'border-orange-500 bg-orange-50/20' : 'border-slate-200'
                          }`}
                        >
                          <div className="space-y-1.5 min-w-0">
                            {imgUrl && (
                              <div className="w-full h-20 rounded-xl overflow-hidden bg-slate-100 mb-2">
                                <img
                                  src={imgUrl}
                                  alt={item.name}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                />
                              </div>
                            )}
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-bold text-xs sm:text-sm text-slate-900 leading-snug line-clamp-2 min-w-0">
                                {item.name}
                              </span>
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
                              <span className="text-[11px] text-slate-400 truncate">{item.category_name}</span>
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
                                    disabled={busy}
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
                                <span className="text-[11px] font-extrabold px-2 py-0.5 sm:py-1 rounded-lg bg-orange-600 text-white tabular-nums whitespace-nowrap shrink-0">
                                  {inCartQty}×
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
              <div className="h-4 w-20 rounded bg-slate-200 animate-pulse" />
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
              disabled={busy}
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
            <span>View Order</span>
          </button>
        </div>
      </div>
      </>
      )}

      {/* Variant & Modifier Modal */}
      <Modal
        isOpen={Boolean(customizingItem)}
        onClose={() => setCustomizingItem(null)}
        title={customizingItem?.name || 'Customize Item'}
        subtitle={
          customizingItem
            ? `${customizingItem.category_name || 'Menu Item'} · Base ${formatInr(customizingItem.base_price ?? customizingItem.price ?? 0)}`
            : undefined
        }
      >
        {customizingItem && (() => {
          const selectedVar = (customizingItem.variants || []).find((v: any) => v.id === chosenVariantId);
          const baseUnit = Number(selectedVar?.price ?? customizingItem.base_price ?? customizingItem.price ?? 0);
          const modDelta = (customizingItem.modifiers || []).reduce((sum: number, m: any) => {
            const opts = (m.options || []).filter((o: any) => chosenModifierOptionIds.includes(o.id));
            return sum + opts.reduce((os: number, o: any) => os + Number(o.price_delta || 0), 0);
          }, 0);
          const unitPrice = baseUnit + modDelta;
          return (
            <div className="space-y-4">
              {customizingItem.variants?.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Select Size / Variant
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {customizingItem.variants.map((v: any) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setChosenVariantId(v.id)}
                        className={`min-h-[52px] p-3.5 rounded-xl border-2 text-left text-sm font-bold transition-colors ${
                          chosenVariantId === v.id
                            ? 'border-orange-600 bg-orange-50 text-orange-900'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div>{v.name}</div>
                        <div className="text-xs text-slate-500 tabular-nums">{formatInr(v.price)}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {customizingItem.modifiers?.map((mod: any) => (
                <div key={mod.id}>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    {mod.name}{' '}
                    <span className="font-normal normal-case text-slate-400">({mod.selection_type})</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(mod.options || []).map((opt: any) => {
                      const selected = chosenModifierOptionIds.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (mod.selection_type === 'single') {
                              const siblingIds = mod.options.map((o: any) => o.id);
                              setChosenModifierOptionIds((prev) => [
                                ...prev.filter((id) => !siblingIds.includes(id)),
                                ...(selected ? [] : [opt.id])
                              ]);
                            } else {
                              setChosenModifierOptionIds((prev) =>
                                selected ? prev.filter((id) => id !== opt.id) : [...prev, opt.id]
                              );
                            }
                          }}
                          className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                            selected
                              ? 'border-orange-600 bg-orange-50 text-orange-900'
                              : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.name} {Number(opt.price_delta) > 0 ? `(+₹${opt.price_delta})` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Special Kitchen Note</label>
                <input
                  type="text"
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder="e.g. Less oil, no onion"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900"
                />
              </div>

              <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                <div className="inline-flex items-center rounded-xl border border-slate-300 bg-slate-50 overflow-hidden shrink-0">
                  <button
                    type="button"
                    onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                    className="w-11 h-12 flex items-center justify-center text-slate-700 hover:bg-slate-200"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center text-base font-extrabold tabular-nums text-slate-900">
                    {customQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCustomQty((q) => q + 1)}
                    className="w-11 h-12 flex items-center justify-center text-slate-700 hover:bg-slate-200"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    submitAddItem({
                      menuItemId: customizingItem.id,
                      variantId: chosenVariantId || null,
                      modifierOptionIds: chosenModifierOptionIds,
                      quantity: customQty,
                      itemNotes: customNotes.trim() || null
                    })
                  }
                  className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-orange-600 text-white font-bold text-sm hover:bg-orange-700 active:scale-[0.98] transition-all tabular-nums shadow-sm"
                >
                  Add {customQty} to Order · {formatInr(unitPrice * customQty)}
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Enhanced Bill Discount Modal */}
      <DiscountModal
        order={selectedOrder}
        isOpen={discountModalOpen}
        isOwner={Boolean(session?.roles.some((r) => r.slug === 'owner'))}
        maxDiscountPercent={session?.maxDiscountPercent ?? 0}
        maxDiscountAmount={session?.maxDiscountAmount ?? null}
        onClose={() => setDiscountModalOpen(false)}
        onApplied={(updated) => setSelectedOrder(updated)}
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

      {/* Cancel Order Modal */}
      <Modal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title="Cancel Order"
        subtitle={
          selectedOrder
            ? `Order ${selectedOrder.order_number}${selectedOrder.table_number ? ` · Table ${selectedOrder.table_number}` : ''}`
            : undefined
        }
        size="sm"
      >
        <form onSubmit={handleCancelOrder} className="space-y-4">
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900">
            Cancelling releases the table immediately and records an audit trail entry.
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">Reason for Cancellation</label>
            <div className="flex flex-wrap gap-1.5">
              {['Guest changed mind', 'Duplicate order', 'Wrong table', 'Out of stock', 'Guest walked out'].map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCancelReason(preset)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      cancelReason === preset
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                )
              )}
            </div>
            <input
              type="text"
              required
              minLength={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Guest walked out"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCancelModalOpen(false)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Keep Order
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 shadow-sm"
            >
              Confirm Cancellation
            </button>
          </div>
        </form>
      </Modal>

      {/* POS Customer Picker & Details Modal */}
      <PosCustomerModal
        isOpen={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        orderNumber={selectedOrder?.order_number}
        orderType={selectedOrder?.order_type || orderType}
        customers={customers}
        customerSearch={customerSearch}
        setCustomerSearch={setCustomerSearch}
        custForm={custForm}
        setCustForm={setCustForm}
        saving={customerSaving}
        onSubmit={handleSavePosCustomer}
      />

      {/* Payment Modal (Supports Single & Split Payments) */}
      <RecordPaymentModal
        invoice={payModalOpen ? activeInvoice : null}
        enableSplitPayments={publicConfig?.features.enableSplitPayments !== false}
        onClose={() => setPayModalOpen(false)}
        onPreviewBill={(inv) => setPrintState({ open: true, type: 'invoice', data: inv })}
        onSuccess={handlePaymentSettled}
      />

      <PrintPreviewModal
        isOpen={printState.open}
        onClose={() => setPrintState({ ...printState, open: false })}
        docType={printState.type}
        data={printState.data}
        defaultPaperWidth={publicConfig?.printing.defaultPaperWidth}
      />
    </AppLayout>
  );
}
