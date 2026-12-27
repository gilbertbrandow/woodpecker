from pathlib import Path

import pytest
from check_python_version import (
    PythonVersion,
    VersionError,
    collect_versions,
    dockerfile_versions,
    mismatches,
    python_image_version,
    requires_python_version,
)

DIGEST = "sha256:" + "a" * 64


@pytest.mark.parametrize(
    ("image", "expected"),
    [
        ("python:3.15-slim", "3.15"),
        (f"python:3.15-slim@{DIGEST}", "3.15"),
        ("python:3.15.3-slim-trixie", "3.15"),
        (f"docker.io/library/python:3.15@{DIGEST}", "3.15"),
        ("ghcr.io/astral-sh/uv:0.14.0", None),
        ("woodpecker-pipeline-base:latest", None),
        ("builder", None),
    ],
)
def test_python_image_version(image: str, expected: str | None) -> None:
    assert python_image_version(image) == expected


def test_python_image_without_version_tag_fails() -> None:
    with pytest.raises(VersionError):
        python_image_version("python:slim")


def test_dockerfile_versions_reads_every_python_stage(tmp_path: Path) -> None:
    dockerfile = tmp_path / "Dockerfile"
    dockerfile.write_text(
        "FROM ghcr.io/astral-sh/uv:0.14.0 AS uv\n"
        f"FROM --platform=linux/amd64 python:3.15-slim@{DIGEST} AS builder\n"
        "FROM builder AS dev\n"
        "from python:3.14-slim AS prod\n"
    )
    assert dockerfile_versions(dockerfile, tmp_path) == [
        PythonVersion("3.15", "Dockerfile:2"),
        PythonVersion("3.14", "Dockerfile:4"),
    ]


def test_digest_without_tag_fails(tmp_path: Path) -> None:
    dockerfile = tmp_path / "Dockerfile"
    dockerfile.write_text(f"FROM python@{DIGEST}\n")
    with pytest.raises(VersionError):
        dockerfile_versions(dockerfile, tmp_path)


@pytest.mark.parametrize(("specifier", "expected"), [("==3.15.*", "3.15"), (">=3.15", "3.15"), ("~=3.15.0", "3.15"), (">=3.15,<3.16", "3.15")])
def test_requires_python_version(specifier: str, expected: str) -> None:
    assert requires_python_version(specifier, "pyproject.toml").version == expected


def test_requires_python_without_lower_bound_fails() -> None:
    with pytest.raises(VersionError):
        requires_python_version("<3.16", "pyproject.toml")


def write_repo(root: Path, backup_image: str, requires_python: str) -> None:
    (root / "backend").mkdir()
    (root / "backend" / ".python-version").write_text("3.15\n")
    (root / "backend" / "pyproject.toml").write_text(f'[project]\nname = "backend"\nrequires-python = "{requires_python}"\n')
    (root / "backend" / "Dockerfile").write_text(f"FROM python:3.15-slim@{DIGEST} AS prod\n")
    (root / "deploy" / "backup").mkdir(parents=True)
    (root / "deploy" / "backup" / "Dockerfile").write_text(f"FROM {backup_image}\n")
    (root / "pipeline").mkdir()
    (root / "pipeline" / "base.Dockerfile").write_text("FROM python:3.15-slim\n")
    (root / "frontend" / "node_modules" / "pkg").mkdir(parents=True)
    (root / "frontend" / "node_modules" / "pkg" / "Dockerfile").write_text("FROM python:2.7\n")


def test_repo_in_step_passes(tmp_path: Path) -> None:
    write_repo(tmp_path, "python:3.15-slim", "==3.15.*")
    versions = collect_versions(tmp_path)
    assert {version.source for version in versions} == {
        "backend/.python-version",
        "backend/pyproject.toml requires-python",
        "backend/Dockerfile:1",
        "deploy/backup/Dockerfile:1",
        "pipeline/base.Dockerfile:1",
    }
    assert mismatches(versions) == []


def test_backup_dockerfile_on_another_python_fails(tmp_path: Path) -> None:
    write_repo(tmp_path, "python:3.14-slim", "==3.15.*")
    assert mismatches(collect_versions(tmp_path)) == [
        "deploy/backup/Dockerfile:1 uses Python 3.14, but backend/.python-version uses Python 3.15"
    ]


def test_requires_python_on_another_python_fails(tmp_path: Path) -> None:
    write_repo(tmp_path, f"python:3.15-slim@{DIGEST}", "==3.14.*")
    assert mismatches(collect_versions(tmp_path)) == [
        "backend/pyproject.toml requires-python uses Python 3.14, but backend/.python-version uses Python 3.15"
    ]
