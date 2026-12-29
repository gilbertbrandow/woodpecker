# Backend Agent Guide

## Exception hierarchy

All user-facing errors must be raised as `AppError` subclasses from `app/exceptions.py`. Never use raw Python builtins for errors that map to HTTP responses.

| Class | HTTP | When to raise |
| ------- | ------ | --------------- |
| `ValidationError` | 422 | User-supplied input fails semantic validation |
| `NotFoundError` | 404 | A resource the user requested does not exist |
| `ConflictError` | 409 | The action conflicts with current resource state |
| `ForbiddenError` | 403 | The authenticated user lacks permission |
| `UnsupportedParameterError` | 400 | A table request uses a parameter its TableContract does not declare (raised by `TableQuery`) |
| `LichessUnavailableError` | 502 | Lichess cannot be reached or answers with an error or malformed body (raised by `lichess_client`) |

Both `title` and `detail` are required — no optional fields. `title` is the short label shown in the toast; `detail` is the user-facing sentence explaining what went wrong. Both are shown verbatim in the frontend.

```python
# Good
raise ValidationError("Name required", "Please provide a name for the subset.")
raise NotFoundError("Subset not found", "The requested subset does not exist.")
raise ConflictError("Already enrolled", "You are already enrolled in this schedule.")
raise ForbiddenError("Access denied", "You do not have permission to perform this action.")

# Wrong — do not use raw builtins for user-facing errors
raise ValueError("Name required")
raise LookupError("Not found")
```

The error handler in `app/errors.py` catches `AppError` and serialises it to `{"title": ..., "detail": ...}` with the correct status code. The 500 handler also uses this envelope shape so the frontend can always parse errors consistently.

## Error handler — do not modify without care

`app/errors.py` registers three handlers:

- `AppError` → `{"title": e.title, "detail": e.detail}` + `e.status_code`
- `HTTPException` (Werkzeug) → structured envelope + `e.code`
- Unhandled `Exception` → generic 500 envelope + logs via `app.logger.error`

Do not add `sentry_sdk.capture_exception()` calls anywhere in route handlers or services — `FlaskIntegration` captures unhandled exceptions automatically, and `AppError` subclasses are in `ignore_errors` so they are silently ignored by Sentry (they are expected domain errors, not bugs).

## Sentry

- **Captures:** unhandled exceptions (5xx) only — bugs, not domain errors
- **Ignores:** all `AppError` subclasses via `ignore_errors=[AppError]` in `sentry_sdk.init()`
- **User context:** set in a `before_request` hook via `sentry_sdk.set_user({"id": str(user_id)})`
- **Environment:** `FLASK_ENV` env var, defaults to `"production"` in code. `docker-compose-prod.yml` sets `production` explicitly; the base `docker-compose.yml` defaults it to `development` and the `app` fixture in `tests/conftest.py` sets `test`, so nothing but prod is tagged `production`.
- **DSN:** `SENTRY_DSN` env var — Sentry is fully disabled when unset (local dev default)
- **Tests never report:** the `app` fixture in `tests/conftest.py` drops `SENTRY_DSN` before `create_app()`, so a real DSN in the root `.env` cannot send test traffic to Sentry. `tests/test_sentry_disabled_in_tests.py` guards this.

## Table endpoints

Every server-paginated list endpoint declares a `TableContract` (`app/table_contract.py`) in its service. The contract is the only place that says what the table can search, filter and sort by; `TableQuery` parses the request strictly against it and the frontend types are generated from it (ADR 0035). Never read pagination, filter or sort params from `request.args` directly.

```python
# service
THINGS_TABLE: TableContract[SqlQuery] = TableContract(
    name="things",
    path="/things",
    search=sql_search("t.name"),
    filters={
        "userId": entity(apply=sql_column("t.user_id", as_int=True)),
        "status": multi(["active", "done"], apply=sql_status(_STATUS_SQL)),
        "createdAt": date_filter(apply=sql_column("DATE(t.created_at)")),
    },
    sorts={"name": sql_sort("t.name"), "createdAt": sql_sort("t.created_at")},
    default_sort=("createdAt", "desc"),
    params={"locked": "bool"},
)

def list_things(tq: TableQuery[SqlQuery]) -> dict[str, object]:
    query = tq.apply(SqlQuery())
    if tq.flag("locked"):
        query.conditions.append("t.locked_at IS NOT NULL")
    rows = db.session.execute(sa.text(
        f"SELECT ..., COUNT(*) OVER() AS total_count FROM things t {query.where}"
        f" ORDER BY {query.order_by}, t.id DESC LIMIT :page_limit OFFSET :page_offset"
    ), {**query.params, **tq.paginator.params}).all()
    items, total = tq.paginator.paginate(rows, _row_to_dict)
    return {"items": items, "total": total}

# route
@bp.get("/things")
@login_required
def list_things() -> Response:
    return jsonify(things_svc.list_things(TableQuery(request, things_svc.THINGS_TABLE)))
```

