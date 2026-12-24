import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChefHat,
  Copy,
  Eye,
  EyeOff,
  Grid2x2,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Upload,
  Users,
  UtensilsCrossed
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ImageCropResizeModal } from '../../components/ui/ImageCropResizeModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { OnboardingSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import {
  getCitiesForState,
  INDIAN_STATE_NAMES,
  resolveIndianStateName
} from '../../data/indiaLocations';
import { formatInr } from '../../utils/format';
import { generateStrongPassword } from '../../utils/password';
import {
  sanitizeDigitsInput,
  sanitizePhoneInput,
  validateEmail,
  validateFssai,
  validateGstin,
  validateIndianPhone,
  validatePinCode
} from '../../utils/validators';

interface WizardStepMeta {
  num: number;
  title: string;
  shortTitle: string;
  description: string;
  icon: React.ReactNode;
}

const WIZARD_STEPS: WizardStepMeta[] = [
  {
    num: 1,
    title: 'Restaurant Profile & Address',
    shortTitle: 'Profile',
    description: 'Configure your outlet name, business type, address, and contact details.',
    icon: <Store className="w-4 h-4" />
  },
  {
    num: 2,
    title: 'GST, Tax & Numbering Prefixes',
    shortTitle: 'GST & Billing',
    description: 'Set GSTIN, FSSAI, menu GST pricing rule, and receipt/KOT prefixes.',
    icon: <Receipt className="w-4 h-4" />
  },
  {
    num: 3,
    title: 'Brand Logo (1:1 Crop & Resize)',
    shortTitle: 'Logo',
    description: 'Upload your square outlet logo for thermal bills, A4 invoices, and headers.',
    icon: <ImageIcon className="w-4 h-4" />
  },
  {
    num: 4,
    title: 'Quick Starter Menu',
    shortTitle: 'Menu',
    description: 'Add starter categories, items, and assign their Kitchen Stations.',
    icon: <UtensilsCrossed className="w-4 h-4" />
  },
  {
    num: 5,
    title: 'Dining Floor & Tables',
    shortTitle: 'Tables',
    description: 'Set up your floor sections and dining tables with instant QR IDs.',
    icon: <Grid2x2 className="w-4 h-4" />
  },
  {
    num: 6,
    title: 'Staff Accounts & Launch POS',
    shortTitle: 'Staff',
    description: 'Optionally create cashier, captain, or kitchen staff logins and launch POS.',
    icon: <Users className="w-4 h-4" />
  }
];

const QUICK_CATEGORIES = ['Starters', 'Main Course', 'Breads', 'Rice & Biryani', 'Beverages', 'Desserts'];
const QUICK_SECTIONS = ['Main Hall', 'AC Hall', 'Patio', 'Rooftop'];

