NVM = [ -f "$${NVM_DIR:-$$HOME/.nvm}/nvm.sh" ] && . "$${NVM_DIR:-$$HOME/.nvm}/nvm.sh" && nvm install $(shell cat frontend/.nvmrc) --no-progress || true

DOCKER ?= docker
COMPOSE = $(DOCKER) compose
LOCAL_COMPOSE = $(COMPOSE) -f docker-compose.yml -f docker-compose-local.yml
SEED_DEV_LIMIT ?= 10000


up:
	$(LOCAL_COMPOSE) up

up-build:
	$(LOCAL_COMPOSE) up --build

down:  ## stops containers; local DB data in woodpecker-local-pgdata is preserved
	$(LOCAL_COMPOSE) down

reset-db:  ## destroys local DB data (woodpecker-local-pgdata)
	$(LOCAL_COMPOSE) down -v

logs:
	$(LOCAL_COMPOSE) logs -f

ps:
	$(LOCAL_COMPOSE) ps

build:
	$(LOCAL_COMPOSE) build

shell-backend:
	$(LOCAL_COMPOSE) exec backend bash

shell-db:
	$(LOCAL_COMPOSE) exec db psql -U woodpecker woodpecker

migrate-init:
	$(LOCAL_COMPOSE) exec backend alembic init migrations

migrate:
	$(LOCAL_COMPOSE) exec backend alembic revision --autogenerate -m "$(msg)"

migrate-upgrade:
	$(LOCAL_COMPOSE) exec backend alembic upgrade head

migrate-current:
	$(LOCAL_COMPOSE) exec backend alembic current

migrate-history:
	$(LOCAL_COMPOSE) exec backend alembic history

migrate-rollback:
	$(LOCAL_COMPOSE) exec backend alembic downgrade $(rev)

seed-dev:
	$(MAKE) -C pipeline import-openings
	$(MAKE) -C pipeline import-lichess-tactics ARGS="--limit $(SEED_DEV_LIMIT)"
	$(MAKE) -C pipeline import-scraped-positional
	$(MAKE) -C pipeline import-decoy-positions ARGS="--limit $(SEED_DEV_LIMIT)"

setup:
	$(MAKE) -C backend setup
	$(MAKE) -C frontend setup
	$(MAKE) -C pipeline setup

lint:
	$(MAKE) -C backend lint
	$(MAKE) -C backend table-contracts-check
	$(MAKE) -C frontend lint
	$(MAKE) -C pipeline lint
	$(NVM) && npx --yes markdownlint-cli2 \
		"*.md" "docs/**/*.md" "deploy/README.md" \
		".github/**/*.md" "backend/AGENTS.md" "frontend/AGENTS.md" "pipeline/AGENTS.md" "pipeline/README.md" "pipeline/data/README.md"

table-contracts:
	$(MAKE) -C backend table-contracts

test:
	$(MAKE) -C backend test
	$(MAKE) -C frontend test

.PHONY: table-contracts up up-build down reset-db logs ps build shell-backend shell-db migrate-init migrate migrate-upgrade migrate-current migrate-history migrate-rollback seed-dev setup lint test

