export function formatInr(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number.isFinite(num) ? num : 0);
}

export function formatDateTimeIst(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(d);
}

export function formatDateIst(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(d);
}

export function todayDateInputIst(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseTimeHHMM(value: string | null | undefined, fallbackMinutes = 240): number {
  if (!value || !TIME_HHMM_RE.test(value.trim())) return fallbackMinutes;
  const [h, m] = value.trim().split(':');
  return Number(h) * 60 + Number(m);
}

export function formatMinutesHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(norm / 60)).padStart(2, '0')}:${String(norm % 60).padStart(2, '0')}`;
}

export function formatTime12hHHMM(hhmm: string | null | undefined): string {
  const mins = parseTimeHHMM(hhmm, 0);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function isOvernightSchedule(openingTime: string, closingTime: string): boolean {
  return parseTimeHHMM(closingTime, 1410) < parseTimeHHMM(openingTime, 540);
}

export function isCutoffInsideServiceWindow(
  dayResetTime: string,
  openingTime: string,
  closingTime: string
): boolean {
  const cutoff = parseTimeHHMM(dayResetTime, 240);
  const open = parseTimeHHMM(openingTime, 540);
  const close = parseTimeHHMM(closingTime, 1410);
  if (open === close) return false;
  if (close > open) return cutoff > open && cutoff < close;
  return cutoff > open || cutoff < close;
}

export function suggestDayResetTime(openingTime: string, closingTime: string): string {
  const open = parseTimeHHMM(openingTime, 540);
  const close = parseTimeHHMM(closingTime, 1410);
  if (open === close) return '04:00';
  const gap = close < open ? open - close : 1440 - close + open;
  if (gap <= 0) return '04:00';
  return formatMinutesHHMM(close + Math.min(60, Math.floor(gap / 2)));
}

export function computeBusinessDateIst(dayResetTime = '04:00', now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === 24 ? 0 : get('hour');
  const minute = get('minute');
  const currentMins = hour * 60 + minute;
  const cutoff = parseTimeHHMM(dayResetTime, 240);
  const ms =
    currentMins < cutoff ? Date.UTC(year, month - 1, day - 1) : Date.UTC(year, month - 1, day);
  return new Date(ms).toISOString().slice(0, 10);
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen'
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n] || '';
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function threeDigitsToWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  num %= 10000000;
  const lakh = Math.floor(num / 100000);
  num %= 100000;
  const thousand = Math.floor(num / 1000);
  num %= 1000;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (num > 0) parts.push(threeDigitsToWords(num));
  return parts.join(' ');
}

export function formatInrInWords(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return 'Zero Rupees Only';
  const abs = Math.abs(num);
  const totalPaisa = Math.round(abs * 100);
  const rupees = Math.floor(totalPaisa / 100);
  const paisa = totalPaisa % 100;
  const prefix = num < 0 ? 'Minus ' : '';
  const rupeeLabel = rupees === 1 ? 'Rupee' : 'Rupees';
  const paisaLabel = paisa === 1 ? 'Paisa' : 'Paisa';

  if (paisa === 0) {
    return `${prefix}${integerToIndianWords(rupees)} ${rupeeLabel} Only`;
  }
  if (rupees === 0) {
    return `${prefix}${twoDigitsToWords(paisa)} ${paisaLabel} Only`;
  }
  return `${prefix}${integerToIndianWords(rupees)} ${rupeeLabel} And ${twoDigitsToWords(paisa)} ${paisaLabel} Only`;
}

const INDIAN_GST_STATE_CODES: Record<string, string> = {
  'jammu and kashmir': '01',
  'himachal pradesh': '02',
  punjab: '03',
  chandigarh: '04',
  uttarakhand: '05',
  haryana: '06',
  delhi: '07',
  'nct of delhi': '07',
  rajasthan: '08',
  'uttar pradesh': '09',
  bihar: '10',
  sikkim: '11',
  'arunachal pradesh': '12',
  nagaland: '13',
  manipur: '14',
  mizoram: '15',
  tripura: '16',
  meghalaya: '17',
  assam: '18',
  'west bengal': '19',
  jharkhand: '20',
  odisha: '21',
  chhattisgarh: '22',
  'madhya pradesh': '23',
  gujarat: '24',
  'dadra and nagar haveli and daman and diu': '26',
  maharashtra: '27',
  karnataka: '29',
  goa: '30',
  lakshadweep: '31',
  kerala: '32',
  'tamil nadu': '33',
  puducherry: '34',
  'andaman and nicobar islands': '35',
  telangana: '36',
  'andhra pradesh': '37',
  ladakh: '38'
};

export function formatPlaceOfSupply(state?: string | null, gstin?: string | null): string {
  const cleanState = String(state || '').trim();
  const cleanGstin = String(gstin || '').trim();
  const codeFromState = cleanState ? INDIAN_GST_STATE_CODES[cleanState.toLowerCase()] : undefined;
  const codeFromGstin = /^\d{2}/.test(cleanGstin) ? cleanGstin.slice(0, 2) : undefined;
  const code = codeFromState || codeFromGstin;

  if (cleanState && code) return `${cleanState} (${code})`;
  if (cleanState) return cleanState;
  if (code) return `State Code (${code})`;
  return 'India';
}

export interface DisplayBillTotals {
  /** Base item amount before discount and before adding exclusive GST. */
  subtotal: number;
  /** Total item-level + bill-level discount applied on base subtotal. */
  discountAmount: number;
  /** Taxable value after discount (with inclusive GST already stripped out). */
  taxableAmount: number;
  /** Total GST (CGST + SGST or IGST). */
  gstAmount: number;
  /** GST-inclusive item total (= taxableAmount + gstAmount), matching displayed dish prices. */
  itemTotal: number;
}

/**
 * Separates `Subtotal` (base before discount/exclusive GST) from `Item Total`
 * (GST-inclusive sum = Taxable Amount + GST) so mixed GST-Included and GST-Excluded
 * dishes always reconcile transparently with their displayed prices.
 */
export function computeDisplayBillTotals(doc: {
  subtotal?: number | string | null;
  discount_amount?: number | string | null;
  item_discount_total?: number | string | null;
  bill_discount_total?: number | string | null;
  taxable_amount?: number | string | null;
  tax_amount?: number | string | null;
  tax_mode?: string | null;
  cgst_amount?: number | string | null;
  sgst_amount?: number | string | null;
  igst_amount?: number | string | null;
}): DisplayBillTotals {
  const subtotal = Number(doc?.subtotal || 0);
  const discountAmount =
    doc?.discount_amount !== undefined && doc?.discount_amount !== null
      ? Number(doc.discount_amount || 0)
      : Number(doc?.item_discount_total || 0) + Number(doc?.bill_discount_total || 0);
  const taxableAmount = Number(doc?.taxable_amount || 0);
  const gstAmount =
    doc?.tax_mode === 'igst'
      ? Number(doc?.igst_amount || 0)
      : doc?.cgst_amount !== undefined || doc?.sgst_amount !== undefined
      ? Number(doc?.cgst_amount || 0) + Number(doc?.sgst_amount || 0)
      : Number(doc?.tax_amount || 0);
  const itemTotal = Number((taxableAmount + gstAmount).toFixed(2));
  return {
    subtotal: Number(subtotal.toFixed(2)),
    discountAmount: Number(discountAmount.toFixed(2)),
    taxableAmount: Number(taxableAmount.toFixed(2)),
    gstAmount: Number(gstAmount.toFixed(2)),
    itemTotal
  };
}
