from __future__ import annotations

import json
import re
from collections.abc import Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Generic, Literal, TypeVar, cast

import sqlalchemy as sa
from flask import Request, current_app, has_app_context

from app.exceptions import UnsupportedParameterError
from app.table_query import (
    DateFilter,
    DateOp,
    FilterList,
    Paginator,
    RangeFilter,
    RangeOp,
    SetFilter,
    SetOp,
)
from app.utils import FilterOp

T = TypeVar("T")
OrmQuery = sa.Select[*tuple[Any, ...]]
Row = dict[str, Any]
SortDir = Literal["asc", "desc"]
FilterKind = Literal["entity", "multi", "date", "range", "set"]
ValueType = Literal["int", "str"]
ParamType = Literal["bool", "int", "str"]
FilterValue = FilterList | DateFilter | RangeFilter | SetFilter

MULTI_OPS: tuple[str, ...] = ("is", "is_not", "set", "not_set")
DATE_OPS: tuple[str, ...] = ("after", "before", "between", "not_between", "set", "not_set")
RANGE_OPS: tuple[str, ...] = ("is", "is_not", "gt", "gte", "lt", "lte", "between", "not_between", "set", "not_set")
SET_OPS: tuple[str, ...] = ("overlaps", "superset", "subset", "disjoint")
NULL_OPS: frozenset[str] = frozenset({"set", "not_set"})

_KIND_OPS: dict[str, tuple[str, ...]] = {
    "entity": MULTI_OPS,
    "multi": MULTI_OPS,
    "date": DATE_OPS,
    "range": RANGE_OPS,
    "set": SET_OPS,
}

_RESERVED_KEYS: frozenset[str] = frozenset({"page", "pageSize", "sort", "q"})
_PATH_PARAM = re.compile(r"<(?:[a-z]+:)?([a-z_]+)>")
_AUDIT_CONFIG_KEY = "TABLE_CONTRACT_AUDIT"


class TableContractDefinitionError(Exception):
    pass


@dataclass
class SqlQuery:
    conditions: list[str] = field(default_factory=list)
    params: dict[str, object] = field(default_factory=dict)
    _order_by: str = field(default="", init=False, repr=False)
    rendered: set[str] = field(default_factory=set, init=False, repr=False, compare=False)

    @property
    def where(self) -> str:
        self.rendered.add("where")
        return ("WHERE " + " AND ".join(self.conditions)) if self.conditions else ""

    @property
    def order_by(self) -> str:
        self.rendered.add("order_by")
        return self._order_by

    @order_by.setter
    def order_by(self, value: str) -> None:
        self._order_by = value


QueryApply = Callable[[T, Any, str], T]
RowsApply = Callable[[list[Row], Any], list[Row]]


@dataclass(frozen=True)
class Filter(Generic[T]):
    kind: FilterKind
    ops: tuple[str, ...]
    apply: QueryApply[T] | None = None
    rows: RowsApply | None = None
    value_type: ValueType = "str"
    values: tuple[str, ...] | None = None

    @property
    def stages(self) -> tuple[str, ...]:
        return tuple(s for s, fn in (("query", self.apply), ("rows", self.rows)) if fn is not None)


@dataclass(frozen=True)
class Sort(Generic[T]):
    apply: Callable[[T, SortDir], T] | None = None
    rows: Callable[[Row], Any] | None = None

    @property
    def stage(self) -> str:
        return "query" if self.apply is not None else "rows"


def entity(
    *,
    apply: QueryApply[T] | None = None,
    rows: RowsApply | None = None,
    ops: Sequence[str] = ("is", "is_not"),
    value_type: ValueType = "int",
) -> Filter[T]:
    return Filter(kind="entity", ops=tuple(ops), apply=apply, rows=rows, value_type=value_type)


def multi(
    values: Sequence[str] | None,
    *,
    apply: QueryApply[T] | None = None,
    rows: RowsApply | None = None,
    ops: Sequence[str] = ("is", "is_not"),
    value_type: ValueType = "str",
) -> Filter[T]:
    return Filter(
        kind="multi",
        ops=tuple(ops),
        apply=apply,
        rows=rows,
        value_type=value_type,
        values=tuple(values) if values is not None else None,
    )


