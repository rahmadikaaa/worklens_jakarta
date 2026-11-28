"""Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import datetime as dt
import sys
import unittest
from pathlib import Path

from openpyxl import Workbook

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from excel_import import (  # noqa: E402
    ImportBlockedError,
    InvalidExcelError,
    ReviewRequiredError,
    build_report,
    find_exact,
    find_potential,
    import_xlsx,
    parse_xlsx,
    review_xlsx,
)
from record_id import SOURCE_COLUMNS, import_master  # noqa: E402
from test_record_id import Base, make_row, sha256  # noqa: E402

NAME_AT = SOURCE_COLUMNS.index("ACTIVITY NAME")
DEPT_AT = SOURCE_COLUMNS.index("DEPT")


class XlsxBase(Base):
    def write_xlsx(self, rows, header=SOURCE_COLUMNS, sheet="Data", extra_sheets=(), name="upload.xlsx") -> Path:
        wb = Workbook()
        ws = wb.active
        ws.title = sheet
        ws.append(list(header))
        for r in rows:
            ws.append(list(r))
        for s in extra_sheets:
            wb.create_sheet(s)
        path = self.src_dir / name
        wb.save(path)
        return path


class ParserTests(XlsxBase):
    def test_valid_file_gives_csv_shaped_rows_and_excel_row_numbers(self) -> None:
        rows = [make_row(1), make_row(2)]
        parsed = parse_xlsx(self.write_xlsx(rows))
        self.assertEqual(parsed.rows, rows)
        self.assertEqual(parsed.row_numbers, [2, 3])
        self.assertEqual(parsed.sheet_name, "Data")
        self.assertFalse(parsed.id_column_ignored)

    def test_id_column_not_required_and_ignored_when_present(self) -> None:
        rows = [make_row(1)]
        path = self.write_xlsx([["999", *r] for r in rows], header=["id", *SOURCE_COLUMNS])
        parsed = parse_xlsx(path)
        self.assertEqual(parsed.rows, rows)
        self.assertTrue(parsed.id_column_ignored)

    def test_values_are_kept_exactly_including_spaces_and_case(self) -> None:
        row = make_row(1)
        row[NAME_AT] = "  Mixed Case  "
        self.assertEqual(parse_xlsx(self.write_xlsx([row])).rows[0][NAME_AT], "  Mixed Case  ")

    def test_non_text_cells_are_flagged_not_guessed(self) -> None:
        row = make_row(1)
        row[SOURCE_COLUMNS.index("Workload")] = 12.5
        row[SOURCE_COLUMNS.index("Event Per Month")] = 4
        row[SOURCE_COLUMNS.index("Phase")] = dt.datetime(2024, 1, 2)
        parsed = parse_xlsx(self.write_xlsx([row]))
        self.assertEqual(parsed.rows[0][SOURCE_COLUMNS.index("Workload")], "12.5")
        self.assertEqual(parsed.rows[0][SOURCE_COLUMNS.index("Event Per Month")], "4")
        self.assertEqual({f.kind for f in parsed.flags}, {"number", "date"})
        self.assertEqual({f.row for f in parsed.flags}, {2})

    def test_formula_without_cached_value_is_flagged(self) -> None:
        row = make_row(1)
        row[SOURCE_COLUMNS.index("Workload")] = "=1+1"  # openpyxl writes no cached value
        parsed = parse_xlsx(self.write_xlsx([row]))
        self.assertEqual(parsed.rows[0][SOURCE_COLUMNS.index("Workload")], "")
        self.assertIn("formula_no_cached_value", {f.kind for f in parsed.flags})

    def test_blank_rows_are_reported_not_imported(self) -> None:
        parsed = parse_xlsx(self.write_xlsx([make_row(1), [None] * 37, make_row(2)]))
        self.assertEqual(parsed.row_numbers, [2, 4])
        self.assertEqual(parsed.blank_rows, [3])

    def test_sheet_selection(self) -> None:
        path = self.write_xlsx([make_row(1)], extra_sheets=("Other",))
        with self.assertRaises(InvalidExcelError):
            parse_xlsx(path)  # two sheets, none chosen
        self.assertEqual(parse_xlsx(path, "Data").sheet_name, "Data")
        with self.assertRaises(InvalidExcelError):
            parse_xlsx(path, "Missing")

    def test_bad_inputs_are_refused_safely(self) -> None:
        wrong_header = list(SOURCE_COLUMNS)
        wrong_header[3] = "APPZ"
        cases = {
            "wrong header": self.write_xlsx([make_row(1)], header=wrong_header, name="a.xlsx"),
            "missing column": self.write_xlsx([make_row(1)[:-1]], header=SOURCE_COLUMNS[:-1], name="b.xlsx"),
            "no data rows": self.write_xlsx([], name="c.xlsx"),
        }
        txt = self.src_dir / "d.xlsx"
        txt.write_text("not a zip")
        cases["corrupt"] = txt
        csv_file = self.src_dir / "e.csv"
        csv_file.write_text("x")
        cases["wrong extension"] = csv_file
        cases["missing file"] = self.src_dir / "nope.xlsx"
        for label, path in cases.items():
            with self.subTest(label), self.assertRaises(InvalidExcelError):
                parse_xlsx(path)

    def test_empty_workbook_is_refused(self) -> None:
        path = self.src_dir / "empty.xlsx"
        Workbook().save(path)
        with self.assertRaises(InvalidExcelError):
            parse_xlsx(path)


    def test_source_workbook_is_never_modified(self) -> None:
        path = self.write_xlsx([make_row(1)])
        before = sha256(path)
        review_xlsx(path)
        import_xlsx(path, None, self.db)
        self.assertEqual(sha256(path), before)


class RangeAndColumnBoundaryTests(XlsxBase):
    def rows_to(self, last_excel_row: int) -> list[list[str]]:
        """Records for Excel rows 2..last_excel_row (row n holds make_row(n))."""
        return [make_row(n) for n in range(2, last_excel_row + 1)]

    def test_data_beyond_column_ak_is_ignored_and_does_not_fail(self) -> None:
        rows = [make_row(1), make_row(2)]
        path = self.write_xlsx([[*r, None, f"pivot{i}", "x"] for i, r in enumerate(rows)],
                               header=[*SOURCE_COLUMNS, None, "Summary", "Count"])
        parsed = parse_xlsx(path)
        self.assertEqual(parsed.rows, rows)
        self.assertTrue(all(len(r) == 37 for r in parsed.rows))
        _, report = review_xlsx(path)
        self.assertTrue(report.can_import)

    def test_summary_table_far_right_never_reaches_the_database(self) -> None:
        wb = Workbook()
        ws = wb.active
        ws.title = "Data"
        ws.append(list(SOURCE_COLUMNS))
        ws.append(make_row(1))
        ws["AM2"] = "Count of ACTIVITY NAME"
        ws["BJ9"] = "stray"
        path = self.src_dir / "pivot.xlsx"
        wb.save(path)
        result, _ = import_xlsx(path, None, self.db)
        self.assertEqual(result.inserted, 1)
        self.assertEqual(self.snapshot()[0][1:], tuple(make_row(1)))

    def test_header_must_still_match_within_first_37_columns(self) -> None:
        header = list(SOURCE_COLUMNS)
        header[0], header[1] = header[1], header[0]
        with self.assertRaises(InvalidExcelError):
            parse_xlsx(self.write_xlsx([make_row(1)], header=header))

    def test_default_range_is_rows_2_to_3510(self) -> None:
        path = self.write_xlsx(self.rows_to(3515))
        parsed = parse_xlsx(path)
        self.assertEqual((parsed.start_row, parsed.end_row), (2, 3510))
        self.assertEqual((parsed.row_numbers[0], parsed.row_numbers[-1]), (2, 3510))
        self.assertEqual(len(parsed.rows), 3509)

    def test_rows_after_end_row_are_excluded_from_validation_and_import(self) -> None:
        rows = self.rows_to(3510) + [make_row(9001, ""), make_row(2)]  # rows 3511 (empty CONCAT), 3512 (exact copy of row 2)
        path = self.write_xlsx(rows)
        _, report = review_xlsx(path)
        self.assertTrue(report.can_import)
        self.assertEqual(report.total_records, 3509)
        self.assertEqual(report.empty_concat_rows, ())
        self.assertEqual(report.exact_groups, ())
        result, _ = import_xlsx(path, None, self.db)
        self.assertEqual(result.inserted, 3509)

    def test_custom_start_and_end_row_keep_original_excel_row_numbers(self) -> None:
        path = self.write_xlsx(self.rows_to(20))
        parsed = parse_xlsx(path, start_row=5, end_row=8)
        self.assertEqual(parsed.row_numbers, [5, 6, 7, 8])
        self.assertEqual(parsed.rows, [make_row(n) for n in (5, 6, 7, 8)])
        _, report = review_xlsx(path, start_row=5, end_row=8)
        self.assertEqual((report.start_row, report.end_row, report.total_records), (5, 8, 4))
        self.assertIn("Excel rows 5-8", report.to_text())
        self.assertEqual(report.to_dict()["row_range"], [5, 8])

    def test_end_row_is_an_excel_row_number_not_a_record_count(self) -> None:
        parsed = parse_xlsx(self.write_xlsx(self.rows_to(10)), end_row=4)
        self.assertEqual(parsed.row_numbers, [2, 3, 4])

    def test_empty_concat_inside_range_still_blocks_with_excel_row_number(self) -> None:
        rows = self.rows_to(6)
        rows[3] = make_row(5, "")  # Excel row 5
        _, report = review_xlsx(self.write_xlsx(rows))
        self.assertFalse(report.can_import)
        self.assertEqual(report.empty_concat_rows, (5,))

    def test_repeated_concat_only_counts_inside_range(self) -> None:
        rows = self.rows_to(6) + [make_row(2)]  # row 7 repeats row 2's CONCAT
        path = self.write_xlsx(rows)
        self.assertTrue(review_xlsx(path, end_row=6)[1].can_import)
        self.assertEqual(review_xlsx(path, end_row=7)[1].repeated_concat_groups, ((2, 7),))

    def test_potential_duplicate_inside_range_is_detected_by_excel_rows(self) -> None:
        a = make_row(1)
        b = list(a)
        b[SOURCE_COLUMNS.index("CONCAT")] = "other concat"
        b[SOURCE_COLUMNS.index("Tools")] = "x"
        rows = self.rows_to(10)
        rows[5] = a  # Excel row 7
        rows[8] = b  # Excel row 10
        _, report = review_xlsx(self.write_xlsx(rows))
        groups = [g for g in report.potential_groups if g.variants[0].excel_rows == (7,)]
        self.assertEqual([v.excel_rows for v in groups[0].variants], [(7,), (10,)])
        _, narrow = review_xlsx(self.write_xlsx(rows, name="n.xlsx"), end_row=8)
        self.assertEqual(narrow.potential_groups, ())

    def test_exact_duplicate_inside_range_blocks_import(self) -> None:
        rows = self.rows_to(6) + [make_row(3)]  # Excel row 7 equals row 3
        path = self.write_xlsx(rows)
        with self.assertRaises(ImportBlockedError) as ctx:
            import_xlsx(path, None, self.db)
        self.assertEqual(ctx.exception.report.exact_groups[0].excel_rows, (3, 7))
        self.assertFalse(self.db.exists())

    def test_non_text_and_blank_reporting_only_covers_the_range(self) -> None:
        rows = self.rows_to(5)
        rows[0][SOURCE_COLUMNS.index("Workload")] = 7  # row 2
        rows[3][SOURCE_COLUMNS.index("Workload")] = 9  # row 5
        rows.insert(2, [None] * 37)  # Excel row 4 becomes blank, record rows shift by one after it
        path = self.write_xlsx(rows)
        report = review_xlsx(path, end_row=3)[1]
        self.assertEqual(report.non_text_cells, {"number": 1})
        self.assertEqual(report.blank_rows, ())
        self.assertEqual(review_xlsx(path, end_row=4)[1].blank_rows, (4,))

    def test_bad_ranges_are_refused(self) -> None:
        path = self.write_xlsx(self.rows_to(5))
        for start, end in ((1, 5), (0, 5), (6, 4)):
            with self.subTest((start, end)), self.assertRaises(InvalidExcelError):
                parse_xlsx(path, start_row=start, end_row=end)
        with self.assertRaises(InvalidExcelError):  # nothing in range
            parse_xlsx(path, start_row=50, end_row=60)


class DetectorTests(unittest.TestCase):
    def test_exact_duplicates_use_all_37_columns_and_report_rows(self) -> None:
        a = make_row(1)
        rows = [a, make_row(2), list(a), list(a)]
        groups = find_exact("S", rows, [2, 3, 4, 5])
        self.assertEqual([(g.sheet, g.excel_rows) for g in groups], [("S", (2, 4, 5))])

    def test_one_column_difference_is_not_exact(self) -> None:
        a = make_row(1)
        b = list(a)
        b[SOURCE_COLUMNS.index("Tools")] = "other"
        self.assertEqual(find_exact("S", [a, b], [2, 3]), [])

    def test_exact_is_case_and_space_sensitive(self) -> None:
        a = make_row(1)
        b = list(a)
        b[NAME_AT] = a[NAME_AT].upper()
        self.assertEqual(find_exact("S", [a, b], [2, 3]), [])

    def test_potential_duplicate_lists_differing_columns(self) -> None:
        a = make_row(1)
        b = list(a)
        b[NAME_AT] = "  " + a[NAME_AT].upper()  # same key after trim + case-fold
        b[SOURCE_COLUMNS.index("Tools")] = "changed"
        groups = find_potential("S", [a, b], [2, 7])
        self.assertEqual(len(groups), 1)
        self.assertEqual([v.excel_rows for v in groups[0].variants], [(2,), (7,)])
        self.assertEqual({d.column for d in groups[0].differences}, {"ACTIVITY NAME", "Tools"})
        tools = next(d for d in groups[0].differences if d.column == "Tools")
        self.assertEqual(tools.values, (a[SOURCE_COLUMNS.index("Tools")], "changed"))

    def test_different_key_is_not_potential(self) -> None:
        a = make_row(1)
        b = list(a)
        b[DEPT_AT] = "other dept"
        self.assertEqual(find_potential("S", [a, b], [2, 3]), [])

    def test_exact_copies_alone_are_not_potential(self) -> None:
        a = make_row(1)
        self.assertEqual(find_potential("S", [a, list(a)], [2, 3]), [])

    def test_empty_activity_name_is_not_compared(self) -> None:
        a = make_row(1)
        a[NAME_AT] = ""
        b = list(a)
        b[SOURCE_COLUMNS.index("Tools")] = "x"
        self.assertEqual(find_potential("S", [a, b], [2, 3]), [])

    def test_detection_is_deterministic_and_does_not_change_input(self) -> None:
        a = make_row(1)
        b = list(a)
        b[SOURCE_COLUMNS.index("Tools")] = "x"
        rows = [a, b, list(a)]
        snapshot = [list(r) for r in rows]
        first = find_potential("S", rows, [2, 3, 4])
        self.assertEqual(first, find_potential("S", rows, [2, 3, 4]))
        self.assertEqual(rows, snapshot)
        self.assertEqual(first[0].variants[0].excel_rows, (2, 4))


class ReviewAndGateTests(XlsxBase):
    def test_clean_file_report(self) -> None:
        _, report = review_xlsx(self.write_xlsx([make_row(1), make_row(2)]))
        self.assertTrue(report.can_import)
        self.assertEqual(report.total_records, 2)
        self.assertIn("Total records inspected: 2", report.to_text())
        self.assertEqual(report.to_dict()["exact_duplicates"], [])

    def test_exact_duplicates_block_import_and_database_is_untouched(self) -> None:
        a = make_row(1)
        path = self.write_xlsx([a, make_row(2), list(a)], sheet="Q1")
        with self.assertRaises(ImportBlockedError) as ctx:
            import_xlsx(path, None, self.db)
        report = ctx.exception.report
        self.assertEqual([(g.sheet, g.excel_rows) for g in report.exact_groups], [("Q1", (2, 4))])
        self.assertFalse(self.db.exists())

    def test_empty_concat_row_numbers_are_excel_rows(self) -> None:
        _, report = review_xlsx(self.write_xlsx([make_row(1), make_row(2, "")]))
        self.assertFalse(report.can_import)
        self.assertEqual(report.empty_concat_rows, (3,))

    def test_potential_duplicates_need_acknowledgement_and_change_no_data(self) -> None:
        a = make_row(1)
        b = list(a)
        b[SOURCE_COLUMNS.index("CONCAT")] = "different concat"
        b[SOURCE_COLUMNS.index("Tools")] = "x"
        path = self.write_xlsx([a, b])
        _, report = review_xlsx(path)
        self.assertTrue(report.can_import)
        self.assertEqual(len(report.potential_groups), 1)
        with self.assertRaises(ReviewRequiredError):
            import_xlsx(path, None, self.db)
        self.assertFalse(self.db.exists())
        result, _ = import_xlsx(path, None, self.db, acknowledge_potential=True)
        self.assertEqual(result.inserted, 2)  # both kept, nothing merged
        self.assertEqual(len(self.snapshot()), 2)

    def test_report_json_has_sheet_rows_and_differences(self) -> None:
        a = make_row(1)
        b = list(a)
        b[SOURCE_COLUMNS.index("Tools")] = "x"
        data = review_xlsx(self.write_xlsx([a, b], sheet="S1"))[1].to_dict()
        group = data["potential_duplicates"][0]
        self.assertEqual(group["sheet"], "S1")
        self.assertEqual(group["variants"], [[2], [3]])
        self.assertEqual(group["differences"][0]["column"], "Tools")


class IntegrationTests(XlsxBase):
    def test_xlsx_and_csv_give_identical_database_results(self) -> None:
        rows = [make_row(i) for i in range(1, 6)]
        import_master(self.write_csv(rows), self.db)
        csv_state = self.snapshot()
        self.db.unlink()
        import_xlsx(self.write_xlsx(rows), None, self.db)
        self.assertEqual(self.snapshot(), csv_state)

    def test_existing_ids_kept_new_get_sqlite_ids_missing_not_deleted(self) -> None:
        import_master(self.write_csv([make_row(1), make_row(2), make_row(3)]), self.db)
        ids = {r[1 + SOURCE_COLUMNS.index("CONCAT")]: r[0] for r in self.snapshot()}
        changed = make_row(2)
        changed[SOURCE_COLUMNS.index("Tools")] = "updated"
        result, _ = import_xlsx(self.write_xlsx([changed, make_row(4), make_row(1)]), None, self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged, result.missing_from_csv), (1, 1, 1, 1))
        after = {r[1 + SOURCE_COLUMNS.index("CONCAT")]: r for r in self.snapshot()}
        self.assertEqual(after[make_row(2)[1]][0], ids[make_row(2)[1]])
        self.assertEqual(after[make_row(1)[1]][0], ids[make_row(1)[1]])
        self.assertEqual(after[make_row(3)[1]][0], ids[make_row(3)[1]])  # kept, not deleted
        self.assertEqual(after[make_row(4)[1]][0], 4)  # id generated by SQLite
        self.assertEqual(after[make_row(2)[1]][1 + SOURCE_COLUMNS.index("Tools")], "updated")

    def test_matching_stays_exact_for_excel(self) -> None:
        import_master(self.write_csv([make_row(1, "Abc")]), self.db)
        result, _ = import_xlsx(self.write_xlsx([make_row(1, "abc")]), None, self.db)
        self.assertEqual((result.inserted, result.missing_from_csv), (1, 1))

    def test_database_in_source_folder_is_refused(self) -> None:
        from record_id import DatabaseLocationError

        path = self.write_xlsx([make_row(1)])
        with self.assertRaises(DatabaseLocationError):
            import_xlsx(path, None, self.src_dir / "x.db")


if __name__ == "__main__":
    unittest.main()
