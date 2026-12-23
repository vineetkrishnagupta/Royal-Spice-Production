import { getAccessToken, resolveAssetUrl } from '../services/api';
import { formatDateIst, formatDateTimeIst, formatInr } from './format';

export interface StaffBiodataField {
  label: string;
  value: string;
}

export function formatStaffFieldLabel(val?: string | null): string {
  if (!val) return '—';
  return String(val)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getStaffInitials(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function sanitizePdfFilename(name?: string | null): string {
  const clean = String(name || 'Staff')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${clean || 'Staff'}_Biodata.pdf`;
}

async function loadImageForCanvas(rawUrl?: string | null): Promise<HTMLImageElement | null> {
  if (!rawUrl) return null;
  const resolved = resolveAssetUrl(rawUrl);
  if (!resolved) return null;

  try {
    const token = getAccessToken();
    const res = await fetch(resolved, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    });
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Blob image load failed'));
          el.src = objUrl;
        });
        return img;
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }
  } catch {
    // Fall back gracefully if cross-origin asset blocks fetch
  }

  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const clean = String(text || '—').trim() || '—';
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, Math.max(1, lines[maxLines - 1].length - 3))}...`;
  }
  return lines.length > 0 ? lines : ['—'];
}

function buildSinglePageA4PdfFromJpeg(jpegBytes: Uint8Array, widthPx: number, heightPx: number): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    byteLen += bytes.length;
  };
  const pushAscii = (text: string) => pushBytes(encoder.encode(text));

  // PDF 1.4 binary header
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  offsets[1] = byteLen;
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets[2] = byteLen;
  pushAscii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets[3] = byteLen;
  pushAscii(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n'
  );

  offsets[4] = byteLen;
  pushAscii(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushAscii('\nendstream\nendobj\n');

  const contentStream = 'q 595.28 0 0 841.89 0 0 cm /Im1 Do Q\n';
  offsets[5] = byteLen;
  pushAscii(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefOffset = byteLen;
  pushAscii('xref\n0 6\n');
  pushAscii('0000000000 65535 f \n');
  for (let i = 1; i <= 5; i++) {
    pushAscii(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushAscii(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

/**
 * Generates and downloads an A4 employee Biodata PDF containing profile photo,
 * restaurant letterhead, identity/address/employment/bank/emergency details.
 */
export async function downloadStaffBiodataPdf(staff: any, restaurant?: any): Promise<void> {
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context not available');

  const fontStack = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const rest = restaurant || staff.restaurant || {};
  const restName = rest.display_name || rest.name || 'Restaurant';
  const restAddress = [rest.address, rest.city, rest.state, rest.pin_code].filter(Boolean).join(', ');
  const rolesText =
    Array.isArray(staff.roles) && staff.roles.length > 0
      ? staff.roles.map((r: any) => r.name).join(', ')
      : 'Staff';

  const [photoImg, logoImg] = await Promise.all([
    loadImageForCanvas(staff.photo_url),
    loadImageForCanvas(rest.logo_url)
  ]);

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Top accent ribbon
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(0, 0, W, 14);

  // Restaurant Header Band
  const padX = 64;
  let cursorY = 54;

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, padX, cursorY, 72, 72, 14);
    ctx.clip();
    ctx.drawImage(logoImg, padX, cursorY, 72, 72);
    ctx.restore();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, padX, cursorY, 72, 72, 14);
    ctx.stroke();
  }

  const textStartX = logoImg ? padX + 90 : padX;
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 30px ${fontStack}`;
  ctx.fillText(restName, textStartX, cursorY + 30);

  ctx.fillStyle = '#475569';
  ctx.font = `500 17px ${fontStack}`;
  const subParts = [restAddress, rest.phone ? `Tel: ${rest.phone}` : ''].filter(Boolean).join(' · ');
  ctx.fillText(subParts || 'Official Staff HR Record', textStartX, cursorY + 58);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ea580c';
  ctx.font = `800 22px ${fontStack}`;
  ctx.fillText('STAFF BIO-DATA', W - padX, cursorY + 26);
  ctx.fillStyle = '#64748b';
  ctx.font = `500 15px ${fontStack}`;
  ctx.fillText(`Generated: ${formatDateTimeIst(new Date())}`, W - padX, cursorY + 52);
  ctx.textAlign = 'left';

  cursorY += 96;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, cursorY);
  ctx.lineTo(W - padX, cursorY);
  ctx.stroke();

  // Hero Identity Box
  cursorY += 26;
  const heroH = 216;
  drawRoundedRect(ctx, padX, cursorY, W - padX * 2, heroH, 20);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();

  const photoX = padX + 24;
  const photoY = cursorY + 23;
  const photoSize = 170;

  if (photoImg) {
    ctx.save();
    drawRoundedRect(ctx, photoX, photoY, photoSize, photoSize, 18);
    ctx.clip();
    const scale = Math.max(photoSize / photoImg.width, photoSize / photoImg.height);
    const dw = photoImg.width * scale;
    const dh = photoImg.height * scale;
    ctx.drawImage(photoImg, photoX + (photoSize - dw) / 2, photoY + (photoSize - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    drawRoundedRect(ctx, photoX, photoY, photoSize, photoSize, 18);
    ctx.fillStyle = '#fff7ed';
    ctx.fill();
    ctx.fillStyle = '#ea580c';
    ctx.font = `800 54px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(getStaffInitials(staff.full_name), photoX + photoSize / 2, photoY + 104);
    ctx.textAlign = 'left';
  }
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, photoX, photoY, photoSize, photoSize, 18);
  ctx.stroke();

  const infoX = photoX + photoSize + 30;
  ctx.fillStyle = '#0f172a';
  ctx.font = `800 34px ${fontStack}`;
  ctx.fillText(staff.full_name || 'Staff Member', infoX, cursorY + 58);

  const subIdentity = [
    staff.designation || rolesText,
    staff.department ? `Dept: ${staff.department}` : '',
    staff.employee_code ? `Emp ID: ${staff.employee_code}` : ''
  ]
    .filter(Boolean)
    .join('  •  ');
  ctx.fillStyle = '#ea580c';
  ctx.font = `700 20px ${fontStack}`;
  ctx.fillText(subIdentity, infoX, cursorY + 94);

  ctx.fillStyle = '#334155';
  ctx.font = `500 18px ${fontStack}`;
  ctx.fillText(
    `Username: @${staff.username || '—'}   |   Role: ${rolesText}   |   Status: ${
      staff.is_active ? 'Active' : 'Inactive'
    }`,
    infoX,
    cursorY + 132
  );

  ctx.fillStyle = '#475569';
  ctx.font = `500 18px ${fontStack}`;
  ctx.fillText(
    `Mobile: ${staff.mobile || '—'}   |   Email: ${staff.email || '—'}`,
    infoX,
    cursorY + 168
  );

  cursorY += heroH + 26;

  // Section Drawer
  const drawSection = (title: string, pairs: StaffBiodataField[], cols = 3) => {
    const contentW = W - padX * 2;
    const innerPad = 22;
    const colW = (contentW - innerPad * 2) / cols;
    const rowCount = Math.ceil(pairs.length / cols);

    ctx.font = `600 18px ${fontStack}`;
    const rowHeights: number[] = [];
    for (let r = 0; r < rowCount; r++) {
      let maxLines = 1;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (idx >= pairs.length) continue;
        const lines = wrapTextLines(ctx, pairs[idx].value, colW - 18, 3);
        if (lines.length > maxLines) maxLines = lines.length;
      }
      rowHeights.push(28 + maxLines * 24 + 14);
    }

    const headerH = 44;
    const totalH = headerH + 14 + rowHeights.reduce((s, h) => s + h, 0) + 10;

    drawRoundedRect(ctx, padX, cursorY, contentW, totalH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.75;
    ctx.stroke();

    // Header pill bar
    ctx.save();
    drawRoundedRect(ctx, padX, cursorY, contentW, headerH, 16);
    ctx.clip();
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(padX, cursorY, contentW, headerH);
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 17px ${fontStack}`;
    ctx.fillText(title.toUpperCase(), padX + innerPad, cursorY + 28);

    let rowY = cursorY + headerH + 18;
    for (let r = 0; r < rowCount; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (idx >= pairs.length) continue;
        const cellX = padX + innerPad + c * colW;
        const field = pairs[idx];

        ctx.fillStyle = '#64748b';
        ctx.font = `700 13px ${fontStack}`;
        ctx.fillText(field.label.toUpperCase(), cellX, rowY + 14);

        ctx.fillStyle = '#0f172a';
        ctx.font = `600 18px ${fontStack}`;
        const lines = wrapTextLines(ctx, field.value, colW - 18, 3);
        lines.forEach((line, lIdx) => {
          ctx.fillText(line, cellX, rowY + 38 + lIdx * 23);
        });
      }
      rowY += rowHeights[r];
    }

    cursorY += totalH + 18;
  };

  drawSection(
    '1. Personal & Identity Details',
    [
      { label: 'Father / Spouse Name', value: staff.father_or_spouse_name || '—' },
      { label: 'Gender', value: formatStaffFieldLabel(staff.gender) },
      { label: 'Date of Birth', value: staff.date_of_birth ? formatDateIst(`${staff.date_of_birth}T12:00:00+05:30`) : '—' },
      { label: 'Blood Group', value: staff.blood_group || '—' },
      { label: 'Marital Status', value: formatStaffFieldLabel(staff.marital_status) },
      { label: 'Aadhaar Number', value: staff.aadhaar_number || '—' },
      { label: 'PAN Number', value: staff.pan_number || '—' },
      { label: 'Qualifications', value: staff.qualifications || '—' },
      { label: 'Prior Experience', value: staff.experience_summary || '—' }
    ],
    3
  );

  drawSection(
    '2. Contact & Residential Address',
    [
      { label: 'Mobile Number', value: staff.mobile || '—' },
      { label: 'Email Address', value: staff.email || '—' },
      { label: 'PIN Code', value: staff.pin_code || '—' },
      { label: 'City', value: staff.city || '—' },
      { label: 'State', value: staff.state || '—' },
      { label: 'Full Address', value: staff.address || '—' }
    ],
    3
  );

  drawSection(
    '3. Employment & Compensation',
    [
      { label: 'Employee Code', value: staff.employee_code || '—' },
      { label: 'Assigned Branch', value: staff.branch_name || 'Main Branch' },
      { label: 'System Role', value: rolesText },
      { label: 'Designation', value: staff.designation || '—' },
      { label: 'Department', value: staff.department || '—' },
      { label: 'Joining Date', value: staff.joining_date ? formatDateIst(`${staff.joining_date}T12:00:00+05:30`) : '—' },
      { label: 'Employment Type', value: formatStaffFieldLabel(staff.employment_type) },
      { label: 'Shift Timing', value: staff.shift_timing || '—' },
      {
        label: 'Monthly Salary',
        value: staff.monthly_salary !== null && staff.monthly_salary !== undefined ? formatInr(staff.monthly_salary) : '—'
      }
    ],
    3
  );

  drawSection(
    '4. Bank Details, Emergency Contact & Remarks',
    [
      { label: 'Account Holder', value: staff.bank_account_holder || '—' },
      { label: 'Bank Name', value: staff.bank_name || '—' },
      { label: 'Account Number', value: staff.bank_account_number || '—' },
      { label: 'IFSC Code', value: staff.bank_ifsc || '—' },
      {
        label: 'Emergency Contact',
        value: staff.emergency_contact_name
          ? `${staff.emergency_contact_name}${staff.emergency_contact_relation ? ` (${staff.emergency_contact_relation})` : ''}`
          : '—'
      },
      { label: 'Emergency Phone', value: staff.emergency_contact_phone || '—' },
      { label: 'Notes / Remarks', value: staff.notes || '—' }
    ],
    2
  );

  // Signature & Footer
  const sigY = Math.max(cursorY + 26, H - 120);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  ctx.moveTo(padX, sigY);
  ctx.lineTo(padX + 260, sigY);
  ctx.moveTo(W - padX - 260, sigY);
  ctx.lineTo(W - padX, sigY);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillText('Staff Signature & Date', padX, sigY + 24);
  ctx.textAlign = 'right';
  ctx.fillText(`For ${restName} (Authorised Signatory)`, W - padX, sigY + 24);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 13px ${fontStack}`;
  ctx.fillText('Confidential Employee Bio-Data · Generated via Restaurant POS', W / 2, H - 30);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const base64 = dataUrl.split(',')[1] || '';
  const binStr = atob(base64);
  const jpegBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    jpegBytes[i] = binStr.charCodeAt(i);
  }

  const pdfBlob = buildSinglePageA4PdfFromJpeg(jpegBytes, W, H);
  const objUrl = URL.createObjectURL(pdfBlob);
  const link = document.createElement('a');
  link.href = objUrl;
  link.download = sanitizePdfFilename(staff.full_name || staff.username);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
}
