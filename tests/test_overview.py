"""Overview aggregation (record_id.overview) and GET /api/overview. Generated data and temporary databases only.
Run from the repository root: python -m unittest discover -s tests -v"""
from __future__ import annotations

import hashlib
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from record_id import InvalidQueryError, SOURCE_COLUMNS, import_master, overview  # noqa: E402
from test_import_api import ORIGIN, ApiBase  # noqa: E402
from test_record_id import Base, make_row  # noqa: E402

AT = {name: i for i, name in enumerate(SOURCE_COLUMNS)}


def row(seed: int, **cols: str) -> list[str]:
    values = {
        "DIV": "IT A", "DEPT": "D1", "APPS": "App1", "Improvement Category": "Automation", "Category Notes": "Already Automation",
        "TYPE ACTIVITY2": "Alert & Incident", "Tools Automation": "Shell script", "Phase": "Phase 1", "Team QC": "QC1",
        "Assessment Status": "Done", "Number Activity": "1", "Durasi (Menit)": "10", "Event Per Month": "6",
        "Workload": "60", "Durasi after": "1", "Workload after": "6",
    }
    values.update({k.replace("_", " ") if k not in AT else k: v for k, v in cols.items()})
    r = make_row(seed)
    for name, value in values.items():
        r[AT[name]] = value
    return r


def col(**kw: str) -> dict[str, str]:
    return kw


class OverviewBase(Base):
    def seed(self, rows) -> None:
        import_master(self.write_csv(rows), self.db)

    def fingerprint(self) -> str:
        return hashlib.sha256(self.db.read_bytes()).hexdigest()


class OverviewTests(OverviewBase):
    def setUp(self) -> None:
        super().setUp()
        self.seed(
            [
                row(1),  # 60 -> 6 min : reduction 54
                row(2, **{"DIV": "IT B", "DEPT": "D2", "Workload": "120", "Workload after": "30", "Tools Automation": "Shell Script"}),
                row(3, **{"Workload": "", "Workload after": "", "Assessment Status": "", "Category Notes": "To Be Automated"}),
                row(4, **{"Workload": "0", "Workload after": "0", "Improvement Category": "", "Number Activity": "N/A"}),
                row(5, **{"Workload": "10", "Workload after": "40", "Category Notes": "To be automated"}),
            ]
        )

    def test_kpis_use_stored_values_and_only_activities_with_both_numbers(self) -> None:
        k = overview(self.db)["kpis"]
        self.assertEqual(k["total_activities"], 5)
        self.assertEqual(k["with_workload"], 4)
        self.assertEqual(k["without_workload"], 1)
        # minutes: before 60+120+0+10 = 190, after 6+30+0+40 = 76
        self.assertEqual(k["before_hours"], round(190 / 60, 2))
        self.assertEqual(k["after_hours"], round(76 / 60, 2))
        self.assertEqual(k["reduction_hours"], round(114 / 60, 2))
        self.assertEqual(k["reduction_pct"], 60.0)
        self.assertEqual(k["assessment_done"], 4)
        self.assertEqual(k["assessment_completion_pct"], 80.0)

    def test_savings_are_estimates_and_realized_is_unavailable(self) -> None:
        s = overview(self.db)["savings"]
        self.assertFalse(s["realized_available"])
        self.assertIsNone(s["realized_hours"])
        self.assertEqual(s["estimated_hours"], round(114 / 60, 2))
        self.assertEqual(s["already_automation_hours"], round((54 + 90) / 60, 2))
        self.assertEqual(s["to_be_automated_hours"], round(-30 / 60, 2))  # case variants are one group
        self.assertEqual(s["not_possible_automate_hours"], 0)

    def test_breakdowns_group_case_insensitively_and_keep_blank_visible(self) -> None:
        b = overview(self.db)["breakdowns"]
        tools = {g["label"]: g for g in b["tool"]}
        self.assertEqual(sum(g["activities"] for g in b["tool"]), 5)
        self.assertEqual(len(tools), 1)  # "Shell script" and "Shell Script" are one group
        self.assertEqual(next(iter(tools.values()))["activities"], 5)
        self.assertEqual({g["label"] for g in b["improvement_category"]}, {"Automation", "(blank)"})
        self.assertEqual({g["label"] for g in b["division"]}, {"IT A", "IT B"})
        for dim, groups in b.items():
            self.assertEqual(sum(g["activities"] for g in groups), 5, dim)
            self.assertAlmostEqual(sum(g["reduction_hours"] for g in groups), 1.9, places=1, msg=dim)

    def test_filters_narrow_every_figure(self) -> None:
        data = overview(self.db, filters={"DIV": ["IT B"]})
        self.assertEqual((data["total_records"], data["in_scope"]), (5, 1))
        self.assertEqual(data["kpis"]["total_activities"], 1)
        self.assertEqual(data["kpis"]["reduction_hours"], round(90 / 60, 2))
        for groups in data["breakdowns"].values():
            self.assertEqual(sum(g["activities"] for g in groups), 1)
        self.assertEqual([r["id"] for r in data["top_activities"]["items"]], [2])
        # options always describe the whole table so a filter can be changed again
        self.assertEqual(data["filter_options"]["DIV"], ["IT A", "IT B"])
        blank = overview(self.db, filters={"Improvement Category": ["(blank)"]})
        self.assertEqual(blank["in_scope"], 1)
        both = overview(self.db, filters={"DIV": ["IT A"], "Category Notes": ["to be automated"]})
        self.assertEqual(both["in_scope"], 2)

    def test_top_activities_rank_by_reduction_or_before(self) -> None:
        by_reduction = overview(self.db)["top_activities"]["items"]
        self.assertEqual([r["id"] for r in by_reduction], [2, 1, 4, 5])
        self.assertEqual(by_reduction[0]["reduction_hours"], round(90 / 60, 2))
        by_before = overview(self.db, rank="before")["top_activities"]["items"]
        self.assertEqual([r["id"] for r in by_before][:2], [2, 1])
        self.assertEqual(len(overview(self.db, top=2)["top_activities"]["items"]), 2)

    def test_data_quality_counts(self) -> None:
        q = {c["id"]: c for c in overview(self.db)["data_quality"]}
        self.assertEqual(q["workload_pair"]["count"], 1)
        self.assertEqual(q["non_numeric_inputs"]["count"], 1)
        self.assertEqual(q["negative_reduction"]["count"], 1)
        self.assertEqual(q["missing_improvement_category"]["count"], 1)
        self.assertEqual(q["missing_division"]["severity"], "ok")
        self.assertEqual(q["case_variants"]["count"], 2)  # Category Notes and Tools Automation
        self.assertTrue(all(c["of"] in (5, None) for c in q.values()))

    def test_invalid_requests_are_rejected_and_nothing_is_written(self) -> None:
        before = self.fingerprint()
        with self.assertRaises(InvalidQueryError):
            overview(self.db, filters={"Workload": ["1"]})
        with self.assertRaises(InvalidQueryError):
            overview(self.db, rank="nope")
        with self.assertRaises(InvalidQueryError):
            overview(self.db, top=0)
        overview(self.db)
        self.assertEqual(self.fingerprint(), before)

    def test_missing_or_empty_database_gives_zero_not_an_error(self) -> None:
        data = overview(self.db.parent / "none.db")
        self.assertEqual((data["database_exists"], data["in_scope"]), (False, 0))


