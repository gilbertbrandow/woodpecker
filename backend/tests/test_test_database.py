import sqlalchemy as sa
from flask import Flask
from sqlalchemy.orm import Session, scoped_session

from app.extensions import db
from app.models.user import WhitelistEntry


def _visible_from_another_connection(username: str) -> bool:
    with db.engine.connect() as connection:
        return bool(
            connection.execute(
                sa.text("SELECT EXISTS (SELECT 1 FROM whitelist WHERE lichess_username = :u)"),
                {"u": username},
            ).scalar()
        )


def test_app_uses_the_database_the_test_run_started(app: Flask, postgres_url: str) -> None:
    assert db.engine.url.render_as_string(hide_password=False) == postgres_url


def test_db_session_commits_stay_inside_the_test(db_session: scoped_session[Session]) -> None:
    db_session.add(WhitelistEntry(lichess_username="rolled_back"))
    db_session.commit()

    assert db_session.scalar(sa.select(WhitelistEntry.lichess_username)) == "rolled_back"
    assert not _visible_from_another_connection("rolled_back")


def test_committed_db_session_commits_for_real(committed_db_session: scoped_session[Session]) -> None:
    committed_db_session.add(WhitelistEntry(lichess_username="committed"))
    committed_db_session.commit()

    assert _visible_from_another_connection("committed")