export function OnboardingWizardPage() {
  const { session, publicConfig, refreshMe } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [savingStep, setSavingStep] = useState(false);
  const [advancingAction, setAdvancingAction] = useState<'save' | 'skip' | 'complete' | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [addingTable, setAddingTable] = useState(false);
  const [bulkAddingTables, setBulkAddingTables] = useState<number | null>(null);
  const [addingStaff, setAddingStaff] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<{
    type: 'item' | 'table';
    id: string;
    label: string;
  } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);
  const [wizardErrors, setWizardErrors] = useState<Record<string, string | undefined>>({});

  const [profile, setProfile] = useState({
    displayName: '',
    businessType: 'restaurant',
    address: '',
    city: '',
    state: '',
    pinCode: '',
    phone: '',
    email: '',
    gstin: '',
    fssaiNumber: '',
    invoicePrefix: 'INV',
    kotPrefix: 'KOT',
    orderPrefix: 'ORD',
    gstMode: 'cgst_sgst' as 'cgst_sgst' | 'igst',
    gstPricingMode: 'product_wise' as 'included' | 'excluded' | 'product_wise',
    receiptFooter: 'Thank you for dining with us!',
    logoUrl: ''
  });

  // Menu step state
  const [stations, setStations] = useState<Array<{ id: string; name: string; is_default?: boolean; is_active?: boolean }>>([
    { id: 'default-main', name: 'Main Kitchen', is_default: true, is_active: true }
  ]);
  const [categoryName, setCategoryName] = useState('Starters');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemFoodType, setItemFoodType] = useState<'veg' | 'non_veg' | 'egg'>('veg');
  const [itemStation, setItemStation] = useState('Main Kitchen');
  const [createdItems, setCreatedItems] = useState<
    Array<{
      id: string;
      name: string;
      base_price: string;
      food_type?: string;
      category_name?: string;
      kitchen_station?: string;
    }>
  >([]);

  // Tables step state
  const [tableSection, setTableSection] = useState('Main Hall');
  const [tableNum, setTableNum] = useState('');
  const [tableCap, setTableCap] = useState('4');
  const [tablesList, setTablesList] = useState<
    Array<{
      id: string;
      table_number: string;
      floor_section?: string;
      capacity: number;
      qr_token?: string | null;
    }>
  >([]);

  // Staff step state
  const [roles, setRoles] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [staffForm, setStaffForm] = useState({
    fullName: '',
    username: '',
    mobile: '',
    password: '',
    roleId: ''
  });
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [copiedStaffPassword, setCopiedStaffPassword] = useState(false);
  const [staffList, setStaffList] = useState<
    Array<{
      id: string;
      username: string;
      full_name: string;
      roles?: Array<{ id: string; name: string; slug: string }>;
    }>
  >([]);

  const syncTablesFromServer = async () => {
    api.invalidate(['/tables', '/orders', '/subscriptions']);
    const freshTables = await api.get<any[]>('/tables', { forceRefresh: true });
    setTablesList(freshTables);
    return freshTables;
  };

  const syncMenuFromServer = async () => {
    api.invalidate(['/menu', '/subscriptions']);
    const freshItems = await api.get<any[]>('/menu/items', { forceRefresh: true });
    setCreatedItems(freshItems);
    return freshItems;
  };

  const syncStaffFromServer = async () => {
    api.invalidate(['/staff', '/subscriptions']);
    const freshUsers = await api.get<any>('/staff/users', { forceRefresh: true });
    const list = freshUsers.items || [];
    setStaffList(list);
    return list;
  };

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [prof, cats, items, tbls, rolesData, usersData, stationsData] = await Promise.all([
          api.get<any>('/restaurant/profile', { forceRefresh: true }),
          api.get<any[]>('/menu/categories', { forceRefresh: true }),
          api.get<any[]>('/menu/items', { forceRefresh: true }),
          api.get<any[]>('/tables', { forceRefresh: true }),
          api.get<any>('/staff/roles'),
          api.get<any>('/staff/users', { forceRefresh: true }),
          api.get<any[]>('/menu/kitchen-stations').catch(() => [])
        ]);

        if (!active) return;

        if (prof.tenant) {
          setStep(Math.min(6, Math.max(1, prof.tenant.onboarding_step || 1)));
        }
        setProfile({
          displayName: prof.tenant?.display_name || prof.tenant?.name || '',
          businessType: prof.tenant?.business_type || 'restaurant',
          address: prof.settings?.address || '',
          city: prof.settings?.city || '',
          state: resolveIndianStateName(prof.settings?.state) || prof.settings?.state || '',
          pinCode: prof.settings?.pin_code || '',
          phone: prof.settings?.phone || '',
          email: prof.settings?.email || '',
          gstin: prof.settings?.gstin || '',
          fssaiNumber: prof.settings?.fssai_number || '',
          invoicePrefix: prof.settings?.invoice_prefix || 'INV',
          kotPrefix: prof.settings?.kot_prefix || 'KOT',
          orderPrefix: prof.settings?.order_prefix || 'ORD',
          gstMode: prof.settings?.gst_mode || 'cgst_sgst',
          gstPricingMode:
            prof.settings?.gst_pricing_mode ||
            (prof.settings?.tax_inclusive_default ? 'included' : 'product_wise'),
          receiptFooter: prof.settings?.receipt_footer || 'Thank you for dining with us!',
          logoUrl: prof.settings?.logo_url || ''
        });
        if (cats.length > 0) setCategoryName(cats[0].name);
        setCreatedItems(items || []);
        setTablesList(tbls || []);

        const stationList =
          Array.isArray(stationsData) && stationsData.length > 0
            ? stationsData.filter((s) => s.is_active !== false)
            : [{ id: 'default-main', name: 'Main Kitchen', is_default: true, is_active: true }];
        if (!stationList.some((s) => s.name.toLowerCase() === 'main kitchen')) {
          stationList.unshift({ id: 'default-main', name: 'Main Kitchen', is_default: true, is_active: true });
        }
        setStations(stationList);
        setItemStation(stationList.find((s) => s.is_default)?.name || stationList[0]?.name || 'Main Kitchen');

        const staffRoles = (rolesData.roles || []).filter((r: any) => r.slug !== 'owner');
        setRoles(staffRoles);
        if (staffRoles[0]) {
          setStaffForm((s) => ({ ...s, roleId: staffRoles[0].id }));
        }
        setStaffList(usersData.items || []);
      } catch (err) {
        if (active) {
          showToast(err instanceof ApiError ? err.message : 'Failed to load setup wizard', 'error');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [showToast]);

  const anyBusy =
    savingStep || uploadingLogo || addingItem || addingTable || bulkAddingTables !== null || addingStaff || deletingBusy;

  const advanceStep = async (nextStep: number, completed = false, mode: 'save' | 'skip' | 'complete' = 'save') => {
    setSavingStep(true);
    setAdvancingAction(mode);
    try {
      await api.post('/restaurant/onboarding', { step: nextStep, completed });
      if (completed) {
        api.invalidate(['/tables', '/orders', '/menu', '/staff', '/restaurant', '/subscriptions']);
        await refreshMe();
        showToast('Restaurant setup completed! Launching your POS.', 'success');
        navigate('/app/pos');
      } else {
        setStep(nextStep);
      }
    } finally {
      setSavingStep(false);
      setAdvancingAction(null);
    }
  };

  const saveProfileStep = async (nextStep: number) => {
    const errs: Record<string, string | undefined> = {};
    if (nextStep === 2) {
      if (profile.displayName.trim().length < 2) {
        errs.displayName = 'Display Name must be at least 2 characters';
      }
      const pinErr = validatePinCode(profile.pinCode);
      if (pinErr) errs.pinCode = pinErr;
      const phoneErr = validateIndianPhone(profile.phone);
      if (phoneErr) errs.phone = phoneErr;
      const emailErr = validateEmail(profile.email);
      if (emailErr) errs.email = emailErr;
    } else if (nextStep === 3) {
      const gstinErr = validateGstin(profile.gstin);
      if (gstinErr) errs.gstin = gstinErr;
      const fssaiErr = validateFssai(profile.fssaiNumber);
      if (fssaiErr) errs.fssaiNumber = fssaiErr;
      if (!profile.invoicePrefix.trim()) errs.invoicePrefix = 'Invoice prefix is required';
    }
    setWizardErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted validation errors', 'error');
      return;
    }

    setSavingStep(true);
    setAdvancingAction('save');
    try {
      await api.patch('/restaurant/profile', {
        displayName: profile.displayName.trim(),
        businessType: profile.businessType,
        address: profile.address.trim() || null,
        city: profile.city.trim() || null,
        state: (resolveIndianStateName(profile.state) || profile.state).trim() || null,
        pinCode: profile.pinCode.trim() || null,
        phone: profile.phone.trim() || null,
        email: profile.email.trim() || null,
        gstin: profile.gstin.trim().toUpperCase() || null,
        fssaiNumber: profile.fssaiNumber.trim() || null,
        invoicePrefix: (profile.invoicePrefix || 'INV').trim().toUpperCase() || 'INV',
        kotPrefix: (profile.kotPrefix || 'KOT').trim().toUpperCase() || 'KOT',
        orderPrefix: (profile.orderPrefix || 'ORD').trim().toUpperCase() || 'ORD',
        gstMode: profile.gstMode,
        gstPricingMode: profile.gstPricingMode,
        taxInclusiveDefault: profile.gstPricingMode === 'included',
        receiptFooter: profile.receiptFooter.trim() || null
      });
      await api.post('/restaurant/onboarding', { step: nextStep });
      await refreshMe();
      setStep(nextStep);
      showToast(nextStep === 2 ? 'Outlet profile saved' : 'Tax & billing settings saved', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save progress', 'error');
    } finally {
      setSavingStep(false);
      setAdvancingAction(null);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      showToast('Please select a PNG, JPG, or WEBP image', 'error');
      return;
    }
    setLogoCropFile(file);
  };

  const uploadCroppedLogo = async (croppedFile: File) => {
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('logo', croppedFile);
      const res = await api.upload<{ logoUrl: string }>('/restaurant/logo', fd);
      setProfile((p) => ({ ...p, logoUrl: res.logoUrl }));
      api.invalidate(['/restaurant']);
      showToast('Logo uploaded successfully', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Logo upload failed', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const createMenuItemInternal = async (): Promise<boolean> => {
    const cleanName = itemName.trim();
    const cleanCat = categoryName.trim() || 'Starters';
    const priceNum = Number(itemPrice);

    if (!cleanName || cleanName.length < 2) {
      setWizardErrors((p) => ({ ...p, itemName: 'Item name must be at least 2 characters' }));
      return false;
    }
    if (itemPrice === '' || !Number.isFinite(priceNum) || priceNum < 0) {
      setWizardErrors((p) => ({ ...p, itemPrice: 'Enter a valid item price (0 or more)' }));
      return false;
    }

    setWizardErrors((p) => ({ ...p, itemName: undefined, itemPrice: undefined }));
    setAddingItem(true);
    try {
      const cats = await api.get<any[]>('/menu/categories', { forceRefresh: true });
      let cat = cats.find((c) => c.name.trim().toLowerCase() === cleanCat.toLowerCase());
      if (!cat) {
        cat = await api.post('/menu/categories', { name: cleanCat });
      }
      const created = await api.post<any>('/menu/items', {
        categoryId: cat.id,
        name: cleanName,
        basePrice: priceNum,
        foodType: itemFoodType,
        kitchenStation: itemStation || 'Main Kitchen'
      });
      await syncMenuFromServer();
      setItemName('');
      setItemPrice('');
      showToast(`Added "${created.name}" to ${cleanCat}`, 'success');
      return true;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add menu item', 'error');
      return false;
    } finally {
      setAddingItem(false);
    }
  };

  const handleAddQuickItem = async (e: React.FormEvent) => {
    e.preventDefault();
    await createMenuItemInternal();
  };

  const handleMenuSaveContinue = async () => {
    if (itemName.trim()) {
      const ok = await createMenuItemInternal();
      if (!ok) return;
    }
    try {
      await advanceStep(5, false, 'save');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not advance step', 'error');
    }
  };

  const nextSuggestedTableNumber = useMemo(() => {
    const existingSet = new Set(tablesList.map((t) => String(t.table_number).trim().toUpperCase()));
    let n = 1;
    while (existingSet.has(`T${n}`)) n += 1;
    return `T${n}`;
  }, [tablesList]);

  const createTableInternal = async (): Promise<boolean> => {
    const cleanNum = tableNum.trim();
    const cleanSection = tableSection.trim() || 'Main Hall';
    const capNum = Number(tableCap || 4);

    if (!cleanNum) {
      setWizardErrors((p) => ({ ...p, tableNum: 'Enter a table number (e.g. T1)' }));
      return false;
    }
    if (!Number.isInteger(capNum) || capNum < 1 || capNum > 50) {
      setWizardErrors((p) => ({ ...p, tableCap: 'Seats must be between 1 and 50' }));
      return false;
    }

    setWizardErrors((p) => ({ ...p, tableNum: undefined, tableCap: undefined }));
    setAddingTable(true);
    try {
      const t = await api.post<any>('/tables', {
        floorSection: cleanSection,
        tableNumber: cleanNum,
        capacity: capNum
      });
      await syncTablesFromServer();
      setTableNum('');
      showToast(`Added Table ${t.table_number} (${cleanSection})`, 'success');
      return true;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add table', 'error');
      return false;
    } finally {
      setAddingTable(false);
    }
  };

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    await createTableInternal();
  };

  const handleQuickBulkTables = async (count: number) => {
    const cleanSection = tableSection.trim() || 'Main Hall';
    const capNum = Number.isInteger(Number(tableCap)) && Number(tableCap) >= 1 && Number(tableCap) <= 50 ? Number(tableCap) : 4;
    const existingSet = new Set(tablesList.map((t) => String(t.table_number).trim().toLowerCase()));
    const rows: string[] = ['table_number,floor_section,capacity,status,is_active'];
    let n = 1;
    let queued = 0;
    while (queued < count && n <= 200) {
      const candidate = `T${n}`;
      if (!existingSet.has(candidate.toLowerCase())) {
        rows.push(`${candidate},"${cleanSection.replace(/"/g, '""')}",${capNum},available,true`);
        queued += 1;
      }
      n += 1;
    }
    if (queued === 0) {
      showToast('No new sequential table numbers available to add', 'info');
      return;
    }

    setBulkAddingTables(count);
    try {
      const summary = await api.post<{
        created: number;
        errors: Array<{ row: number; name: string; error: string }>;
      }>('/tables/import-csv?updateExisting=false', {
        csvText: rows.join('\n')
      });
      await syncTablesFromServer();
      if (summary.created > 0) {
        showToast(
          `Created ${summary.created} table${summary.created > 1 ? 's' : ''} in ${cleanSection}`,
          'success'
        );
      }
      if (summary.errors && summary.errors.length > 0) {
        showToast(summary.errors[0].error, 'info');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate tables', 'error');
    } finally {
      setBulkAddingTables(null);
    }
  };

  const handleTablesSaveContinue = async () => {
    if (tableNum.trim()) {
      const ok = await createTableInternal();
      if (!ok) return;
    }
    try {
      await advanceStep(6, false, 'save');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not advance step', 'error');
    }
  };

  const minPasswordLength = publicConfig?.auth.minPasswordLength ?? 8;

  const createStaffInternal = async (): Promise<boolean> => {
    const errs: Record<string, string | undefined> = {};
    if (staffForm.fullName.trim().length < 2) {
      errs.staffFullName = 'Full name must be at least 2 characters';
    }
    if (!/^[a-zA-Z0-9._-]{3,60}$/.test(staffForm.username.trim())) {
      errs.staffUsername = 'Username must be 3–60 letters, numbers, dots, _ or -';
    }
    if (staffForm.mobile.trim()) {
      const mobErr = validateIndianPhone(staffForm.mobile.trim());
      if (mobErr) errs.staffMobile = mobErr;
    }
    if (staffForm.password.length < minPasswordLength) {
      errs.staffPassword = `Password must be at least ${minPasswordLength} characters`;
    }
    if (!staffForm.roleId) {
      errs.staffRoleId = 'Select a role';
    }
    setWizardErrors((p) => ({
      ...p,
      staffFullName: errs.staffFullName,
      staffUsername: errs.staffUsername,
      staffMobile: errs.staffMobile,
      staffPassword: errs.staffPassword,
      staffRoleId: errs.staffRoleId
    }));
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted staff details', 'error');
      return false;
    }

    setAddingStaff(true);
    try {
      const created = await api.post<any>('/staff/users', {
        fullName: staffForm.fullName.trim(),
        username: staffForm.username.trim().toLowerCase(),
        mobile: staffForm.mobile.trim() || undefined,
        password: staffForm.password,
        roleId: staffForm.roleId
      });
      await syncStaffFromServer();
      setStaffForm((s) => ({ ...s, fullName: '', username: '', mobile: '', password: '' }));
      setShowStaffPassword(false);
      showToast(`Created staff account "@${created.username}"`, 'success');
      return true;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not create staff user', 'error');
      return false;
    } finally {
      setAddingStaff(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    await createStaffInternal();
  };

  const handleCompleteSetup = async () => {
    const hasStaffDraft = Boolean(
      staffForm.fullName.trim() || staffForm.username.trim() || staffForm.password
    );
    if (hasStaffDraft) {
      const ok = await createStaffInternal();
      if (!ok) return;
    }
    try {
      await advanceStep(6, true, 'complete');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to complete onboarding', 'error');
    }
  };

  const handleGenerateStaffPassword = () => {
    const generated = generateStrongPassword(Math.max(12, minPasswordLength));
    setStaffForm((s) => ({ ...s, password: generated }));
    setShowStaffPassword(true);
    setCopiedStaffPassword(false);
    setWizardErrors((p) => ({ ...p, staffPassword: undefined }));
    showToast('Strong password generated', 'success');
  };

  const handleCopyStaffPassword = async () => {
    if (!staffForm.password) return;
    try {
      await navigator.clipboard.writeText(staffForm.password);
      setCopiedStaffPassword(true);
      showToast('Password copied to clipboard', 'success');
      window.setTimeout(() => setCopiedStaffPassword(false), 1800);
    } catch {
      showToast('Could not copy automatically', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget || deletingBusy) return;
    setDeletingBusy(true);
    try {
      if (deletingTarget.type === 'table') {
        await api.delete(`/tables/${deletingTarget.id}`);
        await syncTablesFromServer();
        showToast(`Removed table ${deletingTarget.label}`, 'success');
      } else {
        await api.delete(`/menu/items/${deletingTarget.id}`);
        await syncMenuFromServer();
        showToast(`Removed "${deletingTarget.label}" from menu`, 'success');
      }
      setDeletingTarget(null);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to remove item', 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  if (loading) {
    return (
      <AppLayout title="Restaurant Setup Wizard">
        <OnboardingSkeleton />
      </AppLayout>
    );
  }

  const activeStepMeta = WIZARD_STEPS[step - 1] || WIZARD_STEPS[0];
  const progressPercent = Math.round((step / WIZARD_STEPS.length) * 100);
  const tableSectionsCount = new Set(tablesList.map((t) => t.floor_section || 'Main Hall')).size;
  const nonOwnerStaffCount = staffList.filter(
    (u) => !(u.roles || []).some((r) => r.slug === 'owner')
  ).length;
  const planTableLimit = session?.subscription?.limits?.tables ?? 15;
  const planStaffLimit = session?.subscription?.limits?.users ?? 5;

  return (
    <AppLayout title="Restaurant Setup Wizard">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Progress & Stepper Header */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                  Set up {profile.displayName || session?.tenant?.displayName || 'your restaurant'}
                </h1>
                {session?.branchName && (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                    {session.branchName}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Complete the essential steps below so your POS floor, kitchen tickets, and GST bills work accurately from order #1.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {savingStep && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-700 text-xs font-bold border border-orange-200">
                Step {step} of {WIZARD_STEPS.length} · {progressPercent}%
              </span>
            </div>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-orange-600 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {WIZARD_STEPS.map((s) => {
              const done = s.num < step;
              const active = s.num === step;
              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={anyBusy}
                  onClick={() => setStep(s.num)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left border transition-all disabled:opacity-60 ${
                    active
                      ? 'bg-orange-600 text-white border-orange-600 shadow-sm'
                      : done
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                      active
                        ? 'bg-white/20 text-white'
                        : done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-slate-600 border border-slate-200'
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" /> : s.num}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{s.shortTitle}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main 12-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Active Step Card */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/50 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center shrink-0">
                {activeStepMeta.icon}
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {step}. {activeStepMeta.title}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{activeStepMeta.description}</p>
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {/* STEP 1: Profile & Address */}
              {step === 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Display Name (Receipts) *
                    </label>
                    <input
                      type="text"
                      value={profile.displayName}
                      onChange={(e) => {
                        setProfile({ ...profile, displayName: e.target.value });
                        setWizardErrors((prev) => ({ ...prev, displayName: undefined }));
                      }}
                      placeholder="e.g. Royal Spice Kitchen"
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                        wizardErrors.displayName ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {wizardErrors.displayName && (
                      <p className="mt-1 text-xs text-red-600">{wizardErrors.displayName}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Business Type
                    </label>
                    <select
                      value={profile.businessType}
                      onChange={(e) => setProfile({ ...profile, businessType: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                    >
                      <option value="restaurant">Dine-In Restaurant</option>
                      <option value="cafe">Cafe &amp; Bistro</option>
                      <option value="qsr">Quick Service (QSR)</option>
                      <option value="bakery">Bakery &amp; Sweets</option>
                      <option value="bar">Restro Bar &amp; Lounge</option>
                      <option value="cloud_kitchen">Cloud Kitchen</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Street Address
                    </label>
                    <input
                      type="text"
                      value={profile.address}
                      onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                      placeholder="Shop 12, Ground Floor, MG Road"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">State / UT</label>
                    <SearchableSelect
                      value={resolveIndianStateName(profile.state) || profile.state}
                      options={INDIAN_STATE_NAMES}
                      clearable
                      onChange={(nextState) => {
                        const validCities = getCitiesForState(nextState);
                        const keepCity = nextState && validCities.includes(profile.city) ? profile.city : '';
                        setProfile({ ...profile, state: nextState, city: keepCity });
                      }}
                      placeholder="Select state / UT"
                      searchPlaceholder="Search state or UT..."
                      ariaLabel="State"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">City</label>
                    <SearchableSelect
                      value={profile.city}
                      options={getCitiesForState(profile.state)}
                      disabled={!profile.state}
                      allowCustom
                      clearable
                      onChange={(nextCity) => setProfile({ ...profile, city: nextCity })}
                      placeholder={profile.state ? 'Search & select city' : 'Select state first'}
                      searchPlaceholder="Search city..."
                      emptyText="Type your town name to add it"
                      ariaLabel="City"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">PIN Code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="e.g. 560001"
                      value={profile.pinCode}
                      onChange={(e) => {
                        const clean = sanitizeDigitsInput(e.target.value, 6);
                        setProfile({ ...profile, pinCode: clean });
                        setWizardErrors((prev) => ({
                          ...prev,
                          pinCode: clean ? validatePinCode(clean) : undefined
                        }));
                      }}
                      onBlur={() =>
                        setWizardErrors((prev) => ({ ...prev, pinCode: validatePinCode(profile.pinCode) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono ${
                        wizardErrors.pinCode ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {wizardErrors.pinCode && (
                      <p className="mt-1 text-xs text-red-600">{wizardErrors.pinCode}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder="9876543210 or 080-41234567"
                      value={profile.phone}
                      onChange={(e) => {
                        setProfile({ ...profile, phone: sanitizePhoneInput(e.target.value) });
                        setWizardErrors((prev) => ({ ...prev, phone: undefined }));
                      }}
                      onBlur={() =>
                        setWizardErrors((prev) => ({ ...prev, phone: validateIndianPhone(profile.phone) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                        wizardErrors.phone ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {wizardErrors.phone && (
                      <p className="mt-1 text-xs text-red-600">{wizardErrors.phone}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Billing Email
                    </label>
                    <input
                      type="email"
                      placeholder="billing@restaurant.in"
                      value={profile.email}
                      onChange={(e) => {
                        setProfile({ ...profile, email: e.target.value });
                        setWizardErrors((prev) => ({ ...prev, email: undefined }));
                      }}
                      onBlur={() =>
                        setWizardErrors((prev) => ({ ...prev, email: validateEmail(profile.email) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                        wizardErrors.email ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {wizardErrors.email && (
                      <p className="mt-1 text-xs text-red-600">{wizardErrors.email}</p>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2: GST, Billing & Prefixes */}
              {step === 2 && (
                <div className="space-y-5">
                  <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-900">
                    Tax settings control CGST+SGST vs IGST breakdown and how item prices calculate GST on POS bills. You can fine-tune slabs &amp; extra charges anytime in Settings.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        GSTIN (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={15}
                        value={profile.gstin}
                        onChange={(e) => {
                          setProfile({ ...profile, gstin: e.target.value.toUpperCase() });
                          setWizardErrors((prev) => ({ ...prev, gstin: undefined }));
                        }}
                        onBlur={() =>
                          setWizardErrors((prev) => ({ ...prev, gstin: validateGstin(profile.gstin) }))
                        }
                        placeholder="29ABCDE1234F1Z5"
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono uppercase ${
                          wizardErrors.gstin ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      {wizardErrors.gstin && (
                        <p className="mt-1 text-xs text-red-600">{wizardErrors.gstin}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        FSSAI License No. (Optional)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={14}
                        value={profile.fssaiNumber}
                        onChange={(e) => {
                          setProfile({
                            ...profile,
                            fssaiNumber: sanitizeDigitsInput(e.target.value, 14)
                          });
                          setWizardErrors((prev) => ({ ...prev, fssaiNumber: undefined }));
                        }}
                        onBlur={() =>
                          setWizardErrors((prev) => ({
                            ...prev,
                            fssaiNumber: validateFssai(profile.fssaiNumber)
                          }))
                        }
                        placeholder="14-digit FSSAI number"
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono ${
                          wizardErrors.fssaiNumber ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      {wizardErrors.fssaiNumber && (
                        <p className="mt-1 text-xs text-red-600">{wizardErrors.fssaiNumber}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Default GST Mode
                      </label>
                      <select
                        value={profile.gstMode}
                        onChange={(e) =>
                          setProfile({ ...profile, gstMode: e.target.value as 'cgst_sgst' | 'igst' })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                      >
                        <option value="cgst_sgst">CGST + SGST (Intra-State)</option>
                        <option value="igst">IGST (Inter-State)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Menu GST Pricing Mode
                      </label>
                      <select
                        value={profile.gstPricingMode}
                        onChange={(e) =>
                          setProfile({
                            ...profile,
                            gstPricingMode: e.target.value as 'included' | 'excluded' | 'product_wise'
                          })
                        }
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                      >
                        <option value="product_wise">Product-Wise (Per Item Setting)</option>
                        <option value="included">All Items GST Included (MRP)</option>
                        <option value="excluded">All Items GST Excluded (+ Tax)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Invoice Prefix *
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={profile.invoicePrefix}
                        onChange={(e) => {
                          setProfile({ ...profile, invoicePrefix: e.target.value.toUpperCase() });
                          setWizardErrors((prev) => ({ ...prev, invoicePrefix: undefined }));
                        }}
                        placeholder="INV"
                        className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono uppercase ${
                          wizardErrors.invoicePrefix ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Format: {(profile.invoicePrefix || 'INV').trim()}-00001
                      </p>
                      {wizardErrors.invoicePrefix && (
                        <p className="mt-1 text-xs text-red-600">{wizardErrors.invoicePrefix}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        KOT Ticket Prefix
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={profile.kotPrefix}
                        onChange={(e) =>
                          setProfile({ ...profile, kotPrefix: e.target.value.toUpperCase() })
                        }
                        placeholder="KOT"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Format: {(profile.kotPrefix || 'KOT').trim()}-0001
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Order Prefix
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={profile.orderPrefix}
                        onChange={(e) =>
                          setProfile({ ...profile, orderPrefix: e.target.value.toUpperCase() })
                        }
                        placeholder="ORD"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono uppercase"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        Format: {(profile.orderPrefix || 'ORD').trim()}-0001
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Receipt Footer Note
                    </label>
                    <input
                      type="text"
                      value={profile.receiptFooter}
                      onChange={(e) => setProfile({ ...profile, receiptFooter: e.target.value })}
                      placeholder="Thank you for dining with us!"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              {/* STEP 3: Brand Logo */}
              {step === 3 && (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col sm:flex-row items-center gap-6">
                    <div className="relative w-32 h-32 rounded-2xl border border-dashed border-slate-300 flex items-center justify-center bg-white overflow-hidden shrink-0 shadow-2xs">
                      {profile.logoUrl ? (
                        <img
                          src={resolveAssetUrl(profile.logoUrl)}
                          alt="Restaurant logo"
                          className="w-full h-full object-contain p-1.5"
                        />
                      ) : (
                        <div className="text-center px-3">
                          <ImageIcon className="w-6 h-6 text-slate-300 mx-auto mb-1" />
                          <span className="text-[11px] text-slate-400 font-medium">1:1 Logo Preview</span>
                        </div>
                      )}
                      {uploadingLogo && (
                        <div className="absolute inset-0 bg-white/80 flex flex-col items-center justify-center gap-1.5">
                          <Loader2 className="w-5 h-5 animate-spin text-orange-600" />
                          <span className="text-[11px] font-semibold text-slate-700">Uploading...</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 text-center sm:text-left">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Upload &amp; Crop Square Outlet Logo
                        </h3>
                        <p className="text-xs text-slate-500 mt-1 max-w-md">
                          Recommended PNG, JPG, or WebP up to 2 MB. Built-in 1:1 Crop &amp; Resize supports Fit mode (transparent/padded) and Fill mode (zoom).
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                        <label
                          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer hover:bg-slate-800 shadow-sm ${
                            uploadingLogo ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          {uploadingLogo ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Upload className="w-4 h-4" />
                          )}
                          <span>
                            {uploadingLogo
                              ? 'Uploading Logo...'
                              : profile.logoUrl
                              ? 'Change & Crop Logo'
                              : 'Choose Image'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            disabled={uploadingLogo}
                            onChange={handleLogoUpload}
                          />
                        </label>
                        {profile.logoUrl && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full border border-emerald-200">
                            <Check className="w-3.5 h-3.5" /> Logo saved
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 4: Starter Menu Items */}
              {step === 4 && (
                <div className="space-y-5">
                  <form
                    onSubmit={handleAddQuickItem}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          Category
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_CATEGORIES.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setCategoryName(c)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                categoryName.toLowerCase() === c.toLowerCase()
                                  ? 'bg-orange-600 text-white border-orange-600'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Category Name
                        </label>
                        <input
                          type="text"
                          value={categoryName}
                          onChange={(e) => setCategoryName(e.target.value)}
                          placeholder="Starters"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Dish / Item Name *
                        </label>
                        <input
                          type="text"
                          value={itemName}
                          onChange={(e) => {
                            setItemName(e.target.value);
                            setWizardErrors((p) => ({ ...p, itemName: undefined }));
                          }}
                          placeholder="e.g. Paneer Tikka"
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm ${
                            wizardErrors.itemName ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        {wizardErrors.itemName && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.itemName}</p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Price (₹) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={itemPrice}
                          onChange={(e) => {
                            setItemPrice(e.target.value);
                            setWizardErrors((p) => ({ ...p, itemPrice: undefined }));
                          }}
                          placeholder="180"
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm font-mono ${
                            wizardErrors.itemPrice ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        {wizardErrors.itemPrice && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.itemPrice}</p>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Kitchen Station
                        </label>
                        <select
                          value={itemStation}
                          onChange={(e) => setItemStation(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        >
                          {stations.map((st) => (
                            <option key={st.id} value={st.name}>
                              {st.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
                        {[
                          { id: 'veg' as const, label: 'Veg', dot: 'bg-emerald-600' },
                          { id: 'non_veg' as const, label: 'Non-Veg', dot: 'bg-rose-600' },
                          { id: 'egg' as const, label: 'Egg', dot: 'bg-amber-500' }
                        ].map((ft) => (
                          <button
                            key={ft.id}
                            type="button"
                            onClick={() => setItemFoodType(ft.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                              itemFoodType === ft.id
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${ft.dot}`} />
                            <span>{ft.label}</span>
                          </button>
                        ))}
                      </div>

                      <button
                        type="submit"
                        disabled={addingItem || savingStep}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
                      >
                        {addingItem ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Adding Item...</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4" />
                            <span>Add Menu Item</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Menu Items Created ({createdItems.length})
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Synced live with Menu Management &amp; POS
                      </span>
                    </div>
                    {createdItems.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500">
                        No starter dishes added yet. Add an item above or skip to set up menu later.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                        {createdItems.map((it) => (
                          <div
                            key={it.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    it.food_type === 'non_veg'
                                      ? 'bg-rose-600'
                                      : it.food_type === 'egg'
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-600'
                                  }`}
                                />
                                <span className="text-sm font-semibold text-slate-900 truncate">
                                  {it.name}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate flex items-center gap-1.5">
                                <span>{it.category_name || 'Menu'}</span>
                                <span>·</span>
                                <ChefHat className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{it.kitchen_station || 'Main Kitchen'}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-bold font-mono text-slate-900">
                                {formatInr(it.base_price)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeletingTarget({ type: 'item', id: it.id, label: it.name })
                                }
                                title="Remove menu item"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 5: Dining Tables & Floor Sections */}
              {step === 5 && (
                <div className="space-y-5">
                  <form
                    onSubmit={handleAddTable}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        Floor / Section
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_SECTIONS.map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => setTableSection(sec)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                              tableSection.toLowerCase() === sec.toLowerCase()
                                ? 'bg-orange-600 text-white border-orange-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {sec}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Floor / Section Name
                        </label>
                        <input
                          type="text"
                          value={tableSection}
                          onChange={(e) => setTableSection(e.target.value)}
                          placeholder="Main Hall"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Table # *
                        </label>
                        <input
                          type="text"
                          value={tableNum}
                          onChange={(e) => {
                            setTableNum(e.target.value);
                            setWizardErrors((p) => ({ ...p, tableNum: undefined }));
                          }}
                          placeholder={`e.g. ${nextSuggestedTableNumber}`}
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm ${
                            wizardErrors.tableNum ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        {wizardErrors.tableNum && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.tableNum}</p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Seats *
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="50"
                          value={tableCap}
                          onChange={(e) => {
                            setTableCap(e.target.value);
                            setWizardErrors((p) => ({ ...p, tableCap: undefined }));
                          }}
                          placeholder="4"
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm font-mono ${
                            wizardErrors.tableCap ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        {wizardErrors.tableCap && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.tableCap}</p>
                        )}
                      </div>

                      <div className="sm:col-span-3 sm:pt-5">
                        <button
                          type="submit"
                          disabled={addingTable || bulkAddingTables !== null || savingStep}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
                        >
                          {addingTable ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Adding...</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-4 h-4" />
                              <span>Add Table</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-slate-500">
                        Quick-add tables in <strong>{tableSection || 'Main Hall'}</strong> ({tableCap || 4} seats each):
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {[4, 6, 8].map((batchSize) => {
                          const isBusyThis = bulkAddingTables === batchSize;
                          return (
                            <button
                              key={batchSize}
                              type="button"
                              disabled={anyBusy || tablesList.length >= planTableLimit}
                              onClick={() => handleQuickBulkTables(batchSize)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              {isBusyThis ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                                  <span>Creating {batchSize}...</span>
                                </>
                              ) : (
                                <>
                                  <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                                  <span>+ Quick Add {batchSize} Tables</span>
                                </>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </form>

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Floor Tables Ready ({tablesList.length} / {planTableLimit} plan limit)
                      </span>
                      <button
                        type="button"
                        disabled={addingTable || bulkAddingTables !== null}
                        onClick={() => void syncTablesFromServer()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-orange-600"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Refresh list</span>
                      </button>
                    </div>

                    {tablesList.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500">
                        No dining tables created yet. Enter a Table # above and click <strong>Add Table</strong> or use <strong>Quick Add</strong> (if you type a table # and click <strong>Save &amp; Continue</strong>, it will automatically be saved too).
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
                        {tablesList.map((t) => (
                          <div
                            key={t.id}
                            className="rounded-xl border border-slate-200 bg-white p-3 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-900">{t.table_number}</span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">
                                  {t.capacity} seats
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate flex items-center gap-1.5">
                                <span>{t.floor_section || 'Main Hall'}</span>
                                {t.qr_token && (
                                  <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                                    · <KeyRound className="w-2.5 h-2.5" /> QR ID
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setDeletingTarget({
                                  type: 'table',
                                  id: t.id,
                                  label: t.table_number
                                })
                              }
                              title={`Remove Table ${t.table_number}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 6: Staff Accounts */}
              {step === 6 && (
                <div className="space-y-5">
                  <form
                    onSubmit={handleAddStaff}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Rahul Verma"
                          value={staffForm.fullName}
                          onChange={(e) => {
                            setStaffForm({ ...staffForm, fullName: e.target.value });
                            setWizardErrors((p) => ({ ...p, staffFullName: undefined }));
                          }}
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm ${
                            wizardErrors.staffFullName ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        {wizardErrors.staffFullName && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.staffFullName}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Login Username *
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. rahul.cashier"
                          value={staffForm.username}
                          onChange={(e) => {
                            setStaffForm({ ...staffForm, username: e.target.value });
                            setWizardErrors((p) => ({ ...p, staffUsername: undefined }));
                          }}
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm font-mono ${
                            wizardErrors.staffUsername ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        {wizardErrors.staffUsername && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.staffUsername}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Role *
                        </label>
                        <select
                          value={staffForm.roleId}
                          onChange={(e) => {
                            setStaffForm({ ...staffForm, roleId: e.target.value });
                            setWizardErrors((p) => ({ ...p, staffRoleId: undefined }));
                          }}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                        {wizardErrors.staffRoleId && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.staffRoleId}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Mobile Number (Optional)
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          placeholder="9876543210"
                          value={staffForm.mobile}
                          onChange={(e) => {
                            setStaffForm({ ...staffForm, mobile: sanitizePhoneInput(e.target.value) });
                            setWizardErrors((p) => ({ ...p, staffMobile: undefined }));
                          }}
                          className={`w-full rounded-xl border bg-white px-3 py-2 text-sm ${
                            wizardErrors.staffMobile ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        {wizardErrors.staffMobile && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.staffMobile}</p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-slate-700">
                            Password * (min {minPasswordLength} chars)
                          </label>
                          <div className="flex items-center gap-2">
                            {staffForm.password && (
                              <button
                                type="button"
                                onClick={handleCopyStaffPassword}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                              >
                                {copiedStaffPassword ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{copiedStaffPassword ? 'Copied' : 'Copy'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleGenerateStaffPassword}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 hover:text-orange-700"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Auto-Generate Password</span>
                            </button>
                          </div>
                        </div>
                        <div className="relative">
                          <input
                            type={showStaffPassword ? 'text' : 'password'}
                            placeholder={`Minimum ${minPasswordLength} characters`}
                            value={staffForm.password}
                            onChange={(e) => {
                              setStaffForm({ ...staffForm, password: e.target.value });
                              setWizardErrors((p) => ({ ...p, staffPassword: undefined }));
                            }}
                            className={`w-full rounded-xl border bg-white pl-3 pr-10 py-2 text-sm ${
                              wizardErrors.staffPassword ? 'border-red-400' : 'border-slate-300'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowStaffPassword((s) => !s)}
                            aria-label={showStaffPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                          >
                            {showStaffPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {wizardErrors.staffPassword && (
                          <p className="mt-1 text-[11px] text-red-600">{wizardErrors.staffPassword}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={addingStaff || savingStep}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
                      >
                        {addingStaff ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Creating Staff...</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4" />
                            <span>Add Staff User</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2.5">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                      Team Members ({staffList.length} total / {planStaffLimit} active limit)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {staffList.map((u) => (
                        <div
                          key={u.id}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                        >
                          <span className="font-semibold text-slate-900">{u.full_name}</span>
                          <span className="font-mono text-slate-500">@{u.username}</span>
                          {(u.roles || []).map((r) => (
                            <span
                              key={r.id}
                              className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 font-semibold text-[10px]"
                            >
                              {r.name}
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Step Footer Controls */}
            <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50/40 flex flex-wrap items-center justify-between gap-3">
              {step > 1 ? (
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => setStep(step - 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                {step === 1 && (
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => saveProfileStep(2)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
                  >
                    {advancingAction === 'save' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Profile...</span>
                      </>
                    ) : (
                      <>
                        <span>Save &amp; Continue</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                )}

                {step === 2 && (
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => saveProfileStep(3)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
                  >
                    {advancingAction === 'save' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving GST &amp; Prefixes...</span>
                      </>
                    ) : (
                      <>
                        <span>Save &amp; Continue</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                )}

                {step === 3 && (
                  <>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => void advanceStep(4, false, 'skip')}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                      {advancingAction === 'skip' ? 'Skipping...' : 'Skip for Now'}
                    </button>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => void advanceStep(4, false, 'save')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
                    >
                      {advancingAction === 'save' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Continuing...</span>
                        </>
                      ) : (
                        <>
                          <span>Save &amp; Continue</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </>
                )}

                {step === 4 && (
                  <>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => void advanceStep(5, false, 'skip')}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                      {advancingAction === 'skip' ? 'Skipping...' : 'Skip for Now'}
                    </button>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={handleMenuSaveContinue}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
                    >
                      {addingItem || advancingAction === 'save' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{addingItem ? 'Saving Item...' : 'Continuing...'}</span>
                        </>
                      ) : (
                        <>
                          <span>Save &amp; Continue</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </>
                )}

                {step === 5 && (
                  <>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => void advanceStep(6, false, 'skip')}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                      {advancingAction === 'skip' ? 'Skipping...' : 'Skip for Now'}
                    </button>
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={handleTablesSaveContinue}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm disabled:opacity-60"
                    >
                      {addingTable || advancingAction === 'save' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{addingTable ? 'Saving Table...' : 'Continuing...'}</span>
                        </>
                      ) : (
                        <>
                          <span>Save &amp; Continue</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </>
                )}

                {step === 6 && (
                  <>
                    {(staffForm.fullName.trim() || staffForm.username.trim() || staffForm.password) && (
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() => void advanceStep(6, true, 'skip')}
                        className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                      >
                        {advancingAction === 'skip' ? 'Launching...' : 'Skip Draft & Launch'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={handleCompleteSetup}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-sm disabled:opacity-60"
                    >
                      {addingStaff || advancingAction === 'complete' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {addingStaff ? 'Creating Staff...' : 'Launching POS...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Complete Setup &amp; Launch POS</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Live Setup Checklist Card */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Live Setup Summary</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Click any item below to jump to its step
                </p>
              </div>
              <ShieldCheck className="w-5 h-5 text-orange-600 shrink-0" />
            </div>

            <div className="space-y-2">
              {[
                {
                  num: 1,
                  label: 'Profile & Address',
                  value: profile.displayName
                    ? `${profile.displayName}${profile.city ? ` · ${profile.city}` : ''}`
                    : 'Not filled yet',
                  ready: Boolean(profile.displayName.trim().length >= 2)
                },
                {
                  num: 2,
                  label: 'GST & Prefixes',
                  value: `${profile.gstMode === 'igst' ? 'IGST' : 'CGST+SGST'} · ${profile.invoicePrefix}/${profile.kotPrefix}`,
                  ready: step > 2 || Boolean(profile.gstin)
                },
                {
                  num: 3,
                  label: 'Restaurant Logo',
                  value: profile.logoUrl ? 'Logo uploaded' : 'Optional — no logo yet',
                  ready: Boolean(profile.logoUrl)
                },
                {
                  num: 4,
                  label: 'Starter Menu',
                  value:
                    createdItems.length > 0
                      ? `${createdItems.length} item${createdItems.length > 1 ? 's' : ''} ready`
                      : 'Optional — 0 items',
                  ready: createdItems.length > 0
                },
                {
                  num: 5,
                  label: 'Dining Tables',
                  value:
                    tablesList.length > 0
                      ? `${tablesList.length} table${tablesList.length > 1 ? 's' : ''} · ${tableSectionsCount} section${tableSectionsCount > 1 ? 's' : ''}`
                      : 'Optional — 0 tables',
                  ready: tablesList.length > 0
                },
                {
                  num: 6,
                  label: 'Staff Accounts',
                  value:
                    nonOwnerStaffCount > 0
                      ? `${nonOwnerStaffCount} staff added`
                      : 'Optional — owner account ready',
                  ready: nonOwnerStaffCount > 0
                }
              ].map((row) => {
                const isCurrent = step === row.num;
                return (
                  <button
                    key={row.num}
                    type="button"
                    disabled={anyBusy}
                    onClick={() => setStep(row.num)}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-colors ${
                      isCurrent
                        ? 'border-orange-300 bg-orange-50/70'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">{row.label}</div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">{row.value}</div>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold ${
                        row.ready
                          ? 'bg-emerald-100 text-emerald-700'
                          : isCurrent
                          ? 'bg-orange-600 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {row.ready ? <Check className="w-3.5 h-3.5" /> : row.num}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 leading-relaxed">
              Every item, dining table, encrypted QR code, and staff account added here saves directly to your restaurant database and appears immediately across POS, Tables, and Menu.
            </div>
          </aside>
        </div>
      </div>

      <ImageCropResizeModal
        file={logoCropFile}
        title="Crop & Resize Restaurant Logo (1:1)"
        subtitle="Use Fit mode to keep wide logos intact or Fill mode to zoom tight."
        confirmLabel="Crop & Upload Logo"
        defaultFitMode="contain"
        defaultBgColor="transparent"
        defaultOutputSize={512}
        onCancel={() => setLogoCropFile(null)}
        onConfirm={(croppedFile) => {
          setLogoCropFile(null);
          void uploadCroppedLogo(croppedFile);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingTarget)}
        title={deletingTarget?.type === 'table' ? 'Remove Dining Table?' : 'Remove Menu Item?'}
        description={
          deletingTarget
            ? `Are you sure you want to remove "${deletingTarget.label}"? You can re-add it anytime later.`
            : ''
        }
        confirmLabel="Yes, Remove"
        variant="danger"
        loading={deletingBusy}
        onClose={() => setDeletingTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </AppLayout>
  );
}
