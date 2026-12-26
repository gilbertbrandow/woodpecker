
import sqlalchemy as sa

from app.extensions import db
from app.models.user import User
from app.selectable import UserSelectorOut
from app.services.user_ref import user_ref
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


def _to_selectable(u: User) -> UserSelectorOut:
    ref = user_ref(u)
    return {
        "id": ref["id"],  # type: ignore[typeddict-item]
        "displayName": ref["displayName"],  # type: ignore[typeddict-item]
        "avatarUrl": ref["avatarUrl"],  # type: ignore[typeddict-item]
        "isPresent": ref["isPresent"],  # type: ignore[typeddict-item]
        "countryCode": ref["countryCode"],  # type: ignore[typeddict-item]
    }


def get_users_by_ids(ids: list[int]) -> list[UserSelectorOut]:
    if not ids:
        return []
    rows = db.session.scalars(sa.select(User).where(User.id.in_(ids))).all()
    return [_to_selectable(u) for u in rows]


def suggest_users(exclude_id: int | None = None, limit: int = 5) -> list[UserSelectorOut]:
    stmt = sa.select(User).order_by(User.last_seen_at.desc().nulls_last()).limit(limit)
    if exclude_id is not None:
        stmt = stmt.where(User.id != exclude_id)
    rows = db.session.scalars(stmt).all()
    return [_to_selectable(u) for u in rows]


def search_users(q: str, limit: int = 10) -> list[UserSelectorOut]:
    pattern = f"%{q}%"
    rows = db.session.scalars(
        sa.select(User)
        .where(User.display_name.ilike(pattern))
        .order_by(User.display_name)
        .limit(limit)
    ).all()
    return [_to_selectable(u) for u in rows]


def _apply_role(stmt: OrmQuery, role: FilterList, key: str) -> OrmQuery:
    role_bools = [v == "admin" for v in role.str_values]
    if role.op == "is_not":
        return stmt.where(User.is_superadmin.not_in(role_bools))
    return stmt.where(User.is_superadmin.in_(role_bools))


ADMIN_USERS_TABLE: TableContract[OrmQuery] = TableContract(
    name="adminUsers",
    path="/admin/users",
    search=orm_search(User.lichess_username),
    filters={
        "role": multi(["admin", "default"], apply=_apply_role),
        "createdAt": date_filter(apply=orm_column(User.created_at)),
        "lastLoginAt": date_filter(apply=orm_column(User.last_login_at)),
        "lastSeenAt": date_filter(apply=orm_column(User.last_seen_at)),
    },
    sorts={
        "displayName": orm_sort(User.display_name),
        "lichessUsername": orm_sort(User.lichess_username),
        "countryCode": orm_sort(User.country_code),
        "createdAt": orm_sort(User.created_at),
        "lastLoginAt": orm_sort(User.last_login_at),
        "lastSeenAt": orm_sort(User.last_seen_at),
    },
    default_sort=("createdAt", "desc"),
)


def list_admin_users(tq: TableQuery[OrmQuery]) -> dict[str, object]:
    stmt = tq.apply(sa.select(User))
    total = db.session.scalar(sa.select(sa.func.count()).select_from(stmt.order_by(None).subquery())) or 0
    users = db.session.scalars(
        stmt.order_by(User.id.desc())
        .offset((tq.page - 1) * tq.page_size)
        .limit(tq.page_size)
    ).all()
    return {
        "items": [
            {
                **user_ref(u),
                "lichessUsername": u.lichess_username,
                "createdAt": u.created_at.isoformat(),
                "lastLoginAt": u.last_login_at.isoformat() if u.last_login_at else None,
                "lastSeenAt": u.last_seen_at.isoformat() if u.last_seen_at else None,
                "isSuperAdmin": u.is_superadmin,
            }
            for u in users
        ],
        "total": total,
    }
