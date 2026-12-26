from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from werkzeug.datastructures import MultiDict

from app import table_contract
from app.exceptions import UnsupportedParameterError
from app.table_contract import (
    NULL_OPS,
    Sort,
    SqlQuery,
    TableContract,
    TableContractDefinitionError,
    TableQuery,
    date_filter,
    entity,
    multi,
    range_filter,
    row_in,
    row_range,
    row_sort,
    set_filter,
    sql_column,
    sql_search,
    sql_sort,
    sql_status,
)
from app.table_query import DateFilter, FilterList, RangeFilter, SetFilter


@pytest.fixture(autouse=True)
def isolated_registry() -> Iterator[None]:
    saved = dict(table_contract._REGISTRY)
    table_contract._REGISTRY.clear()
    yield
    table_contract._REGISTRY.clear()
    table_contract._REGISTRY.update(saved)


def _request(pairs: list[tuple[str, str]]) -> Any:
    return SimpleNamespace(args=MultiDict(pairs))


def _things(**overrides: Any) -> TableContract[SqlQuery]:
    fields: dict[str, Any] = {
        "name": "things",
        "path": "/things/<int:group_id>",
        "filters": {
            "userId": entity(apply=sql_column("t.user_id", as_int=True)),
            "status": multi(["active", "done"], apply=sql_status({"active": "t.done = false", "done": "t.done = true"})),
            "createdAt": date_filter(apply=sql_column("DATE(t.created_at)"), ops=("after", "before", "between", "set", "not_set")),
            "count": range_filter(apply=sql_column("t.count", as_int=True)),
            "tagIds": set_filter(apply=sql_column("t.tag_ids")),
        },
        "sorts": {"name": sql_sort("t.name"), "createdAt": sql_sort("t.created_at")},
        "default_sort": ("createdAt", "desc"),
        "search": sql_search("t.name"),
        "params": {"locked": "bool", "trainingId": "int", "tz": "str"},
    }
    fields.update(overrides)
    return TableContract(**fields)


def _query(contract: TableContract[SqlQuery], pairs: list[tuple[str, str]]) -> TableQuery[SqlQuery]:
    return TableQuery(_request(pairs), contract)


def _rejected(contract: TableContract[SqlQuery], pairs: list[tuple[str, str]]) -> str:
    with pytest.raises(UnsupportedParameterError) as excinfo:
        _query(contract, pairs)
    assert excinfo.value.status_code == 400
    return excinfo.value.detail


class TestDefinition:
    def test_registers_and_exports(self) -> None:
        contract = _things()
        assert list(table_contract.registered_contracts()) == [contract]
        exported = contract.to_export()
        assert exported["path"] == "/things/:group_id"
        assert exported["pathParams"] == ["group_id"]
        assert exported["search"] is True
        assert exported["sorts"] == ["name", "createdAt"]
        assert exported["defaultSort"] == {"key": "createdAt", "dir": "desc"}
        assert exported["params"] == {"locked": "bool", "trainingId": "int", "tz": "str"}
        filters = exported["filters"]
        assert isinstance(filters, dict)
        assert filters["status"] == {"kind": "multi", "ops": ["is", "is_not"], "valueType": "str", "values": ["active", "done"]}
        assert filters["userId"] == {"kind": "entity", "ops": ["is", "is_not"], "valueType": "int"}

    def test_rejects_duplicate_name(self) -> None:
        _things()
        with pytest.raises(TableContractDefinitionError, match="Duplicate"):
            _things()

    def test_rejects_undeclared_default_sort(self) -> None:
        with pytest.raises(TableContractDefinitionError, match="default sort"):
            _things(default_sort=("count", "asc"))

    @pytest.mark.parametrize("key", ["page", "pageSize", "sort", "q"])
    def test_rejects_reserved_keys(self, key: str) -> None:
        with pytest.raises(TableContractDefinitionError, match="reserved"):
            _things(params={key: "str"})

    def test_rejects_filter_and_param_with_same_key(self) -> None:
        with pytest.raises(TableContractDefinitionError, match="both filter and param"):
            _things(params={"userId": "int"})

    def test_rejects_operator_outside_its_kind(self) -> None:
        with pytest.raises(TableContractDefinitionError, match="invalid operators"):
            _things(filters={"createdAt": date_filter(apply=sql_column("t.created_at"), ops=("gt",))})

    def test_rejects_filter_without_stage(self) -> None:
        with pytest.raises(TableContractDefinitionError, match="no apply stage"):
            _things(filters={"userId": entity()})

    def test_rejects_sort_with_zero_or_two_stages(self) -> None:
        with pytest.raises(TableContractDefinitionError, match="exactly one"):
            _things(sorts={"createdAt": Sort()})
        with pytest.raises(TableContractDefinitionError, match="exactly one"):
            _things(sorts={"createdAt": Sort(apply=lambda q, d: q, rows=lambda r: r["x"])})


