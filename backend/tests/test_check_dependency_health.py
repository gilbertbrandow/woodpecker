from datetime import UTC, datetime

from check_dependency_health import (
    declared_dependencies,
    imported_modules,
    invoked_tools,
    requirement_name,
    stale_dependencies,
    unused_dev_tools,
)


def test_requirement_name_strips_extras_markers_and_versions() -> None:
    assert requirement_name("psycopg[binary]>=3.3.11") == "psycopg"
    assert requirement_name("Sentry_SDK[flask]>=3.1.0 ; python_version >= '3.15'") == "sentry-sdk"
    assert requirement_name("types-requests>=2.33") == "types-requests"


def test_declared_dependencies_reads_runtime_and_dev_group() -> None:
    pyproject: dict[str, object] = {
        "project": {"dependencies": ["flask>=3.1", "gunicorn>=27"]},
        "dependency-groups": {"dev": ["pytest>=9", "types-requests>=2"]},
    }
    assert declared_dependencies(pyproject) == (["flask", "gunicorn"], ["pytest", "types-requests"])


def test_invoked_tools_reads_venv_bin_and_uv_run() -> None:
    texts = [
        "lint:\n\t.venv/bin/ruff check app/\n\t.venv/bin/mypy app/\n",
        "      - run: uv run --frozen deptry app/\n",
    ]
    assert invoked_tools(texts) == {"ruff", "mypy", "deptry"}


def test_imported_modules_reads_absolute_imports_only() -> None:
    source = "import pytest\nfrom flask.testing import FlaskClient\nfrom . import helpers\nimport os.path\n"
    assert imported_modules([source]) == {"pytest", "flask", "os"}


def test_used_dev_tools_pass() -> None:
    assert unused_dev_tools(
        runtime=["requests"],
        dev=["mypy", "pytest", "types-requests"],
        tools={"mypy"},
        imports={"pytest"},
    ) == []


def test_dev_dependency_nothing_uses_fails() -> None:
    assert unused_dev_tools(runtime=["flask"], dev=["pytest", "pytest-flask"], tools=set(), imports={"pytest"}) == ["pytest-flask"]


def test_orphaned_type_stub_fails() -> None:
    assert unused_dev_tools(runtime=["flask"], dev=["types-flask-cors"], tools=set(), imports=set()) == ["types-flask-cors"]


def test_dependency_without_a_release_in_18_months_is_stale() -> None:
    now = datetime(2026, 12, 27, tzinfo=UTC)
    releases = {
        "fresh": datetime(2026, 12, 1, tzinfo=UTC),
        "flask-sqlalchemy": datetime(2023, 9, 11, tzinfo=UTC),
        "borderline": datetime(2025, 7, 1, tzinfo=UTC),
    }
    assert stale_dependencies(releases, now) == [
        "flask-sqlalchemy: no release since 2023-09-11, more than 18 months ago. Upgrade, replace or remove it."
    ]
