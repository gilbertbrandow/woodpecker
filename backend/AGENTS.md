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
- **Environment:** `FLASK_ENV` env var, defaults to `"production"`
- **DSN:** `SENTRY_DSN` env var — Sentry is fully disabled when unset (local dev default)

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

## Dependencies

- Declared in `pyproject.toml`: runtime dependencies in `[project]` with lower bounds only, dev tools in `[dependency-groups] dev`. `[tool.uv] package = false` because the backend is an application, not a package. `requires-python = "==3.15.*"` matches the Docker image.
- Exact versions, including transitive ones, live in `uv.lock`. Change dependencies with `uv add <pkg>`, `uv add --dev <pkg>` or `uv remove <pkg>`, and commit `pyproject.toml` and `uv.lock` together. Installs use `uv sync --locked`, which fails when the lock is out of date.
- `make setup` runs `uv sync --locked` into `backend/.venv`; the other Make targets use `.venv/bin/...`.
- Every runtime dependency must be justified in the PR that adds it. Prefer the standard library or an existing dependency.
- The Docker image has three stages: `builder` syncs runtime deps into `/opt/venv` with a pinned uv; `dev` adds the dev group (used by `make up` and `make test`, with the source mounted at `/app`); `prod` copies only `/opt/venv`, `app/` and `migrations/` into a fresh `python:3.15-slim`, runs as the non-root `app` user, and starts gunicorn as PID 1. uv, pip and dev tools never reach `prod`.
- Dependabot updates `pyproject.toml` and `uv.lock` together (`versioning-strategy: increase`), and bumps the uv image through the `FROM ghcr.io/astral-sh/uv:<version> AS uv` line.
