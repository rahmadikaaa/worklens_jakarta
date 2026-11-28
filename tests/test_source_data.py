"""Source Data viewer: read-only record access in record_id and the /api/records endpoints.
Generated data and temporary databases only. Run: python -m unittest discover -s tests -v"""
from __future__ import annotations

import hashlib
import sqlite3
import sys
import unittest
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from record_id import (  # noqa: E402
    MAX_PAGE_SIZE,
    SOURCE_COLUMNS,
    InvalidQueryError,
    get_record,
    import_master,
    import_rows,
    list_records,
)
from test_import_api import ApiBase, set_cols  # noqa: E402
from test_record_id import Base, make_row  # noqa: E402

AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}


class StoreBase(Base):
    def seed(self, rows) -> None:
        import_master(self.write_csv(rows), self.db)

    def fingerprint(self) -> tuple:
        return hashlib.sha256(self.db.read_bytes()).hexdigest(), self.db.stat().st_mtime_ns


class ListRecordsTests(StoreBase):
    def test_total_and_columns_come_from_the_database(self) -> None:
        self.seed([make_row(i) for i in range(1, 8)])
        page = list_records(self.db)
        self.assertEqual((page.database_exists, page.total, page.filtered, len(page.items)), (True, 7, 7, 7))
        self.assertEqual([c.name for c in page.columns], ["id", *SOURCE_COLUMNS])
        self.assertEqual(list(page.items[0]), ["id", *SOURCE_COLUMNS])
        self.assertEqual(page.items[0]["CONCAT"], make_row(1)[AT["CONCAT"]])

    def test_pagination_defaults_limits_and_offsets(self) -> None:
        self.seed([make_row(i) for i in range(1, 121)])
        first = list_records(self.db)
        self.assertEqual((first.limit, first.offset, len(first.items)), (50, 0, 50))
        self.assertEqual([r["id"] for r in first.items][:2], [1, 2])
        third = list_records(self.db, limit=50, offset=100)
        self.assertEqual([r["id"] for r in third.items], list(range(101, 121)))
        self.assertEqual(third.total, 120)
        self.assertEqual(list_records(self.db, offset=500).items, [])
        self.assertEqual(len(list_records(self.db, limit=MAX_PAGE_SIZE).items), 120)
        pages = [r["id"] for off in range(0, 120, 25) for r in list_records(self.db, limit=25, offset=off).items]
        self.assertEqual(pages, list(range(1, 121)))  # no gaps, no overlaps

    def test_bad_paging_values_are_rejected(self) -> None:
        self.seed([make_row(1)])
        for kwargs in ({"limit": 0}, {"limit": MAX_PAGE_SIZE + 1}, {"limit": -5}, {"offset": -1}, {"direction": "up"}, {"search": "x" * 201}):
            with self.subTest(kwargs), self.assertRaises(InvalidQueryError):
                list_records(self.db, **kwargs)

    def test_search_is_case_insensitive_across_every_column(self) -> None:
        self.seed([set_cols_row(1, {"Tools": "Splunk Enterprise"}), set_cols_row(2, {"Phase": "phase 2"}), make_row(3)])
        self.assertEqual([r["id"] for r in list_records(self.db, search="SPLUNK").items], [1])
        self.assertEqual([r["id"] for r in list_records(self.db, search="  Phase 2 ").items], [2])
        self.assertEqual(list_records(self.db, search="splunk").filtered, 1)
        self.assertEqual(list_records(self.db, search="splunk").total, 3)  # total is never the filtered count
        self.assertEqual(list_records(self.db, search="no such text anywhere").items, [])

    def test_search_treats_wildcards_and_sql_as_plain_text(self) -> None:
        self.seed([set_cols_row(1, {"Tools": "100% sure"}), set_cols_row(2, {"Tools": "a_b"}), make_row(3)])
        self.assertEqual([r["id"] for r in list_records(self.db, search="100%").items], [1])
        self.assertEqual([r["id"] for r in list_records(self.db, search="a_b").items], [2])
        self.assertEqual(list_records(self.db, search="%").filtered, 1)
        evil = "'; DROP TABLE record; --"
        self.assertEqual(list_records(self.db, search=evil).filtered, 0)
        self.assertEqual(list_records(self.db).total, 3)

    def test_column_filters_combine_with_search(self) -> None:
        rows = [set_cols_row(i, {"APPS": "Alpha" if i % 2 else "Beta", "Tools": "x" if i < 5 else "y"}) for i in range(1, 9)]
        self.seed(rows)
        self.assertEqual([r["id"] for r in list_records(self.db, filters={"APPS": "alpha"}).items], [1, 3, 5, 7])
        both = list_records(self.db, filters={"APPS": "alpha", "Tools": "y"})
        self.assertEqual([r["id"] for r in both.items], [5, 7])
        self.assertEqual([r["id"] for r in list_records(self.db, search="beta", filters={"Tools": "x"}).items], [2, 4])
        with self.assertRaises(InvalidQueryError):
            list_records(self.db, filters={"NoSuchColumn": "x"})
        with self.assertRaises(InvalidQueryError):
            list_records(self.db, filters={'APPS" OR 1=1 --': "x"})

    def test_sorting_text_is_case_insensitive_with_id_as_tiebreak(self) -> None:
        self.seed([set_cols_row(1, {"APPS": "banana"}), set_cols_row(2, {"APPS": "Apple"}), set_cols_row(3, {"APPS": "cherry"}), set_cols_row(4, {"APPS": "apple"})])
        self.assertEqual([r["id"] for r in list_records(self.db, sort="APPS").items], [2, 4, 1, 3])
        self.assertEqual([r["id"] for r in list_records(self.db, sort="APPS", direction="desc").items], [3, 1, 2, 4])
        self.assertEqual([r["id"] for r in list_records(self.db, sort="id", direction="desc").items], [4, 3, 2, 1])

    def test_sorting_measurement_columns_is_by_numeric_value_with_empties_last(self) -> None:
        values = ["10", "9", "1,5", "", "2.25", "100"]
        self.seed([set_cols_row(i + 1, {"Workload": v}) for i, v in enumerate(values)])
        asc = [r["Workload"] for r in list_records(self.db, sort="Workload").items]
        self.assertEqual(asc, ["1,5", "2.25", "9", "10", "100", ""])
        desc = [r["Workload"] for r in list_records(self.db, sort="Workload", direction="desc").items]
        self.assertEqual(desc, ["100", "10", "9", "2.25", "1,5", ""])
        self.assertTrue(next(c for c in list_records(self.db).columns if c.name == "Workload").numeric)
        self.assertFalse(next(c for c in list_records(self.db).columns if c.name == "Tools").numeric)

    def test_empty_values_come_last_in_both_directions(self) -> None:
        values = ["", "pear", "  ", "Apple", "zebra", ""]
        self.seed([set_cols_row(i + 1, {"Tools": v}) for i, v in enumerate(values)])
        asc = [r["Tools"] for r in list_records(self.db, sort="Tools").items]
        self.assertEqual([v.strip() for v in asc], ["Apple", "pear", "zebra", "", "", ""])
        desc = [r["Tools"] for r in list_records(self.db, sort="Tools", direction="desc").items]
        self.assertEqual([v.strip() for v in desc], ["zebra", "pear", "Apple", "", "", ""])
        self.assertEqual([r["id"] for r in list_records(self.db, sort="Tools").items][-3:], [1, 3, 6])  # empties keep id order

    def test_spaces_at_the_start_or_end_do_not_decide_the_order(self) -> None:
        self.seed([set_cols_row(1, {"APPS": "  zulu"}), set_cols_row(2, {"APPS": "alpha"}), set_cols_row(3, {"APPS": " Bravo "})])
        self.assertEqual([r["id"] for r in list_records(self.db, sort="APPS").items], [2, 3, 1])
        self.assertEqual([r["APPS"] for r in list_records(self.db, sort="APPS").items][0], "alpha")  # shown exactly as stored

    def test_text_in_a_measurement_column_sorts_after_the_numbers_and_before_empties(self) -> None:
        values = ["N/A", "30", "120 menit", "", "5,5", "Quarterly", "-2", "30/31", "1.5"]
        self.seed([set_cols_row(i + 1, {"Event Per Month": v}) for i, v in enumerate(values)])
        asc = [r["Event Per Month"] for r in list_records(self.db, sort="Event Per Month").items]
        self.assertEqual(asc, ["-2", "1.5", "5,5", "30", "120 menit", "30/31", "N/A", "Quarterly", ""])
        desc = [r["Event Per Month"] for r in list_records(self.db, sort="Event Per Month", direction="desc").items]
        self.assertEqual(desc[:4], ["30", "5,5", "1.5", "-2"])  # numbers by value, highest first
        self.assertEqual(desc[-1], "")  # empty still last

    def test_a_lone_sign_or_dot_is_not_a_number(self) -> None:
        values = ["-", ".", "2", "1"]
        self.seed([set_cols_row(i + 1, {"Workload": v}) for i, v in enumerate(values)])
        self.assertEqual([r["Workload"] for r in list_records(self.db, sort="Workload").items], ["1", "2", "-", "."])

    def test_sorting_does_not_lose_or_repeat_rows_across_pages(self) -> None:
        values = ["", "b", "a", "", "c", "b", "  ", "a"] * 6
        self.seed([set_cols_row(i + 1, {"Tools": v}) for i, v in enumerate(values)])
        for direction in ("asc", "desc"):
            ids = [r["id"] for off in range(0, 48, 10) for r in list_records(self.db, sort="Tools", direction=direction, limit=10, offset=off).items]
            self.assertEqual(sorted(ids), list(range(1, 49)))
    def test_sort_column_is_whitelisted_against_the_real_table(self) -> None:
        self.seed([make_row(1)])
        for bad in ("nope", "id; DROP TABLE record", 'Tools" --', "", "ID "):
            with self.subTest(bad), self.assertRaises(InvalidQueryError):
                list_records(self.db, sort=bad)
        self.assertEqual(list_records(self.db).total, 1)

    def test_detail_by_id(self) -> None:
        self.seed([make_row(1), make_row(2)])
        found = get_record(2, self.db)
        self.assertEqual(found["id"], 2)
        self.assertEqual(found["CONCAT"], make_row(2)[AT["CONCAT"]])
        self.assertEqual(len(found), 1 + len(SOURCE_COLUMNS))
        self.assertIsNone(get_record(999, self.db))

    def test_reading_never_changes_the_database(self) -> None:
        self.seed([make_row(i) for i in range(1, 30)])
        before = self.fingerprint()
        list_records(self.db)
        list_records(self.db, search="v1", sort="APPS", direction="desc", filters={"Tools": "v"})
        get_record(3, self.db)
        self.assertEqual(self.fingerprint(), before)

    def test_missing_database_or_table_gives_an_empty_page_and_creates_nothing(self) -> None:
        page = list_records(self.db)
        self.assertEqual((page.database_exists, page.total, page.items, page.columns), (False, 0, [], []))
        self.assertIsNone(get_record(1, self.db))
        self.assertFalse(self.db.exists())
        self.db.parent.mkdir(parents=True)
        sqlite3.connect(self.db).close()  # an empty SQLite file without the table
        page = list_records(self.db)
        self.assertEqual((page.database_exists, page.total, page.columns), (True, 0, []))

    def test_new_records_updates_and_schema_changes_show_without_code_changes(self) -> None:
        self.seed([set_cols_row(1, {"Tools": "old"}), make_row(2)])
        self.assertEqual(list_records(self.db).total, 2)
        import_rows([set_cols_row(1, {"Tools": "new value"}), make_row(2), make_row(3)], self.db)
        page = list_records(self.db)
        self.assertEqual(page.total, 3)  # new record appears
        self.assertEqual(page.items[0]["Tools"], "new value")  # update appears
        con = sqlite3.connect(self.db)  # a later migration adds a column
        con.execute('ALTER TABLE record ADD COLUMN "Migrated Field" TEXT NOT NULL DEFAULT \'m\'')
        con.execute('UPDATE record SET "Migrated Field" = \'special\' WHERE id = 2')
        con.commit()
        con.close()
        page = list_records(self.db, sort="Migrated Field", direction="desc")
        self.assertIn("Migrated Field", [c.name for c in page.columns])
        self.assertEqual(page.items[0]["id"], 2)
        self.assertEqual([r["id"] for r in list_records(self.db, filters={"Migrated Field": "spec"}).items], [2])
        self.assertEqual([r["id"] for r in list_records(self.db, search="special").items], [2])
        self.assertEqual(get_record(2, self.db)["Migrated Field"], "special")