class TestStrictParsing:
    def test_defaults(self) -> None:
        tq = _query(_things(), [])
        assert (tq.page, tq.page_size, tq.q) == (1, 20, None)
        assert (tq.sort_key, tq.sort_dir) == ("createdAt", "desc")
        assert tq.filters == {}

    def test_page_size_is_capped(self) -> None:
        assert _query(_things(), [("pageSize", "500")]).page_size == 100

    @pytest.mark.parametrize(
        "pairs",
        [
            [("unknown", "1")],
            [("q", "x"), ("search", "x")],
            [("page", "0")],
            [("page", "abc")],
            [("pageSize", "-1")],
            [("sort", "count:asc")],
            [("sort", "name")],
            [("sort", "name:sideways")],
            [("userId", "1")],
            [("userId", "is")],
            [("userId", "is"), ("userId", "abc")],
            [("userId", "gt"), ("userId", "1")],
            [("status", "is"), ("status", "archived")],
            [("createdAt", "not_between"), ("createdAt", "2026-01-01"), ("createdAt", "2026-02-01")],
            [("createdAt", "after"), ("createdAt", "yesterday")],
            [("createdAt", "between"), ("createdAt", "2026-01-01")],
            [("createdAt", "set"), ("createdAt", "2026-01-01")],
            [("count", "gte"), ("count", "ten")],
            [("count", "set")],
            [("tagIds", "overlaps")],
            [("tagIds", "overlaps"), ("tagIds", "x")],
            [("locked", "yes")],
            [("trainingId", "abc")],
        ],
    )
    def test_rejects(self, pairs: list[tuple[str, str]]) -> None:
        _rejected(_things(), pairs)

    def test_search_is_rejected_without_declared_search(self) -> None:
        assert "q" in _rejected(_things(search=None), [("q", "x")])

    def test_parses_every_filter_kind(self) -> None:
        tq = _query(
            _things(),
            [
                ("userId", "is_not"), ("userId", "1"), ("userId", "2"),
                ("status", "is"), ("status", "done"),
                ("createdAt", "between"), ("createdAt", "2026-01-01"), ("createdAt", "2026-02-01"),
                ("count", "lte"), ("count", "5"),
                ("tagIds", "superset"), ("tagIds", "3"),
                ("sort", "name:asc"),
                ("q", "abc"),
                ("locked", "true"),
                ("trainingId", "7"),
            ],
        )
        assert tq.filters["userId"] == FilterList(op="is_not", int_values=[1, 2])
        assert tq.filters["status"] == FilterList(op="is", str_values=["done"])
        assert tq.filters["createdAt"] == DateFilter(op="between", from_date="2026-01-01", to_date="2026-02-01")
        assert tq.filters["count"] == RangeFilter(op="lte", from_val=5.0)
        assert tq.filters["tagIds"] == SetFilter(op="superset", int_values=[3])
        assert (tq.sort_key, tq.sort_dir, tq.q) == ("name", "asc", "abc")
        assert tq.flag("locked") is True
        assert tq.param("trainingId") == 7
        assert tq.param("tz") is None

    @pytest.mark.parametrize("op", sorted(NULL_OPS))
    def test_null_ops_take_no_values(self, op: str) -> None:
        tq = _query(_things(), [("createdAt", op)])
        assert tq.filters["createdAt"] == DateFilter(op=op)  # type: ignore[arg-type]

    def test_reading_undeclared_names_is_a_definition_error(self) -> None:
        tq = _query(_things(), [])
        with pytest.raises(TableContractDefinitionError):
            tq.param("missing")
        with pytest.raises(TableContractDefinitionError):
            tq.flag("tz")
        with pytest.raises(TableContractDefinitionError):
            tq.filter_value("missing")


