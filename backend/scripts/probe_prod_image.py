import importlib.metadata
import json
import os
import platform
import shutil
import sys

MEASURED_PATHS = ("/opt/venv", "/app")
FORBIDDEN_TOOLS = ("uv", "uvx", "pip", "pip3", f"pip{sys.version_info.major}.{sys.version_info.minor}")


def apparent_size(root: str) -> int:
    total = 0
    for directory, _, files in os.walk(root):
        total += os.lstat(directory).st_size
        total += sum(os.lstat(os.path.join(directory, name)).st_size for name in files)
    return total


def main() -> None:
    probe = {
        "distributions": sorted({str(distribution.metadata["Name"]) for distribution in importlib.metadata.distributions()}),
        "markerEnvironment": {
            "implementation_name": sys.implementation.name,
            "os_name": os.name,
            "platform_machine": platform.machine(),
            "platform_python_implementation": platform.python_implementation(),
            "platform_system": platform.system(),
            "python_full_version": platform.python_version(),
            "python_version": f"{sys.version_info.major}.{sys.version_info.minor}",
            "sys_platform": sys.platform,
        },
        "toolsOnPath": {tool: shutil.which(tool) for tool in FORBIDDEN_TOOLS},
        "executable": sys.executable,
        "basePrefix": sys.base_prefix,
        "pythonVersion": platform.python_version(),
        "sizes": {path: apparent_size(path) for path in MEASURED_PATHS},
    }
    json.dump(probe, sys.stdout, indent=2)


if __name__ == "__main__":
    main()
