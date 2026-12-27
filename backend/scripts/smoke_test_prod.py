import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HEALTH_URL = "http://127.0.0.1:8000/health"
TIMEOUT_SECONDS = 60


def pid1_command() -> list[str]:
    return [part for part in Path("/proc/1/cmdline").read_bytes().decode().split("\0") if part]


def health_status() -> int:
    deadline = time.monotonic() + TIMEOUT_SECONDS
    while True:
        try:
            with urllib.request.urlopen(HEALTH_URL, timeout=5) as response:
                return int(response.status)
        except urllib.error.HTTPError as error:
            return error.code
        except (urllib.error.URLError, ConnectionError, TimeoutError):
            if time.monotonic() > deadline:
                raise
            time.sleep(1)


def main() -> int:
    command = pid1_command()
    if not any(Path(part).name == "gunicorn" for part in command[:2]):
        print(f"error: PID 1 is {' '.join(command)!r}, not gunicorn", file=sys.stderr)
        return 1
    status = health_status()
    if status != 200:
        print(f"error: GET {HEALTH_URL} returned {status}, expected 200", file=sys.stderr)
        return 1
    print(f"PID 1 is gunicorn and GET /health returned {status}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
