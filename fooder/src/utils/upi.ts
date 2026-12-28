export const UPI_ID_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidUpiId(value: string | null | undefined): boolean {
  const clean = String(value || '').trim();
  return clean.length > 0 && UPI_ID_RE.test(clean);
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName?: string | null;
  amount?: number | null;
  note?: string | null;
}): string {
  const cleanVpa = params.upiId.trim();
  const parts = [
    `pa=${encodeURIComponent(cleanVpa)}`,
    `pn=${encodeURIComponent((params.payeeName || 'Restaurant').trim() || 'Restaurant')}`,
    'cu=INR'
  ];
  const amt = Number(params.amount || 0);
  if (Number.isFinite(amt) && amt > 0) {
    parts.push(`am=${amt.toFixed(2)}`);
  }
  const cleanNote = String(params.note || '').trim().slice(0, 60);
  if (cleanNote) {
    parts.push(`tn=${encodeURIComponent(cleanNote)}`);
  }
  return `upi://pay?${parts.join('&')}`;
}