def set_cols_row(seed: int, values: dict[str, object]) -> list:
    row = make_row(seed)
    for name, value in values.items():
        row[AT[name]] = value
    return row


class RecordsApiTests(ApiBase):
    def get(self, path: str):
        return self.call("GET", path)

    def seed(self, rows) -> None:
        import_master(self.write_csv(rows), self.db)

    def test_list_returns_total_columns_items_and_paging(self) -> None:
        self.seed([make_row(i) for i in range(1, 61)])
        status, body = self.get("/api/records")
        self.assertEqual(status, 200)
        self.assertEqual((body["total"], body["filtered"], body["limit"], body["offset"], len(body["items"])), (60, 60, 50, 0, 50))
        self.assertEqual([c["name"] for c in body["columns"]], ["id", *SOURCE_COLUMNS])
        self.assertEqual(body["sort"], {"column": "id", "direction": "asc"})
        status, page2 = self.get("/api/records?limit=50&offset=50")
        self.assertEqual((status, [r["id"] for r in page2["items"]][0], len(page2["items"])), (200, 51, 10))

    def test_search_filter_and_sort_parameters(self) -> None:
        self.seed([set_cols_row(i, {"APPS": "Alpha" if i < 4 else "Beta", "Workload": str(i)}) for i in range(1, 7)])
        _, body = self.get("/api/records?q=alpha")
        self.assertEqual((body["total"], body["filtered"]), (6, 3))
        _, body = self.get(f"/api/records?{quote('f.APPS')}=beta&sort=Workload&dir=desc")
        self.assertEqual([r["id"] for r in body["items"]], [6, 5, 4])
        _, body = self.get("/api/records?f.Tools=" + quote("v1c"))
        self.assertEqual(body["filtered"], 1)

    def test_bad_requests_get_a_400_without_internals(self) -> None:
        self.seed([make_row(1)])
        for query in ("limit=0", "limit=201", "limit=abc", "offset=-1", "sort=nope", "dir=sideways", "f.Nope=x", "q=" + "x" * 201):
            with self.subTest(query):
                status, body = self.get(f"/api/records?{query}")
                self.assertEqual((status, body["error"]["code"]), (400, "invalid_request"))
                self.assertNotIn("Traceback", str(body))

    def test_detail_endpoint(self) -> None:
        self.seed([make_row(1), make_row(2)])
        status, body = self.get("/api/records/2")
        self.assertEqual((status, body["record"]["id"], body["record"]["CONCAT"]), (200, 2, make_row(2)[AT["CONCAT"]]))
        for bad in ("999", "abc", "-1", "1;DROP", "9" * 40):
            with self.subTest(bad):
                self.assertEqual(self.get(f"/api/records/{bad}")[0], 404)

    def test_reading_through_the_api_never_changes_the_database(self) -> None:
        self.seed([make_row(i) for i in range(1, 20)])
        before = self.db_fingerprint()
        for path in ("/api/records", "/api/records?q=v1&sort=APPS&dir=desc", "/api/records/3", "/api/records?limit=200&offset=10"):
            self.get(path)
        self.assertEqual(self.db_fingerprint(), before)

    def test_unsafe_methods_on_records_are_not_routes(self) -> None:
        self.seed([make_row(1)])
        for method in ("POST", "DELETE"):
            status, _ = self.call(method, "/api/records", b"{}" if method == "POST" else None)
            self.assertEqual(status, 404)
        self.assertEqual(self.get("/api/records")[1]["total"], 1)

    def test_origin_rules_apply_to_reads(self) -> None:
        self.seed([make_row(1)])
        self.assertEqual(self.call("GET", "/api/records", None, {"Origin": "http://evil.example"})[0], 403)

    def test_an_import_through_the_workflow_shows_up_in_the_viewer(self) -> None:
        self.seed([set_cols_row(1, {"Tools": "before"}), make_row(2)])
        self.assertEqual(self.get("/api/records")[1]["total"], 2)
        up = self.upload([set_cols_row(1, {"Tools": "after"}), make_row(2), make_row(3), make_row(4)])
        token = self.confirm(up)[1]["confirmation_token"]
        status, job = self.post_json("/api/imports", {"confirmation_token": token})
        self.assertEqual((status, job["status"], job["inserted"], job["updated"]), (200, "COMPLETED", 2, 1))
        _, body = self.get("/api/records")
        self.assertEqual(body["total"], 4)  # total comes from the database, not from a stored number
        self.assertEqual([r["id"] for r in body["items"]], [1, 2, 3, 4])
        self.assertEqual(body["items"][0]["Tools"], "after")
        _, found = self.get(f"/api/records?q={quote(make_row(4)[AT['CONCAT']])}")
        self.assertEqual(found["filtered"], 1)


class RecordsApiWithoutDatabaseTests(ApiBase):
    db_configured = False

    def test_records_say_why_when_no_database_is_configured(self) -> None:
        status, body = self.call("GET", "/api/records")
        self.assertEqual((status, body["error"]["code"]), (503, "database_not_configured"))
        self.assertEqual(self.call("GET", "/api/records/1")[0], 503)

    def test_a_configured_database_that_does_not_exist_yet_gives_an_empty_list(self) -> None:
        self.service._db_override = self.db  # configured, no file yet
        status, body = self.call("GET", "/api/records")
        self.assertEqual((status, body["total"], body["items"], body["database_exists"]), (200, 0, [], False))
        self.assertFalse(self.db.exists())


if __name__ == "__main__":
    unittest.main()
