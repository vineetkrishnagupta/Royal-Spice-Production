import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Upload,
  Wand2
} from 'lucide-react';
import { Modal } from './Modal';
import { Select } from './Select';
import { useToast } from './ToastContext';
import {
  buildCsvContent,
  parseCsvFull,
  triggerCsvDownload
} from '../../utils/csvPreview';
import type { CsvTargetColumn } from '../../utils/csvImportSchemas';

export interface CsvImportSummary {
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  categoriesCreated?: number;
  errors: Array<{ row: number; name: string; error: string }>;
}

interface CsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  columns: CsvTargetColumn[];
  downloadFilename: string;
  uploadHint: string;
  updateExistingLabel: string;
  onDownloadSample?: () => void | Promise<void>;
  csvFile: File | null;
  onCsvFileSelected: (file: File | null) => void | Promise<void>;
  csvPreviewHeaders: string[];
  csvPreviewRows: string[][];
  csvTotalDetected: number;
  csvUpdateExisting: boolean;
  onCsvUpdateExistingChange: (val: boolean) => void;
  csvImporting: boolean;
  csvResult: CsvImportSummary | null;
  onImportSubmit: (e: React.FormEvent) => void | Promise<void>;
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function autoMatchHeaders(
  columns: CsvTargetColumn[],
  sourceHeaders: string[]
): Record<string, string> {
  const normalizedMap = new Map<string, string>();
  for (const h of sourceHeaders) {
    const norm = normalizeHeader(h);
    if (norm && !normalizedMap.has(norm)) {
      normalizedMap.set(norm, h);
    }
  }

  const mapping: Record<string, string> = {};
  for (const col of columns) {
    const candidates = [col.key, col.label, ...(col.aliases || [])].map(normalizeHeader);
    let matched = '';
    for (const c of candidates) {
      const hit = normalizedMap.get(c);
      if (hit) {
        matched = hit;
        break;
      }
    }
    if (!matched) {
      // Soft substring match if exact/alias didn't hit
      for (const h of sourceHeaders) {
        const nh = normalizeHeader(h);
        if (!nh || nh.length < 3) continue;
        if (candidates.some((c) => c.length >= 3 && (nh.includes(c) || c.includes(nh)))) {
          matched = h;
          break;
        }
      }
    }
    mapping[col.key] = matched;
  }
  return mapping;
}

function buildDefaultValues(columns: CsvTargetColumn[]): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const col of columns) {
    defaults[col.key] = col.defaultValue ?? '';
  }
  return defaults;
}

