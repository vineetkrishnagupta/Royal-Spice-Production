import multer from 'multer';
import { BadRequestError } from './errors.js';

export const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }
});

function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection in Excel/Google Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export interface ParsedCsv {
  headers: string[];
  rows: Array<Record<string, string>>;
}

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted values,
 * escaped double quotes (""), and CRLF/LF line endings.
 */
export function parseCsv(rawText: string): ParsedCsv {
  const text = rawText.replace(/^\uFEFF/, '');
  const table: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      currentRow.push(currentField);
      table.push(currentRow);
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField);
      table.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    table.push(currentRow);
  }

  const nonEmptyRows = table.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmptyRows[0].map((h) => h.trim());
  const rows: Array<Record<string, string>> = [];

  for (let rIdx = 1; rIdx < nonEmptyRows.length; rIdx++) {
    const rawRow = nonEmptyRows[rIdx];
    const obj: Record<string, string> = {};
    for (let cIdx = 0; cIdx < headers.length; cIdx++) {
      const key = headers[cIdx];
      if (!key) continue;
      obj[key] = (rawRow[cIdx] ?? '').trim();
    }
    rows.push(obj);
  }

  return { headers, rows };
}

export function pickCsvField(row: Record<string, string>, aliases: string[]): string {
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.trim().toLowerCase().replace(/[\s-]+/g, '_'), v);
  }
  for (const alias of aliases) {
    if (lowerMap.has(alias)) return (lowerMap.get(alias) ?? '').trim();
  }
  return '';
}

export function parseBoolCsv(val: string, defaultValue: boolean): boolean {
  if (!val) return defaultValue;
  const v = val.trim().toLowerCase();
  if (['true', '1', 'yes', 'y'].includes(v)) return true;
  if (['false', '0', 'no', 'n'].includes(v)) return false;
  throw new Error(`Invalid boolean "${val}" (use true/false or yes/no)`);
}

export function extractCsvTextFromUpload(
  file?: { originalname?: string; mimetype: string; buffer: Buffer },
  bodyCsvText?: unknown
): string {
  let csvText = '';
  if (file) {
    const extOk = /\.csv$/i.test(file.originalname || '');
    const mimeOk = [
      'text/csv',
      'application/csv',
      'application/vnd.ms-excel',
      'text/plain',
      'application/octet-stream'
    ].includes(file.mimetype);
    if (!extOk && !mimeOk) {
      throw new BadRequestError('Please upload a valid .csv file');
    }
    csvText = file.buffer.toString('utf-8');
  } else if (typeof bodyCsvText === 'string') {
    csvText = bodyCsvText;
  }

  if (!csvText.trim()) {
    throw new BadRequestError('CSV file is empty');
  }
  return csvText;
}
