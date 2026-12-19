export interface CsvPreviewResult {
  headers: string[];
  rows: string[][];
  totalDetected: number;
}

export async function parseCsvPreview(file: File, maxRows = 5): Promise<CsvPreviewResult> {
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const parsed: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQ = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') {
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
      if (ch === '\r' && text[i + 1] === '\n') i++;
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

  if (parsed.length === 0) {
    return { headers: [], rows: [], totalDetected: 0 };
  }

  return {
    headers: parsed[0],
    rows: parsed.slice(1, 1 + maxRows),
    totalDetected: Math.max(0, parsed.length - 1)
  };
}
