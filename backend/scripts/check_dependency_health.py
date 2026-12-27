import ast
import json
import re
import sys
import tomllib
import urllib.error
import urllib.request
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
STALE_AFTER = timedelta(days=548)
PYPI_JSON = "https://pypi.org/pypi/{name}/json"
CONCURRENT_REQUESTS = 8
REQUIREMENT_NAME = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)")


def normalize(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def requirement_name(requirement: str) -> str:
    match = REQUIREMENT_NAME.match(requirement)
    if match is None:
        raise ValueError(f"cannot read a package name from {requirement!r}")
    return normalize(match.group(1))


def declared_dependencies(pyproject: dict[str, object]) -> tuple[list[str], list[str]]:
    project = pyproject.get("project")
    groups = pyproject.get("dependency-groups")
    runtime = project.get("dependencies", []) if isinstance(project, dict) else []
    dev = groups.get("dev", []) if isinstance(groups, dict) else []
    if not isinstance(runtime, list) or not isinstance(dev, list):
        raise TypeError("pyproject.toml dependencies must be lists")
    return [requirement_name(str(item)) for item in runtime], [requirement_name(str(item)) for item in dev]


def invoked_tools(texts: Iterable[str]) -> set[str]:
    tools: set[str] = set()
    for text in texts:
        tools.update(normalize(name) for name in re.findall(r"\.venv/bin/([A-Za-z0-9][A-Za-z0-9._-]*)", text))
        tools.update(normalize(name) for name in re.findall(r"\buv run\s+(?:--\S+\s+)*([A-Za-z0-9][A-Za-z0-9._-]*)", text))
    return tools


def imported_modules(sources: Iterable[str]) -> set[str]:
    modules: set[str] = set()
    for source in sources:
        for node in ast.walk(ast.parse(source)):
            if isinstance(node, ast.Import):
                modules.update(normalize(alias.name.split(".")[0]) for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
                modules.add(normalize(node.module.split(".")[0]))
    return modules


def unused_dev_tools(runtime: list[str], dev: list[str], tools: set[str], imports: set[str]) -> list[str]:
    runtime_names = set(runtime)
    unused = []
    for name in dev:
        if name in tools or name in imports:
            continue
        if name.startswith("types-") and name.removeprefix("types-") in runtime_names:
            continue
        unused.append(name)
    return unused


def latest_release(name: str) -> datetime:
    request = urllib.request.Request(PYPI_JSON.format(name=name), headers={"Accept": "application/json", "User-Agent": "dependency-health-check"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.load(response)
    except urllib.error.URLError as error:
        raise ValueError(f"{name}: PyPI lookup failed: {error}") from error
    uploads = [file["upload_time_iso_8601"] for file in payload["urls"]]
    if not uploads:
        raise ValueError(f"{name}: PyPI lists no files for the latest version {payload['info']['version']}")
    return max(datetime.fromisoformat(upload) for upload in uploads)


def stale_dependencies(releases: dict[str, datetime], now: datetime) -> list[str]:
    cutoff = now - STALE_AFTER
    return [
        f"{name}: no release since {released.date().isoformat()}, more than 18 months ago. Upgrade, replace or remove it."
        for name, released in sorted(releases.items())
        if released < cutoff
    ]


def workflow_and_make_texts() -> list[str]:
    paths = [BACKEND_DIR / "Makefile", *sorted((REPO_ROOT / ".github" / "workflows").glob("*.yml"))]
    return [path.read_text() for path in paths]


def test_sources() -> list[str]:
    return [path.read_text() for path in sorted((BACKEND_DIR / "tests").rglob("*.py"))]


def main() -> int:
    runtime, dev = declared_dependencies(tomllib.loads((BACKEND_DIR / "pyproject.toml").read_text()))
    problems = [
        f"{name}: dev dependency that no Makefile target, workflow or test uses. Remove it with `uv remove --dev {name}`."
        for name in unused_dev_tools(runtime, dev, invoked_tools(workflow_and_make_texts()), imported_modules(test_sources()))
    ]

    names = sorted(set(runtime) | set(dev))
    try:
        with ThreadPoolExecutor(max_workers=CONCURRENT_REQUESTS) as pool:
            releases = dict(zip(names, pool.map(latest_release, names), strict=True))
    except ValueError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    problems.extend(stale_dependencies(releases, datetime.now(UTC)))

    for problem in problems:
        print(f"error: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(f"{len(runtime)} runtime and {len(dev)} dev dependencies are in use and released within 18 months.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
