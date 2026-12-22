from typing import Literal

import sqlalchemy as sa

from app.extensions import db
from app.models.user import WaitlistEntry, WhitelistEntry
from app.table_query import DateFilter, FilterList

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


def list_waitlist(
    page: int,
    page_size: int,
    search: str | None,
    status: FilterList,
    created_at: DateFilter,
    updated_at: DateFilter,
) -> dict[str, object]:
    status_col = _status_expr().label("status")
    query = sa.select(WaitlistEntry, status_col)
    if search:
        query = query.where(WaitlistEntry.lichess_username.ilike(f"%{search.lower()}%"))

    status_filter = FilterList(
        op=status.op,
        str_values=[v for v in status.str_values if v in WAITLIST_STATUSES],
    )
    query = status_filter.apply_orm(query, _status_expr())
    query = created_at.apply_orm(query, WaitlistEntry.created_at)
    query = updated_at.apply_orm(query, WaitlistEntry.updated_at)

    total = db.session.scalar(
        sa.select(sa.func.count()).select_from(query.subquery())
    ) or 0

    rows = db.session.execute(
        query.order_by(WaitlistEntry.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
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
