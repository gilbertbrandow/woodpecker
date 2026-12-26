from typing import Literal, cast

import sqlalchemy as sa

from app.extensions import db
from app.models.user import WaitlistEntry, WhitelistEntry
from app.table_contract import (
    OrmQuery,
    TableContract,
    TableQuery,
    date_filter,
    multi,
    orm_column,
    orm_search,
    orm_sort,
)
from app.table_query import FilterList

WaitlistStatus = Literal["joined", "whitelisted", "pending"]

WAITLIST_STATUSES: tuple[WaitlistStatus, ...] = ("joined", "whitelisted", "pending")


def _status_expr() -> sa.ColumnElement[str]:
    return sa.case(
        (WaitlistEntry.joined_at.is_not(None), "joined"),
        (
            WaitlistEntry.lichess_username.in_(sa.select(WhitelistEntry.lichess_username)),
            "whitelisted",
        ),
        else_="pending",
    )


def _apply_waitlist_status(stmt: OrmQuery, status: FilterList, key: str) -> OrmQuery:
    return cast(OrmQuery, status.apply_orm(stmt, _status_expr()))


WAITLIST_TABLE: TableContract[OrmQuery] = TableContract(
    name="adminWaitlist",
    path="/admin/waitlist",
    search=orm_search(WaitlistEntry.lichess_username),
    filters={
        "status": multi(WAITLIST_STATUSES, apply=_apply_waitlist_status),
        "createdAt": date_filter(apply=orm_column(WaitlistEntry.created_at)),
        "updatedAt": date_filter(apply=orm_column(WaitlistEntry.updated_at)),
    },
    sorts={
        "lichessUsername": orm_sort(WaitlistEntry.lichess_username),
        "email": orm_sort(WaitlistEntry.email),
        "createdAt": orm_sort(WaitlistEntry.created_at),
        "updatedAt": orm_sort(WaitlistEntry.updated_at),
    },
    default_sort=("createdAt", "desc"),
)


def list_waitlist(tq: TableQuery[OrmQuery]) -> dict[str, object]:
    status_col = _status_expr().label("status")
    query = tq.apply(sa.select(WaitlistEntry, status_col))

    total = db.session.scalar(
        sa.select(sa.func.count()).select_from(query.order_by(None).subquery())
    ) or 0

    rows = db.session.execute(
        query.order_by(WaitlistEntry.id.desc())
        .offset((tq.page - 1) * tq.page_size)
        .limit(tq.page_size)
    ).all()

    return {
        "items": [
            {
                "id": entry.id,
                "lichessUsername": entry.lichess_username,
                "email": entry.email,
                "createdAt": entry.created_at.isoformat(),
                "updatedAt": entry.updated_at.isoformat(),
                "joinedAt": entry.joined_at.isoformat() if entry.joined_at else None,
                "status": entry_status,
            }
            for entry, entry_status in rows
        ],
        "total": total,
    }


def count_waiting() -> int:
    return db.session.scalar(
        sa.select(sa.func.count())
        .select_from(WaitlistEntry)
        .where(WaitlistEntry.joined_at.is_(None))
    ) or 0
