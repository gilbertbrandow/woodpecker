from datetime import UTC, datetime
from unittest.mock import patch

import pytest
from flask import Flask

from app.models.user import User
from app.services.lichess_client import LichessUnavailableError

APP_ORIGIN = "http://localhost:5173"


def _make_user(db_session, *, username: str, is_superadmin: bool = False, country_code: str | None = None) -> User:  # type: ignore[no-untyped-def]
    user = User(
        lichess_username=username,
        display_name=username,
        is_superadmin=is_superadmin,
        country_code=country_code,
        created_at=datetime.now(UTC),
    )
    db_session.add(user)
    db_session.flush()
    return user


def _unavailable() -> LichessUnavailableError:
    return LichessUnavailableError("Could not reach Lichess", "Lichess could not be reached. Try again later.")


@pytest.mark.integration
class TestAuthCallback:
    def _callback(self, app: Flask) -> str:
        with app.test_client() as client:
            with client.session_transaction() as sess:
                sess["code_verifier"] = "verifier"
            response = client.get("/auth/callback?code=abc")
        assert response.status_code == 302
        return response.headers["Location"]

    def test_token_failure_redirects_with_token_failed(self, app: Flask, db_session) -> None:  # type: ignore[no-untyped-def]
        with patch("app.services.lichess_client.exchange_code_for_token", return_value=None):
            assert self._callback(app) == f"{APP_ORIGIN}?error=token_failed"

    def test_account_failure_redirects_with_user_fetch_failed(self, app: Flask, db_session) -> None:  # type: ignore[no-untyped-def]
        with patch("app.services.lichess_client.exchange_code_for_token", return_value="tok"), \
             patch("app.services.lichess_client.get_account", side_effect=_unavailable()):
            assert self._callback(app) == f"{APP_ORIGIN}?error=user_fetch_failed"

    def test_returning_user_gets_country_and_redirects_home(self, app: Flask, db_session) -> None:  # type: ignore[no-untyped-def]
        user = _make_user(db_session, username="callbackreturner")
        db_session.commit()
        account = {"username": "callbackreturner", "profile": {"flag": "SE"}}
        with patch("app.services.lichess_client.exchange_code_for_token", return_value="tok"), \
             patch("app.services.lichess_client.get_account", return_value=account):
            assert self._callback(app) == APP_ORIGIN
        db_session.refresh(user)
        assert user.country_code == "SE"


@pytest.mark.integration
class TestRefreshCountry:
    def _post(self, app: Flask, user_id: int):  # type: ignore[no-untyped-def]
        with app.test_client() as client:
            with client.session_transaction() as sess:
                sess["user_id"] = user_id
            return client.post("/settings/refresh-country")

    def test_updates_country_from_profile(self, app: Flask, db_session) -> None:  # type: ignore[no-untyped-def]
        user = _make_user(db_session, username="refresher")
        db_session.commit()
        with patch("app.services.lichess_client.get_user_profile", return_value={"country": "DE"}):
            response = self._post(app, user.id)
        assert response.status_code == 200
        assert response.get_json()["countryCode"] == "DE"

    def test_unknown_lichess_user_keeps_country(self, app: Flask, db_session) -> None:  # type: ignore[no-untyped-def]
        user = _make_user(db_session, username="refreshkeeper", country_code="FR")
        db_session.commit()
        with patch("app.services.lichess_client.get_user_profile", return_value=None):
            response = self._post(app, user.id)
        assert response.status_code == 200
        assert response.get_json()["countryCode"] == "FR"

    def test_unreachable_lichess_returns_502_envelope(self, app: Flask, db_session) -> None:  # type: ignore[no-untyped-def]
        user = _make_user(db_session, username="refreshoffline")
        db_session.commit()
        with patch("app.services.lichess_client.get_user_profile", side_effect=_unavailable()):
            response = self._post(app, user.id)
        assert response.status_code == 502
        assert response.get_json() == {
            "title": "Could not reach Lichess",
            "detail": "Lichess could not be reached. Try again later.",
        }


@pytest.mark.integration
class TestPlayerSearch:
    def test_returns_lichess_results(self, app: Flask, db_session) -> None:  # type: ignore[no-untyped-def]
        admin = _make_user(db_session, username="searchadmin", is_superadmin=True)
        db_session.commit()
        players = [{"name": "MagnusCarlsen", "id": "magnuscarlsen"}]
        with patch("app.services.lichess_client.autocomplete_players", return_value=players) as autocomplete, app.test_client() as client:
            with client.session_transaction() as sess:
                sess["user_id"] = admin.id
            response = client.get("/admin/lichess/player-search?term=magnus")
        assert response.status_code == 200
        assert response.get_json() == {"result": players}
        autocomplete.assert_called_once_with("magnus")
