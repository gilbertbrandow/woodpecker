from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal, TypeVar

import sqlalchemy as sa

from app.utils import FilterOp

T = TypeVar('T')


@dataclass
class Paginator:
    page: int
    page_size: int

    @property
    def params(self) -> dict[str, int]:
        return {'page_limit': self.page_size, 'page_offset': (self.page - 1) * self.page_size}

    def paginate(self, rows: Sequence[Any], mapper: Callable[[Any], T]) -> tuple[list[T], int]:
        total = int(rows[0].total_count) if rows else 0
        return [mapper(r) for r in rows], total


# ---------------------------------------------------------------------------
# Shared SQL-building helpers (bare conditions — callers join with AND)
# ---------------------------------------------------------------------------

def _apply_comparison(
    conditions: list[str],
    params: dict[str, object],
    column_expr: str,
    prefix: str,
    sql_op: str,
    val: object,
) -> None:
    conditions.append(f"{column_expr} {sql_op} :{prefix}_from")
    params[f"{prefix}_from"] = val


def _apply_between(
    conditions: list[str],
    params: dict[str, object],
    column_expr: str,
    prefix: str,
    from_val: object,
    to_val: object,
    negated: bool,
) -> None:
    not_ = "NOT " if negated else ""
    conditions.append(f"{column_expr} {not_}BETWEEN :{prefix}_from AND :{prefix}_to")
    params[f"{prefix}_from"] = from_val
    params[f"{prefix}_to"] = to_val


# ---------------------------------------------------------------------------
# Multi-value (entity / status) filters
# ---------------------------------------------------------------------------

@dataclass
class FilterList:
    op: FilterOp
    str_values: list[str] = field(default_factory=list)
    int_values: list[int] = field(default_factory=list)

    @property
    def str_or_none(self) -> list[str] | None:
        return self.str_values or None

    @property
    def int_or_none(self) -> list[int] | None:
        return self.int_values or None

    def apply(
        self,
        conditions: list[str],
        params: dict[str, object],
        column_expr: str,
        prefix: str = "list",
    ) -> None:
        if self.op == 'set':
            conditions.append(f"{column_expr} IS NOT NULL")
            return
        if self.op == 'not_set':
            conditions.append(f"{column_expr} IS NULL")
            return
        values: list[int] | list[str] = self.int_values or self.str_values
        if not values:
            return
        for i, v in enumerate(values):
            params[f"{prefix}_{i}"] = v
        placeholders = ", ".join(f":{prefix}_{i}" for i in range(len(values)))
        not_ = "NOT " if self.op == 'is_not' else ""
        conditions.append(f"{column_expr} {not_}IN ({placeholders})")

    def apply_orm(self, stmt: Any, column: Any) -> Any:
        if self.op == 'set':
            return stmt.where(column.is_not(None))
        if self.op == 'not_set':
            return stmt.where(column.is_(None))
        values: list[int] | list[str] = self.int_values or self.str_values
        if not values:
            return stmt
        if self.op == 'is_not':
            return stmt.where(column.not_in(values))
        return stmt.where(column.in_(values))

    def apply_status(self, conditions: list[str], status_sql: dict[str, str]) -> None:
        parts = [status_sql[v] for v in self.str_values if v in status_sql]
        if not parts:
            return
        inner = " OR ".join(parts)
        if self.op == 'is_not':
            conditions.append(f"NOT ({inner})")
        else:
            conditions.append(f"({inner})")


# ---------------------------------------------------------------------------
# Date filter  (wire: date=after&date=2024-01-15  or  date=between&date=…&date=…)
# ---------------------------------------------------------------------------

DateOp = Literal['after', 'before', 'between', 'not_between', 'set', 'not_set']
_DATE_OPS: frozenset[str] = frozenset({'after', 'before', 'between', 'not_between', 'set', 'not_set'})


@dataclass
class DateFilter:
    op: DateOp = 'after'
    from_date: str | None = None
    to_date: str | None = None

    @property
    def is_set(self) -> bool:
        return self.op in ('set', 'not_set') or self.from_date is not None

    def apply(
        self,
        conditions: list[str],
        params: dict[str, object],
        column_expr: str,
        prefix: str = "date",
    ) -> None:
        if not self.is_set:
            return
        if self.op == 'set':
            conditions.append(f"{column_expr} IS NOT NULL")
        elif self.op == 'not_set':
            conditions.append(f"{column_expr} IS NULL")
        elif self.op == 'after':
            _apply_comparison(conditions, params, column_expr, prefix, '>', self.from_date)
        elif self.op == 'before':
            _apply_comparison(conditions, params, column_expr, prefix, '<', self.from_date)
        elif self.op in ('between', 'not_between') and self.to_date:
            _apply_between(conditions, params, column_expr, prefix, self.from_date, self.to_date, self.op == 'not_between')

    def apply_orm(self, stmt: Any, column: Any) -> Any:
        if not self.is_set:
            return stmt
        if self.op == 'set':
            return stmt.where(column.is_not(None))
        if self.op == 'not_set':
            return stmt.where(column.is_(None))
        date_col = sa.func.date(column)
        from_date = sa.cast(self.from_date, sa.Date)
        if self.op == 'after':
            return stmt.where(date_col > from_date)
        if self.op == 'before':
            return stmt.where(date_col < from_date)
        if self.op in ('between', 'not_between') and self.to_date:
            cond = date_col.between(from_date, sa.cast(self.to_date, sa.Date))
            return stmt.where(~cond if self.op == 'not_between' else cond)
        return stmt


