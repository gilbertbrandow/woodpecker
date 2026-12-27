import argparse
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path

COMMENT_MARKER = "<!-- backend-image-size -->"
VENV_PREFIX = "/opt/venv/"
BASE_IMAGE_PREFIX = "/usr/local"
VERSION_VARIABLES = frozenset({"python_version", "python_full_version", "implementation_version"})
MARKER_TOKEN = re.compile(r"\s*(?:(?P<string>'[^']*'|\"[^\"]*\")|(?P<op>===|==|!=|<=|>=|~=|<|>)|(?P<paren>[()])|(?P<word>[A-Za-z_][A-Za-z0-9_.]*))")


class MarkerError(Exception):
    pass


def normalize(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def tokenize(marker: str) -> list[str]:
    tokens = []
    position = 0
    while position < len(marker):
        if marker[position:].strip() == "":
            break
        match = MARKER_TOKEN.match(marker, position)
        if match is None:
            raise MarkerError(f"cannot parse marker {marker!r}")
        tokens.append(match.group().strip())
        position = match.end()
    return tokens


def version_tuple(value: str) -> tuple[int, ...]:
    return tuple(int(part) for part in re.findall(r"\d+", value))


class MarkerEvaluator:
    def __init__(self, marker: str, environment: dict[str, str]) -> None:
        self.marker = marker
        self.tokens = tokenize(marker)
        self.position = 0
        self.environment = environment

    def evaluate(self) -> bool:
        result = self.parse_or()
        if self.position != len(self.tokens):
            raise MarkerError(f"cannot parse marker {self.marker!r}")
        return result

    def peek(self) -> str | None:
        return self.tokens[self.position] if self.position < len(self.tokens) else None

    def take(self) -> str:
        token = self.peek()
        if token is None:
            raise MarkerError(f"marker {self.marker!r} ends early")
        self.position += 1
        return token

    def parse_or(self) -> bool:
        result = self.parse_and()
        while self.peek() == "or":
            self.take()
            result = self.parse_and() or result
        return result

    def parse_and(self) -> bool:
        result = self.parse_atom()
        while self.peek() == "and":
            self.take()
            result = self.parse_atom() and result
        return result

    def parse_atom(self) -> bool:
        if self.peek() == "(":
            self.take()
            result = self.parse_or()
            if self.take() != ")":
                raise MarkerError(f"unbalanced parentheses in marker {self.marker!r}")
            return result
        left = self.take()
        operator = self.take()
        if operator == "not" and self.peek() == "in":
            operator = f"not {self.take()}"
        right = self.take()
        return self.compare(left, operator, right)

    def operand(self, token: str) -> tuple[str, str | None]:
        if token[0] in "'\"":
            return token[1:-1], None
        if token not in self.environment:
            raise MarkerError(f"marker {self.marker!r} uses {token!r}, which this check does not know")
        return self.environment[token], token

    def compare(self, left_token: str, operator: str, right_token: str) -> bool:
        left, left_variable = self.operand(left_token)
        right, right_variable = self.operand(right_token)
        if operator == "in":
            return left in right
        if operator == "not in":
            return left not in right
        if (left_variable or right_variable) in VERSION_VARIABLES and operator not in {"===", "~="}:
            left_version, right_version = version_tuple(left), version_tuple(right)
            width = max(len(left_version), len(right_version))
            left_version += (0,) * (width - len(left_version))
            right_version += (0,) * (width - len(right_version))
            return {
                "==": left_version == right_version,
                "!=": left_version != right_version,
                "<": left_version < right_version,
                "<=": left_version <= right_version,
                ">": left_version > right_version,
                ">=": left_version >= right_version,
            }[operator]
        if operator in {"==", "==="}:
            return left == right
        if operator == "!=":
            return left != right
        raise MarkerError(f"marker {self.marker!r} compares strings with {operator!r}")


def expected_packages(export: str, environment: dict[str, str]) -> set[str]:
    names = set()
    for line in export.splitlines():
        requirement = line.strip()
        if not requirement or requirement.startswith(("#", "-")):
            continue
        specifier, _, marker = requirement.partition(";")
        if marker.strip() and not MarkerEvaluator(marker.strip(), environment).evaluate():
            continue
        name = re.split(r"[\s\[=<>!~@]", specifier.strip(), maxsplit=1)[0]
        names.add(normalize(name))
    return names


def package_set_problems(expected: set[str], installed: set[str]) -> list[str]:
    problems = [f"{name} is installed in the prod image but is not a locked runtime dependency" for name in sorted(installed - expected)]
    problems += [f"{name} is a locked runtime dependency but is missing from the prod image" for name in sorted(expected - installed)]
    return problems


def tool_problems(tools_on_path: dict[str, str | None]) -> list[str]:
    return [f"{tool} is on PATH in the prod image at {location}" for tool, location in sorted(tools_on_path.items()) if location]


def user_problems(user: str) -> list[str]:
    parts = user.split(":")
    if not user or len(parts) > 2 or not all(part.isdigit() for part in parts):
        return [f"the prod image user is {user!r}, expected a numeric UID such as 10001 or 10001:10001"]
    if int(parts[0]) == 0:
        return ["the prod image runs as root (UID 0)"]
    return []


def interpreter_problems(executable: str, base_prefix: str, python_version: str, expected_version: str) -> list[str]:
    problems = []
    if not executable.startswith(VENV_PREFIX):
        problems.append(f"the prod image runs {executable}, not the interpreter in {VENV_PREFIX}")
    if base_prefix != BASE_IMAGE_PREFIX:
        problems.append(f"the venv runs on the Python in {base_prefix}, not the base image's Python in {BASE_IMAGE_PREFIX}")
    if python_version != expected_version and not python_version.startswith(f"{expected_version}."):
        problems.append(f"the prod image runs Python {python_version}, but .python-version is {expected_version}")
    return problems


@dataclass(frozen=True)
class SizeReport:
    measured: int
    budget: int
    image_size: int | None

    @property
    def headroom(self) -> int:
        return self.budget - self.measured

    def problems(self) -> list[str]:
        if self.measured <= self.budget:
            return []
        return [f"/opt/venv and /app take {self.measured:,} bytes, over the {self.budget:,} byte budget in image-budget.json"]

    def markdown(self) -> str:
        status = "within budget" if self.measured <= self.budget else "**over budget**"
        lines = [
            COMMENT_MARKER,
            "### Backend image size",
            "",
            "| | Bytes | MB |",
            "| --- | ---: | ---: |",
            f"| `/opt/venv` + `/app` | {self.measured:,} | {self.measured / 1_000_000:.1f} |",
            f"| Budget (`backend/image-budget.json`) | {self.budget:,} | {self.budget / 1_000_000:.1f} |",
            f"| Headroom | {self.headroom:,} | {self.headroom / 1_000_000:.1f} |",
        ]
        if self.image_size is not None:
            lines.append(f"| Whole image, for context only | {self.image_size:,} | {self.image_size / 1_000_000:.1f} |")
        lines += ["", f"The measured size is {status}. Raise the budget only by editing `backend/image-budget.json` in the same PR."]
        return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Check the prod backend image against the lockfile, user, Python and size rules.")
    parser.add_argument("--probe", type=Path, required=True)
    parser.add_argument("--lock-export", type=Path, required=True)
    parser.add_argument("--image-user", required=True)
    parser.add_argument("--image-size", type=int)
    parser.add_argument("--python-version-file", type=Path, required=True)
    parser.add_argument("--budget", type=Path, required=True)
    parser.add_argument("--markdown", type=Path)
    args = parser.parse_args()

    probe = json.loads(args.probe.read_text())
    try:
        expected = expected_packages(args.lock_export.read_text(), probe["markerEnvironment"])
    except MarkerError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    installed = {normalize(name) for name in probe["distributions"]}
    report = SizeReport(sum(probe["sizes"].values()), int(json.loads(args.budget.read_text())["maxBytes"]), args.image_size)

    problems = [
        *package_set_problems(expected, installed),
        *tool_problems(probe["toolsOnPath"]),
        *user_problems(args.image_user),
        *interpreter_problems(probe["executable"], probe["basePrefix"], probe["pythonVersion"], args.python_version_file.read_text().strip()),
        *report.problems(),
    ]
    if args.markdown is not None:
        args.markdown.write_text(report.markdown())

    for problem in problems:
        print(f"error: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(f"{len(installed)} packages match uv.lock, user {args.image_user}, Python {probe['pythonVersion']}, {report.measured:,} of {report.budget:,} bytes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
