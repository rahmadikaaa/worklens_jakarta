"""Activity provenance migration over temporary databases (synthetic data only).
Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from activity_db import ActivityMigrationError, migrate  # noqa: E402
from record_id import SOURCE_COLUMNS, import_rows  # noqa: E402

AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}
NEW_TABLES = ("activity_source", "source_nonactivity_row", "source_workbook")
SHA = "a" * 64


def row(seed: int) -> list[str]:
    r = [f"v{seed}c{i}" for i in range(len(SOURCE_COLUMNS))]
    r[AT["CONCAT"]] = f"act-{seed}"
    r[AT["ACTIVITY NAME"]] = f"Activity {seed}"
    return r


class Base(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name) / "t.db"
        import_rows([row(1), row(2), row(3)], self.db)

    def sql(self, statement: str, params: tuple = ()) -> list[tuple]:
        con = sqlite3.connect(self.db)
        con.execute("PRAGMA foreign_keys = ON")
        try:
            rows = con.execute(statement, params).fetchall()
            con.commit()
            return rows
        finally:
            con.close()

    def master(self) -> list[str]:
        return [n for (n,) in self.sql("SELECT name FROM sqlite_master ORDER BY name")]


class MigrationTests(Base):
    def test_creates_tables_once_then_nothing(self) -> None:
        self.assertEqual(migrate(self.db).tables_created, NEW_TABLES)
        for table in NEW_TABLES:
            self.assertEqual(self.sql(f"SELECT COUNT(*) FROM {table}")[0][0], 0)
        schema = self.master()
        self.assertEqual(migrate(self.db).tables_created, ())
        self.assertEqual(self.master(), schema)

    def test_record_columns_and_rows_are_unchanged(self) -> None:
        cols = self.sql("PRAGMA table_info(record)")
        rows = self.sql("SELECT * FROM record ORDER BY id")
        migrate(self.db)
        migrate(self.db)
        self.assertEqual(self.sql("PRAGMA table_info(record)"), cols)
        self.assertEqual(self.sql("SELECT * FROM record ORDER BY id"), rows)

    def test_missing_record_table_leaves_nothing(self) -> None:
        empty = self.db.parent / "empty.db"
        sqlite3.connect(empty).close()
        with self.assertRaises(ActivityMigrationError):
            migrate(empty)
        con = sqlite3.connect(empty)
        try:
            self.assertEqual(con.execute("SELECT name FROM sqlite_master").fetchall(), [])
        finally:
            con.close()

    def test_missing_database_file(self) -> None:
        with self.assertRaises(ActivityMigrationError):
            migrate(self.db.parent / "nope.db")
        self.assertFalse((self.db.parent / "nope.db").exists())


class ConstraintTests(Base):
    def setUp(self) -> None:
        super().setUp()
        migrate(self.db)
        self.sql("INSERT INTO source_workbook (file_name, sha256, sheet_name) VALUES ('f.xlsx', ?, 'S')", (SHA,))
        self.rid = self.sql("SELECT id FROM record ORDER BY id")[0][0]
        self.rid2 = self.sql("SELECT id FROM record ORDER BY id")[1][0]

    def test_unique_source_id_and_source_row(self) -> None:
        self.sql("INSERT INTO activity_source (record_id, source_id, source_row) VALUES (?, 1, 5)", (self.rid,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql("INSERT INTO activity_source (record_id, source_id, source_row) VALUES (?, 1, 5)", (self.rid2,))
        self.sql("INSERT INTO activity_source (record_id, source_id, source_row) VALUES (?, 1, 6)", (self.rid2,))

    def test_foreign_keys_hold(self) -> None:
        with self.assertRaises(sqlite3.IntegrityError):  # unknown record
            self.sql("INSERT INTO activity_source (record_id, source_id, source_row) VALUES (9999, 1, 5)")
        with self.assertRaises(sqlite3.IntegrityError):  # unknown workbook
            self.sql("INSERT INTO activity_source (record_id, source_id, source_row) VALUES (?, 9, 5)", (self.rid,))
        with self.assertRaises(sqlite3.IntegrityError):  # unknown workbook, non-activity row
            self.sql("INSERT INTO source_nonactivity_row VALUES (9, 5, 'other', '{}')")
        self.sql("INSERT INTO activity_source (record_id, source_id, source_row) VALUES (?, 1, 5)", (self.rid,))
        with self.assertRaises(sqlite3.IntegrityError):  # a record with provenance cannot be deleted
            self.sql("DELETE FROM record WHERE id = ?", (self.rid,))
        with self.assertRaises(sqlite3.IntegrityError):  # a workbook with rows cannot be deleted
            self.sql("DELETE FROM source_workbook WHERE source_id = 1")

    def test_check_constraints(self) -> None:
        for statement in (
            "INSERT INTO activity_source (record_id, source_id, source_row) VALUES (%d, 1, 1)" % self.rid,
            "INSERT INTO source_nonactivity_row VALUES (1, 1, 'other', '{}')",
            "INSERT INTO source_nonactivity_row VALUES (1, 5, 'bogus', '{}')",
            "INSERT INTO source_workbook (file_name, sha256, sheet_name) VALUES ('g.xlsx', 'short', 'S')",
        ):
            with self.assertRaises(sqlite3.IntegrityError, msg=statement):
                self.sql(statement)


def make(seed: int, **cols: str) -> list[str]:
    """A synthetic row with every column blank except CONCAT, ACTIVITY NAME and the given overrides."""
    r = [""] * len(SOURCE_COLUMNS)
    r[AT["CONCAT"]] = f"key-{seed}"
    r[AT["ACTIVITY NAME"]] = f"name-{seed}"
    for k, v in cols.items():
        r[AT[k.replace("_", " ")]] = v
    return r


class QueryBase(unittest.TestCase):
    def build(self, rows: list[list[str]], provenance: dict[int, int] | None = None) -> Path:
        """Temp DB with `rows`. `provenance` maps 1-based row position to Excel row (tables created only then)."""
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        db = Path(tmp.name) / "q.db"
        import_rows(rows, db)
        if provenance is not None:
            migrate(db)
            con = sqlite3.connect(db)
            try:
                con.execute("INSERT INTO source_workbook (file_name, sha256, sheet_name) VALUES ('f.xlsx', ?, 'Sheet')", (SHA,))
                ids = [i for (i,) in con.execute("SELECT id FROM record ORDER BY id")]
                for pos, excel_row in provenance.items():
                    con.execute(
                        "INSERT INTO activity_source (record_id, source_id, source_row) VALUES (?, 1, ?)",
                        (ids[pos - 1], excel_row),
                    )
                con.commit()
            finally:
                con.close()
        return db


class SearchTests(QueryBase):
    def test_each_search_field_matches_only_its_row(self) -> None:
        from activity_db.queries import SEARCH_COLUMNS, list_activities

        rows = []
        for n, column in enumerate(SEARCH_COLUMNS, start=1):
            rows.append(make(n, **{column: f"ZQTOKEN{n}"}))
        db = self.build(rows)
        for n, column in enumerate(SEARCH_COLUMNS, start=1):
            with self.subTest(column=column):
                page = list_activities(db, search=f"zqtoken{n}")
                self.assertEqual(page["filtered"], 1)
                self.assertEqual([i["id"] for i in page["items"]], [n])

    def test_value_only_in_other_columns_does_not_match(self) -> None:
        from activity_db.queries import list_activities

        db = self.build([
            make(1, Link_Confluence="https://example.invalid/ZQONLY"),
            make(2, Additional_Notes="note ZQONLY"),
            make(3, Status="ZQONLY"),
        ])
        self.assertEqual(list_activities(db, search="zqonly")["filtered"], 0)

    def test_case_and_surrounding_spaces_are_ignored(self) -> None:
        from activity_db.queries import list_activities

        db = self.build([make(1, APPS="Alpha Beta"), make(2, APPS="other")])
        for text in ("alpha beta", "ALPHA BETA", "  Alpha Beta \t", "pha b"):
            with self.subTest(text=text):
                self.assertEqual([i["id"] for i in list_activities(db, search=text)["items"]], [1])
        self.assertEqual(list_activities(db, search="   ")["filtered"], 2)  # spaces only: no search

    def test_search_longer_than_200_is_invalid(self) -> None:
        from activity_db.queries import list_activities
        from record_id import InvalidQueryError

        db = self.build([make(1)])
        with self.assertRaises(InvalidQueryError):
            list_activities(db, search="x" * 201)
        list_activities(db, search="x" * 200)


class FilterTests(QueryBase):
    def setUp(self) -> None:
        self.db = self.build([
            make(1, DIV="IT", Status="Take Out"),
            make(2, DIV="IT", Status="Takeout"),
            make(3, DIV="OPS", Status="Take out"),
            make(4, DIV="OPS", Status=""),
            make(5, DIV="OPS", Status="   "),
            make(6, DIV="", Status="Take Out"),
        ])

    def ids(self, **kw) -> list[int]:
        from activity_db.queries import list_activities

        return sorted(i["id"] for i in list_activities(self.db, **kw)["items"])

    def test_or_within_key_and_across_keys(self) -> None:
        self.assertEqual(self.ids(filters={"div": ["IT", "OPS"]}), [1, 2, 3, 4, 5])
        self.assertEqual(self.ids(filters={"div": ["IT", "OPS"], "status": ["Take Out"]}), [1])
        self.assertEqual(self.ids(filters={"div": ["OPS"], "status": ["Take Out", "Take out"]}), [3])
        self.assertEqual(self.ids(filters={"div": ["IT"], "status": ["Take out"]}), [])

    def test_blank_value_selects_blank_and_whitespace_rows(self) -> None:
        self.assertEqual(self.ids(filters={"status": [""]}), [4, 5])
        self.assertEqual(self.ids(filters={"status": ["", "Takeout"]}), [2, 4, 5])
        self.assertEqual(self.ids(filters={"div": [""]}), [6])

    def test_unknown_key_is_invalid(self) -> None:
        from record_id import InvalidQueryError

        with self.assertRaises(InvalidQueryError):
            self.ids(filters={"concat": ["x"]})

    def test_case_variants_stay_separate_and_counts_sum_to_total(self) -> None:
        from activity_db.queries import BLANK_LABEL, FILTER_COLUMNS, get_filter_options

        opts = get_filter_options(self.db)
        by_key = {f["key"]: f for f in opts["fields"]}
        self.assertEqual(set(by_key), set(FILTER_COLUMNS))
        status = {o["value"]: o["count"] for o in by_key["status"]["options"]}
        self.assertEqual(status, {"Take Out": 2, "Takeout": 1, "Take out": 1, "": 2})
        blank = [o for o in by_key["status"]["options"] if o["value"] == ""]
        self.assertEqual(blank[0]["label"], BLANK_LABEL)
        self.assertEqual(len(blank), 1)
        for key, field in by_key.items():
            self.assertEqual(sum(o["count"] for o in field["options"]), 6, key)
        counts = [o["count"] for o in by_key["status"]["options"]]
        self.assertEqual(counts, sorted(counts, reverse=True))


class UnreviewedAndKpiTests(QueryBase):
    def setUp(self) -> None:
        self.db = self.build([
            make(1),                                                       # all three blank: unreviewed
            make(2, Assessment_Status="   ", Status="  ", Category_Notes=" "),  # spaces only: unreviewed
            make(3, Assessment_Status="Done"),                             # blank Status, Done: reviewed
            make(4, Status="In Progress"),                                 # blank Category Notes, Status set
            make(5, Category_Notes="To Be Automated"),                     # only Category Notes set
            make(6, Assessment_Status="Done", Status="Closed", Category_Notes="x"),
        ])

    def test_unreviewed_rule_on_edge_rows(self) -> None:
        from activity_db.queries import list_activities

        page = list_activities(self.db)
        flags = {i["id"]: i["unreviewed"] for i in page["items"]}
        self.assertEqual(flags, {1: True, 2: True, 3: False, 4: False, 5: False, 6: False})
        self.assertEqual(page["kpis"]["unreviewed"], 2)
        yes = sorted(i["id"] for i in list_activities(self.db, unreviewed=True)["items"])
        no = sorted(i["id"] for i in list_activities(self.db, unreviewed=False)["items"])
        self.assertEqual((yes, no), ([1, 2], [3, 4, 5, 6]))

    def test_filter_options_report_unreviewed_split(self) -> None:
        from activity_db.queries import get_filter_options

        self.assertEqual(get_filter_options(self.db)["unreviewed"], {"yes": 2, "no": 4})

    def test_kpis_equal_list_totals(self) -> None:
        from activity_db.queries import list_activities

        page = list_activities(self.db)
        self.assertEqual(page["kpis"], {"activities": 6, "matching": 6, "unreviewed": 2, "assessment_done": 2})
        self.assertEqual((page["total"], page["filtered"]), (6, 6))
        narrowed = list_activities(self.db, filters={"assessment_status": ["Done"]}, limit=1)
        self.assertEqual(narrowed["filtered"], narrowed["kpis"]["matching"])
        self.assertEqual(narrowed["filtered"], 2)
        self.assertEqual(narrowed["kpis"]["activities"], 6)
        self.assertEqual(narrowed["kpis"]["assessment_done"], 2)
        self.assertEqual(narrowed["kpis"]["unreviewed"], 0)
        self.assertEqual(len(narrowed["items"]), 1)  # paging does not change the KPI
        searched = list_activities(self.db, search="name-1")
        self.assertEqual((searched["filtered"], searched["kpis"]["unreviewed"]), (1, 1))

    def test_assessment_done_is_the_exact_text(self) -> None:
        from activity_db.queries import list_activities

        db = self.build([make(1, Assessment_Status="Done"), make(2, Assessment_Status="done"), make(3, Assessment_Status=" Done ")])
        self.assertEqual(list_activities(db)["kpis"]["assessment_done"], 2)  # trimmed, case-sensitive


class SortAndPagingTests(QueryBase):
    def setUp(self) -> None:
        self.db = self.build(
            [make(1, DEPT="b"), make(2, DEPT=""), make(3, DEPT="A"), make(4, DEPT="   "), make(5, DEPT="c"), make(6, DEPT="a"), make(7, DEPT="b")],
            provenance={1: 40, 3: 10, 5: 30, 7: 20},
        )

    def test_blanks_sort_last_both_ways(self) -> None:
        from activity_db.queries import list_activities

        for direction in ("asc", "desc"):
            items = list_activities(self.db, sort="dept", direction=direction)["items"]
            depts = [i["dept"].strip() for i in items]
            self.assertEqual(depts[-2:], ["", ""], direction)
            self.assertNotIn("", depts[:-2])
        asc = [i["dept"].lower() for i in list_activities(self.db, sort="dept")["items"][:5]]
        self.assertEqual(asc, sorted(asc))

    def test_source_row_sort_puts_rows_without_provenance_last_both_ways(self) -> None:
        from activity_db.queries import list_activities

        asc = [i["source_row"] for i in list_activities(self.db, sort="source_row", direction="asc")["items"]]
        desc = [i["source_row"] for i in list_activities(self.db, sort="source_row", direction="desc")["items"]]
        self.assertEqual(asc, [10, 20, 30, 40, None, None, None])
        self.assertEqual(desc, [40, 30, 20, 10, None, None, None])

    def test_paging_does_not_overlap_or_skip(self) -> None:
        from activity_db.queries import list_activities

        for sort in ("dept", "source_row", "status", "unreviewed"):
            for direction in ("asc", "desc"):
                seen: list[int] = []
                for offset in range(0, 7, 2):
                    seen += [i["id"] for i in list_activities(self.db, limit=2, offset=offset, sort=sort, direction=direction)["items"]]
                full = [i["id"] for i in list_activities(self.db, limit=200, sort=sort, direction=direction)["items"]]
                self.assertEqual(seen, full, (sort, direction))
                self.assertEqual(sorted(seen), list(range(1, 8)))

    def test_bad_arguments_are_invalid(self) -> None:
        from activity_db.queries import list_activities
        from record_id import InvalidQueryError

        for kw in ({"sort": "id"}, {"sort": "DEPT"}, {"direction": "up"}, {"limit": 0}, {"limit": 201}, {"offset": -1}):
            with self.subTest(kw=kw), self.assertRaises(InvalidQueryError):
                list_activities(self.db, **kw)


class ProvenanceTests(QueryBase):
    def test_missing_provenance_tables_still_work(self) -> None:
        from activity_db.queries import get_activity, get_filter_options, list_activities

        db = self.build([make(1), make(2)])
        con = sqlite3.connect(db)
        try:
            names = {n for (n,) in con.execute("SELECT name FROM sqlite_master")}
        finally:
            con.close()
        self.assertFalse(names & set(NEW_TABLES))
        page = list_activities(db, sort="source_row")
        self.assertEqual([i["source_row"] for i in page["items"]], [None, None])
        self.assertEqual([i["id"] for i in page["items"]], [1, 2])
        self.assertEqual(page["provenance"], {"with": 0, "without": 2})
        self.assertEqual(page["non_activity_rows"], {"recorded": False, "count": None})
        self.assertEqual(get_activity(1, db)["source"], None)
        self.assertEqual(get_filter_options(db)["unreviewed"], {"yes": 2, "no": 0})

    def test_provenance_counts_and_nonactivity_count(self) -> None:
        from activity_db.queries import list_activities

        db = self.build([make(1), make(2), make(3)], provenance={1: 2, 3: 4})
        page = list_activities(db)
        self.assertEqual(page["provenance"], {"with": 2, "without": 1})
        self.assertEqual(page["non_activity_rows"], {"recorded": False, "count": None})  # empty table: not recorded
        con = sqlite3.connect(db)
        con.execute("INSERT INTO source_nonactivity_row VALUES (1, 9, 'link_only', '{}')")
        con.commit()
        con.close()
        self.assertEqual(list_activities(db)["non_activity_rows"], {"recorded": True, "count": 1})
        self.assertEqual(list_activities(db)["total"], 3)  # never counted as an Activity

    def test_missing_database_gives_empty_page(self) -> None:
        from activity_db.queries import get_activity, list_activities

        gone = Path(tempfile.gettempdir()) / "worklens-no-such.db"
        self.assertFalse(gone.exists())
        self.assertFalse(list_activities(gone)["database_exists"])
        self.assertIsNone(get_activity(1, gone))
        self.assertFalse(gone.exists())


class GetActivityTests(QueryBase):
    def test_shape_values_source_and_formula_labels(self) -> None:
        from activity_db.queries import FORMULA_LABEL, get_activity

        db = self.build([make(1, DEPT="d", Workload="#N/A", Status="s"), make(2)], provenance={1: 7})
        result = get_activity(1, db)
        self.assertEqual(set(result), {"activity", "source"})
        act = result["activity"]
        self.assertEqual(set(act), {"id", "values", "unreviewed", "formula_labels"})
        self.assertEqual(act["id"], 1)
        self.assertEqual(set(act["values"]), set(SOURCE_COLUMNS))
        self.assertEqual(act["values"]["Workload"], "#N/A")
        self.assertEqual(act["values"]["CONCAT"], "key-1")
        self.assertEqual(act["values"]["APPS"], "")
        self.assertFalse(act["unreviewed"])
        self.assertEqual(act["formula_labels"]["Workload"], FORMULA_LABEL)
        self.assertNotIn("ACTIVITY NAME", act["formula_labels"])
        self.assertEqual(result["source"], {"file_name": "f.xlsx", "sha256": SHA, "sheet_name": "Sheet", "source_row": 7})
        second = get_activity(2, db)
        self.assertIsNone(second["source"])
        self.assertTrue(second["activity"]["unreviewed"])

    def test_not_found(self) -> None:
        from activity_db.queries import get_activity

        db = self.build([make(1)])
        for bad in (999, 0, -1, "1", None, True):
            self.assertIsNone(get_activity(bad, db), bad)


class ReadOnlyTests(QueryBase):
    def test_query_only_blocks_writes(self) -> None:
        from activity_db.queries import _open

        db = self.build([make(1)], provenance={1: 2})
        con = _open(db)
        try:
            self.assertEqual(con.execute("PRAGMA query_only").fetchone()[0], 1)
            for statement in ("DELETE FROM record", "UPDATE record SET DEPT = 'x'", "DROP TABLE activity_source"):
                with self.subTest(statement=statement), self.assertRaises(sqlite3.OperationalError):
                    con.execute(statement)
        finally:
            con.close()
        check = sqlite3.connect(db)
        try:
            self.assertEqual(check.execute("SELECT COUNT(*) FROM record").fetchone()[0], 1)
        finally:
            check.close()

    def test_queries_leave_the_database_bytes_unchanged(self) -> None:
        from activity_db.queries import get_activity, get_filter_options, list_activities

        db = self.build([make(1, DEPT="a"), make(2)], provenance={1: 2})
        before = db.read_bytes()
        list_activities(db, search="a", filters={"dept": ["a"]})
        get_filter_options(db)
        get_activity(1, db)
        self.assertEqual(db.read_bytes(), before)


class RandomisedEquivalenceTests(QueryBase):
    """Properties 1 and 2 against a plain-Python oracle. Seed is printed on failure."""

    ITERATIONS = 120
    SEED = 20261128

    def test_search_and_filters_match_oracle(self) -> None:
        import random

        from activity_db.queries import FILTER_COLUMNS, SEARCH_COLUMNS, list_activities

        rng = random.Random(self.SEED)
        words = ["alpha", "Beta", "GAMMA", "delta", "x1", "Take Out", "Takeout", ""]
        fvals = ["A", "a", "B", "", "  ", "C c"]
        for it in range(self.ITERATIONS):
            n = rng.randint(1, 12)
            rows = []
            for k in range(1, n + 1):
                cols = {c: rng.choice(words) for c in SEARCH_COLUMNS if c != "CONCAT"}
                cols.update({c: rng.choice(fvals) for c in FILTER_COLUMNS.values() if c not in SEARCH_COLUMNS})
                cols["DEPT"] = rng.choice(fvals + words)
                cols["DIV"] = rng.choice(fvals)
                cols["Link Confluence"] = rng.choice(words)
                cols["Additional Notes"] = rng.choice(words)
                rows.append(make(k, **cols))
                rows[-1][AT["CONCAT"]] = f"{rng.choice(words)}-{k}"
            db = self.build(rows)
            text = rng.choice(["", " ", "alpha", " BETA ", "gamma", "x", "take", "-3", "zzz"])
            filters: dict[str, list[str]] = {}
            for key, col in FILTER_COLUMNS.items():
                if rng.random() < 0.35:
                    filters[key] = rng.sample(fvals + ["Take Out"], rng.randint(1, 3))

            def matches(r: list[str]) -> bool:
                needle = text.strip().lower()
                if needle and not any(needle in r[AT[c]].lower() for c in SEARCH_COLUMNS):
                    return False
                for key, vals in filters.items():
                    stored = r[AT[FILTER_COLUMNS[key]]]
                    ok = False
                    for v in vals:
                        if (v.strip() == "" and stored.strip() == "") or (v.strip() != "" and stored == v):
                            ok = True
                    if not ok:
                        return False
                return True

            expected = sorted(i for i, r in enumerate(rows, start=1) if matches(r))
            page = list_activities(db, search=text, filters=filters, limit=200)
            got = sorted(i["id"] for i in page["items"])
            msg = f"seed={self.SEED} iteration={it} search={text!r} filters={filters!r}"
            self.assertEqual(got, expected, msg)
            self.assertEqual(page["filtered"], len(expected), msg)
            self.assertEqual(page["kpis"]["matching"], len(expected), msg)


if __name__ == "__main__":
    unittest.main()
