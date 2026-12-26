from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from flask import Flask
from flask.testing import FlaskClient

from app.table_contract import (
    NULL_OPS,
    Filter,
    TableContract,
    TableQuery,
    registered_contracts,
)
from tests.conftest import _seed_world  # type: ignore[import]

pytestmark = pytest.mark.integration

_ISO_DATES = ("2020-01-01", "2099-01-01")


def _operands(key: str, f: Filter[Any], op: str) -> list[str]:
    if op in NULL_OPS:
        return []
    if f.kind == "date":
        return list(_ISO_DATES) if op in ("between", "not_between") else [_ISO_DATES[0]]
    if f.kind == "range":
        return ["0", "5000"] if op in ("between", "not_between") else ["1"]
    if f.values:
        return [f.values[0]]
    return ["1"] if f.value_type == "int" else ["fork"]


def _filter_cases(contract: TableContract[Any]) -> Iterator[tuple[str, list[tuple[str, str]]]]:
    for key, f in contract.filters.items():
        for op in f.ops:
            tokens = [op, *_operands(key, f, op)]
            yield f"{key}:{op}", [(key, t) for t in tokens]
        if f.values and len(f.values) > 1:
            yield f"{key}:all-values", [(key, "is"), *((key, v) for v in f.values)]


def _sort_cases(contract: TableContract[Any]) -> Iterator[tuple[str, list[tuple[str, str]]]]:
    for key in contract.sorts:
        for direction in ("asc", "desc"):
            yield f"sort:{key}:{direction}", [("sort", f"{key}:{direction}")]


def _cases(contract: TableContract[Any]) -> list[tuple[str, list[tuple[str, str]]]]:
    cases: list[tuple[str, list[tuple[str, str]]]] = [("defaults", [])]
    if contract.search is not None:
        cases.append(("search", [("q", "test")]))
    cases.extend(_filter_cases(contract))
    cases.extend(_sort_cases(contract))
    return cases


@pytest.fixture()
def world(db_session: Any, client: FlaskClient) -> dict[str, object]:
    from app.models.run import Run, RunTrainingItem, TrainingAttempt
    from app.models.schedule import Schedule
    from app.models.training import Training
    from app.models.user import User

    seeded = _seed_world(db_session)
    user = db_session.get(User, seeded["user_id"])
    user.is_superadmin = True
    run = db_session.get(Run, seeded["run_id"])
    training = db_session.get(Training, run.training_id)
    schedule = db_session.get(Schedule, training.schedule_id)
    attempt = db_session.get(TrainingAttempt, seeded["attempt_id"])
    attempt.status = "solved"
    attempt.completed_at = datetime.now(UTC)
    attempt.time_spent_ms = 1000
    rti = db_session.get(RunTrainingItem, seeded["run_puzzle_id"])
    db_session.commit()
    with client.session_transaction() as sess:
        sess["user_id"] = user.id
    return {
        "path": {
            "subset_id": schedule.subset_id,
            "run_id": run.id,
            "training_item_id": rti.training_item_id,
        },
        "params": {
            "trainingId": str(training.id),
            "runIndex": "0",
            "tz": "UTC",
            "locked": "true",
        },
    }


def _url(contract: TableContract[Any], world: dict[str, object]) -> str:
    path = contract.path
    path_values = world["path"]
    assert isinstance(path_values, dict)
    for name in contract.path_params:
        assert name in path_values, f"{contract.name}: conformance test has no seed value for path param {name}"
        path = path.replace(f"<int:{name}>", str(path_values[name])).replace(f"<{name}>", str(path_values[name]))
    return path


def _param_sets(contract: TableContract[Any], world: dict[str, object]) -> list[list[tuple[str, str]]]:
    if not contract.params:
        return [[]]
    seeds = world["params"]
    assert isinstance(seeds, dict)
    missing = sorted(set(contract.params) - set(seeds))
    assert not missing, f"{contract.name}: conformance test has no seed value for params {missing}"
    return [[], [(k, seeds[k]) for k in contract.params]]


def _audited_get(app: Flask, client: FlaskClient, url: str, pairs: list[tuple[str, str]]) -> tuple[int, list[TableQuery[Any]]]:
    audit: list[TableQuery[Any]] = []
    app.config["TABLE_CONTRACT_AUDIT"] = audit
    try:
        resp = client.get(url, query_string=pairs)
    finally:
        app.config.pop("TABLE_CONTRACT_AUDIT", None)
    return resp.status_code, audit


def test_every_contract_is_mounted(app: Flask) -> None:
    rules = {r.rule for r in app.url_map.iter_rules()}
    unmounted = [c.name for c in registered_contracts() if c.path not in rules]
    assert unmounted == []


@pytest.mark.parametrize("contract", list(registered_contracts()), ids=lambda c: c.name)
def test_every_declared_filter_and_sort_is_honoured(
    contract: TableContract[Any], app: Flask, client: FlaskClient, world: dict[str, object]
) -> None:
    url = _url(contract, world)
    failures: list[str] = []
    for params in _param_sets(contract, world):
        for label, pairs in _cases(contract):
            status, audit = _audited_get(app, client, url, [*pairs, *params])
            case = f"{label} params={[k for k, _ in params]}"
            if status != 200:
                failures.append(f"{case}: HTTP {status}")
                continue
            queries = [tq for tq in audit if tq.contract is contract]
            if len(queries) != 1:
                failures.append(f"{case}: expected one TableQuery for {contract.name}, got {len(queries)}")
                continue
            missing = queries[0].missing_stages()
            if missing:
                failures.append(f"{case}: declared but never applied: {missing}")
            unread = sorted({k for k, _ in params} - queries[0].params_read)
            if unread:
                failures.append(f"{case}: declared params never read: {unread}")
    assert failures == []


@pytest.mark.parametrize("contract", list(registered_contracts()), ids=lambda c: c.name)
def test_undeclared_parameters_are_rejected(
    contract: TableContract[Any], client: FlaskClient, world: dict[str, object]
) -> None:
    url = _url(contract, world)
    bad_requests = [
        [("notDeclared", "1")],
        [("sort", "notDeclared:asc")],
    ]
    for key, f in contract.filters.items():
        undeclared = next(
            (op for op in ("is", "gt", "after", "overlaps", "set") if op not in f.ops),
            None,
        )
        if undeclared is not None:
            bad_requests.append([(key, undeclared), *((key, v) for v in _operands(key, f, undeclared))])
        if f.values:
            bad_requests.append([(key, f.ops[0]), (key, "notDeclared")])
    for pairs in bad_requests:
        resp = client.get(url, query_string=pairs)
        assert resp.status_code == 400, f"{contract.name} {pairs}: HTTP {resp.status_code}"
        body = resp.get_json()
        assert body["title"] and body["detail"]
