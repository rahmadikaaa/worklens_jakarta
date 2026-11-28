"""Duplicate detection before the import engine. Pure functions; nothing is merged, changed or removed.

Exact duplicate: all 37 source values identical (exact string comparison, no normalisation).
  The database `id` is never part of the comparison.

Potential duplicate (deterministic, explainable): rows with different values that share this key:
  DIV, DEPT, APPS, TYPE ACTIVITY (exact) and ACTIVITY NAME (trimmed, case-folded; for comparison only).
  Rows with an empty ACTIVITY NAME are not compared. Rows that are exact duplicates of each other count as
  one variant; a group needs at least two different variants. The columns where variants differ are listed.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass

from record_id import SOURCE_COLUMNS

KEY_COLUMNS: tuple[str, ...] = ("DIV", "DEPT", "APPS", "TYPE ACTIVITY")
NAME_COLUMN = "ACTIVITY NAME"
_KEY_AT = [SOURCE_COLUMNS.index(c) for c in KEY_COLUMNS]
_NAME_AT = SOURCE_COLUMNS.index(NAME_COLUMN)


@dataclass(frozen=True)
class ExactGroup:
    sheet: str
    excel_rows: tuple[int, ...]


@dataclass(frozen=True)
class Variant:
    excel_rows: tuple[int, ...]  # rows that carry exactly these values


@dataclass(frozen=True)
class ColumnDifference:
    column: str
    values: tuple[str, ...]  # one value per variant, same order as PotentialGroup.variants


@dataclass(frozen=True)
class PotentialGroup:
    sheet: str
    key: tuple[str, ...]
    variants: tuple[Variant, ...]
    differences: tuple[ColumnDifference, ...]


def find_exact(sheet: str, rows: list[list[str]], row_numbers: list[int]) -> list[ExactGroup]:
    seen: dict[tuple[str, ...], list[int]] = defaultdict(list)
    for row, number in zip(rows, row_numbers):
        seen[tuple(row)].append(number)
    return [ExactGroup(sheet, tuple(n)) for n in seen.values() if len(n) > 1]


def find_potential(sheet: str, rows: list[list[str]], row_numbers: list[int]) -> list[PotentialGroup]:
    buckets: dict[tuple[str, ...], dict[tuple[str, ...], list[int]]] = defaultdict(lambda: defaultdict(list))
    for row, number in zip(rows, row_numbers):
        name = row[_NAME_AT].strip().casefold()
        if not name:
            continue
        key = (*(row[i] for i in _KEY_AT), name)
        buckets[key][tuple(row)].append(number)
    groups: list[PotentialGroup] = []
    for key, variants in buckets.items():
        if len(variants) < 2:
            continue
        values = list(variants.keys())
        diffs = tuple(
            ColumnDifference(column, tuple(v[i] for v in values))
            for i, column in enumerate(SOURCE_COLUMNS)
            if len({v[i] for v in values}) > 1
        )
        groups.append(PotentialGroup(sheet, key, tuple(Variant(tuple(n)) for n in variants.values()), diffs))
    return groups
