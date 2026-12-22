import React, { useMemo } from 'react';
import { generateQrMatrix, qrMatrixToSvgString } from '../../utils/qrCode';

export function QrCodeDisplay({
  value,
  size = 180,
  className = ''
}: {
  value: string;
  size?: number;
  className?: string;
}) {
  const matrix = useMemo(() => generateQrMatrix(value || 'empty'), [value]);
  const n = matrix.length;
  const margin = 3;
  const total = n + margin * 2;

  const pathD = useMemo(() => {
    const parts: string[] = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
    return parts.join('');
  }, [matrix, n]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      className={`rounded-xl bg-white border border-slate-200 ${className}`}
      role="img"
      aria-label="QR Code"
    >
      <rect width={total} height={total} fill="#ffffff" />
      <path d={pathD} fill="#0f172a" />
    </svg>
  );
}

export function downloadQrPng(value: string, filename: string, label?: string) {
  const matrix = generateQrMatrix(value);
  const svgStr = qrMatrixToSvgString(matrix, 4);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const qrSize = 512;
    const footerH = label ? 64 : 0;
    const canvas = document.createElement('canvas');
    canvas.width = qrSize;
    canvas.height = qrSize + footerH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, qrSize, qrSize);
      if (label) {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(label, qrSize / 2, qrSize + 36);
      }
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
      }, 'image/png');
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}

export function printQrStickerSheet(
  cards: Array<{
    restaurantName: string;
    tableNumber: string;
    floorSection: string;
    capacity: number;
    encryptedId: string;
    qrValue: string;
  }>
) {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return;
  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const cardHtml = cards
    .map((card) => {
      const svg = qrMatrixToSvgString(generateQrMatrix(card.qrValue), 3);
      return `
        <div class="qr-card">
          <div class="brand">${escapeHtml(card.restaurantName)}</div>
          <div class="table-num">Table ${escapeHtml(card.tableNumber)}</div>
          <div class="meta">${escapeHtml(card.floorSection)} · ${card.capacity} Seats</div>
          <div class="qr-box">${svg}</div>
          <div class="enc-id">${escapeHtml(card.encryptedId)}</div>
        </div>
      `;
    })
    .join('');

  win.document.open();
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Dining Table QR Codes</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; background: #fff; color: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
    .qr-card { border: 2px solid #e2e8f0; border-radius: 16px; padding: 16px; text-align: center; page-break-inside: avoid; break-inside: avoid; }
    .brand { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .table-num { font-size: 22px; font-weight: 800; margin-top: 4px; }
    .meta { font-size: 12px; color: #475569; margin-bottom: 10px; }
    .qr-box svg { width: 168px; height: 168px; display: block; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; }
    .enc-id { margin-top: 10px; font-family: ui-monospace, monospace; font-size: 9px; color: #475569; word-break: break-all; background: #f8fafc; padding: 4px 6px; border-radius: 6px; }
    @media print { body { margin: 8px; } }
  </style>
</head>
<body>
  <div class="grid">${cardHtml}</div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`);
  win.document.close();
}