- A contract has one target type: `SqlQuery` (raw SQL), an ORM `sa.Select` (`orm_column`, `orm_search`, `orm_sort`), or rows. A filter may also have a `rows=` stage for values computed after the query; call `tq.apply_rows(items)` for those. A sort has exactly one stage.
- Filter and sort functions take the parsed value and return the updated target. Use the helpers, or write your own function when the SQL is special.
- Undeclared keys, operators, values, sorts and malformed values raise `UnsupportedParameterError` (400).
- After changing a contract run `make table-contracts` to regenerate `frontend/src/generated/tableContracts.ts`. CI fails when it is stale.
- `tests/test_table_contract_conformance.py` calls every registered contract with every declared filter operator and sort, and fails if a declared filter, sort or param is never applied. For `SqlQuery` targets it also fails when the service never reads `query.where` (while conditions exist) or `query.order_by`, so always build SQL from those two properties rather than from `query.conditions` directly. If a new contract has a path param or param the test has no seed value for, add one to its `world` fixture.

## Services own errors, routes own HTTP

Business logic and all raises live in `backend/app/services/`. Route handlers only parse the request, call a service, and return JSON. A route handler that raises an `AppError` directly is a code smell.

## Lichess API

All calls to Lichess go through `app/services/lichess_client.py`, a thin wrapper over `requests` that owns the base URL, the `User-Agent`, bearer-token auth, timeouts and error mapping. Routes and other services never import `requests` for Lichess. Failures surface as `LichessUnavailableError`; patch the client's functions (e.g. `app.services.lichess_client.get_account`) in tests.

## Database session and migrations

- `app/extensions.py` holds the declarative `Base`, `database_url()` (`DATABASE_URL` with `postgresql://` rewritten to `postgresql+psycopg://`) and `db`. `create_app()` calls `db.init_app(app)`, which builds one engine with `pool_pre_ping=True` and binds `db.session` to it.
- `db.session` is a `scoped_session` keyed on the Flask app context: one session per request or CLI command, removed in `teardown_appcontext`, so uncommitted work is rolled back. Import `select`, `func` and the rest from `sqlalchemy`, not from `db`.
- Migrations are plain Alembic. `migrations/env.py` builds its engine from the same `database_url()`, takes `Base.metadata` as its target, refuses to run online when `MIGRATIONS_DISABLED` is set, and writes no file for an empty autogenerate.
- From `backend/` run `.venv/bin/alembic -c migrations/alembic.ini <command>`. The Docker images set `ALEMBIC_CONFIG`, so inside a container `alembic upgrade head`, `alembic heads`, `alembic current`, `alembic history`, `alembic downgrade <rev>`, `alembic revision --autogenerate -m "..."` and `alembic check` work as they are. Tests apply migrations with `alembic.command.upgrade`.

## Migration checks

The "Database migrations" PR check (`.github/workflows/db-migrations.yml`) runs on every pull request to `main` against a Postgres 16 service, pinned by digest to prod's major version. Dependabot does not update `services:` images, so keep that tag in step with `docker-compose.yml` by hand. Each step is a subcommand of `scripts/check_migrations.py` (stdlib only, run with `.venv/bin/python`), so a failure can be reproduced locally:

| Step | Command | Fails when |
| ------ | --------- | ------------ |
| Single head | `check_migrations.py single-head` | `alembic heads` prints more than one `(head)`: two migrations share a parent. Point yours at `main`'s head, or run `alembic merge heads -m "merge heads"` and commit the merge revision. |
| squawk | `check_migrations.py lint --base origin/main` | A revision file the PR adds or changes renders to SQL that squawk flags. Revisions already on `main` are not linted, and the step passes with "nothing to lint" when none changed. |
| Upgrade | `alembic upgrade head` | Any migration fails on an empty database. |
| Models match migrations | `check_migrations.py check` | `alembic check` finds a difference: a model changed without a migration. Run `make migrate msg="..."` and commit the result. |
| Round trip | `check_migrations.py round-trip --base origin/main` | Downgrading from head to the base branch's head, or upgrading again, fails. It covers only the PR's new revisions and is skipped when there are none. |

To run them locally, point `DATABASE_URL` at a scratch database (not your dev database: the round trip downgrades it) and put squawk on `PATH`, or pass `--squawk <path>`. The workflow pins the squawk release binary by SHA-256 in its `env:`; squawk is not a Python dependency, so it never reaches `uv.lock` or an image. To bump it, take the new checksum from the release's asset digests (`gh api repos/sbdchd/squawk/releases/tags/v<version> --jq '.assets[] | "\(.digest) \(.name)"'`).

