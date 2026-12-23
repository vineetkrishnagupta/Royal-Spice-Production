import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/ToastContext';
import { resolveAssetUrl } from '../../services/api';
import { formatDateIst, formatDateTimeIst, formatInr } from '../../utils/format';
import {
  downloadStaffBiodataPdf,
  formatStaffFieldLabel,
  getStaffInitials
} from '../../utils/biodataPdf';

interface BiodataPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  staff: any;
  restaurant?: any;
}

export function BiodataPrintModal({ isOpen, onClose, staff, restaurant }: BiodataPrintModalProps) {
  const { showToast } = useToast();
  const [downloading, setDownloading] = useState(false);

  if (!isOpen || !staff) return null;

  const rest = restaurant || staff.restaurant || {};
  const restName = rest.display_name || rest.name || 'Restaurant';
  const restAddress = [rest.address, rest.city, rest.state, rest.pin_code].filter(Boolean).join(', ');
  const rolesText =
    Array.isArray(staff.roles) && staff.roles.length > 0
      ? staff.roles.map((r: any) => r.name).join(', ')
      : 'Staff';

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadStaffBiodataPdf(staff, rest);
      showToast('Staff Biodata PDF downloaded', 'success');
    } catch {
      showToast('Could not generate PDF. Try Print -> Save as PDF.', 'error');
    } finally {
      setDownloading(false);
    }
  };

  const sheetBody = (
    <div className="mx-auto bg-white text-slate-900 font-sans border border-slate-300 print:border-0 p-6 sm:p-8 w-full max-w-[210mm] thermal-A4 space-y-5 text-[12px] leading-relaxed">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b-2 border-orange-500 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          {rest.logo_url && (
            <img
              src={resolveAssetUrl(rest.logo_url)}
              alt={`${restName} Logo`}
              className="w-12 h-12 object-contain rounded-lg border border-slate-200 p-0.5 bg-white shrink-0"
            />
          )}
          <div className="min-w-0">
            <div className="text-lg font-extrabold text-slate-900 leading-tight">{restName}</div>
            <div className="text-[11px] text-slate-500">
              {restAddress || 'Official Restaurant HR Record'}
              {rest.phone ? ` · Tel: ${rest.phone}` : ''}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-extrabold uppercase tracking-wider text-orange-600">
            Staff Bio-Data
          </div>
          <div className="text-[10px] text-slate-500">
            Generated: {formatDateTimeIst(new Date())}
          </div>
        </div>
      </div>

      {/* Hero Row */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex items-center gap-4">
        {staff.photo_url ? (
          <img
            src={resolveAssetUrl(staff.photo_url)}
            alt={staff.full_name}
            className="w-24 h-24 rounded-xl object-cover border border-slate-300 bg-white shrink-0"
          />
        ) : (
          <div className="w-24 h-24 rounded-xl bg-orange-100 text-orange-700 font-extrabold text-2xl flex items-center justify-center border border-orange-200 shrink-0">
            {getStaffInitials(staff.full_name)}
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <div className="text-xl font-extrabold text-slate-900">{staff.full_name}</div>
          <div className="text-xs font-bold text-orange-700">
            {[staff.designation || rolesText, staff.department && `Dept: ${staff.department}`, staff.employee_code && `ID: ${staff.employee_code}`]
              .filter(Boolean)
              .join(' • ')}
          </div>
          <div className="text-xs text-slate-600">
            @{staff.username} · Role: <strong>{rolesText}</strong> · Status:{' '}
            <strong>{staff.is_active ? 'Active' : 'Inactive'}</strong>
          </div>
          <div className="text-xs text-slate-600">
            Mobile: {staff.mobile || '—'} · Email: {staff.email || '—'}
          </div>
        </div>
      </div>

      {/* Sections */}
      <SectionGrid
        title="1. Personal & Identity Details"
        fields={[
          ['Father / Spouse Name', staff.father_or_spouse_name || '—'],
          ['Gender', formatStaffFieldLabel(staff.gender)],
          ['Date of Birth', staff.date_of_birth ? formatDateIst(`${staff.date_of_birth}T12:00:00+05:30`) : '—'],
          ['Blood Group', staff.blood_group || '—'],
          ['Marital Status', formatStaffFieldLabel(staff.marital_status)],
          ['Aadhaar Number', staff.aadhaar_number || '—'],
          ['PAN Number', staff.pan_number || '—'],
          ['Qualifications', staff.qualifications || '—'],
          ['Prior Experience', staff.experience_summary || '—']
        ]}
      />

      <SectionGrid
        title="2. Contact & Residential Address"
        fields={[
          ['Mobile Number', staff.mobile || '—'],
          ['Email Address', staff.email || '—'],
          ['PIN Code', staff.pin_code || '—'],
          ['City', staff.city || '—'],
          ['State', staff.state || '—'],
          ['Residential Address', staff.address || '—']
        ]}
      />

      <SectionGrid
        title="3. Employment & Compensation"
        fields={[
          ['Employee Code', staff.employee_code || '—'],
          ['Assigned Branch', staff.branch_name || 'Main Branch'],
          ['System Role', rolesText],
          ['Designation', staff.designation || '—'],
          ['Department', staff.department || '—'],
          ['Joining Date', staff.joining_date ? formatDateIst(`${staff.joining_date}T12:00:00+05:30`) : '—'],
          ['Employment Type', formatStaffFieldLabel(staff.employment_type)],
          ['Shift Timing', staff.shift_timing || '—'],
          [
            'Monthly Salary',
            staff.monthly_salary !== null && staff.monthly_salary !== undefined
              ? formatInr(staff.monthly_salary)
              : '—'
          ]
        ]}
      />

      <SectionGrid
        title="4. Bank Details, Emergency Contact & Remarks"
        cols={2}
        fields={[
          ['Account Holder Name', staff.bank_account_holder || '—'],
          ['Bank Name', staff.bank_name || '—'],
          ['Account Number', staff.bank_account_number || '—'],
          ['IFSC Code', staff.bank_ifsc || '—'],
          [
            'Emergency Contact',
            staff.emergency_contact_name
              ? `${staff.emergency_contact_name}${staff.emergency_contact_relation ? ` (${staff.emergency_contact_relation})` : ''}`
              : '—'
          ],
          ['Emergency Phone', staff.emergency_contact_phone || '—'],
          ['Notes / Remarks', staff.notes || '—']
        ]}
      />

      <div className="pt-8 flex items-end justify-between gap-6 text-[11px] text-slate-600">
        <div className="border-t border-slate-400 pt-1.5 w-52">Staff Signature &amp; Date</div>
        <div className="border-t border-slate-400 pt-1.5 w-64 text-right">
          For {restName} (Authorised Signatory)
        </div>
      </div>
    </div>
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Biodata Preview — ${staff.full_name}`}
        size="xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-3 rounded-xl">
            <span className="text-xs font-semibold text-slate-600">
              A4 Staff Employee Biodata Sheet
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs sm:text-sm font-bold hover:bg-orange-700 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {downloading ? 'Generating PDF...' : 'Download Biodata PDF'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50"
              >
                <Printer className="w-4 h-4" /> Print A4
              </button>
            </div>
          </div>

          <div className="bg-slate-200 p-4 rounded-xl overflow-x-auto max-h-[70vh] overflow-y-auto">
            {sheetBody}
          </div>
        </div>
      </Modal>

      {typeof document !== 'undefined' &&
        createPortal(<div className="print-only">{sheetBody}</div>, document.body)}
    </>
  );
}

function SectionGrid({
  title,
  fields,
  cols = 3
}: {
  title: string;
  fields: Array<[string, string]>;
  cols?: 2 | 3;
}) {
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
        {title}
      </div>
      <div className={`grid grid-cols-1 ${cols === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-3 p-3.5`}>
        {fields.map(([label, val]) => (
          <div key={label}>
            <div className="text-[10px] font-bold uppercase text-slate-400">{label}</div>
            <div className="text-xs font-semibold text-slate-900 mt-0.5 break-words">{val}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
