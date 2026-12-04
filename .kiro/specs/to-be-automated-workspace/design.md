# Design Document
Status: **Draft, awaiting owner approval** (2026-11-29). Design only. No tasks, no code. Requirements: `requirements.md` revision 6 (R-1 to R-18, Requirements 1 to 9). Code facts below come from `workflow_db/queries.py`, `import_api/workflow_api.py`, `import_api/server.py`, `ui/lib/workflows.ts`, `ui/lib/importApi.ts`, `ui/lib/nav.ts` and `ui/app/lifecycle-pipeline/page.tsx`.

## 1. Approach
Smallest change that meets the requirements:
- Extend the existing read-only route `GET /api/eligible-activities` (R-16). It already returns every TBA_Activity with its Workflow, uses the one classification rule (`normalize_note`) and returns `total`, `with_workflow`, `without_workflow`. No second route, so there is no second classification.
- Add one new UI component for the page. Reuse `DataTable`, `KpiCard`, state components, the sequence-guard pattern of `EligibleActivities`, and the existing Activity detail.
- Swap the content of the existing page `ui/app/lifecycle-pipeline/page.tsx` (R-6). Keep the slug, change the nav entry (R-18).

Rejected: a new route `/api/to-be-automated` (duplicates the rule and the counts); grouping in the browser (violates Requirement 3.3, loads all rows).

## 2. Backend (read-only)
### 2.1 `list_eligible_overview` changes
| Change | Detail |
|---|---|
| Item field | Each item gains `type_activity`: stored `TYPE ACTIVITY`, unchanged (`null` stays `null`, `#N/A` stays text) |
| Group counts | Response gains `by_type`: list of `{ "value": string or null, "count": int }`, computed over the TBA set with the current `q` and `workflow` filters and **without** the type filter. `GROUP BY r."TYPE ACTIVITY"` uses SQLite's default binary comparison, so groups are by exact stored value (R-15). Null, empty and whitespace-only values form one entry with `value: null` (Uncategorized, R-10). Order: count descending, then value ascending, `null` last |
| New query parameters | `type_activity=<exact value>` filters items to that value. `type_blank=1` filters to the blank group. Both optional. Giving both is a 400. They narrow `filtered` and `items` only. `total`, `with_workflow`, `without_workflow` and `by_type` stay as described |
| Unchanged | Existing keys, ordering (`ACTIVITY NAME` NOCASE, then `id`), paging, search fields, the `workflow` filter, `normalize_note` rule |

Blank test is the Overview's: empty, null or only spaces. Values are never altered, inferred or copied from `TYPE ACTIVITY2` (R-10, Requirement 4.4).

### 2.2 Route layer
`import_api/workflow_api.py::eligible_overview` reads the two new parameters with the existing `_whole`/`query.get` pattern. Validation: `type_activity` is a string of at most 255 characters (same bound as the owner field), else 400 `invalid_query` through the existing `InvalidQueryError`. `server.py` needs no new route. The docstring line and the route comment are updated.

### 2.3 Safety
Read-only connection as today (`_open`). Parameters are bound, never interpolated. No schema change, no write, no dependency (Requirement 7).

### 2.4 Backward compatibility
The Eligible Activities card on Workflows and `workflows.spec.ts` mocks read only existing keys. Added keys are ignored by them.

## 3. Frontend
### 3.1 Types and client (`ui/lib/workflows.ts`, `ui/lib/importApi.ts`)
- `EligibleOverviewRow` gains `type_activity: string | null`. `EligibleOverviewResponse` gains `by_type: { value: string | null; count: number }[]`.
- `EligibleOverviewQuery` gains optional `typeActivity?: string | null` where `null` means the blank group and `undefined` means no type filter. `eligibleOverviewQueryString` writes `type_activity` or `type_blank=1`.
- No new client method: `eligibleOverview` is reused.

### 3.2 Component `ui/components/tba/TbaWorkspace.tsx` (new)
```
TbaWorkspace
 ├─ Summary row (KpiCard x3): total, with_workflow, without_workflow  (Req 5)
 ├─ Toolbar: search, Workflow filter (all/with/without), List|Board switch (default List)
 ├─ List  : DataTable  (name, DIV, DEPT, APPS, Stage, Status, Workflow link)  (Req 3)
 ├─ Board : one column per by_type entry, cards per column  (Req 4)
 └─ Detail: existing Activity detail for the selected row  (Req 3.5)
```
Behavior:
- **State** is `view`, `q`, `workflow`, `offset`, and per Board column `offset`. Switching view keeps `q` and `workflow` (Req 4.1).
- **List** requests `eligibleOverview({ q, workflow, limit: 25, offset })`. Search, filter and paging run in the service (Req 3.3). Rows without a Workflow say so and show no Stage or Status (Req 3.2). A Workflow row links to the existing Workflows page (Req 3.4).
- **Board** first requests `eligibleOverview({ q, workflow, limit: 1 })` for `by_type`. Then each column requests its own page with its `typeActivity`. Column header: stored value (null group: `Uncategorized`) and count. Counts add up to the current result (Requirement 4.3). A column has "Show more" while `offset + items < count`. Cards show Activity name and the Workflow marker. No drag, no move, no action (Requirement 4.6). 7 columns today, so 8 requests at most on first paint.
- **Summary** uses `total`, `with_workflow`, `without_workflow` from the response, labelled as counts (Requirement 9.4). No Workload, no percentage.
- **Values** are shown as stored. Blank uses the existing blank marker. `#N/A` is shown as text (Requirement 1.3, 1.6).
- **Late responses** are dropped with the `useRef` sequence counter, one per request group, as in `EligibleActivities` (Requirement 6.2).
- **States:** `LoadingState`, `EmptyState` ("no To Be Automated Activity"), `ErrorState` with `failureOf` and `NOT_READY_HINT` for a 503 (Requirement 6).
- **Detail:** the row or card opens the stored values and provenance through the existing activity-detail call and `ActivityDetailView`. Missing provenance shows the existing "Source row not recorded" message. The exact reuse point (drawer in `ActivityExplorer` or the `CreateWorkflowPage` review step) is checked at task time; no new detail UI is built.
- The component imports nothing from `lib/prototype`, `lib/mock` or `lib/lifecycle/mockSource` (Requirement 1.1).

