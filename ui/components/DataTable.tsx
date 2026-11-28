"use client";

import type { ReactNode } from "react";
import { EmptyState, ErrorState, LoadingState } from "./ui";

export type TableState = "ready" | "loading" | "empty" | "error";

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** When set (and `sort` is passed), the header becomes a sort button for this key. */
  sortKey?: string;
}

export interface SortSpec {
  items: { field: string; dir: "asc" | "desc" }[];
  /** `additive` is true when Shift was held. */
  onSort: (field: string, additive: boolean) => void;
}

export interface SelectionSpec<T> {
  isSelected: (row: T) => boolean;
  onToggle: (row: T) => void;
  onTogglePage: () => void;
  allOnPage: boolean;
  someOnPage: boolean;
}

/** Table with loading, empty and error states. Sorting and selection are optional. Row click is keyboard accessible. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowLabel,
  state,
  onRowOpen,
  onRetry,
  caption,
  sort,
  selection,
  emptyTitle = "No records to show",
  emptyHint = "This is a simulated empty state.",
  errorTitle = "Records could not be loaded",
  errorHint = "This is a simulated error state.",
  loadingLabel = "Loading records",
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowLabel: (row: T) => string;
  state: TableState;
  onRowOpen?: (row: T) => void;
  onRetry?: () => void;
  caption: string;
  sort?: SortSpec;
  selection?: SelectionSpec<T>;
  emptyTitle?: string;
  emptyHint?: string;
  errorTitle?: string;
  errorHint?: string;
  loadingLabel?: string;
}) {
  if (state === "loading") return <LoadingState label={loadingLabel} />;
  if (state === "error") return <ErrorState title={errorTitle} hint={errorHint} onRetry={onRetry} />;
  if (state === "empty" || rows.length === 0) return <EmptyState title={emptyTitle} hint={emptyHint} />;

  return (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {selection ? (
              <th scope="col" className="th-select">
                <input
                  type="checkbox"
                  aria-label="Select all rows on this page"
                  checked={selection.allOnPage}
                  ref={(el) => {
                    if (el) el.indeterminate = !selection.allOnPage && selection.someOnPage;
                  }}
                  onChange={selection.onTogglePage}
                />
              </th>
            ) : null}
            {columns.map((c) => {
              const pos = sort && c.sortKey ? sort.items.findIndex((s) => s.field === c.sortKey) : -1;
              const dir = pos > -1 ? sort?.items[pos]?.dir : undefined;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : sort && c.sortKey ? "none" : undefined}
                >
                  {sort && c.sortKey ? (
                    <button
                      type="button"
                      className="th-sort"
                      title="Click to sort. Shift+click to add a secondary sort."
                      onClick={(e) => sort.onSort(c.sortKey as string, e.shiftKey)}
                    >
                      {c.header}
                      <span aria-hidden="true" className="sort-mark">
                        {dir ? (dir === "asc" ? "▲" : "▼") : ""}
                        {pos > -1 && sort.items.length > 1 ? pos + 1 : ""}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className={`${onRowOpen ? "row-click" : ""} ${selection?.isSelected(row) ? "row-selected" : ""}`}
              tabIndex={onRowOpen ? 0 : undefined}
              aria-label={onRowOpen ? `Open ${rowLabel(row)}` : undefined}
              onClick={onRowOpen ? () => onRowOpen(row) : undefined}
              onKeyDown={
                onRowOpen
                  ? (e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onRowOpen(row);
                      }
                    }
                  : undefined
              }
            >
              {selection ? (
                <td className="th-select" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${rowLabel(row)}`}
                    checked={selection.isSelected(row)}
                    onChange={() => selection.onToggle(row)}
                  />
                </td>
              ) : null}
              {columns.map((c) => (
                <td key={c.key}>{c.render(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
