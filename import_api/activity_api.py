"""Activity Explorer endpoints (read-only, no HTTP code here): thin mapping from `activity_db.queries` to API
results and errors. Error messages never contain stored values."""
from __future__ import annotations

import logging
import sqlite3
from pathlib import Path
from typing import Callable

from activity_db.queries import get_activity, get_filter_options, list_activities
from record_id import DEFAULT_PAGE_SIZE, InvalidQueryError

from .service import ApiError

log = logging.getLogger("worklens.import_api")


def _whole(values: list[str] | None, name: str, default: int) -> int:
    if not values:
        return default
    text = values[-1].strip()
    if not text.isdigit() or len(text) > 12:
        raise ApiError(400, "invalid_request", f"{name} must be a whole number.")
    return int(text)


def _guard(call: Callable[[], object]):
    try:
        return call()
    except InvalidQueryError as error:
        raise ApiError(400, "invalid_request", str(error)) from error
    except sqlite3.Error as error:
        log.warning("activity read failed", extra={"event": "activities_failed", "error": type(error).__name__})
        raise ApiError(500, "database_error", "The activities could not be read from the database.") from error


def list_(db: Path, query: dict[str, list[str]]) -> dict:
    flag = (query.get("unreviewed") or [""])[-1].strip().lower()
    if flag not in ("", "yes", "no"):
        raise ApiError(400, "invalid_request", "unreviewed must be yes or no.")
    filters = {key[2:]: list(values) for key, values in query.items() if key.startswith("f.") and len(key) > 2 and values}
    return _guard(
        lambda: list_activities(
            db,
            limit=_whole(query.get("limit"), "limit", DEFAULT_PAGE_SIZE),
            offset=_whole(query.get("offset"), "offset", 0),
            search=(query.get("q") or [""])[-1],
            sort=(query.get("sort") or ["source_row"])[-1],
            direction=(query.get("dir") or ["asc"])[-1].lower(),
            filters=filters,
            unreviewed=None if flag == "" else flag == "yes",
        )
    )


def detail(db: Path, activity_id: str) -> dict:
    if not activity_id.isdigit() or len(activity_id) > 18:
        raise ApiError(404, "activity_not_found", "This Activity does not exist.")
    found = _guard(lambda: get_activity(int(activity_id), db))
    if found is None:
        raise ApiError(404, "activity_not_found", "This Activity does not exist.")
    return found


def filters(db: Path) -> dict:
    return _guard(lambda: get_filter_options(db))
