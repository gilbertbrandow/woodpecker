import pytest
from check_prod_image import (
    MarkerError,
    MarkerEvaluator,
    SizeReport,
    expected_packages,
    interpreter_problems,
    package_set_problems,
    tool_problems,
    user_problems,
)

LINUX = {
    "implementation_name": "cpython",
    "os_name": "posix",
    "platform_machine": "x86_64",
    "platform_python_implementation": "CPython",
    "platform_system": "Linux",
    "python_full_version": "3.15.3",
    "python_version": "3.15",
    "sys_platform": "linux",
}

EXPORT = """\
alembic==1.20.1
Flask==3.1.3
psycopg-binary==3.3.11 ; implementation_name != 'pypy'
tzdata==2026.6 ; sys_platform == 'win32'
exceptiongroup==1.3.0 ; python_full_version < '3.11'
backports-zstd==1.0 ; python_version < '3.14' and (sys_platform == 'linux' or sys_platform == 'darwin')
"""


@pytest.mark.parametrize(
    ("marker", "expected"),
    [
        ("sys_platform == 'win32'", False),
        ("implementation_name != 'pypy'", True),
        ("python_full_version < '3.11'", False),
        ("python_version >= '3.9'", True),
        ("python_version < '3.16' and sys_platform == 'linux'", True),
        ("sys_platform == 'win32' or (os_name == 'posix' and platform_machine in 'x86_64 aarch64')", True),
        ("'linux' not in sys_platform", False),
    ],
)
def test_marker_evaluator(marker: str, expected: bool) -> None:
    assert MarkerEvaluator(marker, LINUX).evaluate() is expected


def test_unknown_marker_variable_fails_loudly() -> None:
    with pytest.raises(MarkerError):
        MarkerEvaluator("extra == 'test'", LINUX).evaluate()


def test_expected_packages_keeps_only_packages_for_this_platform() -> None:
    assert expected_packages(EXPORT, LINUX) == {"alembic", "flask", "psycopg-binary"}


def test_matching_package_set_passes() -> None:
    assert package_set_problems({"flask", "alembic"}, {"flask", "alembic"}) == []


def test_leaked_dev_tool_and_missing_package_fail() -> None:
    assert package_set_problems({"flask", "alembic"}, {"flask", "pytest", "iniconfig"}) == [
        "iniconfig is installed in the prod image but is not a locked runtime dependency",
        "pytest is installed in the prod image but is not a locked runtime dependency",
        "alembic is a locked runtime dependency but is missing from the prod image",
    ]


def test_uv_or_pip_on_path_fails() -> None:
    assert tool_problems({"uv": None, "pip": None}) == []
    assert tool_problems({"uv": "/usr/local/bin/uv", "pip": None}) == ["uv is on PATH in the prod image at /usr/local/bin/uv"]


@pytest.mark.parametrize("user", ["10001", "10001:10001"])
def test_numeric_non_root_user_passes(user: str) -> None:
    assert user_problems(user) == []


@pytest.mark.parametrize("user", ["", "app", "app:app", "10001:app", "0", "0:0"])
def test_root_or_named_user_fails(user: str) -> None:
    assert len(user_problems(user)) == 1


def test_venv_on_base_image_python_passes() -> None:
    assert interpreter_problems("/opt/venv/bin/python", "/usr/local", "3.15.3", "3.15") == []


def test_venv_on_debian_python_fails() -> None:
    assert interpreter_problems("/opt/venv/bin/python", "/usr", "3.13.5", "3.15") == [
        "the venv runs on the Python in /usr, not the base image's Python in /usr/local",
        "the prod image runs Python 3.13.5, but .python-version is 3.15",
    ]


def test_python_outside_venv_fails() -> None:
    assert interpreter_problems("/usr/local/bin/python3", "/usr/local", "3.15.3", "3.15") == [
        "the prod image runs /usr/local/bin/python3, not the interpreter in /opt/venv/"
    ]


def test_minor_version_prefix_is_not_enough() -> None:
    assert interpreter_problems("/opt/venv/bin/python", "/usr/local", "3.150.0", "3.15") == [
        "the prod image runs Python 3.150.0, but .python-version is 3.15"
    ]


def test_size_within_budget_passes_and_reports_headroom() -> None:
    report = SizeReport(measured=60_000_000, budget=70_000_000, image_size=215_000_000)
    assert report.problems() == []
    markdown = report.markdown()
    assert markdown.startswith("<!-- backend-image-size -->\n")
    assert "| Headroom | 10,000,000 | 10.0 |" in markdown
    assert "| Whole image, for context only | 215,000,000 | 215.0 |" in markdown


def test_size_over_budget_fails() -> None:
    report = SizeReport(measured=70_000_001, budget=70_000_000, image_size=None)
    assert report.problems() == ["/opt/venv and /app take 70,000,001 bytes, over the 70,000,000 byte budget in image-budget.json"]
    assert "**over budget**" in report.markdown()
