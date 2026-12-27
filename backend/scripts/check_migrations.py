#!/usr/bin/env python3
import argparse
import ast
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import NoReturn

BACKEND = Path(__file__).resolve().parents[1]
ALEMBIC_INI = BACKEND / "migrations" / "alembic.ini"
VERSIONS = BACKEND / "migrations" / "versions"
SQUAWK_CONFIG = BACKEND / "migrations" / "squawk.toml"
SECTION_MARKER = re.compile(r"^-- Running upgrade .* -> (\S+)$")


@dataclass(frozen=True)
class Revision:
    revision: str
    down_revisions: tuple[str, ...]


def fail(message: str) -> NoReturn:
    if os.environ.get("GITHUB_ACTIONS") == "true":
        print(f"::error title=Database migrations::{message}")
    print(f"error: {message}", file=sys.stderr)
    sys.exit(1)


def alembic_executable() -> str:
    beside_python = Path(sys.executable).parent / "alembic"
    if beside_python.exists():
        return str(beside_python)
    found = shutil.which("alembic")
    if found is None:
        fail("alembic not found; run this with the backend's Python")
    return found


def alembic(*args: str, capture: bool = False) -> subprocess.CompletedProcess[str]:
    command = [alembic_executable(), "-c", str(ALEMBIC_INI), *args]
    print(f"$ alembic {' '.join(args)}", flush=True)
    return subprocess.run(
        command, cwd=BACKEND, text=True, capture_output=capture, check=False
    )


def git(*args: str) -> str:
    result = subprocess.run(
        ["git", *args], cwd=BACKEND, text=True, capture_output=True, check=False
    )
    if result.returncode != 0:
        fail(f"git {' '.join(args)} failed: {result.stderr.strip()}")
    return result.stdout


def parse_revision(source: str, name: str) -> Revision:
    values: dict[str, object] = {}
    for node in ast.parse(source, filename=name).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target, value = node.targets[0], node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None:
            target, value = node.target, node.value
        else:
            continue
        if isinstance(target, ast.Name) and target.id in ("revision", "down_revision"):
            values[target.id] = ast.literal_eval(value)
    revision = values.get("revision")
    down = values.get("down_revision")
    if not isinstance(revision, str):
        fail(f"{name}: no string revision = ... assignment")
    if down is None:
        return Revision(revision, ())
    if isinstance(down, str):
        return Revision(revision, (down,))
    if isinstance(down, (tuple, list)) and all(isinstance(d, str) for d in down):
        return Revision(revision, tuple(str(d) for d in down))
    fail(f"{name}: down_revision must be None, a string or a tuple of strings")


def heads_of(revisions: list[Revision]) -> set[str]:
    parents = {down for rev in revisions for down in rev.down_revisions}
    return {rev.revision for rev in revisions} - parents


def base_revisions(base: str) -> list[Revision]:
    names = git(
        "ls-tree", "--name-only", "--full-name", base, "migrations/versions/"
    ).split()
    return [
        parse_revision(git("show", f"{base}:{name}"), name)
        for name in names
        if name.endswith(".py")
    ]


def changed_revision_files(base: str) -> list[Path]:
    merge_base = git("merge-base", base, "HEAD").strip()
    names = git(
        "diff",
        "--name-only",
        "--diff-filter=AMR",
        "--relative",
        merge_base,
        "--",
        "migrations/versions/*.py",
    ).split()
    return [BACKEND / name for name in names]


def revision_section(sql: str, revision: str) -> str:
    lines = sql.splitlines()
    start = None
    for index, line in enumerate(lines):
        match = SECTION_MARKER.match(line)
        if match is None:
            continue
        if start is not None:
            return "\n".join(lines[start:index])
        if match.group(1) == revision:
            start = index
    if start is None:
        fail(f"offline SQL for {revision} has no '-- Running upgrade' section")
    return "\n".join(lines[start:]).rstrip().removesuffix("COMMIT;").rstrip()