class OverviewApiTests(ApiBase):
    def setUp(self) -> None:
        super().setUp()
        import_master(self.write_csv([row(1), row(2, **{"DIV": "IT B", "Workload": "120", "Workload after": "30"})]), self.db)

    def test_endpoint_returns_filtered_figures(self) -> None:
        status, body = self.call("GET", "/api/overview")
        self.assertEqual(status, 200)
        self.assertEqual(body["kpis"]["total_activities"], 2)
        status, body = self.call("GET", "/api/overview?f.DIV=IT%20B&rank=before&top=1")
        self.assertEqual(status, 200)
        self.assertEqual(body["kpis"]["total_activities"], 1)
        self.assertEqual(body["top_activities"]["rank"], "before")

    def test_endpoint_rejects_unknown_filter_column_and_bad_numbers(self) -> None:
        self.assertEqual(self.call("GET", "/api/overview?f.Workload=1")[0], 400)
        self.assertEqual(self.call("GET", "/api/overview?rank=x")[0], 400)
        self.assertEqual(self.call("GET", "/api/overview?top=abc")[0], 400)


class OverviewCorsTests(ApiBase):
    """The UI on port 3100 (localhost or 127.0.0.1) must be allowed when WORKLENS_UI_ORIGINS is not set.
    Setting that variable replaces the defaults, so a value that omits 3100 blocks the dashboard."""

    def test_default_origins_allow_the_ui_and_preflight_succeeds(self) -> None:
        from import_api.server import allowed_origins

        with mock.patch.dict(os.environ):
            os.environ.pop("WORKLENS_UI_ORIGINS", None)
            origins = allowed_origins()
        self.assertIn("http://localhost:3100", origins)
        self.assertIn("http://127.0.0.1:3100", origins)

    def test_preflight_and_get_for_overview(self) -> None:
        headers = {"Origin": ORIGIN, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-worklens-client"}
        conn = __import__("http.client").client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        conn.request("OPTIONS", "/api/overview?rank=reduction&top=15", headers=headers)
        resp = conn.getresponse()
        resp.read()
        self.assertEqual(resp.status, 204)
        self.assertEqual(resp.getheader("Access-Control-Allow-Origin"), ORIGIN)
        self.assertIn("X-WorkLens-Client", resp.getheader("Access-Control-Allow-Headers"))
        conn.close()


class OverviewNoDatabaseTests(ApiBase):
    db_configured = False

    def test_endpoint_explains_a_missing_database(self) -> None:
        status, body = self.call("GET", "/api/overview")
        self.assertEqual(status, 503)
        self.assertEqual(body["error"]["code"], "database_not_configured")


if __name__ == "__main__":
    unittest.main()
