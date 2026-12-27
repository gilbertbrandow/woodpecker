import base64
import hashlib
import os
import urllib.parse
from datetime import UTC, datetime

import sqlalchemy as sa

from app.exceptions import NotFoundError
from app.extensions import db
from app.models.user import User, WaitlistEntry
from app.services import lichess_client, whitelist_service

LICHESS_CLIENT_ID = os.environ.get("LICHESS_CLIENT_ID", "woodpecker")
LICHESS_OAUTH_URL = "https://lichess.org/oauth"


def generate_pkce_pair() -> tuple[str, str]:
    verifier = base64.urlsafe_b64encode(os.urandom(32)).rstrip(b"=").decode()
    digest = hashlib.sha256(verifier.encode()).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode()
    return verifier, challenge


def build_lichess_auth_url(challenge: str, redirect_uri: str) -> str:
    params = urllib.parse.urlencode({
        "response_type": "code",
        "client_id": LICHESS_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "scope": "preference:read",
        "code_challenge_method": "S256",
        "code_challenge": challenge,
    })
    return f"{LICHESS_OAUTH_URL}?{params}"


def exchange_code_for_token(code: str, verifier: str, redirect_uri: str) -> str | None:
    return lichess_client.exchange_code_for_token(code, verifier, redirect_uri, LICHESS_CLIENT_ID)


def _get_max_users() -> int:
    try:
        return int(os.environ.get("MAX_USERS", "0"))
    except ValueError:
        return 0


def decide_access(active_count: int, max_users: int, in_whitelist: bool) -> str:
    """Pure function: returns 'onboarding' or 'waitlisted' for a new (non-existing) user."""
    if in_whitelist or (max_users > 0 and active_count < max_users):
        return "onboarding"
    return "waitlisted"


def get_or_create_user(access_token: str) -> dict[str, object]:
    account = lichess_client.get_account(access_token)
    lichess_username = account["username"]
    avatar_url = account.get("avatar")
    country_code = lichess_client.profile_country_code(account.get("profile"))

    existing = db.session.execute(
        sa.select(User).filter_by(lichess_username=lichess_username)
    ).scalar_one_or_none()

    if existing:
        existing.last_login_at = datetime.now(UTC)
        if country_code is not None:
            existing.country_code = country_code
        db.session.commit()
        return {"status": "active", "user_id": existing.id}

    in_whitelist = whitelist_service.is_whitelisted(lichess_username)

    max_users = _get_max_users()
    active_count = db.session.scalar(sa.select(sa.func.count()).select_from(User)) or 0

    status = decide_access(active_count, max_users, in_whitelist)

    if status == "onboarding":
        return {
            "status": "onboarding",
            "lichess_username": lichess_username,
            "avatar_url": avatar_url,
        }

    _upsert_waitlist(lichess_username)
    return {"status": "waitlisted", "lichess_username": lichess_username}


def _upsert_waitlist(lichess_username: str) -> None:
    existing = db.session.execute(
        sa.select(WaitlistEntry).filter_by(lichess_username=lichess_username)
    ).scalar_one_or_none()

    if existing:
        existing.updated_at = datetime.now(UTC)
        existing.joined_at = None
    else:
        now = datetime.now(UTC)
        entry = WaitlistEntry(
            lichess_username=lichess_username,
            created_at=now,
            updated_at=now,
        )
        db.session.add(entry)
    db.session.commit()


def create_user_from_onboarding(lichess_username: str, display_name: str, avatar_url: str | None) -> User:
    now = datetime.now(UTC)
    waitlist_entry = db.session.execute(
        sa.select(WaitlistEntry).where(
            sa.func.lower(WaitlistEntry.lichess_username) == lichess_username.lower()
        )
    ).scalar_one_or_none()
    if waitlist_entry:
        waitlist_entry.joined_at = now

    user = User(
        lichess_username=lichess_username,
        display_name=display_name,
        avatar_url=avatar_url,
        created_at=now,
        last_login_at=now,
    )
    db.session.add(user)
    db.session.commit()
    return user


def update_waitlist_email(lichess_username: str, email: str) -> WaitlistEntry:
    entry = db.session.execute(
        sa.select(WaitlistEntry).filter_by(lichess_username=lichess_username)
    ).scalar_one_or_none()

    if not entry:
        raise NotFoundError("Not found", "Your waitlist entry could not be found.")

    entry.email = email
    entry.updated_at = datetime.now(UTC)
    db.session.commit()
    return entry


def is_access_approved(lichess_username: str) -> bool:
    """Return True if a waitlisted user now qualifies for onboarding."""
    in_whitelist = whitelist_service.is_whitelisted(lichess_username)
    max_users = _get_max_users()
    active_count = db.session.scalar(sa.select(sa.func.count()).select_from(User)) or 0
    return decide_access(active_count, max_users, in_whitelist) == "onboarding"


def get_waitlist_email(lichess_username: str) -> str | None:
    entry = db.session.execute(
        sa.select(WaitlistEntry).filter_by(lichess_username=lichess_username)
    ).scalar_one_or_none()
    return entry.email if entry else None