def render_offline(rev: Revision, path: Path) -> str:
    target = (
        f"{rev.down_revisions[0]}:{rev.revision}"
        if rev.down_revisions
        else rev.revision
    )
    result = alembic("upgrade", target, "--sql", capture=True)
    if result.returncode != 0:
        sys.stderr.write(result.stderr)
        fail(
            f"{path.name} cannot be rendered as offline SQL. Migrations must not "
            "read from the database at import or upgrade time outside op.* calls; "
            "see backend/AGENTS.md, 'Migration checks'."
        )
    return f"BEGIN;\n\n{revision_section(result.stdout, rev.revision)}\n\nCOMMIT;\n"


def command_single_head(_args: argparse.Namespace) -> None:
    result = alembic("heads", capture=True)
    sys.stdout.write(result.stdout)
    if result.returncode != 0:
        sys.stderr.write(result.stderr)
        fail("alembic heads failed")
    heads = [line for line in result.stdout.splitlines() if "(head)" in line]
    if len(heads) != 1:
        fail(
            f"expected exactly one migration head, found {len(heads)}. Two "
            "migrations share a parent. Point your migration's down_revision at "
            'main\'s head, or run alembic merge heads -m "merge heads" and '
            "commit the merge revision."
        )
    print("One migration head.")


def command_lint(args: argparse.Namespace) -> None:
    files = changed_revision_files(args.base)
    if not files:
        print(
            f"No migration revision files added or changed against {args.base}; nothing to lint."
        )
        return
    squawk = shutil.which(args.squawk) or args.squawk
    with tempfile.TemporaryDirectory(prefix="squawk-") as out_dir:
        sql_files = []
        for path in files:
            rev = parse_revision(path.read_text(), path.name)
            sql_path = Path(out_dir) / f"{path.stem}.sql"
            sql_path.write_text(render_offline(rev, path))
            print(f"Rendered {path.relative_to(BACKEND)} -> {sql_path.name}")
            sql_files.append(str(sql_path))
        result = subprocess.run(
            [squawk, "--config", str(SQUAWK_CONFIG), *sql_files], check=False
        )
    if result.returncode != 0:
        fail(
            "squawk found unsafe operations in the migrations above. Fix them (see "
            "backend/AGENTS.md, 'Reading a squawk finding'), or exclude the rule in "
            "backend/migrations/squawk.toml with a reason."
        )
    print(f"squawk passed on {len(files)} migration file(s).")


def command_check(_args: argparse.Namespace) -> None:
    if alembic("check").returncode != 0:
        fail(
            "the models and the migrations differ. Generate a migration with "
            'make migrate msg="...", review it, and commit it with the model change.'
        )


def command_round_trip(args: argparse.Namespace) -> None:
    base_heads = heads_of(base_revisions(args.base))
    if len(base_heads) != 1:
        fail(f"{args.base} has {len(base_heads)} migration heads; expected one")
    base_head = base_heads.pop()
    current = heads_of(
        [parse_revision(path.read_text(), path.name) for path in VERSIONS.glob("*.py")]
    )
    if current == {base_head}:
        print(f"No new migration revisions against {args.base}; nothing to round-trip.")
        return
    if alembic("downgrade", base_head).returncode != 0:
        fail(
            f"downgrade to {args.base}'s head {base_head} failed. Every new migration "
            "needs a working downgrade()."
        )
    if alembic("upgrade", "head").returncode != 0:
        fail("upgrade head after the downgrade failed")
    print(f"New migrations downgrade to {base_head} and upgrade to head again.")


def main() -> None:
    if isinstance(sys.stdout, io.TextIOWrapper):
        sys.stdout.reconfigure(line_buffering=True)
    parser = argparse.ArgumentParser(
        description="Checks run by the Database migrations PR job."
    )
    commands = parser.add_subparsers(required=True)
    commands.add_parser("single-head").set_defaults(run=command_single_head)
    lint = commands.add_parser("lint")
    lint.add_argument("--base", required=True)
    lint.add_argument("--squawk", default="squawk")
    lint.set_defaults(run=command_lint)
    commands.add_parser("check").set_defaults(run=command_check)
    round_trip = commands.add_parser("round-trip")
    round_trip.add_argument("--base", required=True)
    round_trip.set_defaults(run=command_round_trip)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
