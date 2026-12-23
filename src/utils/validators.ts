export const INDIAN_PIN_CODE_RE = /^[1-9]\d{5}$/;
export const INDIAN_GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const INDIAN_FSSAI_RE = /^\d{14}$/;
export const INDIAN_MOBILE_RE = /^(?:\+?91[\s-]?)?[6-9]\d{9}$/;
export const INDIAN_PHONE_OR_LANDLINE_RE = /^(?:(?:\+?91[\s-]?)?[6-9]\d{9}|0\d{2,4}[\s-]?\d{6,8})$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,60}$/;
export const BRANCH_CODE_RE = /^[A-Z0-9_-]{2,40}$/i;
export const SLUG_CODE_RE = /^[a-z0-9-]+$/i;

export function validatePinCode(value: string, required = false): string | undefined {
  const v = value.trim();
  if (!v) return required ? 'PIN Code is required' : undefined;
  return INDIAN_PIN_CODE_RE.test(v)
    ? undefined
    : 'PIN Code must be 6 digits and cannot start with 0 (e.g. 560001)';
}

export function validateIndianPhone(value: string, required = false): string | undefined {
  const v = value.trim();
  if (!v) return required ? 'Phone number is required' : undefined;
  return INDIAN_PHONE_OR_LANDLINE_RE.test(v)
    ? undefined
    : 'Enter a valid 10-digit Indian mobile (starts with 6–9) or STD landline (e.g. 080-41234567)';
}

export function validateIndianMobile(value: string, required = false): string | undefined {
  const v = value.trim();
  if (!v) return required ? 'Mobile number is required' : undefined;
  return INDIAN_MOBILE_RE.test(v)
    ? undefined
    : 'Enter a valid 10-digit Indian mobile number (starts with 6–9)';
}

export function validateEmail(value: string, required = false): string | undefined {
  const v = value.trim();
  if (!v) return required ? 'Email address is required' : undefined;
  return EMAIL_RE.test(v) ? undefined : 'Enter a valid email address (e.g. name@domain.com)';
}

export function validateGstin(value: string, required = false): string | undefined {
  const v = value.trim().toUpperCase();
  if (!v) return required ? 'GSTIN is required' : undefined;
  return INDIAN_GSTIN_RE.test(v)
    ? undefined
    : 'GSTIN must be 15 valid characters (e.g. 27ABCDE1234F1Z5)';
}

export function validateFssai(value: string, required = false): string | undefined {
  const v = value.trim();
  if (!v) return required ? 'FSSAI License number is required' : undefined;
  return INDIAN_FSSAI_RE.test(v) ? undefined : 'FSSAI License No. must be exactly 14 digits';
}

export function sanitizeDigitsInput(value: string, maxLen: number): string {
  return value.replace(/\D+/g, '').slice(0, maxLen);
}

export function sanitizePhoneInput(value: string): string {
  return value.replace(/[^0-9+\-\s]/g, '').slice(0, 16);
}

export const INDIAN_AADHAAR_RE = /^\d{12}$/;
export const INDIAN_PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const INDIAN_IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function validateAadhaar(value: string, required = false): string | undefined {
  const v = value.replace(/[\s-]+/g, '').trim();
  if (!v) return required ? 'Aadhaar number is required' : undefined;
  return INDIAN_AADHAAR_RE.test(v) ? undefined : 'Aadhaar number must be exactly 12 digits';
}

export function validatePan(value: string, required = false): string | undefined {
  const v = value.trim().toUpperCase();
  if (!v) return required ? 'PAN number is required' : undefined;
  return INDIAN_PAN_RE.test(v) ? undefined : 'PAN must be 10 characters (e.g. ABCDE1234F)';
}

export function validateIfsc(value: string, required = false): string | undefined {
  const v = value.trim().toUpperCase();
  if (!v) return required ? 'IFSC code is required' : undefined;
  return INDIAN_IFSC_RE.test(v) ? undefined : 'IFSC must be 11 characters (e.g. HDFC0001234)';
}

export function sanitizePanInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function sanitizeIfscInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
}
