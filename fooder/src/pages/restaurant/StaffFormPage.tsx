import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Briefcase,
  Building2,
  Eye,
  EyeOff,
  FileBadge,
  ImagePlus,
  Landmark,
  Lock,
  MapPin,
  PhoneCall,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Wand2
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ImageCropResizeModal } from '../../components/ui/ImageCropResizeModal';
import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/StateViews';
import { BiodataPrintModal } from '../../components/staff/BiodataPrintModal';
import {
  StaffProfileHeaderCard,
  StaffResetPasswordModal
} from '../../components/staff/StaffProfileHeaderCard';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import {
  INDIAN_STATE_NAMES,
  getCitiesForState,
  resolveIndianStateName
} from '../../data/indiaLocations';
import { formatInr } from '../../utils/format';
import { generateStrongPassword } from '../../utils/password';
import { getStaffInitials } from '../../utils/biodataPdf';
import {
  USERNAME_RE,
  sanitizeDigitsInput,
  sanitizeIfscInput,
  sanitizePanInput,
  sanitizePhoneInput,
  validateAadhaar,
  validateEmail,
  validateIfsc,
  validateIndianMobile,
  validatePan,
  validatePinCode
} from '../../utils/validators';

interface StaffFormState {
  fullName: string;
  username: string;
  password: string;
  roleId: string;
  branchId: string;
  isActive: boolean;
  mobile: string;
  email: string;
  employeeCode: string;
  gender: string;
  dateOfBirth: string;
  bloodGroup: string;
  fatherOrSpouseName: string;
  maritalStatus: string;
  aadhaarNumber: string;
  panNumber: string;
  qualifications: string;
  experienceSummary: string;
  address: string;
  state: string;
  city: string;
  pinCode: string;
  designation: string;
  department: string;
  joiningDate: string;
  employmentType: string;
  shiftTiming: string;
  monthlySalary: string;
  bankAccountHolder: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelation: string;
  notes: string;
}

function makeEmptyStaffForm(defaultRoleId = '', defaultBranchId = ''): StaffFormState {
  return {
    fullName: '',
    username: '',
    password: '',
    roleId: defaultRoleId,
    branchId: defaultBranchId,
    isActive: true,
    mobile: '',
    email: '',
    employeeCode: '',
    gender: '',
    dateOfBirth: '',
    bloodGroup: '',
    fatherOrSpouseName: '',
    maritalStatus: '',
    aadhaarNumber: '',
    panNumber: '',
    qualifications: '',
    experienceSummary: '',
    address: '',
    state: '',
    city: '',
    pinCode: '',
    designation: '',
    department: '',
    joiningDate: '',
    employmentType: '',
    shiftTiming: '',
    monthlySalary: '',
    bankAccountHolder: '',
    bankName: '',
    bankAccountNumber: '',
    bankIfsc: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    emergencyContactRelation: '',
    notes: ''
  };
}

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];
const DEPARTMENTS = ['Kitchen', 'Service & Floor', 'Billing & Counter', 'Delivery', 'Management', 'Housekeeping'];

