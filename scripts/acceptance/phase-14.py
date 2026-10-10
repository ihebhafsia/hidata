"""Final V1 release gate, composing every independently repeatable acceptance journey."""

from __future__ import annotations

import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def check(url: str, expected: str) -> None:
    with urllib.request.urlopen(url, timeout=10) as response:
        body = response.read().decode("utf-8")
    if expected not in body:
        raise RuntimeError(f"{url} did not expose {expected}")


def main() -> None:
    check("http://localhost:3001/api/metrics", "hidata_http_requests_total")
    check("http://localhost:8001/metrics", "hidata_analytics_http_requests_total")
    phases = [
        "phase-03.py",
        "phase-04.py",
        "phase-05.py",
        "phase-06.py",
        "phase-07.py",
        "phase-08.py",
        "phase-09.py",
        "phase-10.py",
        "phase-11.py",
        "phase-12.py",
        "phase-13.py",
    ]
    for phase in phases:
        subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "acceptance" / phase)], check=True
        )
    print(
        "HiData V1 release gate passed: phases 03-13 and observability endpoints are healthy."
    )


if __name__ == "__main__":
    main()
