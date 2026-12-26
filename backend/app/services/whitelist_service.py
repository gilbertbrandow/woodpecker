"""Whitelist management: check, add.

All whitelist operations normalise Lichess usernames to lowercase before
any DB interaction. Callers should not pre-normalise.
"""
from datetime import UTC, datetime

import sqlalchemy as sa

from app.extensions import db
from app.models.user import User, WhitelistEntry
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


def is_whitelisted(lichess_username: str) -> bool:
    normalized = lichess_username.lower()
    return (
        db.session.execute(
            db.select(WhitelistEntry).filter_by(lichess_username=normalized)
        ).scalar_one_or_none()
        is not None
    )


def add(lichess_username: str) -> bool:
    """Add a username to the whitelist. Returns True if added, False if already present."""
    normalized = lichess_username.lower()
    if db.session.execute(
        db.select(WhitelistEntry).filter_by(lichess_username=normalized)
    ).scalar_one_or_none():
        return False
    db.session.add(WhitelistEntry(
        lichess_username=normalized,
        created_at=datetime.now(UTC),
    ))
    db.session.commit()
    return True


def _apply_status(stmt: OrmQuery, status: FilterList, key: str) -> OrmQuery:
    registered = WhitelistEntry.lichess_username.in_(sa.select(User.lichess_username))
    selected = set(status.str_values)
    conditions: list[sa.ColumnElement[bool]] = []
    if "registered" in selected:
        conditions.append(registered)
    if "pending" in selected:
        conditions.append(~registered)
    matched = sa.or_(*conditions)
    return stmt.where(~matched if status.op == "is_not" else matched)


WHITELIST_TABLE: TableContract[OrmQuery] = TableContract(
    name="adminWhitelist",
    path="/admin/whitelist",
    search=orm_search(WhitelistEntry.lichess_username),
    filters={
        "status": multi(["registered", "pending"], apply=_apply_status),
        "createdAt": date_filter(apply=orm_column(WhitelistEntry.created_at)),
    },
    sorts={
        "lichessUsername": orm_sort(WhitelistEntry.lichess_username),
        "createdAt": orm_sort(WhitelistEntry.created_at),
    },
    default_sort=("createdAt", "desc"),
)


def list_whitelist(tq: TableQuery[OrmQuery]) -> dict[str, object]:
    stmt = tq.apply(sa.select(WhitelistEntry))
    total = db.session.scalar(sa.select(sa.func.count()).select_from(stmt.order_by(None).subquery())) or 0
    entries = db.session.scalars(
        stmt.order_by(WhitelistEntry.id.desc())
        .offset((tq.page - 1) * tq.page_size)
        .limit(tq.page_size)
    ).all()
    registered_usernames: set[str] = set(
        db.session.scalars(
            sa.select(User.lichess_username).where(
                User.lichess_username.in_([e.lichess_username for e in entries])
            )
        ).all()
    )
    return {
        "items": [
            {
                "id": e.id,
                "lichessUsername": e.lichess_username,
                "createdAt": e.created_at.isoformat(),
                "isRegistered": e.lichess_username in registered_usernames,
            }
            for e in entries
        ],
        "total": total,
    }
