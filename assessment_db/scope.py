"""Which Activities appear in the Assessment List. One definition, used by every query and by Start Assessment.

The Activity Master has a legacy column `Assessment Status`. The data dictionary describes it as the marker of a
finished assessment; in the stored data it is either "Done" or blank. An Activity REQUIRES assessment when that
column is not exactly "Done" (a blank counts as not assessed). An Activity that already has a persisted assessment
stays in the list whatever the column says, so a started or completed assessment never disappears (for example
after a later import changes the column).

This is an interpretation, not a stated business rule. To change it, change only the two constants and the SQL
fragment below.
"""
from __future__ import annotations

LEGACY_COLUMN = "Assessment Status"
LEGACY_DONE_VALUE = "Done"

# `r` is the Activity Master (record) and `a` the LEFT JOINed assessment row. Both fragments take one parameter
# slot per `?`; callers pass LEGACY_DONE_VALUE.
IN_SCOPE_SQL = f'(r."{LEGACY_COLUMN}" <> ? OR a.assessment_id IS NOT NULL)'
