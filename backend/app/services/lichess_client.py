import json
from typing import Any, Required, TypedDict

import requests

from app.exceptions import AppError
from app.services.flags import is_valid_flag

LICHESS_BASE_URL = "https://lichess.org"
USER_AGENT = "woodpecker/1.0"
DEFAULT_TIMEOUT_SECONDS = 10
GAME_EXPORT_TIMEOUT_SECONDS = 60


class LichessUnavailableError(AppError):
    """Raised when Lichess cannot be reached or answers with an error or malformed body (HTTP 502)."""

    status_code = 502


class LichessProfile(TypedDict, total=False):
    flag: str
    country: str


class LichessAccount(TypedDict, total=False):
    username: Required[str]
    avatar: str
    profile: LichessProfile


def _unreachable() -> LichessUnavailableError:
    return LichessUnavailableError("Could not reach Lichess", "Lichess could not be reached. Try again later.")


def _malformed() -> LichessUnavailableError:
    return LichessUnavailableError("Lichess error", "Unexpected response from Lichess API.")


def _headers(access_token: str | None = None, **extra: str) -> dict[str, str]:
    headers = {"User-Agent": USER_AGENT, **extra}
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    return headers


def _json_object(response: requests.Response) -> dict[str, object]:
    try:
        body = response.json()
    except ValueError as exc:
        raise _malformed() from exc
    if not isinstance(body, dict):
        raise _malformed()
    return body


def exchange_code_for_token(code: str, verifier: str, redirect_uri: str, client_id: str) -> str | None:
    try:
        response = requests.post(
            f"{LICHESS_BASE_URL}/api/token",
            json={
                "grant_type": "authorization_code",
                "redirect_uri": redirect_uri,
                "client_id": client_id,
                "code": code,
                "code_verifier": verifier,
            },
            headers=_headers(),
            timeout=DEFAULT_TIMEOUT_SECONDS,
        )
    except requests.RequestException:
        return None
    if not response.ok:
        return None
    try:
        token = response.json().get("access_token")
    except (ValueError, AttributeError):
        return None
    return token if isinstance(token, str) else None


def get_account(access_token: str) -> LichessAccount:
    try:
        response = requests.get(
            f"{LICHESS_BASE_URL}/api/account",
            headers=_headers(access_token),
            timeout=DEFAULT_TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        raise _unreachable() from exc
    if not response.ok:
        raise _unreachable()
    body = _json_object(response)
    username = body.get("username")
    if not isinstance(username, str):
        raise _malformed()
    account: LichessAccount = {"username": username}
    avatar = body.get("avatar")
    if isinstance(avatar, str):
        account["avatar"] = avatar
    profile = body.get("profile")
    if isinstance(profile, dict):
        account["profile"] = _profile(profile)
    return account


def get_user_profile(username: str, timeout: float = DEFAULT_TIMEOUT_SECONDS) -> LichessProfile | None:
    try:
        response = requests.get(
            f"{LICHESS_BASE_URL}/api/user/{username}",
            headers=_headers(),
            timeout=timeout,
        )
    except requests.RequestException as exc:
        raise _unreachable() from exc
    if not response.ok:
        return None
    profile = _json_object(response).get("profile")
    return _profile(profile) if isinstance(profile, dict) else {}


def _profile(raw: dict[object, object]) -> LichessProfile:
    profile: LichessProfile = {}
    flag = raw.get("flag")
    if isinstance(flag, str):
        profile["flag"] = flag
    country = raw.get("country")
    if isinstance(country, str):
        profile["country"] = country
    return profile


def profile_country_code(profile: LichessProfile | None) -> str | None:
    if not profile:
        return None
    raw = profile.get("flag") or profile.get("country")
    return raw if raw and is_valid_flag(raw) else None


def autocomplete_players(term: str) -> list[object]:
    try:
        response = requests.get(
            f"{LICHESS_BASE_URL}/api/player/autocomplete",
            params={"term": term, "object": "true"},
            headers=_headers(),
            timeout=5,
        )
        if not response.ok:
            return []
        result = response.json().get("result", [])
    except (requests.RequestException, ValueError, AttributeError):
        return []
    return result if isinstance(result, list) else []


def export_games_by_ids(game_ids: list[str], api_token: str | None) -> list[dict[str, Any]]:
    try:
        response = requests.post(
            f"{LICHESS_BASE_URL}/api/games/export/_ids",
            params={"opening": "true"},
            data=",".join(game_ids),
            headers=_headers(api_token, Accept="application/x-ndjson", **{"Content-Type": "text/plain"}),
            timeout=GAME_EXPORT_TIMEOUT_SECONDS,
            stream=True,
        )
        response.raise_for_status()
        games: list[dict[str, Any]] = []
        for raw_line in response.iter_lines():
            if not raw_line:
                continue
            game = json.loads(raw_line)
            if isinstance(game, dict):
                games.append(game)
        return games
    except requests.RequestException as exc:
        raise LichessUnavailableError("Lichess game export failed", str(exc)) from exc
    except ValueError as exc:
        raise _malformed() from exc