def date_filter(
    *,
    apply: QueryApply[T] | None = None,
    rows: RowsApply | None = None,
    ops: Sequence[str] = ("after", "before", "between", "not_between"),
) -> Filter[T]:
    return Filter(kind="date", ops=tuple(ops), apply=apply, rows=rows)


def range_filter(
    *,
    apply: QueryApply[T] | None = None,
    rows: RowsApply | None = None,
    ops: Sequence[str] = ("is", "is_not", "gt", "gte", "lt", "lte", "between", "not_between"),
) -> Filter[T]:
    return Filter(kind="range", ops=tuple(ops), apply=apply, rows=rows)


def set_filter(
    *,
    apply: QueryApply[T] | None = None,
    rows: RowsApply | None = None,
    ops: Sequence[str] = SET_OPS,
    value_type: ValueType = "int",
) -> Filter[T]:
    return Filter(kind="set", ops=tuple(ops), apply=apply, rows=rows, value_type=value_type)


def sql_column(expr: str, *, as_int: bool = False) -> QueryApply[SqlQuery]:
    def apply(q: SqlQuery, value: FilterValue, key: str) -> SqlQuery:
        prefix = f"f_{key}"
        if isinstance(value, RangeFilter):
            value.apply(q.conditions, q.params, expr, prefix=prefix, as_int=as_int)
        else:
            value.apply(q.conditions, q.params, expr, prefix=prefix)
        return q
    return apply


def sql_status(status_sql: Mapping[str, str]) -> QueryApply[SqlQuery]:
    def apply(q: SqlQuery, value: FilterList, key: str) -> SqlQuery:
        value.apply_status(q.conditions, dict(status_sql))
        return q
    return apply


def sql_search(*exprs: str) -> Callable[[SqlQuery, str], SqlQuery]:
    def apply(q: SqlQuery, text: str) -> SqlQuery:
        q.conditions.append("(" + " OR ".join(f"{e} ILIKE :q_search" for e in exprs) + ")")
        q.params["q_search"] = f"%{text}%"
        return q
    return apply


def sql_sort(expr: str) -> Sort[SqlQuery]:
    def apply(q: SqlQuery, direction: SortDir) -> SqlQuery:
        q.order_by = f"{expr} {'DESC' if direction == 'desc' else 'ASC'} NULLS LAST"
        return q
    return Sort(apply=apply)


def orm_column(column: Any) -> QueryApply[OrmQuery]:
    def apply(stmt: OrmQuery, value: FilterValue, key: str) -> OrmQuery:
        if isinstance(value, SetFilter):
            raise TableContractDefinitionError("orm_column does not support set filters")
        return cast(OrmQuery, value.apply_orm(stmt, column))
    return apply


def orm_search(column: Any) -> Callable[[OrmQuery, str], OrmQuery]:
    def apply(stmt: OrmQuery, text: str) -> OrmQuery:
        return stmt.where(column.ilike(f"%{text.lower()}%"))
    return apply


def orm_sort(column: Any) -> Sort[OrmQuery]:
    def apply(stmt: OrmQuery, direction: SortDir) -> OrmQuery:
        ordered = column.desc() if direction == "desc" else column.asc()
        return stmt.order_by(ordered.nulls_last())
    return Sort(apply=apply)


def row_range(getter: Callable[[Row], float | None]) -> RowsApply:
    def apply(rows: list[Row], value: RangeFilter) -> list[Row]:
        return [r for r in rows if value.matches(getter(r))]
    return apply


def row_in(getter: Callable[[Row], object]) -> RowsApply:
    def apply(rows: list[Row], value: FilterList) -> list[Row]:
        if value.op == "set":
            return [r for r in rows if getter(r) is not None]
        if value.op == "not_set":
            return [r for r in rows if getter(r) is None]
        selected: set[object] = set(value.int_values or value.str_values)
        if value.op == "is_not":
            return [r for r in rows if getter(r) not in selected]
        return [r for r in rows if getter(r) in selected]
    return apply


