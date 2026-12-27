import json
from collections.abc import Sequence
from unittest.mock import MagicMock, patch

import pytest
import requests

from app.services import lichess_client
from app.services.lichess_client import LichessUnavailableError


def _response(status: int = 200, body: object = None, lines: Sequence[object] | None = None) -> MagicMock:
    response = MagicMock(spec=requests.Response)
    response.ok = 200 <= status < 300
    response.status_code = status
    if isinstance(body, Exception):
        response.json.side_effect = body
    else:
        response.json.return_value = body
    response.iter_lines.return_value = [json.dumps(line).encode() for line in lines or []]
    if not response.ok:
        response.raise_for_status.side_effect = requests.HTTPError(f"{status} error")
    return response


class TestGetAccount:
    def test_returns_typed_account(self) -> None:
        body = {"username": "Alice", "avatar": "https://a/1.png", "profile": {"flag": "SE", "bio": "x"}, "perfs": {}}
        with patch("requests.get", return_value=_response(body=body)) as get:
            account = lichess_client.get_account("tok")
        assert account == {"username": "Alice", "avatar": "https://a/1.png", "profile": {"flag": "SE"}}
        assert get.call_args.kwargs["headers"]["Authorization"] == "Bearer tok"
        assert get.call_args.args[0] == "https://lichess.org/api/account"

    def test_omits_missing_optional_fields(self) -> None:
        with patch("requests.get", return_value=_response(body={"username": "bob", "avatar": None})):
            assert lichess_client.get_account("tok") == {"username": "bob"}

    def test_error_status_raises_unavailable(self) -> None:
        with patch("requests.get", return_value=_response(status=401, body={})), pytest.raises(LichessUnavailableError):
            lichess_client.get_account("tok")

    def test_network_error_raises_unavailable(self) -> None:
        with patch("requests.get", side_effect=requests.ConnectionError("down")), pytest.raises(LichessUnavailableError):
            lichess_client.get_account("tok")

    def test_missing_username_raises_unavailable(self) -> None:
        with patch("requests.get", return_value=_response(body={"avatar": "x"})), pytest.raises(LichessUnavailableError):
            lichess_client.get_account("tok")

    def test_non_json_body_raises_unavailable(self) -> None:
        with patch("requests.get", return_value=_response(body=ValueError("not json"))), pytest.raises(LichessUnavailableError):
            lichess_client.get_account("tok")

    def test_errors_are_distinct_instances(self) -> None:
        raised: list[LichessUnavailableError] = []
        with patch("requests.get", return_value=_response(status=500, body={})):
            for _ in range(2):
                with pytest.raises(LichessUnavailableError) as exc_info:
                    lichess_client.get_account("tok")
                raised.append(exc_info.value)
        assert raised[0] is not raised[1]


class TestExchangeCodeForToken:
    def test_returns_access_token(self) -> None:
        with patch("requests.post", return_value=_response(body={"access_token": "abc"})) as post:
            token = lichess_client.exchange_code_for_token("code", "verifier", "http://cb", "client")
        assert token == "abc"
        assert post.call_args.kwargs["json"]["client_id"] == "client"
        assert post.call_args.kwargs["json"]["code_verifier"] == "verifier"

    def test_error_status_returns_none(self) -> None:
        with patch("requests.post", return_value=_response(status=400, body={})):
            assert lichess_client.exchange_code_for_token("c", "v", "r", "id") is None

    def test_network_error_returns_none(self) -> None:
        with patch("requests.post", side_effect=requests.Timeout()):
            assert lichess_client.exchange_code_for_token("c", "v", "r", "id") is None

    def test_missing_token_returns_none(self) -> None:
        with patch("requests.post", return_value=_response(body={"token_type": "Bearer"})):
            assert lichess_client.exchange_code_for_token("c", "v", "r", "id") is None


class TestGetUserProfile:
    def test_returns_profile(self) -> None:
        with patch("requests.get", return_value=_response(body={"profile": {"country": "DE"}})) as get:
            assert lichess_client.get_user_profile("bob") == {"country": "DE"}
        assert get.call_args.args[0] == "https://lichess.org/api/user/bob"

    def test_user_without_profile_returns_empty(self) -> None:
        with patch("requests.get", return_value=_response(body={"username": "bob"})):
            assert lichess_client.get_user_profile("bob") == {}

    def test_error_status_returns_none(self) -> None:
        with patch("requests.get", return_value=_response(status=404, body={})):
            assert lichess_client.get_user_profile("ghost") is None

    def test_network_error_raises_unavailable(self) -> None:
        with patch("requests.get", side_effect=requests.ConnectionError()), pytest.raises(LichessUnavailableError):
            lichess_client.get_user_profile("bob")


class TestProfileCountryCode:
    def test_prefers_flag(self) -> None:
        assert lichess_client.profile_country_code({"flag": "SE", "country": "DE"}) == "SE"

    def test_falls_back_to_country(self) -> None:
        assert lichess_client.profile_country_code({"country": "DE"}) == "DE"

    def test_rejects_unknown_code(self) -> None:
        assert lichess_client.profile_country_code({"flag": "XX-NOPE"}) is None

    def test_none_and_empty(self) -> None:
        assert lichess_client.profile_country_code(None) is None
        assert lichess_client.profile_country_code({}) is None


class TestAutocompletePlayers:
    def test_returns_result_list(self) -> None:
        players = [{"name": "Magnus"}]
        with patch("requests.get", return_value=_response(body={"result": players})):
            assert lichess_client.autocomplete_players("mag") == players

    @pytest.mark.parametrize(
        "response",
        [
            _response(status=503, body={}),
            _response(body=ValueError("bad")),
            _response(body={"result": "nope"}),
            _response(body=["unexpected"]),
        ],
    )
    def test_failures_return_empty(self, response: MagicMock) -> None:
        with patch("requests.get", return_value=response):
            assert lichess_client.autocomplete_players("mag") == []

    def test_network_error_returns_empty(self) -> None:
        with patch("requests.get", side_effect=requests.ConnectionError()):
            assert lichess_client.autocomplete_players("mag") == []


class TestExportGamesByIds:
    def test_parses_ndjson_lines(self) -> None:
        games = [{"id": "a1", "moves": "e4 e5"}, {"id": "b2", "moves": "d4"}]
        with patch("requests.post", return_value=_response(lines=games)) as post:
            assert lichess_client.export_games_by_ids(["a1", "b2"], "tok") == games
        kwargs = post.call_args.kwargs
        assert kwargs["data"] == "a1,b2"
        assert kwargs["headers"]["Authorization"] == "Bearer tok"
        assert kwargs["headers"]["Accept"] == "application/x-ndjson"

    def test_without_token_sends_no_authorization(self) -> None:
        with patch("requests.post", return_value=_response(lines=[])) as post:
            lichess_client.export_games_by_ids(["a1"], None)
        assert "Authorization" not in post.call_args.kwargs["headers"]

    def test_http_error_raises_unavailable(self) -> None:
        with patch("requests.post", return_value=_response(status=429)), pytest.raises(LichessUnavailableError):
            lichess_client.export_games_by_ids(["a1"], None)
