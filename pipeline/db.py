import os

from sqlalchemy import create_engine
from sqlalchemy.orm import Session as SASession
from sqlalchemy.orm import sessionmaker

_factory: sessionmaker[SASession] | None = None


def _get_factory() -> sessionmaker[SASession]:
    global _factory
    if _factory is None:
        url = os.environ.get("DATABASE_URL")
        if not url:
            raise SystemExit("ERROR: DATABASE_URL environment variable is not set.")
        if url.startswith("postgresql://"):
            url = url.replace("postgresql://", "postgresql+psycopg://", 1)
        _factory = sessionmaker(bind=create_engine(url))
    return _factory


def Session() -> SASession:
    return _get_factory()()