### 3.3 Page and nav
- `ui/app/lifecycle-pipeline/page.tsx`: render `<TbaWorkspace />` in place of `<LifecyclePipeline />`.
- `ui/lib/nav.ts` entry `lifecycle-pipeline`: `label: "To Be Automated"`, `kind: "functional"`, `dataMode: "live_read"`, `summary` and `planned` rewritten to describe the real content (R-18, Requirement 1.5). The mock banner then does not show.
- The group list entry at `nav.ts` line 155 keeps the slug.

### 3.4 Mock_Lifecycle (D5, open)
`ui/lib/lifecycle/*`, `ui/components/lifecycle/*` and `/prototype/*` stay untouched and unreferenced by the Workspace. Deleting or moving them is not part of this design and needs approval.

## 4. Field roles in the design
Input: `Category Notes` (server-side selection only), `TYPE ACTIVITY` (group key), `ACTIVITY NAME`, `APPS`. Derived: `DIV`, `DEPT` (shown as stored). Metadata: `CONCAT` (row key and detail lookup, never a filter or group), Workflow, Stage, Status. Output: the four count kinds. Nothing else is read or shown (Requirement 9).

## 5. Verification plan (for Tasks)
| Check | Method |
|---|---|
| Classification and totals (Req 2, 8.2) | Python unittest on a temporary copy or synthetic database: `total`, `with_workflow`, `without_workflow` equal direct SQL using `normalize_note` |
| Group counts (Req 4.3, 8.2) | Same test: sum of `by_type` counts equals `filtered` without a type filter; each entry equals direct `GROUP BY` on exact value; blank group equals the whitespace/null/empty count; search and Workflow filter narrow `by_type` |
| Type filter | `type_activity` returns only that exact value; `type_blank=1` returns only blank; both together returns 400; no change to `total` |
| Read-only | Database file hash unchanged after the calls; no write route added |
| Backward compatibility | Existing `workflow_db` and `import_api` tests pass unchanged |
| UI unit (vitest) | Query string for `typeActivity` (value, null, undefined); label for the null group; column counts sum; sequence guard drops a stale response |
| E2E | New spec with mocked API (as `workflows.spec.ts`) and one run against a database copy: default List, Board switch keeps filter, blank group, 503 hint, no write calls, no mock banner |
| Existing suites | Pass unchanged except expectations that name the old `lifecycle-pipeline` entry (`nav.test.ts` line 88 expects `kind` `demo`; `lifecycle.spec.ts` asserts mock content on this route). Editing those two existing tests needs your approval at Tasks (G1) |
| Static checks | `npm run typecheck`, `npm run build`, `npm test`, `python -m unittest discover -s tests` |

Reference values on the live database (2026-11-29, `requirements.md` Database verification): total 184, with Workflow 1, without 183, 7 groups summing to 184. The tests compare against SQL at run time and do not hard-code these.

## 6. Requirement coverage
| Requirement | Where |
|---|---|
| 1 Real, read-only | §2.3, §3.2 values and imports, §3.3 nav |
| 2 Classification | §1, §2.1 (same rule, same counts) |
| 3 List | §3.2 List, Detail |
| 4 Board | §2.1 `by_type`, §3.2 Board |
| 5 Summary | §3.2 Summary |
| 6 States | §3.2 States, late responses |
| 7 Constraints | §2.3, §3.4 |
| 8 Verification | §5 |
| 9 Field roles | §4 |

## 7. Risks and open points
- **Filtered Board.** With a search or Workflow filter, column counts are for the filtered result (Requirement 4.3 as amended). The summary KPIs stay unfiltered.
- **Exact grouping.** A future import with a wording variant of `TYPE ACTIVITY` creates an extra column (R-15). Today there is none among the 184.
- **Count drift.** 184 is a point-in-time value. A re-import (and D3, source authority) changes it. The UI never hard-codes a count.
- **Label assumption.** R-18 label `To Be Automated` is an assumption. One-line change.
- **Existing tests.** Two existing tests change (§5). Nothing is deleted without approval (D5).
- **Not decided here:** D3 source authority, D5 Mock_Lifecycle fate, D7 extra columns.