### Reading a squawk finding

The lint step renders each changed revision with `alembic upgrade <down_revision>:<revision> --sql` and lints that revision's section. A finding names the rule, links to its page on squawkhq.com and points at the rendered SQL statement, so map it back to the `op.*` call that produced it. Fix the migration; the rule page shows the safe pattern. Only when a rule is wrong for this project, exclude it in `migrations/squawk.toml` with a one-line reason. The current exclusions and their reasons are listed there.

The offline render means a migration must not read from the database outside `op.*` calls (for example `op.get_bind().execute(select(...))` to decide what to do). Write data changes as SQL with `op.execute(sa.text(...))`.

### Indexes on existing tables

A plain `CREATE INDEX` blocks writes to the table until it finishes. On a table that already exists, create and drop the index concurrently, outside the migration's transaction:

```python
def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.create_index(
            "ix_users_display_name",
            "users",
            ["display_name"],
            postgresql_concurrently=True,
            if_not_exists=True,
        )


def downgrade() -> None:
    with op.get_context().autocommit_block():
        op.drop_index(
            "ix_users_display_name",
            table_name="users",
            postgresql_concurrently=True,
            if_exists=True,
        )
```

Declare the same index on the model (`index=True` gives the default name `ix_<table>_<column>`) so `alembic check` stays clean. An index on a table created in the same migration needs none of this.

### Every migration needs a working `downgrade()`

The rollback workflow can step migrations down (`downgrade_migrations`), so a new revision's `downgrade()` must undo its `upgrade()`. The round trip proves it for every revision a PR adds. Older revisions are not re-checked, and one of them is known to be broken: `e2f3a4b5c6d7` (derive all statuses from timestamps) fails with `relation "subset_puzzles" does not exist`, so nothing can be downgraded past it. Existing migrations are never edited; see the rollback section of `deploy/README.md`.

## Tests

