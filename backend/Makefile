setup:
	uv sync --locked

lint:
	.venv/bin/ruff check app/ migrations/ tests/ scripts/
	.venv/bin/mypy app/ migrations/ tests/ scripts/
	.venv/bin/deptry app/ migrations/
	.venv/bin/python scripts/check_dependency_health.py
	.venv/bin/python scripts/check_python_version.py

test:
	.venv/bin/pytest -m "not integration"

test-integration:
	.venv/bin/pytest -m integration

test-all:
	.venv/bin/pytest

dev-session:
	@[ -n "$(USERNAME)" ] || (echo "error: USERNAME is required  Usage: make dev-session USERNAME=<lichess_username>" >&2 && exit 1)
	@set -a && . ../.env && set +a && \
	DATABASE_URL="postgresql://$${POSTGRES_USER:-woodpecker}:$${POSTGRES_PASSWORD:-woodpecker}@localhost:5432/$${POSTGRES_DB:-woodpecker}" \
	.venv/bin/python scripts/dev_session.py $(USERNAME)

migrate:
	.venv/bin/alembic -c migrations/alembic.ini upgrade head

table-contracts:
	SECRET_KEY=$${SECRET_KEY:-table-contracts} DATABASE_URL=$${DATABASE_URL:-postgresql://unused@localhost/unused} .venv/bin/flask --app app table-contracts-export

table-contracts-check:
	SECRET_KEY=$${SECRET_KEY:-table-contracts} DATABASE_URL=$${DATABASE_URL:-postgresql://unused@localhost/unused} .venv/bin/flask --app app table-contracts-export --check

.PHONY: setup lint test test-integration test-all dev-session migrate table-contracts table-contracts-check
