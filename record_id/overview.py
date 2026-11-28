"""Overview dashboard: read-only aggregation of the stored records (Workload & Automation Intelligence).

Nothing here changes the database, and no formula is invented:
* Workload and Workload after are the values stored in the source. They are summed as they are (the source holds
  minutes per month; hours = minutes / 60, which reproduces the reference dashboard: 3,602.0 h before, 445.7 h after).
* Workload Reduction = Workload - Workload after, as in the data dictionary section 4, and only for records that have
  BOTH values. Records missing either value are left out of every workload figure and counted in the data quality list,
  so Before - After always equals Reduction.
* The source does not say whether Workload after is an estimate or a measured result, so every saving is reported as
  an estimate. `realized` is always unavailable until the data owner provides measured values.
* Labels are only trimmed and grouped without regard to letter case ("Shell script" and "Shell Script" are one group).
  Different spellings are never merged. Raw values are not changed. Empty values are shown as "(blank)".
"""
from __future__ import annotations

from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path

from .store import InvalidQueryError, _open_read_only, _quote, _record_columns, db_path_from_env, parse_decimal

BLANK = "(blank)"
MINUTES_PER_HOUR = Decimal(60)
MAX_TOP = 50
DEFAULT_TOP = 15
FORMULA_TOLERANCE = Decimal("0.01")  # minutes; only used by the data quality consistency check

# Dimension key -> source column.
DIMENSIONS: dict[str, str] = {
    "division": "DIV",
    "department": "DEPT",
    "application": "APPS",
    "improvement_category": "Improvement Category",
    "category_notes": "Category Notes",
    "activity_type": "TYPE ACTIVITY2",
    "tool": "Tools Automation",
    "phase": "Phase",
    "team_qc": "Team QC",
}
# Source columns a global filter may use (query parameter f.<column>). Application has 100+ values and is not a filter.
FILTER_COLUMNS: tuple[str, ...] = (
    "DIV", "DEPT", "Improvement Category", "Category Notes", "TYPE ACTIVITY2", "Tools Automation", "Phase", "Team QC",
)
_READ = (
    "id", "ACTIVITY NAME", "Assessment Status", "Number Activity", "Durasi (Menit)", "Event Per Month",
    "Workload", "Durasi after", "Workload after", *DIMENSIONS.values(),
)
_RANKS = ("reduction", "before")


def _label(raw: object) -> str:
    return " ".join(str(raw if raw is not None else "").split()) or BLANK


def _hours(minutes: Decimal) -> float:
    return float(round(minutes / MINUTES_PER_HOUR, 2))


def _pct(part: Decimal, whole: Decimal) -> float | None:
    return float(round(part / whole * 100, 1)) if whole > 0 else None


class _Group:
    __slots__ = ("activities", "paired", "before", "after")

    def __init__(self) -> None:
        self.activities = 0
        self.paired = 0
        self.before = Decimal(0)
        self.after = Decimal(0)

    def add(self, before: Decimal | None, after: Decimal | None) -> None:
        self.activities += 1
        if before is not None and after is not None:
            self.paired += 1
            self.before += before
            self.after += after

    def view(self, label: str) -> dict:
        reduction = self.before - self.after
        return {
            "label": label,
            "activities": self.activities,
            "with_workload": self.paired,
            "before_hours": _hours(self.before),
            "after_hours": _hours(self.after),
            "reduction_hours": _hours(reduction),
            "reduction_pct": _pct(reduction, self.before),
        }


def _empty_overview(database_exists: bool) -> dict:
    return {"database_exists": database_exists, "total_records": 0, "in_scope": 0}