def row_sort(key: Callable[[Row], Any]) -> Sort[Any]:
    return Sort(rows=key)


_REGISTRY: dict[str, TableContract[Any]] = {}


@dataclass(frozen=True)
class TableContract(Generic[T]):
    name: str
    path: str
    filters: Mapping[str, Filter[T]]
    sorts: Mapping[str, Sort[T]]
    default_sort: tuple[str, SortDir]
    search: Callable[[T, str], T] | None = None
    params: Mapping[str, ParamType] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.name in _REGISTRY:
            raise TableContractDefinitionError(f"Duplicate TableContract name: {self.name}")
        if self.default_sort[0] not in self.sorts:
            raise TableContractDefinitionError(f"{self.name}: default sort {self.default_sort[0]!r} is not a declared sort")
        reserved = _RESERVED_KEYS & (set(self.filters) | set(self.params))
        if reserved:
            raise TableContractDefinitionError(f"{self.name}: reserved keys used: {sorted(reserved)}")
        overlap = set(self.filters) & set(self.params)
        if overlap:
            raise TableContractDefinitionError(f"{self.name}: keys declared as both filter and param: {sorted(overlap)}")
        for key, f in self.filters.items():
            invalid = set(f.ops) - set(_KIND_OPS[f.kind])
            if invalid or not f.ops:
                raise TableContractDefinitionError(f"{self.name}.{key}: invalid operators {sorted(invalid)}")
            if not f.stages:
                raise TableContractDefinitionError(f"{self.name}.{key}: filter has no apply stage")
        for key, s in self.sorts.items():
            if (s.apply is None) == (s.rows is None):
                raise TableContractDefinitionError(f"{self.name}.{key}: sort needs exactly one of apply or rows")
        _REGISTRY[self.name] = self

    @property
    def path_params(self) -> list[str]:
        return _PATH_PARAM.findall(self.path)

    def to_export(self) -> dict[str, object]:
        filters: dict[str, object] = {}
        for key, f in self.filters.items():
            entry: dict[str, object] = {"kind": f.kind, "ops": list(f.ops), "valueType": f.value_type}
            if f.kind == "multi":
                entry["values"] = list(f.values) if f.values is not None else None
            filters[key] = entry
        return {
            "name": self.name,
            "path": _PATH_PARAM.sub(lambda m: f":{m.group(1)}", self.path),
            "pathParams": self.path_params,
            "search": self.search is not None,
            "filters": filters,
            "sorts": list(self.sorts),
            "defaultSort": {"key": self.default_sort[0], "dir": self.default_sort[1]},
            "params": dict(self.params),
        }


def registered_contracts() -> Iterator[TableContract[Any]]:
    yield from sorted(_REGISTRY.values(), key=lambda c: c.name)


def _unsupported(contract: TableContract[Any], detail: str) -> UnsupportedParameterError:
    return UnsupportedParameterError("Unsupported table parameter", f"{contract.name}: {detail}")


def _parse_int(contract: TableContract[Any], key: str, raw: str) -> int:
    try:
        return int(raw)
    except ValueError:
        raise _unsupported(contract, f"{key} expects integers, got {raw!r}") from None


def _parse_float(contract: TableContract[Any], key: str, raw: str) -> float:
    try:
        return float(raw)
    except ValueError:
        raise _unsupported(contract, f"{key} expects numbers, got {raw!r}") from None


def _parse_date(contract: TableContract[Any], key: str, raw: str) -> str:
    try:
        date.fromisoformat(raw)
    except ValueError:
        raise _unsupported(contract, f"{key} expects ISO dates, got {raw!r}") from None
    return raw


