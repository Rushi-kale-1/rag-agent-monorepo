"use client";

import { Loader2, RefreshCw, Search } from "lucide-react";
import { useState } from "react";

/**
 * Shared operational table for record lists.
 * Pages provide their records and column renderers; this component owns the
 * consistent search, loading, empty, and table layout states.
 */
export default function DataTable({
  columns,
  data,
  getRowId,
  isLoading = false,
  error = "",
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  onRefresh,
  isRefreshing = false,
  toolbarAction,
  emptyState,
  recordLabel = "records",
  totalRecords = data.length,
  skeletonRows = 4,
  pageSize = 10,
  page: controlledPage,
  onPageChange,
  serverPagination = false,
}) {
  const showToolbar = onSearchChange || onRefresh || toolbarAction;
  const [localPage, setLocalPage] = useState(0);
  const totalItems = serverPagination ? totalRecords : data.length;
  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(controlledPage ?? localPage, pageCount - 1);
  const displayed = serverPagination ? data : data.slice(page * pageSize, (page + 1) * pageSize);
  const changePage = onPageChange || setLocalPage;

  return (
    <>
      {showToolbar && (
        <section className="flex flex-col gap-3 border-b border-[#D8D5CC] py-4 sm:flex-row sm:items-center sm:justify-between">
          {onSearchChange ? (
            <div className="relative w-full sm:max-w-[340px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8F8C83]" />
              <input
                type="search"
                value={searchValue}
                onChange={(event) => { setLocalPage(0); onSearchChange(event.target.value); }}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-9 w-full rounded-[6px] border border-[#D8D5CC] bg-[#FAF9F5] pl-9 pr-3 text-[12px] text-[#171717] outline-none transition placeholder:text-[#9A9890] hover:border-[#A9A69D] focus:border-[#E4572E] focus:ring-2 focus:ring-[#E4572E]/10"
              />
            </div>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            {toolbarAction}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                className="flex h-9 items-center gap-2 self-end rounded-[6px] border border-[#D8D5CC] bg-[#FAF9F5] px-3 text-[11px] font-medium text-[#171717] transition hover:border-[#A9A69D] disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
              >
                {isRefreshing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Refresh
              </button>
            )}
          </div>
        </section>
      )}

      <section className="mt-5 overflow-x-auto border border-[#D8D5CC] bg-[#FAF9F5]">
        <table className="w-full min-w-[640px] table-auto border-collapse text-left">
          <thead className="border-b border-[#D8D5CC] bg-[#F3F0E8]">
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={`px-5 py-3 font-mono text-[9px] font-medium uppercase tracking-[0.15em] text-[#6B6A64] ${column.headerClassName || ""}`}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D8D5CC]">
            {isLoading && Array.from({ length: skeletonRows }, (_, index) => (
              <tr key={index} className="motion-safe:animate-pulse">
                {columns.map((column) => (
                  <td key={column.key} className="px-5 py-5"><div className="h-3 rounded-sm bg-[#E5E2DA]" /></td>
                ))}
              </tr>
            ))}
            {!isLoading && displayed.map((record, index) => (
              <tr key={getRowId(record, index)} className="transition hover:bg-[#F3F0E8]">
                {columns.map((column) => (
                  <td key={column.key} className={`px-5 py-5 align-middle ${column.className || ""}`}>
                    {column.render(record)}
                  </td>
                ))}
              </tr>
            ))}
            {!isLoading && !error && data.length === 0 && (
              <tr><td colSpan={columns.length}>{emptyState}</td></tr>
            )}
          </tbody>
        </table>
        {isLoading && <span className="sr-only" role="status">Loading {recordLabel}</span>}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8D5CC] py-3">
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-[#96938A]">
          {totalItems ? page * pageSize + 1 : 0}–{Math.min((page + 1) * pageSize, totalItems)} of {totalItems} {recordLabel}{!serverPagination && totalRecords !== data.length ? ` (${totalRecords} total)` : ""}
        </span>
        {pageCount > 1 && <div className="flex items-center gap-3 text-xs text-[#6B6A64]">
          <button type="button" onClick={() => changePage(page - 1)} disabled={page === 0 || isLoading} className="rounded border border-[#D8D5CC] px-3 py-1.5 disabled:opacity-40">Previous</button>
          <span>Page {page + 1} of {pageCount}</span>
          <button type="button" onClick={() => changePage(page + 1)} disabled={page + 1 >= pageCount || isLoading} className="rounded border border-[#D8D5CC] px-3 py-1.5 disabled:opacity-40">Next</button>
        </div>}
      </div>
    </>
  );
}
