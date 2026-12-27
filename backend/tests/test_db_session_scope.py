import pytest
import sqlalchemy as sa
from flask import Flask, request_finished
from flask.testing import FlaskClient
from sqlalchemy.orm import Session

from app.extensions import db
from app.models.user import WaitlistEntry

UNCOMMITTED_USERNAME = "session_scope_uncommitted"


@pytest.mark.integration
def test_each_request_gets_a_fresh_session_without_the_previous_uncommitted_work(
    app: Flask, client: FlaskClient, _db_schema: None
) -> None:
    sessions: list[Session] = []
    visible_usernames: list[list[str]] = []

    def record_request_session(_sender: Flask, **_extra: object) -> None:
        session = db.session()
        sessions.append(session)
        visible_usernames.append(
            list(
                session.scalars(
                    sa.select(WaitlistEntry.lichess_username).where(
                        WaitlistEntry.lichess_username == UNCOMMITTED_USERNAME
                    )
                )
            )
        )
        if len(sessions) == 1:
            session.add(WaitlistEntry(lichess_username=UNCOMMITTED_USERNAME))
            session.flush()

    with request_finished.connected_to(record_request_session, app):
        assert client.get("/health").status_code == 200
        assert client.get("/health").status_code == 200

    first, second = sessions
    assert first is not second
    assert visible_usernames == [[], []]
    assert not first.in_transaction()