# ---------------------------------------------------------------------------
# Range filter  (wire: puzzleCount=gte&puzzleCount=100  or  …=between&…=100&…=500)
# ---------------------------------------------------------------------------

RangeOp = Literal['is', 'is_not', 'gt', 'gte', 'lt', 'lte', 'between', 'not_between', 'set', 'not_set']
_RANGE_OPS: frozenset[str] = frozenset({'is', 'is_not', 'gt', 'gte', 'lt', 'lte', 'between', 'not_between', 'set', 'not_set'})


_RANGE_OP_SQL: dict[str, str] = {
    'is': '=', 'is_not': '!=',
    'gt': '>', 'gte': '>=', 'lt': '<', 'lte': '<=',
}


@dataclass
class RangeFilter:
    op: RangeOp = 'gte'
    from_val: float | None = None
    to_val: float | None = None

    @property
    def is_set(self) -> bool:
        return self.op in ('set', 'not_set') or self.from_val is not None

    def apply(
        self,
        conditions: list[str],
        params: dict[str, object],
        column_expr: str,
        prefix: str = "range",
        as_int: bool = False,
    ) -> None:
        if self.op == 'set':
            conditions.append(f"{column_expr} IS NOT NULL")
            return
        if self.op == 'not_set':
            conditions.append(f"{column_expr} IS NULL")
            return
        if not self.is_set or self.from_val is None:
            return
        coerce = int if as_int else float
        if self.op in _RANGE_OP_SQL:
            _apply_comparison(conditions, params, column_expr, prefix, _RANGE_OP_SQL[self.op], coerce(self.from_val))
        elif self.op in ('between', 'not_between') and self.to_val is not None:
            _apply_between(conditions, params, column_expr, prefix, coerce(self.from_val), coerce(self.to_val), self.op == 'not_between')

    def apply_orm(self, stmt: Any, column: Any) -> Any:
        if self.op == 'set':
            return stmt.where(column.is_not(None))
        if self.op == 'not_set':
            return stmt.where(column.is_(None))
        if self.from_val is None:
            return stmt
        if self.op == 'is':
            return stmt.where(column == self.from_val)
        if self.op == 'is_not':
            return stmt.where(column != self.from_val)
        if self.op == 'gt':
            return stmt.where(column > self.from_val)
        if self.op == 'gte':
            return stmt.where(column >= self.from_val)
        if self.op == 'lt':
            return stmt.where(column < self.from_val)
        if self.op == 'lte':
            return stmt.where(column <= self.from_val)
        if self.op in ('between', 'not_between') and self.to_val is not None:
            cond = column.between(self.from_val, self.to_val)
            return stmt.where(~cond if self.op == 'not_between' else cond)
        return stmt

    def matches(self, value: float | None) -> bool:
        if not self.is_set:
            return True
        if self.op == 'set':
            return value is not None
        if self.op == 'not_set':
            return value is None
        if value is None or self.from_val is None:
            return False
        if self.op == 'is':
            return value == self.from_val
        if self.op == 'is_not':
            return value != self.from_val
        if self.op == 'gt':
            return value > self.from_val
        if self.op == 'gte':
            return value >= self.from_val
        if self.op == 'lt':
            return value < self.from_val
        if self.op == 'lte':
            return value <= self.from_val
        if self.op in ('between', 'not_between') and self.to_val is not None:
            inside = self.from_val <= value <= self.to_val
            return not inside if self.op == 'not_between' else inside
        return True


# ---------------------------------------------------------------------------
# Set filter  (wire: scheduleIds=overlaps&scheduleIds=1&scheduleIds=2)
# Operators match PostgreSQL integer-array ops: &&, @>, <@, and NOT &&.
# ---------------------------------------------------------------------------

SetOp = Literal['overlaps', 'superset', 'subset', 'disjoint']
_SET_OPS: frozenset[str] = frozenset({'overlaps', 'superset', 'subset', 'disjoint'})


@dataclass
class SetFilter:
    op: SetOp = 'overlaps'
    int_values: list[int] = field(default_factory=list)
    str_values: list[str] = field(default_factory=list)

    @property
    def is_set(self) -> bool:
        return bool(self.int_values) or bool(self.str_values)

    def apply(
        self,
        conditions: list[str],
        params: dict[str, object],
        column_expr: str,
        prefix: str = 'set',
    ) -> None:
        if not self.is_set:
            return
        values: list[int] | list[str] = self.int_values or self.str_values
        for i, v in enumerate(values):
            params[f'{prefix}_{i}'] = v
        array_type = 'integer[]' if self.int_values else 'text[]'
        arr = f"ARRAY[{', '.join(f':{prefix}_{i}' for i in range(len(values)))}]::{array_type}"
        if self.op == 'overlaps':
            conditions.append(f"{column_expr} && {arr}")
        elif self.op == 'superset':
            conditions.append(f"{column_expr} @> {arr}")
        elif self.op == 'subset':
            conditions.append(f"{column_expr} <@ {arr}")
        elif self.op == 'disjoint':
            conditions.append(f"NOT ({column_expr} && {arr})")
