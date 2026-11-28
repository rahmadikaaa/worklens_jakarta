"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { Drawer } from "@/components/overlays";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { ApiFailure, createClient, type ImportClient, type RecordsQuery, type RecordsResponse, type StoredRecord } from "@/lib/importApi";
import {
  PAGE_SIZES,
  SEARCH_DEBOUNCE_MS,
  addFilter,
  cellText,
  initialQuery,
  isFiltered,
  nextSort,
  pageInfo,
  removeFilter,
  withChange,
} from "@/lib/sourceData";

const fmt = (n: number) => n.toLocaleString("en-US");

function failure(e: unknown): { code: string; message: string } {
  return e instanceof ApiFailure ? { code: e.code, message: e.message } : { code: "unknown", message: "Something went wrong. Nothing was changed." };
}

function RecordDetail({ id, client }: { id: number; client: ImportClient }) {
  const [record, setRecord] = useState<StoredRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setRecord(null);
    setError(null);
    client
      .record(id)
      .then((r) => live && setRecord(r.record))
      .catch((e) => live && setError(failure(e).message));
    return () => {
      live = false;
    };
  }, [client, id]);
  if (error) return <ErrorState title="The record could not be loaded" hint={error} />;
  if (!record) return <LoadingState label="Loading record" />;
  return (
    <dl className="dl dl-record" aria-label="Record fields">
      {Object.entries(record).map(([name, value]) => (
        <div key={name} className="dl-row">
          <dt>{name}</dt>
          <dd>{cellText(value) === "" ? <em className="muted">empty</em> : cellText(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SourceDataViewer({ client: injected }: { client?: ImportClient }) {
  const client = useMemo(() => injected ?? createClient(), [injected]);
  const [query, setQuery] = useState<RecordsQuery>(initialQuery);
  const [searchText, setSearchText] = useState("");
  const [data, setData] = useState<RecordsResponse | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [reload, setReload] = useState(0);
  const [filterColumn, setFilterColumn] = useState("");
  const [filterText, setFilterText] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const seq = useRef(0);

  // Load (and reload) from the database. A newer request always wins over an older one.
  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    client
      .records(query)
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
        setLoadedAt(new Date());
        // The server may clamp nothing, but keep the page valid if records were removed meanwhile.
        if (r.items.length === 0 && r.filtered > 0 && query.offset > 0) setQuery((q) => ({ ...q, offset: 0 }));
      })
      .catch((e) => mine === seq.current && setError(failure(e)))
      .finally(() => mine === seq.current && setLoading(false));
  }, [client, query, reload]);

  // Debounced search: typing does not query on every key.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery((q) => (q.q === searchText ? q : withChange(q, { q: searchText })));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchText]);

  // Records imported in another tab or window show up when the user comes back to this page.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && setReload((n) => n + 1);
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  const columns: Column<StoredRecord>[] = useMemo(
    () =>
      (data?.columns ?? []).map((c) => ({
        key: c.name,
        header: c.name,
        sortKey: c.name,
        render: (row: StoredRecord) => {
          const text = cellText(row[c.name]);
          return (
            <span className="cell-text" title={text}>
              {text}
            </span>
          );
        },
      })),
    [data?.columns],
  );

  if (error && !data) {
    return <ErrorState title="Stored records are not available" hint={error.message} onRetry={refresh} />;
  }
  if (!data) return <LoadingState label="Loading records from the database" />;

  const info = pageInfo(data.filtered, data.offset, data.limit, data.items.length);
  const filteredNow = isFiltered(query);
  const columnNames = data.columns.map((c) => c.name);
  const filterEntries = Object.entries(query.filters);

  return (
    <div>
      {error ? (
        <div className="callout callout-error" role="alert">
          {error.message}
        </div>
      ) : null}

      <div className="stat-grid" aria-label="Record totals">
        <div className="stat">
          <div className="stat-value" data-testid="total-records">{fmt(data.total)}</div>
          <div className="stat-label">Total records in the database</div>
        </div>
        {filteredNow ? (
          <div className="stat">
            <div className="stat-value" data-testid="filtered-records">{fmt(data.filtered)}</div>
            <div className="stat-label">Records matching search and filters</div>
          </div>
        ) : null}
        <div className="stat">
          <div className="stat-value">{fmt(data.columns.length)}</div>
          <div className="stat-label">Columns stored</div>
        </div>
      </div>

      <section className="card import-card" aria-label="Search and filters">
        <div className="field-row">
          <div className="field" style={{ flex: "1 1 260px" }}>
            <label htmlFor="sd-search">Search all columns</label>
            <input
              id="sd-search"
              type="text"
              style={{ width: "100%" }}
              value={searchText}
              placeholder="Type any text"
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sd-filter-col">Filter column</label>
            <select id="sd-filter-col" value={filterColumn} onChange={(e) => setFilterColumn(e.target.value)} className="select">
              <option value="">Choose a column</option>
              {columnNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="sd-filter-text">Contains</label>
            <input id="sd-filter-text" type="text" value={filterText} onChange={(e) => setFilterText(e.target.value)} />
          </div>
          <button
            type="button"
            className="btn"
            disabled={!filterColumn || filterText.trim() === ""}
            onClick={() => {
              setQuery((q) => withChange(q, { filters: addFilter(q.filters, filterColumn, filterText) }));
              setFilterText("");
            }}
          >
            Add filter
          </button>
          <button type="button" className="btn" onClick={refresh} aria-label="Refresh from database">
            Refresh
          </button>
        </div>
        {filterEntries.length > 0 ? (
          <div className="chips" aria-label="Active filters">
            {filterEntries.map(([column, text]) => (
              <button
                key={column}
                type="button"
                className="chip chip-on"
                aria-label={`Remove filter ${column} contains ${text}`}
                onClick={() => setQuery((q) => withChange(q, { filters: removeFilter(q.filters, column) }))}
              >
                {column} contains “{text}” ✕
              </button>
            ))}
            <button
              type="button"
              className="chip"
              onClick={() => {
                setSearchText("");
                setQuery((q) => withChange(q, { q: "", filters: {} }));
              }}
            >
              Clear search and filters
            </button>
          </div>
        ) : null}
        <p className="muted small" role="status">
          {loading ? "Updating from the database…" : loadedAt ? `Read from the database at ${loadedAt.toLocaleTimeString("en-GB")}.` : ""} New imports appear here after a refresh.
        </p>
      </section>

      <section className="card import-card" aria-label="Stored records">
        {data.total === 0 ? (
          <EmptyState
            title={data.database_exists ? "The database has no records yet" : "The database file does not exist yet"}
            hint="Import a workbook on the Data Sources page. Records appear here as soon as the import is saved."
          />
        ) : data.filtered === 0 ? (
          <EmptyState title="No records match" hint="Change the search text or remove a filter." />
        ) : (
          <>
            <DataTable<StoredRecord>
              caption="Records stored in the database"
              columns={columns}
              rows={data.items}
              rowKey={(r) => String(r.id)}
              rowLabel={(r) => `record ${r.id}`}
              state="ready"
              onRowOpen={(r) => setOpenId(Number(r.id))}
              sort={{
                items: [{ field: data.sort.column, dir: data.sort.direction }],
                onSort: (field) => setQuery((q) => withChange(q, nextSort(q, field))),
              }}
            />
            <div className="pager" role="navigation" aria-label="Pagination">
              <span className="muted" data-testid="range">
                Showing {fmt(info.from)}–{fmt(info.to)} of {fmt(data.filtered)}
              </span>
              <label className="pager-size">
                Rows per page{" "}
                <select
                  className="select"
                  value={query.limit}
                  onChange={(e) => setQuery((q) => withChange(q, { limit: Number(e.target.value) }))}
                >
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pager-buttons">
                <button type="button" className="btn btn-small" disabled={!info.hasPrev} onClick={() => setQuery((q) => ({ ...q, offset: 0 }))}>
                  First
                </button>
                <button type="button" className="btn btn-small" disabled={!info.hasPrev} onClick={() => setQuery((q) => ({ ...q, offset: Math.max(0, q.offset - q.limit) }))}>
                  Previous
                </button>
                <span aria-live="polite">
                  Page {fmt(info.page)} of {fmt(info.pages)}
                </span>
                <button type="button" className="btn btn-small" disabled={!info.hasNext} onClick={() => setQuery((q) => ({ ...q, offset: q.offset + q.limit }))}>
                  Next
                </button>
                <button type="button" className="btn btn-small" disabled={!info.hasNext} onClick={() => setQuery((q) => ({ ...q, offset: info.lastOffset }))}>
                  Last
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <p className="muted small">
        Need more records? Use <Link href="/data-sources/">Data Sources</Link> to import a workbook.
      </p>

      <Drawer open={openId !== null} title={openId !== null ? `Record ${openId}` : "Record"} onClose={() => setOpenId(null)}>
        {openId !== null ? <RecordDetail id={openId} client={client} /> : null}
      </Drawer>
    </div>
  );
}