def overview(
    db_path: str | Path | None = None,
    *,
    filters: dict[str, list[str]] | None = None,
    rank: str = "reduction",
    top: int = DEFAULT_TOP,
) -> dict:
    """Aggregate the stored records. `filters` maps a source column (see FILTER_COLUMNS) to the labels to keep."""
    db_path = Path(db_path) if db_path is not None else db_path_from_env()
    if rank not in _RANKS:
        raise InvalidQueryError("rank must be reduction or before")
    if not isinstance(top, int) or not 1 <= top <= MAX_TOP:
        raise InvalidQueryError(f"top must be a whole number from 1 to {MAX_TOP}")
    wanted: dict[str, set[str]] = {}
    for column, values in (filters or {}).items():
        if column not in FILTER_COLUMNS:
            raise InvalidQueryError(f"cannot filter by {column!r}")
        wanted[column] = {_label(v).lower() for v in values}
    con = _open_read_only(db_path)
    if con is None:
        return _empty_overview(False)
    try:
        present = {c.name for c in _record_columns(con)}
        if not present:
            return _empty_overview(True)
        missing = [c for c in _READ if c not in present]
        if missing:
            raise InvalidQueryError(f"the database table has no column {missing[0]!r}")
        rows = con.execute(f"SELECT {', '.join(_quote(c) for c in _READ)} FROM record ORDER BY id").fetchall()
    finally:
        con.close()
    records = [dict(zip(_READ, r)) for r in rows]
    total_records = len(records)

    # Display label per case-insensitive key: the most frequent spelling (ties: alphabetical).
    canonical: dict[str, dict[str, str]] = {}
    variants: dict[str, dict[str, set[str]]] = {}
    for column in DIMENSIONS.values():
        counts: dict[str, Counter] = defaultdict(Counter)
        for r in records:
            text = _label(r[column])
            counts[text.lower()][text] += 1
        canonical[column] = {k: sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[0][0] for k, c in counts.items()}
        variants[column] = {k: set(c) for k, c in counts.items()}

    def key(r: dict, column: str) -> str:
        return _label(r[column]).lower()

    options = {}
    for column in FILTER_COLUMNS:
        by_count = Counter(key(r, column) for r in records)
        labels = sorted(
            (canonical[column][k] for k in by_count),
            key=lambda t: (t == BLANK, t.lower()),
        )
        options[column] = labels

    scope = [r for r in records if all(key(r, c) in keep for c, keep in wanted.items())]

    num = {c: [] for c in ("Number Activity", "Durasi (Menit)", "Event Per Month", "Workload", "Durasi after", "Workload after")}
    parsed: list[dict[str, Decimal | None]] = []
    for r in scope:
        parsed.append({c: parse_decimal(str(r[c]).strip()) if r[c] is not None else None for c in num})

    overall = _Group()
    groups: dict[str, dict[str, _Group]] = {d: defaultdict(_Group) for d in DIMENSIONS}
    done = 0
    already = Decimal(0)
    to_be = Decimal(0)
    not_possible = Decimal(0)
    candidates: list[tuple[Decimal, Decimal, Decimal, dict]] = []
    negative = 0
    unpaired = 0
    non_numeric_inputs = 0
    formula_mismatch = 0
    for r, p in zip(scope, parsed):
        before, after = p["Workload"], p["Workload after"]
        overall.add(before, after)
        for dim, column in DIMENSIONS.items():
            groups[dim][key(r, column)].add(before, after)
        if str(r["Assessment Status"] or "").strip().lower() == "done":
            done += 1
        if before is None or after is None:
            unpaired += 1
        else:
            reduction = before - after
            if reduction < 0:
                negative += 1
            note = key(r, "Category Notes")
            if note == "already automation":
                already += reduction
            elif note == "to be automated":
                to_be += reduction
            elif note == "not possible automate":
                not_possible += reduction
            candidates.append((reduction, before, after, r))
        for column in ("Number Activity", "Durasi (Menit)", "Event Per Month"):
            raw = str(r[column] or "").strip()
            if raw and parse_decimal(raw) is None:
                non_numeric_inputs += 1
                break
        n, d, e, d2 = p["Number Activity"], p["Durasi (Menit)"], p["Event Per Month"], p["Durasi after"]
        if None not in (n, d, e, before) and abs(n * d * e - before) > FORMULA_TOLERANCE:
            formula_mismatch += 1
        elif None not in (n, d2, e, after) and abs(n * d2 * e - after) > FORMULA_TOLERANCE:
            formula_mismatch += 1

    in_scope = len(scope)
    reduction_total = overall.before - overall.after
    breakdowns = {
        dim: sorted(
            (g.view(canonical[DIMENSIONS[dim]][k]) for k, g in by_key.items()),
            key=lambda v: (-v["before_hours"], v["label"].lower()),
        )
        for dim, by_key in groups.items()
    }

    index = 0 if rank == "reduction" else 1  # position in the candidate tuple
    candidates.sort(key=lambda c: (-c[index], c[3]["id"]))
    top_rows = [
        {
            "id": r["id"],
            "activity": _label(r["ACTIVITY NAME"]),
            "application": canonical["APPS"][key(r, "APPS")],
            "department": canonical["DEPT"][key(r, "DEPT")],
            "improvement_category": canonical["Improvement Category"][key(r, "Improvement Category")],
            "category_notes": canonical["Category Notes"][key(r, "Category Notes")],
            "tool": canonical["Tools Automation"][key(r, "Tools Automation")],
            "before_hours": _hours(before),
            "after_hours": _hours(after),
            "reduction_hours": _hours(reduction),
        }
        for reduction, before, after, r in candidates[:top]
    ]

    quality: list[dict] = []

    def check(check_id: str, label: str, count: int, detail: str, severity: str = "warning") -> None:
        quality.append(
            {"id": check_id, "label": label, "count": count, "of": in_scope, "detail": detail,
             "severity": "ok" if count == 0 else severity}
        )

    check("workload_pair", "Missing Workload or Workload after", unpaired,
          "Left out of every workload figure on this page. Activity counts still include them.")
    check("non_numeric_inputs", "Number, duration or frequency is not a plain number", non_numeric_inputs,
          'Examples in the source: "30 menit", "N/A", "Quarterly". Workload is not recalculated from them.')
    check("formula_mismatch", "Stored workload differs from Number x Duration x Frequency", formula_mismatch,
          "Consistency check against the data dictionary hypothesis (section 4). The page uses the stored values.")
    check("negative_reduction", "Workload after is higher than Workload", negative,
          "Kept in the totals. Listed here for investigation, not treated as errors.", "warning")
    for dim, column in DIMENSIONS.items():
        missing = sum(1 for r in scope if key(r, column) in (BLANK.lower(), "#n/a"))
        check(f"missing_{dim}", f"{column} is blank or #N/A", missing, "Shown as its own group in the charts.")
    merged = [
        (column, sorted(vs))
        for column in DIMENSIONS.values()
        for vs in variants[column].values()
        if len(vs) > 1
    ]
    quality.append(
        {
            "id": "case_variants",
            "label": "Labels that differ only by letter case (grouped together)",
            "count": len(merged),
            "of": None,
            "detail": "; ".join(f"{column}: {' / '.join(vs)}" for column, vs in merged) or "None.",
            "severity": "ok" if not merged else "info",
        }
    )

    return {
        "database_exists": True,
        "total_records": total_records,
        "in_scope": in_scope,
        "filters": {c: sorted(v) for c, v in (filters or {}).items()},
        "filter_options": options,
        "basis": {
            "unit": "Source workload values are minutes per month. Shown as hours (minutes / 60).",
            "reduction": "Workload minus Workload after, only for activities that have both values.",
            "savings": "estimated",
        },
        "kpis": {
            "total_activities": in_scope,
            "assessment_done": done,
            "assessment_completion_pct": _pct(Decimal(done), Decimal(in_scope)),
            "with_workload": overall.paired,
            "without_workload": unpaired,
            "before_hours": _hours(overall.before),
            "after_hours": _hours(overall.after),
            "reduction_hours": _hours(reduction_total),
            "reduction_pct": _pct(reduction_total, overall.before),
        },
        "savings": {
            "estimated_hours": _hours(reduction_total),
            "estimated_pct": _pct(reduction_total, overall.before),
            "realized_available": False,
            "realized_hours": None,
            "already_automation_hours": _hours(already),
            "to_be_automated_hours": _hours(to_be),
            "not_possible_automate_hours": _hours(not_possible),
        },
        "breakdowns": breakdowns,
        "top_activities": {"rank": rank, "items": top_rows},
        "data_quality": quality,
    }
