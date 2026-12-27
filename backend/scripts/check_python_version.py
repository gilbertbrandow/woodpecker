import os
import re
import sys
import tomllib
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SKIPPED_DIRS = frozenset({".git", ".claude", ".venv", "node_modules", "__pycache__", ".mypy_cache", ".ruff_cache", ".pytest_cache"})

PYTHON_IMAGE = re.compile(r"^(?:(?:docker\.io/)?library/)?python:(?P<tag>[^@\s]+)(?:@sha256:[0-9a-f]{64})?$")
FROM_LINE = re.compile(r"^\s*FROM\s+(?:--\S+\s+)*(?P<image>\S+)", re.IGNORECASE)
MAJOR_MINOR = re.compile(r"^(?P<version>\d+\.\d+)(?:[.\-]|$)")
REQUIRES_PYTHON = re.compile(r"^\s*(?:==|~=|>=)\s*(?P<version>\d+\.\d+)(?:\.\*|\.\d+)?\s*(?:,|$)")


@dataclass(frozen=True)
class PythonVersion:
    version: str
    source: str


class VersionError(Exception):
    pass


def python_image_version(image: str) -> str | None:
    match = PYTHON_IMAGE.match(image)
    if match is None:
        return None
    version = MAJOR_MINOR.match(match.group("tag"))
    if version is None:
        raise VersionError(f"python image {image!r} has no major.minor version in its tag")
    return version.group("version")


def dockerfile_versions(path: Path, root: Path) -> list[PythonVersion]:
    versions = []
    for line_number, line in enumerate(path.read_text().splitlines(), start=1):
        match = FROM_LINE.match(line)
        if match is None:
            continue
        image = match.group("image")
        if image.startswith("python@"):
            raise VersionError(f"{path.relative_to(root)}:{line_number}: {image!r} pins a digest without a version tag")
        version = python_image_version(image)
        if version is not None:
            versions.append(PythonVersion(version, f"{path.relative_to(root)}:{line_number}"))
    return versions


def requires_python_version(specifier: str, source: str) -> PythonVersion:
    match = REQUIRES_PYTHON.match(specifier)
    if match is None:
        raise VersionError(f"{source}: requires-python {specifier!r} does not name a major.minor version")
    return PythonVersion(match.group("version"), source)


def python_version_file(path: Path, root: Path) -> PythonVersion:
    source = str(path.relative_to(root))
    match = MAJOR_MINOR.match(path.read_text().strip())
    if match is None:
        raise VersionError(f"{source}: {path.read_text().strip()!r} is not a Python version")
    return PythonVersion(match.group("version"), source)


def repo_files(root: Path) -> Iterator[Path]:
    for directory, subdirectories, files in os.walk(root):
        subdirectories[:] = sorted(name for name in subdirectories if name not in SKIPPED_DIRS)
        for name in sorted(files):
            yield Path(directory) / name


def is_dockerfile(path: Path) -> bool:
    return path.name == "Dockerfile" or path.name.endswith(".Dockerfile")


def collect_versions(root: Path) -> list[PythonVersion]:
    reference = root / "backend" / ".python-version"
    versions = [python_version_file(reference, root)]
    for path in repo_files(root):
        if path == reference:
            continue
        if path.name == ".python-version":
            versions.append(python_version_file(path, root))
        elif path.name == "pyproject.toml":
            requires = tomllib.loads(path.read_text()).get("project", {}).get("requires-python")
            if isinstance(requires, str):
                versions.append(requires_python_version(requires, f"{path.relative_to(root)} requires-python"))
        elif is_dockerfile(path):
            versions.extend(dockerfile_versions(path, root))
    return versions


def mismatches(versions: list[PythonVersion]) -> list[str]:
    if not versions:
        return ["no Python version found in the repository"]
    reference = versions[0]
    return [
        f"{version.source} uses Python {version.version}, but {reference.source} uses Python {reference.version}"
        for version in versions[1:]
        if version.version != reference.version
    ]


def main() -> int:
    try:
        versions = collect_versions(REPO_ROOT)
    except VersionError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    problems = mismatches(versions)
    for problem in problems:
        print(f"error: {problem}", file=sys.stderr)
    if problems:
        print("Keep every Python version in step: .python-version, requires-python and every python base image.", file=sys.stderr)
        return 1
    print(f"Python {versions[0].version} everywhere ({len(versions)} places).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
