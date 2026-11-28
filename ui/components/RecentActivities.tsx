"use client";

import { useState } from "react";
import type { RecentActivity } from "@/lib/mock/overview";
import { DataTable, type Column, type TableState } from "./DataTable";
import { Drawer, Tabs } from "./overlays";
import { KindBadge, StatusBadge } from "./ui";

const COLUMNS: Column<RecentActivity>[] = [
  { key: "id", header: "Activity ID", render: (r) => r.id },
  { key: "name", header: "Activity Name", render: (r) => r.name },
  { key: "dept", header: "DEPT", render: (r) => r.dept },
  { key: "app", header: "Application", render: (r) => r.app },
  { key: "status", header: "Status", render: (r) => <StatusBadge tone={r.tone}>{r.status}</StatusBadge> },
  { key: "updated", header: "Last Updated", render: (r) => r.updated },
];

const STATES: { id: TableState; label: string }[] = [
  { id: "ready", label: "Data" },
  { id: "loading", label: "Loading" },
  { id: "empty", label: "Empty" },
  { id: "error", label: "Error" },
];

export function RecentActivities({ rows }: { rows: RecentActivity[] }) {
  const [state, setState] = useState<TableState>("ready");
  const [open, setOpen] = useState<RecentActivity | null>(null);

  return (
    <>
      <div className="state-switch" role="group" aria-label="Demo table state">
        <span className="muted small">Demo state:</span>
        {STATES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`chip ${state === s.id ? "chip-on" : ""}`}
            aria-pressed={state === s.id}
            onClick={() => setState(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <DataTable
        caption="Recent activities (mock)"
        columns={COLUMNS}
        rows={rows}
        rowKey={(r) => r.id}
        rowLabel={(r) => r.id}
        state={state}
        onRowOpen={setOpen}
        onRetry={() => setState("ready")}
      />
      <Drawer open={open !== null} title={open ? `${open.id} (mock)` : ""} onClose={() => setOpen(null)}>
        {open ? (
          <Tabs
            label="Record detail"
            tabs={[
              {
                id: "general",
                label: "General",
                content: (
                  <dl className="dl">
                    <dt>Activity ID</dt>
                    <dd>{open.id}</dd>
                    <dt>Activity Name</dt>
                    <dd>{open.name}</dd>
                    <dt>DEPT</dt>
                    <dd>{open.dept}</dd>
                    <dt>Application</dt>
                    <dd>{open.app}</dd>
                    <dt>Status</dt>
                    <dd>
                      <StatusBadge tone={open.tone}>{open.status}</StatusBadge>
                    </dd>
                    <dt>Last Updated</dt>
                    <dd>{open.updated}</dd>
                  </dl>
                ),
              },
              {
                id: "source",
                label: "Source Data",
                content: (
                  <p>
                    Source data view is built in iteration U2. <KindBadge kind="not_implemented" />
                  </p>
                ),
              },
            ]}
          />
        ) : null}
      </Drawer>
    </>
  );
}