export function StaffFormPage() {
  const { staffId } = useParams<{ staffId: string }>();
  const isEdit = Boolean(staffId);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('staff:manage');

  const topHeaderRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [roles, setRoles] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loadedStaff, setLoadedStaff] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [submittingMode, setSubmittingMode] = useState<'save' | 'save_another' | null>(null);
  const [showFloatingActions, setShowFloatingActions] = useState(false);
  const [biodataModalOpen, setBiodataModalOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const [form, setForm] = useState<StaffFormState>(() => makeEmptyStaffForm());
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [showPassword, setShowPassword] = useState(false);

  // Cropped photo states
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);

  const clearSelectedPhoto = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setSelectedPhotoFile(null);
    setPhotoPreviewUrl(null);
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const loadData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setNotFoundError(null);
    try {
      const rolesRes = await api.get<{ roles: any[]; allPermissions: any[]; branches?: any[] }>(
        '/staff/roles',
        forceRefresh ? { forceRefresh: true } : undefined
      );
      const roleList = rolesRes.roles || [];
      const branchList = rolesRes.branches || [];
      setRoles(roleList);
      setBranches(branchList);

      const defaultRole = roleList.find((r) => r.slug === 'cashier') || roleList[0];
      const defaultBranch = branchList.find((b) => b.is_default) || branchList[0];

      if (isEdit && staffId) {
        const staff = await api.get<any>(
          `/staff/users/${staffId}`,
          forceRefresh ? { forceRefresh: true } : undefined
        );
        setLoadedStaff(staff);
        const primaryRoleId = staff.roles?.[0]?.id || defaultRole?.id || '';
        const matchedState = staff.state ? resolveIndianStateName(staff.state) || staff.state : '';

        setForm({
          fullName: staff.full_name || '',
          username: staff.username || '',
          password: '',
          roleId: primaryRoleId,
          branchId: staff.branch_id || defaultBranch?.id || '',
          isActive: staff.is_active !== false,
          mobile: staff.mobile || '',
          email: staff.email || '',
          employeeCode: staff.employee_code || '',
          gender: staff.gender || '',
          dateOfBirth: staff.date_of_birth || '',
          bloodGroup: staff.blood_group || '',
          fatherOrSpouseName: staff.father_or_spouse_name || '',
          maritalStatus: staff.marital_status || '',
          aadhaarNumber: staff.aadhaar_number || '',
          panNumber: staff.pan_number || '',
          qualifications: staff.qualifications || '',
          experienceSummary: staff.experience_summary || '',
          address: staff.address || '',
          state: matchedState,
          city: staff.city || '',
          pinCode: staff.pin_code || '',
          designation: staff.designation || '',
          department: staff.department || '',
          joiningDate: staff.joining_date || '',
          employmentType: staff.employment_type || '',
          shiftTiming: staff.shift_timing || '',
          monthlySalary:
            staff.monthly_salary !== null && staff.monthly_salary !== undefined
              ? String(staff.monthly_salary)
              : '',
          bankAccountHolder: staff.bank_account_holder || '',
          bankName: staff.bank_name || '',
          bankAccountNumber: staff.bank_account_number || '',
          bankIfsc: staff.bank_ifsc || '',
          emergencyContactName: staff.emergency_contact_name || '',
          emergencyContactPhone: staff.emergency_contact_phone || '',
          emergencyContactRelation: staff.emergency_contact_relation || '',
          notes: staff.notes || ''
        });
        setExistingPhotoUrl(staff.photo_url || null);
        setRemoveExistingPhoto(false);
        clearSelectedPhoto();
      } else {
        setLoadedStaff(null);
        setForm(makeEmptyStaffForm(defaultRole?.id || '', defaultBranch?.id || ''));
        setExistingPhotoUrl(null);
        setRemoveExistingPhoto(false);
        clearSelectedPhoto();
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load staff form';
      showToast(msg, 'error');
      if (isEdit) setNotFoundError(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [clearSelectedPhoto, isEdit, showToast, staffId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (loading || notFoundError) {
      setShowFloatingActions(false);
      return;
    }
    const target = topHeaderRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShowFloatingActions(!entry.isIntersecting && entry.boundingClientRect.top < 180);
      },
      { threshold: 0.1 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading, notFoundError]);

  const setField = <K extends keyof StaffFormState>(key: K, value: StaffFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handlePhotoPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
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
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(croppedFile);
    objectUrlRef.current = url;
    setSelectedPhotoFile(croppedFile);
    setPhotoPreviewUrl(url);
    setRemoveExistingPhoto(false);
    setCropFile(null);
  };

  const handleRemovePhoto = () => {
    clearSelectedPhoto();
    if (existingPhotoUrl) {
      setExistingPhotoUrl(null);
      setRemoveExistingPhoto(true);
    }
  };

  const activePhotoSrc = photoPreviewUrl || (existingPhotoUrl ? resolveAssetUrl(existingPhotoUrl) : null);
  const selectedRole = useMemo(() => roles.find((r) => r.id === form.roleId) || null, [roles, form.roleId]);
  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === form.branchId) || null,
    [branches, form.branchId]
  );

  const liveEditStaff = useMemo(() => {
    if (!loadedStaff) return null;
    return {
      ...loadedStaff,
      full_name: form.fullName.trim() || loadedStaff.full_name,
      is_active: form.isActive,
      mobile: form.mobile.trim() || null,
      email: form.email.trim() || null,
      employee_code: form.employeeCode.trim() || null,
      gender: form.gender || null,
      date_of_birth: form.dateOfBirth || null,
      blood_group: form.bloodGroup || null,
      father_or_spouse_name: form.fatherOrSpouseName.trim() || null,
      marital_status: form.maritalStatus || null,
      aadhaar_number: form.aadhaarNumber.trim() || null,
      pan_number: form.panNumber.trim() || null,
      qualifications: form.qualifications.trim() || null,
      experience_summary: form.experienceSummary.trim() || null,
      address: form.address.trim() || null,
      state: form.state.trim() || null,
      city: form.city.trim() || null,
      pin_code: form.pinCode.trim() || null,
      designation: form.designation.trim() || null,
      department: form.department.trim() || null,
      joining_date: form.joiningDate || null,
      employment_type: form.employmentType || null,
      shift_timing: form.shiftTiming.trim() || null,
      monthly_salary: form.monthlySalary.trim() ? Number(form.monthlySalary) : null,
      bank_account_holder: form.bankAccountHolder.trim() || null,
      bank_name: form.bankName.trim() || null,
      bank_account_number: form.bankAccountNumber.trim() || null,
      bank_ifsc: form.bankIfsc.trim() || null,
      emergency_contact_name: form.emergencyContactName.trim() || null,
      emergency_contact_phone: form.emergencyContactPhone.trim() || null,
      emergency_contact_relation: form.emergencyContactRelation.trim() || null,
      notes: form.notes.trim() || null,
      branch_name: selectedBranch?.name || loadedStaff.branch_name,
      roles: selectedRole ? [selectedRole] : loadedStaff.roles,
      photo_url: activePhotoSrc || null
    };
  }, [activePhotoSrc, form, loadedStaff, selectedBranch, selectedRole]);

  const handleToggleActiveEdit = async () => {
    if (!staffId || !loadedStaff) return;
    const nextActive = !form.isActive;
    try {
      await api.patch(`/staff/users/${staffId}`, { isActive: nextActive });
      setField('isActive', nextActive);
      setLoadedStaff((prev: any) => (prev ? { ...prev, is_active: nextActive } : prev));
      showToast(`Staff account ${nextActive ? 'activated' : 'deactivated'}`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update staff status', 'error');
    }
  };

  const validateAll = (): boolean => {
    const errs: Record<string, string | undefined> = {};
    if (form.fullName.trim().length < 2) {
      errs.fullName = 'Full name is required (min 2 characters)';
    }
    if (!isEdit && !USERNAME_RE.test(form.username.trim())) {
      errs.username = 'Username must be 3–60 chars (letters, numbers, ., _, -)';
    }
    if (!form.roleId) {
      errs.roleId = 'Please select a staff role';
    }
    if (!isEdit && form.password.length < 8) {
      errs.password = 'Password must be at least 8 characters';
    }
    const mobErr = validateIndianMobile(form.mobile);
    if (mobErr) errs.mobile = mobErr;
    const emailErr = validateEmail(form.email);
    if (emailErr) errs.email = emailErr;
    const pinErr = validatePinCode(form.pinCode);
    if (pinErr) errs.pinCode = pinErr;
    const aadhaarErr = validateAadhaar(form.aadhaarNumber);
    if (aadhaarErr) errs.aadhaarNumber = aadhaarErr;
    const panErr = validatePan(form.panNumber);
    if (panErr) errs.panNumber = panErr;
    const ifscErr = validateIfsc(form.bankIfsc);
    if (ifscErr) errs.bankIfsc = ifscErr;
    const emergMobErr = validateIndianMobile(form.emergencyContactPhone);
    if (emergMobErr) errs.emergencyContactPhone = emergMobErr;

    if (form.monthlySalary.trim()) {
      const sal = Number(form.monthlySalary);
      if (!Number.isFinite(sal) || sal < 0) {
        errs.monthlySalary = 'Enter a valid non-negative salary amount';
      }
    }

    setErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      showToast('Please fix the highlighted validation errors', 'error');
      return false;
    }
    return true;
  };

  const buildPayload = () => {
    const opt = (v: string) => v.trim() || null;
    const base: Record<string, unknown> = {
      fullName: form.fullName.trim(),
      roleId: form.roleId,
      branchId: form.branchId || null,
      isActive: form.isActive,
      mobile: opt(form.mobile),
      email: opt(form.email),
      employeeCode: opt(form.employeeCode),
      gender: form.gender || null,
      dateOfBirth: form.dateOfBirth || null,
      bloodGroup: form.bloodGroup || null,
      fatherOrSpouseName: opt(form.fatherOrSpouseName),
      maritalStatus: form.maritalStatus || null,
      aadhaarNumber: form.aadhaarNumber.trim() ? sanitizeDigitsInput(form.aadhaarNumber, 12) : null,
      panNumber: form.panNumber.trim() ? sanitizePanInput(form.panNumber) : null,
      qualifications: opt(form.qualifications),
      experienceSummary: opt(form.experienceSummary),
      address: opt(form.address),
      state: opt(form.state),
      city: opt(form.city),
      pinCode: form.pinCode.trim() ? sanitizeDigitsInput(form.pinCode, 6) : null,
      designation: opt(form.designation),
      department: opt(form.department),
      joiningDate: form.joiningDate || null,
      employmentType: form.employmentType || null,
      shiftTiming: opt(form.shiftTiming),
      monthlySalary: form.monthlySalary.trim() ? Number(form.monthlySalary) : null,
      bankAccountHolder: opt(form.bankAccountHolder),
      bankName: opt(form.bankName),
      bankAccountNumber: opt(form.bankAccountNumber),
      bankIfsc: form.bankIfsc.trim() ? sanitizeIfscInput(form.bankIfsc) : null,
      emergencyContactName: opt(form.emergencyContactName),
      emergencyContactPhone: opt(form.emergencyContactPhone),
      emergencyContactRelation: opt(form.emergencyContactRelation),
      notes: opt(form.notes)
    };
    if (!isEdit) {
      base.username = form.username.trim().toLowerCase();
      base.password = form.password;
    }
    return base;
  };

  const submitForm = async (mode: 'save' | 'save_another') => {
    if (submittingMode || !canManage) return;
    if (!validateAll()) return;

    setSubmittingMode(mode);
    try {
      const payload = buildPayload();
      let savedId = staffId;

      if (isEdit && staffId) {
        await api.patch(`/staff/users/${staffId}`, payload);
      } else {
        const created = await api.post<any>('/staff/users', payload);
        savedId = created.id;
      }

      if (savedId && selectedPhotoFile) {
        try {
          const fd = new FormData();
          fd.append('photo', selectedPhotoFile);
          await api.upload(`/staff/users/${savedId}/photo`, fd);
        } catch (photoErr) {
          showToast(
            `Staff saved, but photo upload failed: ${
              photoErr instanceof ApiError ? photoErr.message : 'Upload error'
            }`,
            'error'
          );
        }
      } else if (isEdit && savedId && removeExistingPhoto) {
        await api.delete(`/staff/users/${savedId}/photo`).catch(() => undefined);
      }

      if (mode === 'save_another' && !isEdit) {
        showToast(`Staff "${form.fullName.trim()}" added! Ready for the next entry.`, 'success');
        clearSelectedPhoto();
        setExistingPhotoUrl(null);
        setForm((prev) => makeEmptyStaffForm(prev.roleId, prev.branchId));
        setShowPassword(false);
        setTimeout(() => nameInputRef.current?.focus(), 60);
      } else {
        showToast(isEdit ? 'Staff profile updated' : 'Staff profile created', 'success');
        navigate(savedId ? `/app/staff/${savedId}` : '/app/staff');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save staff profile', 'error');
    } finally {
      setSubmittingMode(null);
    }
  };

  const cityOptions = useMemo(() => getCitiesForState(form.state), [form.state]);

  return (
    <AppLayout title={isEdit ? 'Edit Staff Profile' : 'Add Staff Member'}>
      {loading ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <Skeleton className="h-7 w-56 mb-2" />
            <Skeleton className="h-4 w-80" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <Skeleton className="h-48 w-48 mx-auto rounded-2xl" />
            </div>
          </div>
        </div>
      ) : notFoundError ? (
        <div className="max-w-lg mx-auto rounded-2xl border border-red-200 bg-white p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
          <div className="text-base font-bold text-slate-900">Unable to load staff profile</div>
          <p className="text-sm text-slate-500">{notFoundError}</p>
          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/app/staff')}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Back to Staff
            </button>
            <button
              type="button"
              onClick={() => loadData(true)}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" /> Retry
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm('save');
          }}
          className="space-y-6 pb-8"
        >
          {/* Header Action Card (Full Profile Hero when Editing, Clean Create Header when Adding) */}
          {isEdit && liveEditStaff ? (
            <StaffProfileHeaderCard
              ref={topHeaderRef}
              mode="edit"
              staff={liveEditStaff}
              rolesText={selectedRole?.name || 'Staff'}
              photoSrc={activePhotoSrc}
              canManage={canManage}
              refreshing={refreshing}
              submittingEdit={Boolean(submittingMode)}
              onBackToStaff={() => navigate('/app/staff')}
              onOpenBiodataPreview={() => setBiodataModalOpen(true)}
              onSwitchMode={() => navigate(`/app/staff/${staffId}`)}
              onOpenResetPassword={() => setResetOpen(true)}
              onToggleActive={handleToggleActiveEdit}
              onRefresh={() => loadData(true)}
            />
          ) : (
            <div
              ref={topHeaderRef}
              className="rounded-2xl border border-slate-200/90 bg-white px-4 sm:px-6 py-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Link
                  to="/app/staff"
                  title="Back to Staff"
                  aria-label="Back to Staff"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Back</span>
                </Link>
                <div className="min-w-0">
                  <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                    Add New Staff Member
                  </h1>
                  <p className="text-xs text-slate-500">
                    Fields marked <span className="text-rose-600 font-bold">*</span> are required; all biodata, ID, bank, and emergency fields are optional.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <Link
                  to="/app/staff"
                  className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </Link>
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
                <button
                  type="submit"
                  disabled={Boolean(submittingMode)}
                  title="Create Staff Profile"
                  aria-label="Create Staff Profile"
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span className="xl:hidden">
                    {submittingMode === 'save' ? 'Saving...' : 'Create'}
                  </span>
                  <span className="hidden xl:inline">
                    {submittingMode === 'save' ? 'Saving...' : 'Create Staff Profile'}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Left 2 Columns: Account + Biodata Sections */}
            <div className="lg:col-span-2 space-y-6">
              {/* 1. Account & Login Credentials (Core Required + Active) */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-orange-600" />
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">
                      1. Login Account &amp; Role Access
                    </h2>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => setField('isActive', e.target.checked)}
                      className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                    />
                    Account Active
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Full Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      ref={nameInputRef}
                      type="text"
                      required
                      placeholder="e.g. Rahul Sharma"
                      value={form.fullName}
                      onChange={(e) => setField('fullName', e.target.value)}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        errors.fullName ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Username {!isEdit && <span className="text-rose-600">*</span>}
                    </label>
                    <input
                      type="text"
                      required={!isEdit}
                      disabled={isEdit}
                      placeholder="e.g. cashier_rahul"
                      value={form.username}
                      onChange={(e) => setField('username', e.target.value)}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        isEdit ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-white'
                      } ${errors.username ? 'border-red-400' : 'border-slate-300'}`}
                    />
                    {errors.username ? (
                      <p className="mt-1 text-xs text-red-600">{errors.username}</p>
                    ) : (
                      <p className="mt-1 text-[11px] text-slate-400">
                        {isEdit ? 'Login username cannot be altered' : 'Lowercase letters, digits, ., _, -'}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      System Role <span className="text-rose-600">*</span>
                    </label>
                    <Select
                      value={form.roleId}
                      onChange={(val) => setField('roleId', val)}
                      error={errors.roleId}
                      ariaLabel="System Role"
                      placeholder="Select Role"
                      options={[
                        { value: '', label: 'Select Role' },
                        ...roles.map((r) => ({ value: r.id, label: r.name }))
                      ]}
                    />
                    {errors.roleId && <p className="mt-1 text-xs text-red-600">{errors.roleId}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Assigned Branch (Optional)
                    </label>
                    <Select
                      value={form.branchId}
                      onChange={(val) => setField('branchId', val)}
                      ariaLabel="Assigned Branch"
                      options={[
                        { value: '', label: 'Default Branch' },
                        ...branches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))
                      ]}
                    />
                  </div>

                  {!isEdit && (
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-bold text-slate-700">
                          Login Password <span className="text-rose-600">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const pw = generateStrongPassword();
                            setField('password', pw);
                            setShowPassword(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline"
                        >
                          <Wand2 className="w-3.5 h-3.5" /> Auto-Generate Password
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          placeholder="Minimum 8 characters"
                          value={form.password}
                          onChange={(e) => setField('password', e.target.value)}
                          className={`w-full rounded-xl border pl-9 pr-10 py-2 text-sm font-mono ${
                            errors.password ? 'border-red-400' : 'border-slate-300'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password}</p>}
                    </div>
                  )}
                </div>
              </section>

              {/* 2. Contact & Residential Address (Optional) */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <MapPin className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    2. Contact &amp; Residential Address (Optional)
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Number</label>
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder="e.g. 9876543210"
                      value={form.mobile}
                      onChange={(e) => setField('mobile', sanitizePhoneInput(e.target.value))}
                      onBlur={() =>
                        setErrors((p) => ({ ...p, mobile: validateIndianMobile(form.mobile) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        errors.mobile ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.mobile && <p className="mt-1 text-xs text-red-600">{errors.mobile}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                    <input
                      type="email"
                      placeholder="e.g. staff@restaurant.in"
                      value={form.email}
                      onChange={(e) => setField('email', e.target.value)}
                      onBlur={() => setErrors((p) => ({ ...p, email: validateEmail(form.email) }))}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        errors.email ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">State</label>
                    <SearchableSelect
                      value={form.state}
                      options={INDIAN_STATE_NAMES}
                      clearable
                      onChange={(nextState) => {
                        const validCities = getCitiesForState(nextState);
                        const keepCity =
                          nextState && validCities.includes(form.city) ? form.city : '';
                        setForm((prev) => ({ ...prev, state: nextState, city: keepCity }));
                      }}
                      placeholder="Select State / UT"
                      searchPlaceholder="Search state..."
                      ariaLabel="Staff State"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">City / Town</label>
                    <SearchableSelect
                      value={form.city}
                      options={cityOptions}
                      allowCustom
                      clearable
                      onChange={(nextCity) => setField('city', nextCity)}
                      placeholder={form.state ? 'Select or type city' : 'Type city or pick state first'}
                      searchPlaceholder="Search city..."
                      emptyText="Type city/town name to add"
                      ariaLabel="Staff City"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">PIN Code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="e.g. 560001"
                      value={form.pinCode}
                      onChange={(e) => setField('pinCode', sanitizeDigitsInput(e.target.value, 6))}
                      onBlur={() =>
                        setErrors((p) => ({ ...p, pinCode: validatePinCode(form.pinCode) }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm tabular-nums ${
                        errors.pinCode ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.pinCode && <p className="mt-1 text-xs text-red-600">{errors.pinCode}</p>}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Residential Address
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      placeholder="House / Street / Locality / Landmark"
                      value={form.address}
                      onChange={(e) => setField('address', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>
              </section>

              {/* 3. Personal & Identity Biodata (Optional) */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <FileBadge className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    3. Personal &amp; Identity Biodata (Optional)
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Employee ID / Code</label>
                    <input
                      type="text"
                      maxLength={40}
                      placeholder="e.g. EMP-004"
                      value={form.employeeCode}
                      onChange={(e) => setField('employeeCode', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Gender</label>
                    <Select
                      value={form.gender}
                      onChange={(val) => setField('gender', val)}
                      ariaLabel="Gender"
                      options={[
                        { value: '', label: 'Not specified' },
                        { value: 'male', label: 'Male' },
                        { value: 'female', label: 'Female' },
                        { value: 'other', label: 'Other' },
                        { value: 'prefer_not_to_say', label: 'Prefer not to say' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Date of Birth</label>
                    <input
                      type="date"
                      value={form.dateOfBirth}
                      onChange={(e) => setField('dateOfBirth', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Blood Group</label>
                    <Select
                      value={form.bloodGroup}
                      onChange={(val) => setField('bloodGroup', val)}
                      ariaLabel="Blood Group"
                      options={[
                        { value: '', label: 'Not specified' },
                        ...BLOOD_GROUPS.map((bg) => ({ value: bg, label: bg }))
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Marital Status</label>
                    <Select
                      value={form.maritalStatus}
                      onChange={(val) => setField('maritalStatus', val)}
                      ariaLabel="Marital Status"
                      options={[
                        { value: '', label: 'Not specified' },
                        { value: 'single', label: 'Single' },
                        { value: 'married', label: 'Married' },
                        { value: 'other', label: 'Other' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Father / Spouse Name
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      placeholder="Guardian / Spouse name"
                      value={form.fatherOrSpouseName}
                      onChange={(e) => setField('fatherOrSpouseName', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Aadhaar Number</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="12-digit Aadhaar (optional)"
                      value={form.aadhaarNumber}
                      onChange={(e) =>
                        setField('aadhaarNumber', sanitizeDigitsInput(e.target.value, 12))
                      }
                      onBlur={() =>
                        setErrors((p) => ({
                          ...p,
                          aadhaarNumber: validateAadhaar(form.aadhaarNumber)
                        }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm font-mono ${
                        errors.aadhaarNumber ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.aadhaarNumber && (
                      <p className="mt-1 text-xs text-red-600">{errors.aadhaarNumber}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">PAN Number</label>
                    <input
                      type="text"
                      maxLength={10}
                      placeholder="e.g. ABCDE1234F"
                      value={form.panNumber}
                      onChange={(e) => setField('panNumber', sanitizePanInput(e.target.value))}
                      onBlur={() => setErrors((p) => ({ ...p, panNumber: validatePan(form.panNumber) }))}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm font-mono uppercase ${
                        errors.panNumber ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.panNumber && <p className="mt-1 text-xs text-red-600">{errors.panNumber}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Qualifications</label>
                    <input
                      type="text"
                      maxLength={250}
                      placeholder="e.g. Diploma in Hotel Mgmt"
                      value={form.qualifications}
                      onChange={(e) => setField('qualifications', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Prior Experience Summary
                    </label>
                    <input
                      type="text"
                      maxLength={250}
                      placeholder="e.g. 4 years as Tandoor & Indian Curry Chef"
                      value={form.experienceSummary}
                      onChange={(e) => setField('experienceSummary', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>
              </section>

              {/* 4. Employment & Shift Details (Optional) */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Briefcase className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    4. Employment &amp; Shift Details (Optional)
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Designation / Job Title
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="e.g. Head Cashier"
                      value={form.designation}
                      onChange={(e) => setField('designation', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Department</label>
                    <SearchableSelect
                      value={form.department}
                      options={DEPARTMENTS}
                      allowCustom
                      clearable
                      onChange={(val) => setField('department', val)}
                      placeholder="Select or type dept"
                      searchPlaceholder="Search department..."
                      ariaLabel="Staff Department"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Joining Date</label>
                    <input
                      type="date"
                      value={form.joiningDate}
                      onChange={(e) => setField('joiningDate', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Employment Type
                    </label>
                    <Select
                      value={form.employmentType}
                      onChange={(val) => setField('employmentType', val)}
                      ariaLabel="Employment Type"
                      options={[
                        { value: '', label: 'Not specified' },
                        { value: 'full_time', label: 'Full-Time' },
                        { value: 'part_time', label: 'Part-Time' },
                        { value: 'contract', label: 'Contract' },
                        { value: 'intern', label: 'Intern / Trainee' }
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Shift Timing</label>
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="e.g. 10:00 AM – 08:00 PM"
                      value={form.shiftTiming}
                      onChange={(e) => setField('shiftTiming', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Monthly Salary (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="e.g. 18000"
                      value={form.monthlySalary}
                      onChange={(e) => setField('monthlySalary', e.target.value)}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm tabular-nums ${
                        errors.monthlySalary ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.monthlySalary && (
                      <p className="mt-1 text-xs text-red-600">{errors.monthlySalary}</p>
                    )}
                  </div>
                </div>
              </section>

              {/* 5. Bank Account Details (Optional) */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Landmark className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    5. Bank / Payroll Details (Optional)
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Account Holder Name
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      placeholder="Name on bank passbook"
                      value={form.bankAccountHolder}
                      onChange={(e) => setField('bankAccountHolder', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Bank Name</label>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder="e.g. HDFC Bank / SBI"
                      value={form.bankName}
                      onChange={(e) => setField('bankName', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Account Number
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      placeholder="Bank account number"
                      value={form.bankAccountNumber}
                      onChange={(e) => setField('bankAccountNumber', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">IFSC Code</label>
                    <input
                      type="text"
                      maxLength={11}
                      placeholder="e.g. HDFC0001234"
                      value={form.bankIfsc}
                      onChange={(e) => setField('bankIfsc', sanitizeIfscInput(e.target.value))}
                      onBlur={() => setErrors((p) => ({ ...p, bankIfsc: validateIfsc(form.bankIfsc) }))}
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm font-mono uppercase ${
                        errors.bankIfsc ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.bankIfsc && <p className="mt-1 text-xs text-red-600">{errors.bankIfsc}</p>}
                  </div>
                </div>
              </section>

              {/* 6. Emergency Contact & Notes (Optional) */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <PhoneCall className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    6. Emergency Contact &amp; HR Notes (Optional)
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Emergency Contact Name
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      placeholder="Family / guardian name"
                      value={form.emergencyContactName}
                      onChange={(e) => setField('emergencyContactName', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Relation</label>
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="e.g. Father / Spouse / Brother"
                      value={form.emergencyContactRelation}
                      onChange={(e) => setField('emergencyContactRelation', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Emergency Mobile
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder="10-digit mobile"
                      value={form.emergencyContactPhone}
                      onChange={(e) =>
                        setField('emergencyContactPhone', sanitizePhoneInput(e.target.value))
                      }
                      onBlur={() =>
                        setErrors((p) => ({
                          ...p,
                          emergencyContactPhone: validateIndianMobile(form.emergencyContactPhone)
                        }))
                      }
                      className={`w-full rounded-xl border px-3.5 py-2 text-sm ${
                        errors.emergencyContactPhone ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.emergencyContactPhone && (
                      <p className="mt-1 text-xs text-red-600">{errors.emergencyContactPhone}</p>
                    )}
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Additional HR Notes / References
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      placeholder="Uniform size, verification notes, or remarks..."
                      value={form.notes}
                      onChange={(e) => setField('notes', e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Right Sidebar Column: Photo Upload (1:1 Crop & Resize) + Live Preview */}
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-orange-600" />
                    <h2 className="text-sm font-bold text-slate-900">Staff Photo (Optional)</h2>
                  </div>
                  <span className="text-[11px] text-slate-400 font-medium">1:1 Square</span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handlePhotoPicked}
                />

                {activePhotoSrc ? (
                  <div className="space-y-3">
                    <div className="aspect-square w-full max-w-[240px] mx-auto rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-inner">
                      <img
                        src={activePhotoSrc}
                        alt={form.fullName || 'Staff preview'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      >
                        <ImagePlus className="w-3.5 h-3.5" /> Change
                      </button>
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full aspect-square max-w-[240px] mx-auto rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 hover:border-orange-400 transition-colors flex flex-col items-center justify-center gap-2 p-4 text-center"
                  >
                    <ImagePlus className="w-8 h-8 text-slate-400" />
                    <div className="text-xs font-semibold text-slate-700">Click to upload photo</div>
                    <div className="text-[11px] text-slate-400">
                      PNG, JPG, WEBP · 1:1 Crop &amp; Resize
                    </div>
                  </button>
                )}
              </section>

              {/* Live ID Card / Biodata Summary Preview */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <Sparkles className="w-4 h-4 text-orange-600" />
                  <h2 className="text-sm font-bold text-slate-900">Biodata Card Preview</h2>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    {activePhotoSrc ? (
                      <img
                        src={activePhotoSrc}
                        alt={form.fullName || 'Avatar'}
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-orange-100 text-orange-700 font-extrabold text-sm flex items-center justify-center shrink-0">
                        {getStaffInitials(form.fullName || form.username)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">
                        {form.fullName.trim() || 'New Staff Member'}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        @{form.username.trim() || 'username'} · {selectedRole?.name || 'Role'}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 space-y-1 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Designation</span>
                      <span className="font-semibold text-slate-800">{form.designation || '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Employee ID</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {form.employeeCode || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Monthly Salary</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {form.monthlySalary.trim() && Number.isFinite(Number(form.monthlySalary))
                          ? formatInr(Number(form.monthlySalary))
                          : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-1">
                      <span className="text-slate-400 inline-flex items-center gap-1">
                        <Building2 className="w-3 h-3" /> Status
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          form.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {form.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* Sticky / Floating Bottom Action Card */}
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
                  className="p-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {form.fullName.trim() || (isEdit ? 'Edit Staff Profile' : 'New Staff Member')}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {selectedRole?.name || 'Select Role'} {form.employeeCode ? `· ${form.employeeCode}` : ''}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ml-auto">
                <Link
                  to={isEdit && staffId ? `/app/staff/${staffId}` : '/app/staff'}
                  tabIndex={showFloatingActions ? 0 : -1}
                  className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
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
                  tabIndex={showFloatingActions ? 0 : -1}
                  disabled={Boolean(submittingMode)}
                  title={isEdit ? 'Update Staff Profile' : 'Create Staff Profile'}
                  aria-label={isEdit ? 'Update Staff Profile' : 'Create Staff Profile'}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span className="xl:hidden">
                    {submittingMode === 'save' ? 'Saving...' : isEdit ? 'Update' : 'Create'}
                  </span>
                  <span className="hidden xl:inline">
                    {submittingMode === 'save'
                      ? 'Saving...'
                      : isEdit
                      ? 'Update Staff Profile'
                      : 'Create Staff Profile'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      <ImageCropResizeModal
        file={cropFile}
        title="Crop & Resize Staff Photo (1:1)"
        subtitle="Frame the staff member cleanly in a 1:1 square and pick output size."
        confirmLabel="Use Cropped Photo"
        defaultFitMode="cover"
        defaultBgColor="transparent"
        defaultOutputSize={600}
        onCancel={() => setCropFile(null)}
        onConfirm={handleCropConfirm}
      />

      {isEdit && liveEditStaff && (
        <>
          <BiodataPrintModal
            isOpen={biodataModalOpen}
            onClose={() => setBiodataModalOpen(false)}
            staff={liveEditStaff}
            restaurant={loadedStaff?.restaurant}
          />
          <StaffResetPasswordModal
            staff={resetOpen ? liveEditStaff : null}
            onClose={() => setResetOpen(false)}
            onSuccess={() => loadData(true)}
          />
        </>
      )}
    </AppLayout>
  );
}