export function CsvImportModal({
  isOpen,
  onClose,
  title,
  columns,
  downloadFilename,
  uploadHint,
  updateExistingLabel,
  onDownloadSample,
  csvFile,
  onCsvFileSelected,
  csvPreviewHeaders,
  csvPreviewRows,
  csvTotalDetected,
  csvUpdateExisting,
  onCsvUpdateExistingChange,
  csvImporting,
  csvResult,
  onImportSubmit
}: CsvImportModalProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'import' | 'builder'>('import');

  // Builder / mapper state
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceHeaders, setSourceHeaders] = useState<string[]>([]);
  const [sourceRows, setSourceRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>(() => ({}));
  const [defaults, setDefaults] = useState<Record<string, string>>(() => buildDefaultValues(columns));
  const [showExtraFields, setShowExtraFields] = useState(false);

  const coreColumns = useMemo(
    () => columns.filter((c) => c.group !== 'extra'),
    [columns]
  );
  const extraColumns = useMemo(
    () => columns.filter((c) => c.group === 'extra'),
    [columns]
  );

  useEffect(() => {
    if (isOpen) {
      setTab('import');
      setDefaults(buildDefaultValues(columns));
      setShowExtraFields(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSourceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseCsvFull(file);
      if (parsed.headers.length === 0) {
        showToast('Selected CSV has no header row', 'error');
        return;
      }
      setSourceFile(file);
      setSourceHeaders(parsed.headers);
      setSourceRows(parsed.rows);
      setMapping(autoMatchHeaders(columns, parsed.headers));
      setDefaults((prev) => ({ ...buildDefaultValues(columns), ...prev }));
      showToast(`Loaded ${parsed.rows.length} row(s) · auto-matched columns`, 'info');
    } catch {
      showToast('Could not read the selected CSV file', 'error');
    }
  };

  const handleResetBuilder = () => {
    setSourceFile(null);
    setSourceHeaders([]);
    setSourceRows([]);
    setMapping({});
    setDefaults(buildDefaultValues(columns));
  };

  const handleAutoMatch = () => {
    if (sourceHeaders.length === 0) return;
    setMapping(autoMatchHeaders(columns, sourceHeaders));
    showToast('Columns auto-matched', 'info');
  };

  const headerIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    sourceHeaders.forEach((h, idx) => {
      if (!map.has(h)) map.set(h, idx);
    });
    return map;
  }, [sourceHeaders]);

  const sourceSelectOptions = useMemo(
    () => [
      { value: '', label: '— Not mapped (use default) —' },
      ...sourceHeaders.map((h) => ({ value: h, label: h || '(Empty Header)' }))
    ],
    [sourceHeaders]
  );

  const missingRequiredColumns = useMemo(
    () =>
      columns.filter(
        (col) =>
          col.required &&
          !mapping[col.key] &&
          !(defaults[col.key] || '').trim()
      ),
    [columns, mapping, defaults]
  );

  const transformedRows = useMemo(() => {
    if (sourceRows.length === 0) return [];
    return sourceRows.map((row) =>
      columns.map((col) => {
        const mappedHeader = mapping[col.key];
        const colIdx = mappedHeader ? headerIndexMap.get(mappedHeader) : undefined;
        const rawVal = colIdx !== undefined ? (row[colIdx] ?? '').trim() : '';
        return rawVal !== '' ? rawVal : (defaults[col.key] ?? '').trim();
      })
    );
  }, [sourceRows, columns, mapping, headerIndexMap, defaults]);

  const previewTransformed = useMemo(
    () => transformedRows.slice(0, 5),
    [transformedRows]
  );

  const buildOutputCsv = () => {
    const headers = columns.map((c) => c.key);
    const rows =
      transformedRows.length > 0
        ? transformedRows
        : [columns.map((c) => (defaults[c.key] ?? '').trim())];
    return buildCsvContent(headers, rows);
  };

  const handleDownloadMappedCsv = () => {
    if (sourceRows.length > 0 && missingRequiredColumns.length > 0) {
      showToast(
        `Map or set default for required field(s): ${missingRequiredColumns.map((c) => c.label).join(', ')}`,
        'error'
      );
      return;
    }
    const content = buildOutputCsv();
    triggerCsvDownload(downloadFilename, content);
    showToast(
      sourceRows.length > 0
        ? `Downloaded ${downloadFilename} (${sourceRows.length} row(s))`
        : `Downloaded blank template ${downloadFilename}`,
      'success'
    );
  };

  const handleUseInImport = async () => {
    if (sourceRows.length === 0) {
      showToast('Upload a CSV file first to convert and import', 'error');
      return;
    }
    if (missingRequiredColumns.length > 0) {
      showToast(
        `Map or set default for required field(s): ${missingRequiredColumns.map((c) => c.label).join(', ')}`,
        'error'
      );
      return;
    }
    const content = buildOutputCsv();
    const generatedFile = new File([content], downloadFilename, { type: 'text/csv;charset=utf-8' });
    await onCsvFileSelected(generatedFile);
    setTab('import');
    showToast(`Converted CSV ready (${sourceRows.length} row(s)) — click Import CSV`, 'success');
  };

  const mappedCount = useMemo(
    () => columns.filter((c) => Boolean(mapping[c.key])).length,
    [columns, mapping]
  );

  const renderMappingRow = (col: CsvTargetColumn) => {
    const isMapped = Boolean(mapping[col.key]);
    const hasDefault = Boolean((defaults[col.key] || '').trim());
    const needsAttention = Boolean(col.required && !isMapped && !hasDefault);

    return (
      <tr
        key={col.key}
        className={needsAttention ? 'bg-rose-50/40' : 'hover:bg-slate-50/60'}
      >
        <td className="px-3 py-2 align-middle">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-900">{col.label}</span>
            {col.required && (
              <span className="px-1.5 py-[1px] rounded bg-rose-100 text-rose-700 text-[9px] font-bold uppercase">
                Req
              </span>
            )}
          </div>
          <div className="font-mono text-[10px] text-slate-400">{col.key}</div>
        </td>

        <td className="px-3 py-2 align-middle min-w-[200px]">
          <Select
            size="sm"
            value={mapping[col.key] || ''}
            onChange={(val) => setMapping((prev) => ({ ...prev, [col.key]: val }))}
            searchable={sourceHeaders.length > 6}
            placeholder="— Not mapped —"
            options={sourceSelectOptions}
            ariaLabel={`Map CSV column for ${col.label}`}
          />
        </td>

        <td className="px-3 py-2 align-middle min-w-[170px]">
          {col.options && col.options.length > 0 ? (
            <Select
              size="sm"
              value={defaults[col.key] ?? ''}
              onChange={(val) => setDefaults((prev) => ({ ...prev, [col.key]: val }))}
              placeholder="No default"
              options={[
                ...(col.required ? [] : [{ value: '', label: '— Blank —' }]),
                ...col.options
              ]}
              ariaLabel={`Default value for ${col.label}`}
            />
          ) : (
            <input
              type="text"
              value={defaults[col.key] ?? ''}
              onChange={(e) => setDefaults((prev) => ({ ...prev, [col.key]: e.target.value }))}
              placeholder={col.placeholder || 'Default if blank'}
              className={`w-full min-h-[38px] rounded-xl border bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-2 ${
                needsAttention
                  ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-300 focus:border-orange-500 focus:ring-orange-500/20'
              }`}
            />
          )}
        </td>
      </tr>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size={tab === 'builder' ? 'xl' : 'lg'}
    >
      <div className="space-y-4">
        {/* Top Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                tab === 'import'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={() => setTab('builder')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                tab === 'builder'
                  ? 'bg-white text-orange-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              Create / Map CSV
            </button>
          </div>

          {onDownloadSample && tab === 'import' && (
            <button
              type="button"
              onClick={onDownloadSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              Sample CSV
            </button>
          )}
        </div>

        {/* TAB 1: UPLOAD & IMPORT */}
        {tab === 'import' ? (
          <form onSubmit={onImportSubmit} className="space-y-4">
            <label className="block rounded-2xl border-2 border-dashed border-slate-300 hover:border-orange-400 bg-white p-6 text-center cursor-pointer transition-colors">
              <FileSpreadsheet className="w-8 h-8 text-orange-600 mx-auto mb-2" />
              <div className="text-sm font-bold text-slate-900">
                {csvFile ? csvFile.name : 'Click to choose a .csv file'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {csvFile
                  ? `${csvTotalDetected} row(s) detected · ${(csvFile.size / 1024).toFixed(1)} KB`
                  : uploadHint}
              </div>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  e.target.value = '';
                  void onCsvFileSelected(file);
                }}
                className="hidden"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50/70 border border-slate-200 rounded-xl px-3.5 py-2.5">
              <span>Have a CSV with different columns? Map columns &amp; set defaults first.</span>
              <button
                type="button"
                onClick={() => setTab('builder')}
                className="inline-flex items-center gap-1 font-bold text-orange-600 hover:text-orange-700 shrink-0"
              >
                Create / Map CSV <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs sm:text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={csvUpdateExisting}
                onChange={(e) => onCsvUpdateExistingChange(e.target.checked)}
                className="rounded border-slate-300 text-orange-600"
              />
              <span>{updateExistingLabel}</span>
            </label>

            {csvPreviewHeaders.length > 0 && csvPreviewRows.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Preview (First {csvPreviewRows.length} of {csvTotalDetected} rows)
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-48">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        {csvPreviewHeaders.map((h, i) => (
                          <th key={i} className="px-3 py-2 text-left font-bold text-slate-600 whitespace-nowrap">
                            {h || `Col ${i + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {csvPreviewRows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {csvPreviewHeaders.map((_, cIdx) => (
                            <td key={cIdx} className="px-3 py-1.5 text-slate-700 whitespace-nowrap max-w-[180px] truncate">
                              {row[cIdx] || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {csvResult && (
              <div
                className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                  csvResult.errors.length === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {csvResult.errors.length === 0 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span>
                    Processed {csvResult.totalRows} rows: {csvResult.created} created · {csvResult.updated} updated · {csvResult.skipped} skipped
                    {csvResult.categoriesCreated !== undefined
                      ? ` · ${csvResult.categoriesCreated} new categories`
                      : ''}
                  </span>
                </div>

                {csvResult.errors.length > 0 && (
                  <div className="max-h-36 overflow-y-auto rounded-lg bg-white/80 border border-amber-200 divide-y divide-amber-100">
                    {csvResult.errors.map((err, i) => (
                      <div key={i} className="px-3 py-1.5 text-red-700">
                        <strong>Row {err.row}</strong> ({err.name}): {err.error}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={!csvFile || csvImporting}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {csvImporting ? 'Importing...' : 'Import CSV'}
              </button>
            </div>
          </form>
        ) : (
          /* TAB 2: CREATE / MAP SYSTEM CSV */
          <div className="space-y-4">
            {/* Step 1: Upload Source CSV */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {sourceFile ? sourceFile.name : '1. Upload your existing CSV file'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {sourceFile
                    ? `${sourceHeaders.length} column(s) · ${sourceRows.length} row(s) · ${mappedCount}/${columns.length} matched`
                    : 'Any column names or order supported — match them below and set defaults.'}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {sourceFile && (
                  <>
                    <button
                      type="button"
                      onClick={handleAutoMatch}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-orange-600" />
                      Auto Match
                    </button>
                    <button
                      type="button"
                      onClick={handleResetBuilder}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  </>
                )}
                <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  {sourceFile ? 'Change CSV' : 'Choose CSV'}
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleSourceFileChange}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Step 2: Column Matching & Default Values */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. Match Columns &amp; Default Values
                </div>
                {sourceRows.length > 0 && missingRequiredColumns.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Missing: {missingRequiredColumns.map((c) => c.label).join(', ')}
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 text-left font-bold text-slate-600 whitespace-nowrap">
                          System Field
                        </th>
                        <th className="px-3 py-2 text-left font-bold text-slate-600 whitespace-nowrap">
                          Your CSV Column
                        </th>
                        <th className="px-3 py-2 text-left font-bold text-slate-600 whitespace-nowrap">
                          Default Value (if empty/unmapped)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {coreColumns.map(renderMappingRow)}

                      {extraColumns.length > 0 && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={3} className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setShowExtraFields((v) => !v)}
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900"
                            >
                              {showExtraFields ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              Optional Biodata Columns ({extraColumns.length})
                            </button>
                          </td>
                        </tr>
                      )}
                      {extraColumns.length > 0 && showExtraFields && extraColumns.map(renderMappingRow)}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Step 3: Preview Transformed Output */}
            {previewTransformed.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  3. Output Preview (First {previewTransformed.length} of {transformedRows.length} rows)
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 max-h-40">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        {columns.slice(0, 12).map((col) => (
                          <th key={col.key} className="px-2.5 py-1.5 text-left font-mono text-[10px] font-bold text-slate-600 whitespace-nowrap">
                            {col.key}
                          </th>
                        ))}
                        {columns.length > 12 && (
                          <th className="px-2.5 py-1.5 text-left text-[10px] font-semibold text-slate-400 whitespace-nowrap">
                            +{columns.length - 12} more
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {previewTransformed.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {columns.slice(0, 12).map((col, cIdx) => {
                            const val = row[cIdx];
                            return (
                              <td
                                key={col.key}
                                className={`px-2.5 py-1.5 whitespace-nowrap max-w-[160px] truncate ${
                                  val ? 'text-slate-700' : 'text-slate-300'
                                }`}
                              >
                                {val || '—'}
                              </td>
                            );
                          })}
                          {columns.length > 12 && (
                            <td className="px-2.5 py-1.5 text-slate-400">…</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Builder Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {sourceRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleUseInImport()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-orange-300 bg-orange-50 text-orange-700 text-sm font-semibold hover:bg-orange-100"
                  >
                    <Upload className="w-4 h-4" />
                    Use for Import
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadMappedCsv}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  {sourceRows.length > 0 ? 'Download System CSV' : 'Download Template CSV'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
