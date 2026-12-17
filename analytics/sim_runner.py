"""Cross-platform headless Ngspice simulation runner."""

import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict

FORBIDDEN_CONTROL_PATTERNS = (
    r"^\s*shell\b",
    r"^\s*sys(?:tem)?\b",
    r"^\s*edit\b",
)


def find_ngspice_binary() -> str:
    """Locate the Ngspice executable across Windows, macOS, and Linux."""
    env_override = os.environ.get("NGSPICE_BIN")
    if env_override and Path(env_override).is_file():
        return env_override

    for candidate in ("ngspice_con", "ngspice"):
        resolved = shutil.which(candidate)
        if resolved:
            return resolved

    system_name = platform.system().lower()
    search_paths = []
    if system_name == "windows":
        search_paths = [
            Path.home() / "Spice64" / "bin" / "ngspice_con.exe",
            Path("C:/Spice64/bin/ngspice_con.exe"),
            Path("C:/Program Files/Spice64/bin/ngspice_con.exe"),
        ]
    else:
        search_paths = [
            Path("/opt/homebrew/bin/ngspice"),
            Path("/usr/local/bin/ngspice"),
            Path("/usr/bin/ngspice"),
        ]

    for path in search_paths:
        if path.is_file():
            return str(path)

    raise FileNotFoundError(
        "Ngspice executable not found. Install Ngspice or set the NGSPICE_BIN environment variable."
    )


def sanitize_netlist(netlist_text: str) -> str:
    """Normalize line endings and block unsafe shell commands in netlists."""
    cleaned = netlist_text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not cleaned:
        raise ValueError("Netlist content is empty.")

    for line in cleaned.splitlines():
        for pattern in FORBIDDEN_CONTROL_PATTERNS:
            if re.search(pattern, line, flags=re.IGNORECASE):
                raise ValueError(f"Blocked unsafe SPICE directive: {line.strip()}")

    return cleaned


def ensure_wrdata_block(netlist_text: str, output_filename: str = "sim_out.txt") -> str:
    """Ensure the netlist exports tabular simulation data via wrdata."""
    if re.search(r"\bwrdata\b", netlist_text, flags=re.IGNORECASE):
        return netlist_text

    control_block = (
        ".control\n"
        "set wr_vecnames\n"
        "set wr_singlescale\n"
        "run\n"
        f"wrdata {output_filename} all\n"
        "quit\n"
        ".endc\n"
    )

    end_match = re.search(r"^\s*\.end\s*$", netlist_text, flags=re.IGNORECASE | re.MULTILINE)
    if end_match:
        idx = end_match.start()
        return f"{netlist_text[:idx].rstrip()}\n{control_block}.end\n"

    return f"{netlist_text}\n{control_block}.end\n"


def run_ngspice(netlist_text: str, timeout_sec: int = 15) -> Dict[str, Any]:
    """Execute a SPICE netlist headlessly in a sandboxed temp directory."""
    ngspice_bin = find_ngspice_binary()
    prepared_netlist = ensure_wrdata_block(sanitize_netlist(netlist_text))

    with tempfile.TemporaryDirectory(prefix="esim_sim_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        circuit_path = tmp_path / "circuit.cir"
        expected_output = tmp_path / "sim_out.txt"
        circuit_path.write_text(prepared_netlist + "\n", encoding="utf-8")

        start = time.perf_counter()
        try:
            proc = subprocess.run(
                [ngspice_bin, "-b", str(circuit_path)],
                cwd=tmp_dir,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                timeout=timeout_sec,
                check=False,
            )
        except subprocess.TimeoutExpired:
            return {
                "status": "error",
                "ngspice_binary": ngspice_bin,
                "return_code": -1,
                "execution_time_ms": round(timeout_sec * 1000.0, 2),
                "raw_output": "",
                "line_count": 0,
                "logs": {
                    "stdout": "",
                    "stderr": f"Simulation timed out after {timeout_sec} seconds.",
                },
            }

        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)

        output_file = expected_output if expected_output.is_file() else None
        if output_file is None:
            candidates = [
                p for p in tmp_path.iterdir()
                if p.is_file() and p.name != "circuit.cir" and p.suffix in {".txt", ".dat"}
            ]
            if candidates:
                output_file = candidates[0]

        raw_output = ""
        if output_file and output_file.is_file():
            raw_output = output_file.read_text(encoding="utf-8", errors="ignore").strip()

        succeeded = proc.returncode == 0 and bool(raw_output)
        return {
            "status": "success" if succeeded else "error",
            "ngspice_binary": ngspice_bin,
            "return_code": proc.returncode,
            "execution_time_ms": elapsed_ms,
            "raw_output": raw_output,
            "line_count": len(raw_output.splitlines()) if raw_output else 0,
            "logs": {
                "stdout": proc.stdout.strip(),
                "stderr": proc.stderr.strip(),
            },
        }


def run_netlist_file(file_path: str, timeout_sec: int = 15) -> Dict[str, Any]:
    """Read a .cir file from disk and execute it with Ngspice."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Netlist file not found: {file_path}")
    return run_ngspice(path.read_text(encoding="utf-8"), timeout_sec=timeout_sec)


def main() -> None:
    """CLI entry point for quick local verification."""
    if len(sys.argv) < 2:
        print("Usage: python analytics/sim_runner.py <path_to_netlist.cir> [--json]")
        sys.exit(1)

    netlist_path = sys.argv[1]
    json_mode = "--json" in sys.argv[2:]

    result = run_netlist_file(netlist_path)
    if json_mode:
        print(json.dumps(result))
        sys.exit(0 if result["status"] == "success" else 1)

    print(f"Status        : {result['status']}")
    print(f"Simulator     : {result['ngspice_binary']}")
    print(f"Execution Time: {result['execution_time_ms']} ms")
    print(f"Data Rows     : {result['line_count']}")
    if result["raw_output"]:
        print("\n--- First 6 lines of real simulation output ---")
        for line in result["raw_output"].splitlines()[:6]:
            print(line)
    else:
        print("\n--- Error Logs ---")
        print(result["logs"]["stderr"] or result["logs"]["stdout"])
        sys.exit(1)


if __name__ == "__main__":
    main()
