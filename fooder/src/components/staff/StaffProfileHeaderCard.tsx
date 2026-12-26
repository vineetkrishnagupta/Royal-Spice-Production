import React, { useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Briefcase,
  Building2,
  Calendar,
  ChefHat,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  Power,
  RefreshCw,
  Save,
  ShoppingBag,
  Wand2
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { RowActionsMenu } from '../ui/RowActionsMenu';
import { SummaryKpiCard } from '../ui/SummaryKpiCard';
import { useToast } from '../ui/ToastContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import { formatDateIst, formatDateTimeIst, formatInr } from '../../utils/format';
import { generateStrongPassword } from '../../utils/password';
import { getStaffInitials } from '../../utils/biodataPdf';

interface StaffProfileHeaderCardProps {
  mode: 'view' | 'edit';
  staff: any;
  rolesText: string;
  photoSrc?: string | null;
  canManage: boolean;
  refreshing?: boolean;
  submittingEdit?: boolean;
  onBackToStaff: () => void;
  onOpenBiodataPreview: () => void;
  onSwitchMode: () => void;
  onOpenResetPassword: () => void;
  onToggleActive: () => void;
  onRefresh?: () => void;
}

export const StaffProfileHeaderCard = React.forwardRef<HTMLDivElement, StaffProfileHeaderCardProps>(
  function StaffProfileHeaderCard(
    {
      mode,
      staff,
      rolesText,
      photoSrc,
      canManage,
      refreshing = false,
      submittingEdit = false,
      onBackToStaff,
      onOpenBiodataPreview,
      onSwitchMode,
      onOpenResetPassword,
      onToggleActive,
      onRefresh
    },
    ref
  ) {
    const resolvedPhoto =
      photoSrc !== undefined ? photoSrc : staff?.photo_url ? resolveAssetUrl(staff.photo_url) : null;
    const locationText = [staff?.address, staff?.city, staff?.state, staff?.pin_code]
      .filter(Boolean)
      .join(', ');
    const displayName = staff?.full_name || staff?.username || 'Staff Member';
    const roleDesignation = [staff?.designation, staff?.department].filter(Boolean).join(' · ');

    return (
      <div
        ref={ref}
        className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* Left Identity Block — aligned with CustomerDetailsPage header */}
          <div className="flex items-start gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBackToStaff}
              title="Back to Staff"
              aria-label="Back to Staff"
              className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Staff</span>
            </button>

            {resolvedPhoto ? (
              <img
                src={resolvedPhoto}
                alt={displayName}
                className="w-11 h-11 rounded-2xl object-cover border border-slate-200 shrink-0 bg-slate-50"
              />
            ) : (
              <span className="w-11 h-11 rounded-2xl bg-orange-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                {getStaffInitials(displayName)}
              </span>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                  {displayName}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    staff?.is_active !== false
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {staff?.is_active !== false ? 'Active' : 'Inactive'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200 text-[11px] font-semibold">
                  {rolesText}
                </span>
                {staff?.employee_code && (
                  <span className="font-mono bg-slate-100 px-2 py-0.5 rounded text-[11px] font-semibold text-slate-700">
                    {staff.employee_code}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {staff?.mobile || 'No mobile'}
                </span>
                {staff?.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {staff.email}
                  </span>
                )}
                <span className="font-semibold text-slate-700">@{staff?.username || 'staff'}</span>
                {staff?.branch_name && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    {staff.branch_name}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Calendar className="w-3.5 h-3.5" />
                  {staff?.last_login_at
                    ? `Last Login: ${formatDateTimeIst(staff.last_login_at)}`
                    : staff?.joining_date
                    ? `Joined ${formatDateIst(`${staff.joining_date}T12:00:00+05:30`)}`
                    : 'Never logged in'}
                </span>
              </div>

              {(locationText || roleDesignation) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-0.5">
                  {roleDesignation && (
                    <span className="inline-flex items-center gap-1">
                      <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {roleDesignation}
                    </span>
                  )}
                  {locationText && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {locationText}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Action Bar */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {mode === 'view' ? (
              <>
                {canManage && (
                  <button
                    type="button"
                    onClick={onSwitchMode}
                    title="Edit Profile"
                    aria-label="Edit Profile"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
                  >
                    <Edit2 className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline xl:hidden">Edit</span>
                    <span className="hidden xl:inline">Edit Profile</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenBiodataPreview}
                  title="Biodata Preview"
                  aria-label="Biodata Preview"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline xl:hidden">Biodata</span>
                  <span className="hidden xl:inline">Biodata Preview</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onSwitchMode}
                  title="View Profile"
                  aria-label="View Profile"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline xl:hidden">View</span>
                  <span className="hidden xl:inline">View Profile</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenBiodataPreview}
                  title="Biodata Preview"
                  aria-label="Biodata Preview"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline xl:hidden">Biodata</span>
                  <span className="hidden xl:inline">Biodata Preview</span>
                </button>
                {canManage && (
                  <button
                    type="submit"
                    disabled={submittingEdit}
                    title={submittingEdit ? 'Saving...' : 'Update Staff Profile'}
                    aria-label={submittingEdit ? 'Saving...' : 'Update Staff Profile'}
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3.5 sm:py-2 xl:px-4 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
                  >
                    <Save className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline xl:hidden">
                      {submittingEdit ? 'Saving...' : 'Update'}
                    </span>
                    <span className="hidden xl:inline">
                      {submittingEdit ? 'Saving...' : 'Update Staff Profile'}
                    </span>
                  </button>
                )}
              </>
            )}

            {canManage && (
              <RowActionsMenu
                label={`More actions for ${displayName}`}
                triggerClassName="w-9 h-9 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                items={[
                  {
                    key: 'reset-password',
                    label: 'Reset Password',
                    icon: <KeyRound className="w-3.5 h-3.5" />,
                    onClick: onOpenResetPassword
                  },
                  {
                    key: 'toggle-active',
                    label: staff?.is_active !== false ? 'Deactivate Account' : 'Activate Account',
                    icon: <Power className="w-3.5 h-3.5" />,
                    variant: staff?.is_active !== false ? 'danger' : 'primary',
                    dividerBefore: true,
                    onClick: onToggleActive
                  }
                ]}
              />
            )}

            {onRefresh && (
              <button
                type="button"
                disabled={refreshing}
                onClick={onRefresh}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                title="Refresh staff profile"
                aria-label="Refresh staff profile"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
);

export function StaffSummaryKpiRow({
  staff,
  summary,
  rolesText
}: {
  staff: any;
  summary?: {
    ordersCreatedCount?: number;
    ordersSalesTotal?: number;
    paymentsCollectedCount?: number;
    paymentsCollectedTotal?: number;
    kotsCreatedCount?: number;
  };
  rolesText: string;
}) {
  const s = summary || {
    ordersCreatedCount: 0,
    ordersSalesTotal: 0,
    paymentsCollectedCount: 0,
    paymentsCollectedTotal: 0,
    kotsCreatedCount: 0
  };
  const salaryVal =
    staff?.monthly_salary !== null &&
    staff?.monthly_salary !== undefined &&
    String(staff.monthly_salary).trim() !== ''
      ? formatInr(staff.monthly_salary)
      : 'Not set';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <SummaryKpiCard
        label="Orders Created"
        value={Number(s.ordersCreatedCount || 0)}
        subtext={`Gross Sales: ${formatInr(s.ordersSalesTotal || 0)}`}
        icon={<ShoppingBag className="w-4 h-4 text-orange-600" />}
      />
      <SummaryKpiCard
        label="Payments Collected"
        value={formatInr(s.paymentsCollectedTotal || 0)}
        subtext={`${Number(s.paymentsCollectedCount || 0)} transaction(s)`}
        icon={<Banknote className="w-4 h-4 text-emerald-600" />}
      />
      <SummaryKpiCard
        label="KOTs Generated"
        value={Number(s.kotsCreatedCount || 0)}
        subtext={`Role: ${rolesText}`}
        icon={<ChefHat className="w-4 h-4 text-blue-600" />}
      />
      <SummaryKpiCard
        label="Compensation & Shift"
        value={salaryVal}
        subtext={`${staff?.shift_timing || 'Shift not set'} · Joined: ${
          staff?.joining_date ? formatDateIst(`${staff.joining_date}T12:00:00+05:30`) : '—'
        }`}
        icon={<Briefcase className="w-4 h-4 text-purple-600" />}
      />
    </div>
  );
}

export function StaffResetPasswordModal({
  staff,
  onClose,
  onSuccess
}: {
  staff: { id: string; full_name?: string; username?: string } | null;
  onClose: () => void;
  onSuccess?: () => void | Promise<void>;
}) {
  const { showToast } = useToast();
  const [newPassword, setNewPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleClose = () => {
    setNewPassword('');
    setShowNewPw(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff || newPassword.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }
    setResetting(true);
    try {
      await api.post(`/staff/users/${staff.id}/reset-password`, {
        newPassword,
        mustChangePassword: false
      });
      setNewPassword('');
      setShowNewPw(false);
      showToast('Staff password reset successfully', 'success');
      onClose();
      await onSuccess?.();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reset password', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(staff)}
      onClose={handleClose}
      title={`Reset Password: ${staff?.full_name || staff?.username || ''}`}
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="text-sm font-medium text-slate-700">New Password *</label>
            <button
              type="button"
              onClick={() => {
                setNewPassword(generateStrongPassword());
                setShowNewPw(true);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline"
            >
              <Wand2 className="w-3.5 h-3.5" /> Auto Generate
            </button>
          </div>
          <div className="relative">
            <input
              type={showNewPw ? 'text' : 'password'}
              required
              minLength={8}
              placeholder="Minimum 8 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 pl-3.5 pr-10 py-2 text-sm font-mono"
            />
            <button
              type="button"
              onClick={() => setShowNewPw((s) => !s)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              aria-label={showNewPw ? 'Hide password' : 'Show password'}
            >
              {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-sm"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={resetting}
            className="px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold disabled:opacity-50"
          >
            {resetting ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
