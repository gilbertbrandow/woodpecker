import os
from typing import cast

from flask import Flask
from flask.ctx import AppContext
from flask.globals import app_ctx
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, scoped_session, sessionmaker
from werkzeug.local import LocalProxy

_PLAIN_POSTGRES_SCHEME = "postgresql://"
_PSYCOPG_POSTGRES_SCHEME = "postgresql+psycopg://"


class Base(DeclarativeBase):
    pass


def database_url() -> str:
    url = os.environ["DATABASE_URL"]
    if url.startswith(_PLAIN_POSTGRES_SCHEME):
        return _PSYCOPG_POSTGRES_SCHEME + url.removeprefix(_PLAIN_POSTGRES_SCHEME)
    return url


def build_engine() -> Engine:
    return create_engine(database_url(), pool_pre_ping=True)


def _app_context_id() -> int:
    return id(cast(LocalProxy[AppContext], app_ctx)._get_current_object())


class Database:
    def __init__(self) -> None:
        self.session: scoped_session[Session] = scoped_session(
            sessionmaker(), scopefunc=_app_context_id
        )
        self._engine: Engine | None = None

    @property
    def engine(self) -> Engine:
        if self._engine is None:
            raise RuntimeError("The database engine is created by create_app().")
        return self._engine

    def init_app(self, app: Flask) -> None:
        self._engine = build_engine()
        self.session.session_factory.configure(bind=self._engine)
        app.teardown_appcontext(self._remove_session)

    def _remove_session(self, _exc: BaseException | None) -> None:
        self.session.remove()


db = Database()
