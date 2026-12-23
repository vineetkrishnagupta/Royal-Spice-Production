import { z } from 'zod';

export const INDIAN_PIN_CODE_RE = /^[1-9]\d{5}$/;
export const INDIAN_GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const INDIAN_FSSAI_RE = /^\d{14}$/;
export const INDIAN_MOBILE_RE = /^(?:\+?91[\s-]?)?[6-9]\d{9}$/;
export const INDIAN_PHONE_OR_LANDLINE_RE = /^(?:(?:\+?91[\s-]?)?[6-9]\d{9}|0\d{2,4}[\s-]?\d{6,8})$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidIndianPinCode(value: string): boolean {
  return INDIAN_PIN_CODE_RE.test(value.trim());
}

export function isValidIndianGstin(value: string): boolean {
  return INDIAN_GSTIN_RE.test(value.trim().toUpperCase());
}

export function isValidFssai(value: string): boolean {
  return INDIAN_FSSAI_RE.test(value.trim());
}

export function isValidIndianMobile(value: string): boolean {
  return INDIAN_MOBILE_RE.test(value.trim());
}

export function isValidIndianPhone(value: string): boolean {
  return INDIAN_PHONE_OR_LANDLINE_RE.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

function normalizeOptionalString(val: unknown): unknown {
  if (val === undefined || val === null) return val;
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  return trimmed === '' ? null : trimmed;
}

export const indianMobileSchema = z
  .string()
  .trim()
  .refine(isValidIndianMobile, 'Enter a valid 10-digit Indian mobile number (starts with 6–9)');

export const optionalIndianMobileSchema = z.preprocess(
  normalizeOptionalString,
  indianMobileSchema.nullable().optional()
);

export const optionalIndianPhoneSchema = z.preprocess(
  normalizeOptionalString,
  z
    .string()
    .trim()
    .refine(
      isValidIndianPhone,
      'Enter a valid 10-digit mobile (starts with 6–9) or STD landline (e.g. 080-41234567)'
    )
    .nullable()
    .optional()
);

export const optionalPinCodeSchema = z.preprocess(
  normalizeOptionalString,
  z
    .string()
    .trim()
    .refine(isValidIndianPinCode, 'PIN Code must be a valid 6-digit Indian PIN (e.g. 560001)')
    .nullable()
    .optional()
);

export const optionalGstinSchema = z.preprocess((val) => {
  const norm = normalizeOptionalString(val);
  return typeof norm === 'string' ? norm.toUpperCase() : norm;
}, z.string().trim().refine(isValidIndianGstin, 'GSTIN must be a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5)').nullable().optional());

export const optionalFssaiSchema = z.preprocess(
  normalizeOptionalString,
  z
    .string()
    .trim()
    .refine(isValidFssai, 'FSSAI License number must be exactly 14 digits')
    .nullable()
    .optional()
);

export const optionalEmailSchema = z.preprocess(
  normalizeOptionalString,
  z.string().trim().email('Enter a valid email address').max(160).nullable().optional()
);

export const INDIAN_AADHAAR_RE = /^\d{12}$/;
export const INDIAN_PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const INDIAN_IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidAadhaar(value: string): boolean {
  return INDIAN_AADHAAR_RE.test(value.replace(/[\s-]+/g, ''));
}

export function isValidPan(value: string): boolean {
  return INDIAN_PAN_RE.test(value.trim().toUpperCase());
}

export function isValidIfsc(value: string): boolean {
  return INDIAN_IFSC_RE.test(value.trim().toUpperCase());
}

export const optionalAadhaarSchema = z.preprocess((val) => {
  const norm = normalizeOptionalString(val);
  return typeof norm === 'string' ? norm.replace(/[\s-]+/g, '') : norm;
}, z.string().refine(isValidAadhaar, 'Aadhaar number must be 12 digits').nullable().optional());

export const optionalPanSchema = z.preprocess((val) => {
  const norm = normalizeOptionalString(val);
  return typeof norm === 'string' ? norm.toUpperCase() : norm;
}, z.string().refine(isValidPan, 'PAN must be 10 valid characters (e.g. ABCDE1234F)').nullable().optional());

export const optionalIfscSchema = z.preprocess((val) => {
  const norm = normalizeOptionalString(val);
  return typeof norm === 'string' ? norm.toUpperCase() : norm;
}, z.string().refine(isValidIfsc, 'IFSC must be 11 valid characters (e.g. HDFC0001234)').nullable().optional());

export const optionalDateIsoSchema = z.preprocess(
  normalizeOptionalString,
  z
    .string()
    .regex(ISO_DATE_RE, 'Date must be in YYYY-MM-DD format')
    .nullable()
    .optional()
);