- `make test` runs the whole suite on the host through `.venv`. CI runs the same command.
- The session `postgres_url` fixture in `tests/conftest.py` starts a throwaway Postgres container with testcontainers, and the `app` fixture overwrites `DATABASE_URL` with its URL before `create_app()`. Tests never use a database they did not start, so a `DATABASE_URL` from `.env`, the shell or a container cannot point them at the dev or prod database. The container is removed when the run ends, also after a crash (testcontainers' Ryuk reaper).
- The container runs with `fsync`, `synchronous_commit` and `full_page_writes` off: its data is thrown away, so durability only costs time.
- `_db_schema` migrates it to head once per run.
- `db_session` and `client` run each test inside one outer transaction on one connection that is rolled back afterwards. The session joins it with `join_transaction_mode="create_savepoint"`, so a `commit()` in a service or test becomes a savepoint and nothing reaches the database. Because nothing is committed, ID sequences are not reset between tests: never assert a literal ID.
- A test that needs real commits, for example one that reads from a second connection, takes `committed_db_session` instead. It commits normally and truncates every table in `Base.metadata` (`RESTART IDENTITY CASCADE`) afterwards.
- When the run ends, `_db_schema` fails if any table still holds rows, so a test that commits outside both fixtures and leaves rows behind for later tests is caught. `tests/test_test_database.py` covers both fixtures and the database URL.
- Parallel runs (several worktrees or agents at once) never collide, because each run has its own container on a random port. Keep it that way: no fixed ports, database names, container names or file paths in tests or fixtures.
- `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` sets the socket path Ryuk mounts. It defaults to `/var/run/docker.sock`, which Docker Desktop needs.
- `POSTGRES_IMAGE` in `conftest.py` is pinned by digest and kept on the same major version as `docker-compose.yml` by hand: Dependabot does not update it.
- There is no unit/integration split: any test may use `db_session` or `client`. `--strict-markers` is on, so a leftover `@pytest.mark.integration` fails.

## Dependencies

- Declared in `pyproject.toml`: runtime dependencies in `[project]` with lower bounds only, dev tools in `[dependency-groups] dev`. `[tool.uv] package = false` because the backend is an application, not a package. `requires-python = "==3.15.*"` matches the Docker image.
- Exact versions, including transitive ones, live in `uv.lock`. Change dependencies with `uv add <pkg>`, `uv add --dev <pkg>` or `uv remove <pkg>`, and commit `pyproject.toml` and `uv.lock` together. Installs use `uv sync --locked`, which fails when the lock is out of date.
- `make setup` runs `uv sync --locked` into `backend/.venv`; the other Make targets use `.venv/bin/...`.
- Every runtime dependency must be justified in the PR that adds it. Prefer the standard library or an existing dependency.
- The Docker image has three stages: `builder` syncs runtime deps into `/opt/venv` with a pinned uv; `dev` adds the dev group (used by `make up`, with the source mounted at `/app`); `prod` copies only `/opt/venv`, `app/` and `migrations/` into a fresh `python:3.15-slim`, runs as the non-root `app` user with the fixed numeric UID and GID 10001 (`USER 10001:10001`), and starts gunicorn as PID 1 with `--worker-tmp-dir /dev/shm`. Its `HEALTHCHECK` requests `/health` with the image's Python (`urllib`; the image has no curl) as that user. `docker-compose-prod.yml` repeats the check so it also covers older images; change both together. uv, pip and dev tools never reach `prod`.
- Dependabot updates `pyproject.toml` and `uv.lock` together (`versioning-strategy: increase`), and bumps the base images through the `FROM` lines. Every `FROM` is pinned as `tag@sha256:<index digest>` (take it from `docker buildx imagetools inspect <image>:<tag>`); Dependabot's docker updates rewrite both.

## Dependency guardrails

Every check below is a failing PR check, never a scheduled report. `make lint` runs the first four locally and in the "Backend lint" job; the rest run in CI.

- **deptry** (`.venv/bin/deptry app/ migrations/`, configured in `[tool.deptry]` in `pyproject.toml`) fails on an import that is not declared (DEP001), a runtime dependency nothing imports (DEP002), an import of a transitive dependency (DEP003) and a dev dependency imported from `app/` or `migrations/` (DEP004). It only checks runtime dependencies for DEP002; the unused-dev-tool check covers the dev group.
- **Dependency health** (`scripts/check_dependency_health.py`):
  - Fails when a direct runtime or dev dependency has had no release on PyPI for more than 18 months. There is no allowlist and no way to excuse a package: upgrade it, replace it or remove it. The check can go red on a PR that did not touch dependencies, when a package crosses the threshold.
  - Fails when a dev dependency is none of: a tool run as `.venv/bin/<name>` or `uv run <name>` in this `Makefile` or a workflow, a module imported in `tests/`, or a `types-<x>` stub for a declared runtime dependency `<x>`. Remove the package rather than adding a use for it.
- **One Python version** (`scripts/check_python_version.py`): `backend/.python-version`, every `requires-python` and the `python:<version>` tag of every Dockerfile base image (with or without `@sha256:`) must name the same `major.minor`. A digest with no version tag fails too.
- **Script tests**: the checks have unit tests in `tests/test_check_*.py` (`scripts/` is on pytest's `pythonpath`).
- **Prod image smoke test** ("Build backend image"): starts `db` and the just-built prod image with `docker-compose.yml`, `docker-compose-prod.yml` and `docker-compose-ci.yml`, runs `alembic upgrade head` on the empty database, and runs `scripts/smoke_test_prod.py` inside the container: PID 1 must be gunicorn and `GET /health` must return 200. On failure the job prints `docker compose logs backend`. `docker-compose-ci.yml` only replaces what cannot exist on a runner (the `db` host bind mount, the backend `image`, the named volume); never override `command`, `user` or `environment` there, because those are what the check tests.
- **Prod image contents** ("Build backend image"): `scripts/probe_prod_image.py` runs inside the image and `scripts/check_prod_image.py` compares the result:
  - The installed distributions must equal `uv export --locked --no-dev` for the image's platform, exactly. An extra package, such as a leaked dev tool, fails, and so does a missing one.
  - `uv`, `uvx`, `pip` and `pip3` must not be on `PATH`.
  - `Config.User` must be a numeric, non-root UID (`10001:10001`).
  - The venv must run on the base image's Python (`sys.base_prefix == "/usr/local"`) and that Python must match `.python-version`.
- **Image size budget**: the apparent size of `/opt/venv` plus `/app` inside the image must not exceed `maxBytes` in `image-budget.json`. The base image is not counted, so a `python:3.15-slim` or Debian bump does not move it. The job posts one PR comment (marker `<!-- backend-image-size -->`, updated in place) with the size, the budget, the headroom and the whole image size for context. To raise the budget, edit `image-budget.json` in the same PR that needs it and say why in the PR description.

### deptry ignores

`[tool.deptry.per_rule_ignores]` holds exactly two entries, both DEP002:

| Package | Why it is never imported |
| --- | --- |
| `gunicorn` | A command-line server: the Dockerfile `CMD` runs it. |
| `psycopg` | SQLAlchemy loads it from the `postgresql+psycopg://` URL that `database_url()` builds in `app/extensions.py`. |

Fix the declaration instead of adding an ignore. A new ignore needs a strong case in the PR and a row here.