class TestApply:
    def test_query_stage_builds_sql(self) -> None:
        tq = _query(
            _things(),
            [
                ("userId", "is"), ("userId", "4"),
                ("status", "is_not"), ("status", "done"),
                ("q", "ab"),
                ("sort", "name:asc"),
            ],
        )
        q = tq.apply(SqlQuery())
        assert "(t.name ILIKE :q_search)" in q.conditions
        assert q.params["q_search"] == "%ab%"
        assert any("t.user_id" in c for c in q.conditions)
        assert 4 in q.params.values()
        assert any("t.done = true" in c for c in q.conditions)
        assert q.order_by == "t.name ASC NULLS LAST"
        assert q.where.startswith("WHERE ")
        assert tq.missing_stages() == []

    def test_default_sort_is_applied(self) -> None:
        tq = _query(_things(), [])
        assert tq.apply(SqlQuery()).order_by == "t.created_at DESC NULLS LAST"

    def test_missing_stages_reports_unapplied_work(self) -> None:
        contract = _things(
            filters={
                "count": range_filter(apply=sql_column("t.count"), rows=row_range(lambda r: r["count"])),
            },
            sorts={"createdAt": sql_sort("t.created_at"), "score": row_sort(lambda r: r["score"])},
        )
        tq = _query(contract, [("count", "gt"), ("count", "1"), ("sort", "score:desc"), ("q", "x")])
        assert tq.missing_stages() == ["q", "count:query", "count:rows", "sort:score"]
        sql = tq.apply(SqlQuery())
        assert tq.missing_stages() == ["count:rows", "sort:score", "sql:where"]
        assert sql.where
        tq.apply_rows([])
        assert tq.missing_stages() == []

    def test_missing_stages_reports_sql_never_rendered(self) -> None:
        tq = _query(_things(), [("userId", "is"), ("userId", "4"), ("sort", "name:asc")])
        sql = tq.apply(SqlQuery())
        assert tq.missing_stages() == ["sql:where", "sql:order_by"]
        assert sql.where
        assert tq.missing_stages() == ["sql:order_by"]
        assert sql.order_by
        assert tq.missing_stages() == []

    def test_unfiltered_sql_needs_only_order_by(self) -> None:
        tq = _query(_things(), [])
        sql = tq.apply(SqlQuery())
        assert tq.missing_stages() == ["sql:order_by"]
        assert sql.order_by
        assert tq.missing_stages() == []

    def test_rows_stage_filters_and_sorts_nulls_last(self) -> None:
        contract = _things(
            filters={
                "status": multi(["a", "b"], rows=row_in(lambda r: r["status"])),
                "count": range_filter(rows=row_range(lambda r: r["count"]), ops=("gte", "set", "not_set")),
            },
            sorts={"createdAt": row_sort(lambda r: r["count"])},
        )
        rows: list[dict[str, Any]] = [
            {"status": "a", "count": 3},
            {"status": "b", "count": 9},
            {"status": "a", "count": None},
            {"status": "a", "count": 7},
        ]
        tq = _query(contract, [("status", "is"), ("status", "a"), ("sort", "createdAt:desc")])
        assert [r["count"] for r in tq.apply_rows(rows)] == [7, 3, None]
        tq = _query(contract, [("count", "gte"), ("count", "5"), ("sort", "createdAt:asc")])
        assert [r["count"] for r in tq.apply_rows(rows)] == [7, 9]
        tq = _query(contract, [("count", "not_set")])
        assert tq.apply_rows(rows) == [{"status": "a", "count": None}]
        tq = _query(contract, [("status", "is_not"), ("status", "a")])
        assert tq.apply_rows(rows) == [{"status": "b", "count": 9}]


class TestTypescriptExport:
    def test_renders_registered_contracts_as_const(self) -> None:
        _things()
        rendered = table_contract.render_typescript()
        assert rendered.startswith("export const tableContracts = {")
        assert '"things": {' in rendered
        assert "} as const\n" in rendered