class TableQuery(Generic[T]):
    def __init__(self, req: Request, contract: TableContract[T]) -> None:
        self.contract = contract
        args = req.args
        allowed = {"page", "pageSize", "sort"} | set(contract.filters) | set(contract.params)
        if contract.search is not None:
            allowed.add("q")
        unknown = sorted(set(args.keys()) - allowed)
        if unknown:
            raise _unsupported(contract, f"unsupported parameters: {', '.join(unknown)}")

        self.page = self._parse_bounded(args.get("page"), "page", default=1)
        self.page_size = min(100, self._parse_bounded(args.get("pageSize"), "pageSize", default=20))
        self.q: str | None = args.get("q") or None
        self.sort_key, self.sort_dir = self._parse_sort(args.get("sort"))
        self.filters: dict[str, FilterValue] = {
            key: self._parse_filter(key, f, args.getlist(key))
            for key, f in contract.filters.items()
            if key in args
        }
        self._params: dict[str, bool | int | str | None] = {
            key: self._parse_param(key, kind, args.get(key)) for key, kind in contract.params.items()
        }
        self.applied: set[tuple[str, str]] = set()
        self._sql_targets: list[SqlQuery] = []
        self.params_read: set[str] = set()
        if has_app_context():
            audit = current_app.config.get(_AUDIT_CONFIG_KEY)
            if isinstance(audit, list):
                audit.append(self)

    @property
    def paginator(self) -> Paginator:
        return Paginator(page=self.page, page_size=self.page_size)

    def _parse_bounded(self, raw: str | None, key: str, default: int) -> int:
        if raw is None or raw == "":
            return default
        value = _parse_int(self.contract, key, raw)
        if value < 1:
            raise _unsupported(self.contract, f"{key} must be at least 1")
        return value

    def _parse_sort(self, raw: str | None) -> tuple[str, SortDir]:
        if not raw:
            return self.contract.default_sort
        key, sep, direction = raw.rpartition(":")
        if not sep or direction not in ("asc", "desc"):
            raise _unsupported(self.contract, f"sort must be <key>:asc or <key>:desc, got {raw!r}")
        if key not in self.contract.sorts:
            raise _unsupported(self.contract, f"sort by {key!r} is not supported")
        return key, cast(SortDir, direction)

    def _parse_param(self, key: str, kind: ParamType, raw: str | None) -> bool | int | str | None:
        if kind == "bool":
            if raw not in (None, "true", "false"):
                raise _unsupported(self.contract, f"{key} expects true or false")
            return raw == "true"
        if raw is None or raw == "":
            return None
        if kind == "int":
            return _parse_int(self.contract, key, raw)
        return raw

    def _check_op(self, key: str, f: Filter[T], op: str) -> None:
        if op not in f.ops:
            raise _unsupported(self.contract, f"{key} does not support operator {op!r}")

    def _parse_values(self, key: str, f: Filter[T], raw: list[str]) -> FilterList:
        if not raw:
            raise _unsupported(self.contract, f"{key} requires an operator")
        op = raw[0]
        self._check_op(key, f, op)
        values = raw[1:]
        if op in NULL_OPS:
            if values:
                raise _unsupported(self.contract, f"{key} {op} takes no values")
            return FilterList(op=cast(FilterOp, op))
        if not values:
            raise _unsupported(self.contract, f"{key} {op} requires at least one value")
        if f.values is not None:
            invalid = sorted(set(values) - set(f.values))
            if invalid:
                raise _unsupported(self.contract, f"{key} does not support values {invalid}")
        if f.value_type == "int":
            return FilterList(op=cast(FilterOp, op), int_values=[_parse_int(self.contract, key, v) for v in values])
        return FilterList(op=cast(FilterOp, op), str_values=values)

    def _parse_filter(self, key: str, f: Filter[T], raw: list[str]) -> FilterValue:
        if f.kind in ("entity", "multi"):
            return self._parse_values(key, f, raw)
        if not raw:
            raise _unsupported(self.contract, f"{key} requires an operator")
        op = raw[0]
        self._check_op(key, f, op)
        operands = raw[1:]
        if f.kind == "set":
            if not operands:
                raise _unsupported(self.contract, f"{key} {op} requires at least one value")
            if f.value_type == "int":
                return SetFilter(op=cast(SetOp, op), int_values=[_parse_int(self.contract, key, v) for v in operands])
            return SetFilter(op=cast(SetOp, op), str_values=operands)
        expected = 0 if op in NULL_OPS else 2 if op in ("between", "not_between") else 1
        if len(operands) != expected:
            raise _unsupported(self.contract, f"{key} {op} takes {expected} value(s)")
        if f.kind == "date":
            dates = [_parse_date(self.contract, key, v) for v in operands]
            return DateFilter(
                op=cast(DateOp, op),
                from_date=dates[0] if dates else None,
                to_date=dates[1] if len(dates) > 1 else None,
            )
        numbers = [_parse_float(self.contract, key, v) for v in operands]
        return RangeFilter(
            op=cast(RangeOp, op),
            from_val=numbers[0] if numbers else None,
            to_val=numbers[1] if len(numbers) > 1 else None,
        )

    def param(self, key: str) -> bool | int | str | None:
        if key not in self.contract.params:
            raise TableContractDefinitionError(f"{self.contract.name}: param {key!r} is not declared")
        self.params_read.add(key)
        return self._params[key]

    def flag(self, key: str) -> bool:
        if self.contract.params.get(key) != "bool":
            raise TableContractDefinitionError(f"{self.contract.name}: {key!r} is not a declared bool param")
        return bool(self.param(key))

    def has_filter(self, key: str) -> bool:
        return key in self.filters

    def filter_value(self, key: str) -> FilterValue | None:
        if key not in self.contract.filters:
            raise TableContractDefinitionError(f"{self.contract.name}: filter {key!r} is not declared")
        return self.filters.get(key)

    def apply(self, target: T) -> T:
        if self.q is not None and self.contract.search is not None:
            target = self.contract.search(target, self.q)
            self.applied.add(("q", "query"))
        for key, value in self.filters.items():
            f = self.contract.filters[key]
            if f.apply is not None:
                target = f.apply(target, value, key)
                self.applied.add((key, "query"))
        sort = self.contract.sorts[self.sort_key]
        if sort.apply is not None:
            target = sort.apply(target, self.sort_dir)
            self.applied.add(("sort", "query"))
        if isinstance(target, SqlQuery):
            self._sql_targets.append(target)
        return target

    def apply_rows(self, rows: list[Row]) -> list[Row]:
        for key, value in self.filters.items():
            f = self.contract.filters[key]
            if f.rows is not None:
                rows = f.rows(rows, value)
                self.applied.add((key, "rows"))
        sort = self.contract.sorts[self.sort_key]
        if sort.rows is not None:
            rows = _sorted_nulls_last(rows, sort.rows, self.sort_dir == "desc")
            self.applied.add(("sort", "rows"))
        return rows

    def missing_stages(self) -> list[str]:
        missing: list[str] = []
        if self.q is not None and ("q", "query") not in self.applied:
            missing.append("q")
        for key in self.filters:
            for stage in self.contract.filters[key].stages:
                if (key, stage) not in self.applied:
                    missing.append(f"{key}:{stage}")
        if ("sort", self.contract.sorts[self.sort_key].stage) not in self.applied:
            missing.append(f"sort:{self.sort_key}")
        for sql in self._sql_targets:
            if sql.conditions and "where" not in sql.rendered:
                missing.append("sql:where")
            if ("sort", "query") in self.applied and "order_by" not in sql.rendered:
                missing.append("sql:order_by")
        return missing


def _sorted_nulls_last(rows: list[Row], key: Callable[[Row], Any], descending: bool) -> list[Row]:
    present = [r for r in rows if key(r) is not None]
    absent = [r for r in rows if key(r) is None]
    return sorted(present, key=key, reverse=descending) + absent


def render_typescript() -> str:
    contracts = {c.name: c.to_export() for c in registered_contracts()}
    body = json.dumps(contracts, indent=2)
    return (
        f"export const tableContracts = {body} as const\n"
        "\n"
        "export type TableContracts = typeof tableContracts\n"
        "export type TableContractName = keyof TableContracts\n"
    )
