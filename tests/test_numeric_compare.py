"""Type-aware numeric comparison. Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import sqlite3
import sys
import unittest
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from excel_import import import_xlsx  # noqa: E402
from record_id import (  # noqa: E402
    NUMERIC_COLUMNS,
    SOURCE_COLUMNS,
    import_master,
    import_rows,
    merge_row,
    parse_decimal,
    values_equivalent,
)
from test_excel_import import XlsxBase  # noqa: E402
from test_record_id import make_row  # noqa: E402

AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}
WL = "Workload"
EVENT = "Event Per Month"


def with_values(seed: int, values: dict[str, str]) -> list[str]:
    row = make_row(seed)
    for name, value in values.items():
        row[AT[name]] = value
    return row


class ColumnListTests(unittest.TestCase):
    def test_numeric_columns_are_exactly_the_six_workload_measurement_columns(self) -> None:
        self.assertEqual(
            NUMERIC_COLUMNS,
            {"Number Activity", "Durasi (Menit)", "Event Per Month", "Workload", "Durasi after", "Workload after"},
        )
        self.assertTrue(NUMERIC_COLUMNS <= set(SOURCE_COLUMNS))

    def test_identifier_code_category_and_text_columns_are_not_numeric(self) -> None:
        for name in ("CONCAT", "DIV", "APP PRIORITY", "Link IDP", "Status", "Phase", "Additional Notes",
                     "New Improvement Category Fixed", "Category Notes", "ACTIVITY NAME", "Tools"):
            self.assertNotIn(name, NUMERIC_COLUMNS)


class ParseDecimalTests(unittest.TestCase):
    def test_comma_and_point_give_the_same_exact_value(self) -> None:
        self.assertEqual(parse_decimal("1,5"), Decimal("1.5"))
        self.assertEqual(parse_decimal("1.5"), Decimal("1.5"))
        self.assertEqual(parse_decimal("-0,25"), Decimal("-0.25"))
        self.assertEqual(parse_decimal("3"), Decimal("3"))

    def test_full_precision_is_kept(self) -> None:
        self.assertEqual(str(parse_decimal("1.6666666666666665")), "1.6666666666666665")
        self.assertNotEqual(parse_decimal("0,333333333"), parse_decimal("0.3333333333333333"))

    def test_anything_that_is_not_a_plain_number_is_none(self) -> None:
        for text in ("", " ", "abc", "1,5x", " 1,5", "1,5 ", "1e3", "+1", "1,234.5", "1.234,5", "1,2,3", ".5", "5.",
                     "--1", "1 000", "NaN", "#N/A"):
            with self.subTest(text):
                self.assertIsNone(parse_decimal(text))


class EquivalenceTests(unittest.TestCase):
    wl, tools = AT[WL], AT["Tools"]

    def test_confirmed_business_rules(self) -> None:
        self.assertTrue(values_equivalent(self.wl, "1,5", "1.5"))
        self.assertFalse(values_equivalent(self.wl, "1,5", "2.0"))
        self.assertTrue(values_equivalent(self.wl, "0,333333333", "0.333333333"))
        self.assertTrue(values_equivalent(self.wl, "1.6666666666666665", "1.6666666666666665"))

    def test_no_rounding_and_no_tolerance(self) -> None:
        self.assertFalse(values_equivalent(self.wl, "1,6666667", "1.6666666666666665"))
        self.assertFalse(values_equivalent(self.wl, "0.1", "0.10000000000000001"))
        self.assertFalse(values_equivalent(self.wl, "1.5", "1.50000001"))

    def test_trailing_zeros_negative_and_zero(self) -> None:
        self.assertTrue(values_equivalent(self.wl, "1,50", "1.5"))
        self.assertTrue(values_equivalent(self.wl, "2", "2.0"))
        self.assertTrue(values_equivalent(self.wl, "-1,5", "-1.5"))
        self.assertFalse(values_equivalent(self.wl, "-1,5", "1.5"))
        for zero in ("0", "0,0", "0.0", "-0", "0.000"):
            self.assertTrue(values_equivalent(self.wl, "0", zero), zero)
        self.assertFalse(values_equivalent(self.wl, "0", "0,001"))

    def test_empty_values_are_exact(self) -> None:
        self.assertTrue(values_equivalent(self.wl, "", ""))
        self.assertFalse(values_equivalent(self.wl, "", "0"))
        self.assertFalse(values_equivalent(self.wl, "0", ""))

    def test_invalid_numeric_strings_fall_back_to_exact_text(self) -> None:
        self.assertTrue(values_equivalent(self.wl, "abc", "abc"))
        self.assertFalse(values_equivalent(self.wl, "abc", "1.5"))
        self.assertFalse(values_equivalent(self.wl, "1,5x", "1.5x"))
        self.assertFalse(values_equivalent(self.wl, "1e3", "1000"))
        self.assertFalse(values_equivalent(self.wl, "1,234.5", "1234,5"))  # thousands separators are not interpreted
        self.assertFalse(values_equivalent(self.wl, " 1,5", "1.5"))
        self.assertFalse(values_equivalent(self.wl, "#N/A", "1.5"))

    def test_text_columns_stay_exact(self) -> None:
        self.assertFalse(values_equivalent(self.tools, "1,5", "1.5"))
        self.assertFalse(values_equivalent(self.tools, "Abc", "abc"))
        self.assertFalse(values_equivalent(self.tools, "a ", "a"))
        self.assertTrue(values_equivalent(self.tools, "1,5", "1,5"))
        self.assertFalse(values_equivalent(AT["CONCAT"], "1,5", "1.5"))
        self.assertFalse(values_equivalent(AT["Additional Notes"], "1,5", "1.5"))
        self.assertFalse(values_equivalent(AT["New Improvement Category Fixed"], "1", "1.0"))

    def test_merge_row_keeps_stored_text_only_where_equivalent(self) -> None:
        stored = with_values(1, {WL: "1,5", EVENT: "2", "Tools": "a"})
        incoming = with_values(1, {WL: "1.5", EVENT: "3", "Tools": "b"})
        merged = merge_row(stored, incoming)
        self.assertEqual(merged[AT[WL]], "1,5")  # equivalent: representation kept
        self.assertEqual(merged[AT[EVENT]], "3")  # changed: replaced
        self.assertEqual(merged[AT["Tools"]], "b")


class ImportBehaviourTests(XlsxBase):
    def seed(self, rows) -> None:
        import_master(self.write_csv(rows), self.db)

    def record(self, concat: str) -> tuple:
        return self.by_concat(concat)

    def test_equivalent_numbers_are_unchanged_and_not_rewritten(self) -> None:
        self.seed([with_values(1, {WL: "1,5", EVENT: "0,333333333"})])
        before = self.snapshot()
        result = import_rows([with_values(1, {WL: "1.5", EVENT: "0.333333333"})], self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged), (0, 0, 1))
        self.assertEqual(self.snapshot(), before)

    def test_different_number_is_an_update_and_only_that_column_changes(self) -> None:
        self.seed([with_values(1, {WL: "1,5"})])
        before = self.record(make_row(1)[1])
        result = import_rows([with_values(1, {WL: "2.0"})], self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged), (0, 1, 0))
        after = self.record(make_row(1)[1])
        diff = [SOURCE_COLUMNS[i - 1] for i in range(1, len(after)) if after[i] != before[i]]
        self.assertEqual(diff, [WL])
        self.assertEqual(after[1 + AT[WL]], "2.0")

    def test_precision_is_never_rounded(self) -> None:
        self.seed([with_values(1, {EVENT: "0,333333333"})])
        result = import_rows([with_values(1, {EVENT: "0.3333333333333333"})], self.db)
        self.assertEqual(result.updated, 1)
        self.assertEqual(self.record(make_row(1)[1])[1 + AT[EVENT]], "0.3333333333333333")  # stored as received

    def test_exact_same_long_float_is_unchanged(self) -> None:
        self.seed([with_values(1, {WL: "1.6666666666666665"})])
        self.assertEqual(import_rows([with_values(1, {WL: "1.6666666666666665"})], self.db).unchanged, 1)

    def test_negative_zero_and_empty_values(self) -> None:
        rows = [with_values(1, {WL: "-1,5"}), with_values(2, {WL: "0"}), with_values(3, {WL: ""}), with_values(4, {WL: "0"})]
        self.seed(rows)
        incoming = [with_values(1, {WL: "-1.5"}), with_values(2, {WL: "0.0"}), with_values(3, {WL: ""}), with_values(4, {WL: ""})]
        result = import_rows(incoming, self.db)
        self.assertEqual((result.updated, result.unchanged), (1, 3))  # only 4 ("0" -> empty) is real
        self.assertEqual(self.record(make_row(4)[1])[1 + AT[WL]], "")
        self.assertEqual(self.record(make_row(2)[1])[1 + AT[WL]], "0")  # representation kept

    def test_invalid_numeric_text_is_compared_exactly_and_kept(self) -> None:
        self.seed([with_values(1, {WL: "abc"}), with_values(2, {WL: "#N/A"})])
        result = import_rows([with_values(1, {WL: "abc"}), with_values(2, {WL: "1.5"})], self.db)
        self.assertEqual((result.updated, result.unchanged), (1, 1))
        self.assertEqual(self.record(make_row(1)[1])[1 + AT[WL]], "abc")

    def test_text_columns_remain_exact_comparisons(self) -> None:
        self.seed([with_values(1, {"Tools": "1,5", "Additional Notes": "1"})])
        result = import_rows([with_values(1, {"Tools": "1.5", "Additional Notes": "1.0"})], self.db)
        self.assertEqual(result.updated, 1)
        after = self.record(make_row(1)[1])
        self.assertEqual((after[1 + AT["Tools"]], after[1 + AT["Additional Notes"]]), ("1.5", "1.0"))

    def test_other_column_update_keeps_equivalent_numeric_text(self) -> None:
        self.seed([with_values(1, {WL: "1,5", EVENT: "2", "Tools": "a"})])
        result = import_rows([with_values(1, {WL: "1.5", EVENT: "3", "Tools": "b"})], self.db)
        self.assertEqual(result.updated, 1)
        after = self.record(make_row(1)[1])
        self.assertEqual((after[1 + AT[WL]], after[1 + AT[EVENT]], after[1 + AT["Tools"]]), ("1,5", "3", "b"))

    def test_concat_matching_stays_exact_even_when_it_looks_numeric(self) -> None:
        a = with_values(1, {"CONCAT": "1,5"})
        self.seed([a])
        result = import_rows([with_values(1, {"CONCAT": "1.5"})], self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged, result.missing_from_csv), (1, 0, 0, 1))
        self.assertEqual(len(self.snapshot()), 2)

    def test_ids_new_ids_and_missing_records(self) -> None:
        self.seed([with_values(1, {WL: "1,5"}), with_values(2, {WL: "2"}), with_values(3, {WL: "3"})])
        ids = {r[1 + AT["CONCAT"]]: r[0] for r in self.snapshot()}
        incoming = [with_values(2, {WL: "9"}), with_values(1, {WL: "1.5"}), with_values(4, {WL: "4"})]
        result = import_rows(incoming, self.db)
        self.assertEqual((result.inserted, result.updated, result.unchanged, result.missing_from_csv), (1, 1, 1, 1))
        after = {r[1 + AT["CONCAT"]]: r for r in self.snapshot()}
        for i in (1, 2, 3):
            self.assertEqual(after[make_row(i)[1]][0], ids[make_row(i)[1]])  # ids kept, record 3 not deleted
        self.assertEqual(after[make_row(4)[1]][0], 4)  # generated by SQLite

    def test_rollback_after_numeric_aware_updates(self) -> None:
        self.seed([with_values(i, {WL: "1,5"}) for i in range(1, 6)])
        before = self.snapshot()
        con = sqlite3.connect(self.db)
        con.execute(f"CREATE TRIGGER boom BEFORE INSERT ON record WHEN NEW.\"CONCAT\" = '{make_row(9)[1]}' "
                    "BEGIN SELECT RAISE(ABORT, 'simulated failure'); END")
        con.commit()
        con.close()
        incoming = [with_values(1, {WL: "2"}), with_values(2, {WL: "1.5"}), with_values(9, {WL: "5"})]
        with self.assertRaises(sqlite3.IntegrityError):
            import_rows(incoming, self.db)
        self.assertEqual(self.snapshot(), before)

    def test_csv_and_excel_give_the_same_outcome(self) -> None:
        base = [with_values(1, {WL: "1,5", EVENT: "0,333333333"}), with_values(2, {WL: "2,0"}), with_values(3, {WL: "7"})]
        csv_incoming = [with_values(1, {WL: "1,5", EVENT: "0,333333333"}), with_values(2, {WL: "2,5"}), with_values(3, {WL: "7,0"})]
        xlsx_incoming = [with_values(1, {WL: 1.5, EVENT: 0.333333333}), with_values(2, {WL: 2.5}), with_values(3, {WL: 7})]
        outcomes = []
        for kind in ("csv", "xlsx"):
            self.db = self.db_dir / f"{kind}.db"
            self.seed(base)
            if kind == "csv":
                result = import_master(self.write_csv(csv_incoming), self.db)
            else:
                result, _ = import_xlsx(self.write_xlsx(xlsx_incoming), None, self.db)
            outcomes.append(((result.inserted, result.updated, result.unchanged), self.snapshot()))
        self.assertEqual(outcomes[0][0], (0, 1, 2))
        self.assertEqual(outcomes[1][0], (0, 1, 2))
        # row 1 and 3 keep their stored text; row 2 changed value is stored as received (text differs by source)
        for _, snap in outcomes:
            by = {r[1 + AT["CONCAT"]]: r for r in snap}
            self.assertEqual(by[make_row(1)[1]][1 + AT[WL]], "1,5")
            self.assertEqual(by[make_row(3)[1]][1 + AT[WL]], "7")


if __name__ == "__main__":
    unittest.main()
