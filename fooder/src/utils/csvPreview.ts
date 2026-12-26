export interface CsvPreviewResult {
  headers: string[];
  rows: string[][];
  totalDetected: number;
}

export interface CsvFullResult {
  headers: string[];
  rows: string[][];
}

function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const parsed: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQ = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQ) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQ = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c !== '')) parsed.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c !== '')) parsed.push(row);
  }
  return parsed;
}

export async function parseCsvFull(file: File): Promise<CsvFullResult> {
  const parsed = parseCsvMatrix(await file.text());
  if (parsed.length === 0) {
    return { headers: [], rows: [] };
  }
  return {
    headers: parsed[0],
    rows: parsed.slice(1)
  };
}

export async function parseCsvPreview(file: File, maxRows = 5): Promise<CsvPreviewResult> {
  const { headers, rows } = await parseCsvFull(file);
  if (headers.length === 0) {
    return { headers: [], rows: [], totalDetected: 0 };
  }
  return {
    headers,
    rows: rows.slice(0, maxRows),
    totalDetected: rows.length
  };
}

export function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers: string[], rows: string[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => headers.map((_, idx) => escapeCsvCell(r[idx] ?? '')).join(','))
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
