import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X
} from 'lucide-react';
import { EmptyState, TableSkeleton } from './StateViews';

export interface DataColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'center' | 'right';
  className?: string;
  sortValue?: (row: T) => string | number | boolean | Date | null | undefined;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  title?: string;
  subtitle?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchAccessor?: (row: T) => string;
  toolbarRight?: React.ReactNode;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  initialSortKey?: string;
  initialSortDir?: 'asc' | 'desc';
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription,
  title,
  subtitle,
  searchable = false,
  searchPlaceholder = 'Search table...',
  searchAccessor,
  toolbarRight,
  defaultPageSize = 10,
  pageSizeOptions = [10, 25, 50, 100, 250, 500],
  initialSortKey,
  initialSortDir = 'asc',
  onRowClick
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(initialSortKey ?? null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(initialSortDir);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const filteredRows = useMemo(() => {
    if (!searchable || !query.trim()) return rows;
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (searchAccessor) {
        return searchAccessor(row).toLowerCase().includes(q);
      }
      return JSON.stringify(row).toLowerCase().includes(q);
    });
  }, [rows, searchable, query, searchAccessor]);

  const sortedRows = useMemo(() => {
    if (!sortKey) return filteredRows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return filteredRows;
    const getter = col.sortValue;
    return [...filteredRows].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;

      let cmp = 0;
      if (va instanceof Date && vb instanceof Date) {
        cmp = va.getTime() - vb.getTime();
      } else if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else if (typeof va === 'boolean' && typeof vb === 'boolean') {
        cmp = Number(va) - Number(vb);
      } else {
        cmp = String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredRows, sortKey, sortDir, columns]);

  const totalItems = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const handleSort = (col: DataColumn<T>) => {
    if (!col.sortValue) return;
    if (sortKey === col.key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const hasToolbar = Boolean(title || subtitle || searchable || toolbarRight);
  const startEntry = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endEntry = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm overflow-hidden">
      {hasToolbar && (
        <div className="px-3.5 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
          {(title || subtitle) && (
            <div className="min-w-0">
              {title && <h3 className="text-sm sm:text-base font-bold text-slate-900">{title}</h3>}
              {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:flex-1 md:justify-end">
            {searchable && (
              <div className="relative w-full sm:w-64 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm focus:border-orange-500 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setPage(1);
                    }}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            {toolbarRight}
          </div>
        </div>
      )}

      {loading ? (
        <TableSkeleton columns={columns.length} rows={Math.min(pageSize, 6)} />
      ) : pagedRows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={query ? 'No matching records' : emptyTitle}
            description={query ? `No results match "${query}". Try clearing the search.` : emptyDescription}
          />
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50/90 border-b border-slate-200">
                <tr>
                  {columns.map((col) => {
                    const isSortable = Boolean(col.sortValue);
                    const isSorted = sortKey === col.key;
                    const alignClass =
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left';

                    return (
                      <th
                        key={col.key}
                        onClick={() => handleSort(col)}
                        className={`px-3 sm:px-4 py-2.5 sm:py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 select-none whitespace-nowrap ${alignClass} ${
                          isSortable ? 'cursor-pointer hover:text-slate-800 hover:bg-slate-100/70 transition-colors' : ''
                        } ${col.className || ''}`}
                      >
                        <span
                          className={`inline-flex items-center gap-1.5 ${
                            col.align === 'right'
                              ? 'flex-row-reverse'
                              : col.align === 'center'
                              ? 'justify-center'
                              : ''
                          }`}
                        >
                          <span>{col.header}</span>
                          {isSortable && (
                            <span className={isSorted ? 'text-orange-600' : 'text-slate-400'}>
                              {isSorted ? (
                                sortDir === 'asc' ? (
                                  <ArrowUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ArrowDown className="w-3.5 h-3.5" />
                                )
                              ) : (
                                <ArrowUpDown className="w-3.5 h-3.5 opacity-60" />
                              )}
                            </span>
                          )}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {pagedRows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`even:bg-slate-50/40 hover:bg-orange-50/40 transition-colors ${
                      onRowClick ? 'cursor-pointer' : ''
                    }`}
                  >
                    {columns.map((col) => {
                      const alignClass =
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left';
                      return (
                        <td
                          key={col.key}
                          className={`px-3 sm:px-4 py-2.5 sm:py-3 text-slate-700 align-middle ${alignClass} ${col.className || ''}`}
                        >
                          {col.render(row)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer Pagination & Summary */}
          <div className="px-3.5 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-slate-600">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-3">
              <span>
                Showing <strong className="text-slate-900">{startEntry}</strong>–
                <strong className="text-slate-900">{endEntry}</strong> of{' '}
                <strong className="text-slate-900">{totalItems}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Rows:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                >
                  {pageSizeOptions.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2.5 font-semibold text-slate-700">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40"
                  aria-label="Next page"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
