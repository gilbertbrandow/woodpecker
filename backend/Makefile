setup:
	python3 -m venv .venv
	.venv/bin/pip install --upgrade pip
	.venv/bin/pip install -r requirements.txt

lint:
	.venv/bin/ruff check app/ migrations/ tests/
	.venv/bin/mypy app/ migrations/ tests/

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
	.venv/bin/flask db upgrade

table-contracts:
	SECRET_KEY=$${SECRET_KEY:-table-contracts} DATABASE_URL=$${DATABASE_URL:-postgresql://unused@localhost/unused} .venv/bin/flask --app app table-contracts-export

table-contracts-check:
	SECRET_KEY=$${SECRET_KEY:-table-contracts} DATABASE_URL=$${DATABASE_URL:-postgresql://unused@localhost/unused} .venv/bin/flask --app app table-contracts-export --check

.PHONY: setup lint test test-integration test-all dev-session migrate table-contracts table-contracts-check
