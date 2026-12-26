import os
from datetime import UTC, datetime

import requests as http
import sqlalchemy as sa
from flask import Blueprint, Response, jsonify, request

from app.decorators import admin_required
from app.exceptions import ConflictError, NotFoundError
from app.extensions import db
from app.models.user import User, WaitlistEntry, WhitelistEntry
from app.services import user as user_svc
from app.services import waitlist_service, whitelist_service
from app.table_contract import TableQuery

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")


@admin_bp.get("/stats")
@admin_required
def get_stats() -> Response:
    try:
        max_users = int(os.environ.get("MAX_USERS", "0"))
    except ValueError:
        max_users = 0

    active_count = db.session.scalar(sa.select(sa.func.count()).select_from(User)) or 0
    waitlist_count = waitlist_service.count_waiting()
    whitelist_count = db.session.scalar(sa.select(sa.func.count()).select_from(WhitelistEntry)) or 0

    return jsonify({
        "maxUsers": max_users,
        "activeUserCount": active_count,
        "waitlistCount": waitlist_count,
        "whitelistCount": whitelist_count,
    })


@admin_bp.get("/users")
@admin_required
def list_users() -> Response:
    return jsonify(user_svc.list_admin_users(TableQuery(request, user_svc.ADMIN_USERS_TABLE)))


@admin_bp.get("/waitlist")
@admin_required
def list_waitlist() -> Response:
    return jsonify(waitlist_service.list_waitlist(TableQuery(request, waitlist_service.WAITLIST_TABLE)))


@admin_bp.delete("/waitlist/<string:username>")
@admin_required
def delete_waitlist(username: str) -> tuple[str, int]:
    normalized = username.strip().lower()
    entry = db.session.execute(
        sa.select(WaitlistEntry).filter_by(lichess_username=normalized)
    ).scalar_one_or_none()
    if not entry:
        raise NotFoundError("Not found", f"'{normalized}' is not on the waitlist.")

    db.session.delete(entry)
    db.session.commit()
    return "", 204


@admin_bp.get("/whitelist")
@admin_required
def list_whitelist() -> Response:
    return jsonify(whitelist_service.list_whitelist(TableQuery(request, whitelist_service.WHITELIST_TABLE)))


@admin_bp.post("/whitelist")
@admin_required
def add_whitelist() -> tuple[Response, int]:
    data: dict[str, object] = request.get_json(silent=True) or {}
    raw = data.get("lichessUsername")
    if not isinstance(raw, str) or not raw.strip():
        return jsonify({"error": "lichessUsername is required"}), 400

    normalized = raw.strip().lower()

    existing_user = db.session.execute(
        sa.select(User).filter_by(lichess_username=normalized)
    ).scalar_one_or_none()
    if existing_user:
        raise ConflictError("Already registered", f"'{normalized}' already has an account.")

    existing = db.session.execute(
        sa.select(WhitelistEntry).filter_by(lichess_username=normalized)
    ).scalar_one_or_none()
    if existing:
        raise ConflictError("Already whitelisted", f"'{normalized}' is already on the whitelist.")

    entry = WhitelistEntry(
        lichess_username=normalized,
        created_at=datetime.now(UTC),
    )
    db.session.add(entry)
    db.session.commit()

    return jsonify({
        "id": entry.id,
        "lichessUsername": entry.lichess_username,
        "createdAt": entry.created_at.isoformat(),
    }), 201


@admin_bp.delete("/whitelist/<string:username>")
@admin_required
def delete_whitelist(username: str) -> tuple[str, int]:
    normalized = username.strip().lower()
    entry = db.session.execute(
        sa.select(WhitelistEntry).filter_by(lichess_username=normalized)
    ).scalar_one_or_none()
    if not entry:
        raise NotFoundError("Not found", f"'{normalized}' is not on the whitelist.")

    db.session.delete(entry)
    db.session.commit()
    return "", 204


@admin_bp.get("/lichess/player-search")
@admin_required
def lichess_player_search() -> tuple[Response, int] | Response:
    term = request.args.get("term", "").strip()
    if len(term) < 2:
        return jsonify({"result": []})

    try:
        resp = http.get(
            "https://lichess.org/api/player/autocomplete",
            params={"term": term, "object": "true"},
            timeout=5,
        )
        if not resp.ok:
            return jsonify({"result": []})
        data = resp.json()
        return jsonify({"result": data.get("result", [])})
    except http.exceptions.RequestException:
        return jsonify({"result": []})
