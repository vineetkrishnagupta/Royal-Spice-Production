import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Upload } from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ImageCropResizeModal } from '../../components/ui/ImageCropResizeModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { FormSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import {
  getCitiesForState,
  INDIAN_STATE_NAMES,
  resolveIndianStateName
} from '../../data/indiaLocations';
import {
  sanitizeDigitsInput,
  sanitizePhoneInput,
  validateEmail,
  validateFssai,
  validateGstin,
  validateIndianPhone,
  validatePinCode
} from '../../utils/validators';

export function OnboardingWizardPage() {
  const { refreshMe } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoCropFile, setLogoCropFile] = useState<File | null>(null);
  const [wizardErrors, setWizardErrors] = useState<Record<string, string | undefined>>({});

  const [profile, setProfile] = useState({
    displayName: '',
    address: '',
    city: '',
    state: '',
    pinCode: '',
    phone: '',
    email: '',
    gstin: '',
    fssaiNumber: '',
    invoicePrefix: 'INV',
    gstMode: 'cgst_sgst' as 'cgst_sgst' | 'igst',
    receiptFooter: 'Thank you for dining with us!',
    logoUrl: ''
  });

  const [categoryName, setCategoryName] = useState('Starters');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('180');
  const [itemFoodType, setItemFoodType] = useState<'veg' | 'non_veg' | 'egg'>('veg');
  const [createdItems, setCreatedItems] = useState<Array<{ id: string; name: string; base_price: string }>>([]);

  const [tableNum, setTableNum] = useState('T1');
  const [tableCap, setTableCap] = useState('4');
  const [tablesList, setTablesList] = useState<Array<{ id: string; table_number: string; capacity: number }>>([]);

  const [roles, setRoles] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [staffForm, setStaffForm] = useState({ fullName: '', username: '', password: '', roleId: '' });
  const [staffList, setStaffList] = useState<Array<{ id: string; username: string; full_name: string }>>([]);

  useEffect(() => {
    async function load() {
      try {
        const [prof, cats, items, tbls, rolesData, usersData] = await Promise.all([
          api.get<any>('/restaurant/profile'),
          api.get<any[]>('/menu/categories'),
          api.get<any[]>('/menu/items'),
          api.get<any[]>('/tables'),
          api.get<any>('/staff/roles'),
          api.get<any>('/staff/users')
        ]);

        if (prof.tenant) {
          setStep(Math.min(6, Math.max(1, prof.tenant.onboarding_step || 1)));
        }
        setProfile({
          displayName: prof.tenant?.display_name || '',
          address: prof.settings?.address || '',
          city: prof.settings?.city || '',
          state: resolveIndianStateName(prof.settings?.state) || prof.settings?.state || '',
          pinCode: prof.settings?.pin_code || '',
          phone: prof.settings?.phone || '',
          email: prof.settings?.email || '',
          gstin: prof.settings?.gstin || '',
          fssaiNumber: prof.settings?.fssai_number || '',
          invoicePrefix: prof.settings?.invoice_prefix || 'INV',
          gstMode: prof.settings?.gst_mode || 'cgst_sgst',
          receiptFooter: prof.settings?.receipt_footer || 'Thank you for dining with us!',
          logoUrl: prof.settings?.logo_url || ''
        });
        if (cats.length > 0) setCategoryName(cats[0].name);
        setCreatedItems(items);
        setTablesList(tbls);
        const staffRoles = (rolesData.roles || []).filter((r: any) => r.slug !== 'owner');
        setRoles(staffRoles);
        if (staffRoles[0]) setStaffForm((s) => ({ ...s, roleId: staffRoles[0].id }));
        setStaffList(usersData.items || []);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load setup wizard', 'error');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [showToast]);

  const advanceStep = async (nextStep: number, completed = false) => {
    await api.post('/restaurant/onboarding', { step: nextStep, completed });
    if (completed) {
      await refreshMe();
      showToast('Restaurant setup completed! Welcome to your POS.', 'success');
      navigate('/app/pos');
    } else {
      setStep(nextStep);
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
    }
    setWizardErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted validation errors', 'error');
      return;
    }

    setSaving(true);
    try {
      await api.patch('/restaurant/profile', {
        displayName: profile.displayName,
        address: profile.address,
        city: profile.city,
        state: resolveIndianStateName(profile.state) || profile.state,
        pinCode: profile.pinCode,
        phone: profile.phone,
        email: profile.email || null,
        gstin: profile.gstin || null,
        fssaiNumber: profile.fssaiNumber || null,
        invoicePrefix: profile.invoicePrefix,
        gstMode: profile.gstMode,
        receiptFooter: profile.receiptFooter
      });
      await advanceStep(nextStep);
      showToast('Saved progress', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save', 'error');
    } finally {
      setSaving(false);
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
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('logo', croppedFile);
      const res = await api.upload<{ logoUrl: string }>('/restaurant/logo', fd);
      setProfile((p) => ({ ...p, logoUrl: res.logoUrl }));
      showToast('Logo uploaded successfully', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Logo upload failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddQuickItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    setSaving(true);
    try {
      const cats = await api.get<any[]>('/menu/categories');
      let cat = cats.find((c) => c.name.toLowerCase() === categoryName.trim().toLowerCase());
      if (!cat) {
        cat = await api.post('/menu/categories', { name: categoryName.trim() });
      }
      const item = await api.post<any>('/menu/items', {
        categoryId: cat.id,
        name: itemName.trim(),
        basePrice: Number(itemPrice),
        foodType: itemFoodType
      });
      setCreatedItems((prev) => [...prev, item]);
      setItemName('');
      showToast(`Added "${item.name}" to menu`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add menu item', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableNum.trim()) return;
    setSaving(true);
    try {
      const t = await api.post<any>('/tables', {
        tableNumber: tableNum.trim(),
        capacity: Number(tableCap)
      });
      setTablesList((prev) => [...prev, t]);
      setTableNum(`T${tablesList.length + 2}`);
      showToast(`Added Table ${t.table_number}`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add table', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.username || !staffForm.password || !staffForm.roleId) return;
    setSaving(true);
    try {
      const u = await api.post<any>('/staff/users', staffForm);
      setStaffList((prev) => [...prev, u]);
      setStaffForm((s) => ({ ...s, fullName: '', username: '', password: '' }));
      showToast(`Created staff "${u.username}"`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not create staff', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppLayout title="Restaurant Setup Wizard">
        <div className="max-w-3xl mx-auto">
          <FormSkeleton fields={6} hasTabs={6} hasHeaderMedia={false} />
        </div>
      </AppLayout>
    );
  }

  const steps = [
    'Profile',
    'GST & Invoice',
    'Logo',
    'Menu',
    'Tables',
    'Staff'
  ];

  return (
    <AppLayout title="Restaurant Setup Wizard">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Progress bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            {steps.map((label, idx) => {
              const sNum = idx + 1;
              const done = sNum < step;
              const active = sNum === step;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setStep(sNum)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-orange-600 text-white'
                      : done
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                    {done ? <Check className="w-3.5 h-3.5" /> : sNum}
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
          {step === 1 && (
            <>
              <h2 className="text-lg font-bold">1. Restaurant Profile & Address</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Display Name *</label>
                  <input
                    type="text"
                    value={profile.displayName}
                    onChange={(e) => {
                      setProfile({ ...profile, displayName: e.target.value });
                      setWizardErrors((prev) => ({ ...prev, displayName: undefined }));
                    }}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-sm ${
                      wizardErrors.displayName ? 'border-red-400' : 'border-slate-300'
                    }`}
                  />
                  {wizardErrors.displayName && (
                    <p className="mt-1 text-xs text-red-600">{wizardErrors.displayName}</p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Street Address</label>
                  <input
                    type="text"
                    value={profile.address}
                    onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                    placeholder="Shop 12, MG Road"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">State</label>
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">Billing Email</label>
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
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveProfileStep(2)}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  Save & Continue
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="text-lg font-bold">2. GST & Invoice Configuration</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">GSTIN (Optional)</label>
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">FSSAI Number (Optional)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    value={profile.fssaiNumber}
                    onChange={(e) => {
                      setProfile({ ...profile, fssaiNumber: sanitizeDigitsInput(e.target.value, 14) });
                      setWizardErrors((prev) => ({ ...prev, fssaiNumber: undefined }));
                    }}
                    onBlur={() =>
                      setWizardErrors((prev) => ({
                        ...prev,
                        fssaiNumber: validateFssai(profile.fssaiNumber)
                      }))
                    }
                    placeholder="11223344556677"
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-mono ${
                      wizardErrors.fssaiNumber ? 'border-red-400' : 'border-slate-300'
                    }`}
                  />
                  {wizardErrors.fssaiNumber && (
                    <p className="mt-1 text-xs text-red-600">{wizardErrors.fssaiNumber}</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Invoice Prefix</label>
                  <input
                    type="text"
                    value={profile.invoicePrefix}
                    onChange={(e) => setProfile({ ...profile, invoicePrefix: e.target.value.toUpperCase() })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Default GST Mode</label>
                  <select
                    value={profile.gstMode}
                    onChange={(e) => setProfile({ ...profile, gstMode: e.target.value as 'cgst_sgst' | 'igst' })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                  >
                    <option value="cgst_sgst">CGST + SGST (Intra-State)</option>
                    <option value="igst">IGST (Inter-State)</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Receipt Footer</label>
                  <input
                    type="text"
                    value={profile.receiptFooter}
                    onChange={(e) => setProfile({ ...profile, receiptFooter: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveProfileStep(3)}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  Save & Continue
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="text-lg font-bold">3. Upload Restaurant Logo</h2>
              <p className="text-sm text-slate-600">
                Your logo appears on customer receipts and invoices (PNG, JPG, or WebP up to 2 MB · 1:1 Crop & Resize).
              </p>
              <div className="flex items-center gap-6">
                <div className="w-28 h-28 rounded-2xl border border-dashed border-slate-300 flex items-center justify-center bg-slate-50 overflow-hidden">
                  {profile.logoUrl ? (
                    <img src={resolveAssetUrl(profile.logoUrl)} alt="Restaurant logo" className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-xs text-slate-400">No logo</span>
                  )}
                </div>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4" />
                  <span>{saving ? 'Uploading...' : 'Choose Image'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                </label>
              </div>
              <div className="flex justify-between">
                <button type="button" onClick={() => setStep(2)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium">
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => advanceStep(4)}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <h2 className="text-lg font-bold">4. Quick Menu Setup</h2>
              <p className="text-sm text-slate-600">
                Add a few starter items now (you can configure full variants & modifiers in Menu Management).
              </p>
              <form onSubmit={handleAddQuickItem} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="Category"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Item Name (e.g. Paneer Tikka)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    placeholder="Price ₹"
                    className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={itemFoodType}
                    onChange={(e) => setItemFoodType(e.target.value as any)}
                    className="rounded-xl border border-slate-300 px-2 py-2 text-sm bg-white"
                  >
                    <option value="veg">Veg</option>
                    <option value="non_veg">Non-Veg</option>
                    <option value="egg">Egg</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="sm:col-span-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                >
                  + Add Item
                </button>
              </form>
              {createdItems.length > 0 && (
                <div className="border-t pt-3">
                  <div className="text-xs font-semibold text-slate-500 uppercase mb-2">
                    Menu Items ({createdItems.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {createdItems.map((it) => (
                      <span key={it.id} className="px-3 py-1 rounded-full bg-slate-100 text-xs font-medium">
                        {it.name} — ₹{it.base_price}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(3)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium">
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => advanceStep(5)}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <h2 className="text-lg font-bold">5. Add Dining Tables (Optional)</h2>
              <form onSubmit={handleAddTable} className="flex flex-wrap gap-3">
                <input
                  type="text"
                  value={tableNum}
                  onChange={(e) => setTableNum(e.target.value)}
                  placeholder="Table # (e.g. T1)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min="1"
                  value={tableCap}
                  onChange={(e) => setTableCap(e.target.value)}
                  placeholder="Seats"
                  className="w-28 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  + Add Table
                </button>
              </form>
              {tablesList.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {tablesList.map((t) => (
                    <span key={t.id} className="px-3 py-1 rounded-full bg-slate-100 text-xs font-medium">
                      {t.table_number} ({t.capacity} seats)
                    </span>
                  ))}
                </div>
              )}
              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(4)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium">
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => advanceStep(6)}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
                >
                  Continue
                </button>
              </div>
            </>
          )}

          {step === 6 && (
            <>
              <h2 className="text-lg font-bold">6. Add Staff Accounts (Optional)</h2>
              <form onSubmit={handleAddStaff} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Full Name"
                  value={staffForm.fullName}
                  onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Username"
                  value={staffForm.username}
                  onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  placeholder="Password (min 8 chars)"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={staffForm.roleId}
                  onChange={(e) => setStaffForm({ ...staffForm, roleId: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={saving}
                  className="sm:col-span-2 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
                >
                  + Add Staff User
                </button>
              </form>
              {staffList.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {staffList.map((u) => (
                    <span key={u.id} className="px-3 py-1 rounded-full bg-slate-100 text-xs font-medium">
                      {u.full_name} (@{u.username})
                    </span>
                  ))}
                </div>
              )}
              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(5)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium">
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => advanceStep(6, true)}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                >
                  Complete Setup & Launch POS
                </button>
              </div>
            </>
          )}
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
    </AppLayout>
  );
}
