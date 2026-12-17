"""Vectorized mixed-signal simulation parser, analytics engine, and LTTB downsampler."""

import argparse
import io
import json
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

try:
    from analytics.sim_runner import run_netlist_file, run_ngspice
except ImportError:
    from sim_runner import run_netlist_file, run_ngspice

DIGITAL_NAME_HINTS = (
    "clk", "clock", "fpga", "en", "enable", "rst", "reset",
    "dig", "bit", "bus", "gpio", "pwm", "cs", "sck", "mosi", "miso",
)
NUMERIC_TOKEN_RE = re.compile(r"^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$")


def _is_numeric_row(tokens: List[str]) -> bool:
    """Return True if every whitespace-separated token parses as a float."""
    return len(tokens) >= 2 and all(NUMERIC_TOKEN_RE.match(tok) for tok in tokens)


def parse_raw_output(raw_text: str) -> pd.DataFrame:
    """Parse Ngspice wrdata or generic ASCII logs into a clean time-indexed DataFrame."""
    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    if not lines:
        raise ValueError("Simulation output is empty.")

    header: Optional[List[str]] = None
    data_lines: List[str] = []

    for line in lines:
        tokens = line.split()
        if _is_numeric_row(tokens):
            data_lines.append(line)
        elif not data_lines and not line.startswith(("*", "#", ";", "-")):
            header = tokens

    if not data_lines:
        raise ValueError("No numeric simulation rows found in output.")

    first_row_len = len(data_lines[0].split())
    if header and len(header) == first_row_len:
        columns = header
    else:
        columns = ["time"] + [f"sig_{idx}" for idx in range(1, first_row_len)]

    df = pd.read_csv(
        io.StringIO("\n".join(data_lines)),
        sep=r"\s+",
        header=None,
        names=columns,
        dtype=np.float64,
    )

    # Handle duplicate time columns produced when wr_singlescale is omitted
    if df.columns.duplicated().any():
        df = df.loc[:, ~df.columns.duplicated()]

    time_col = df.columns[0]
    if time_col.lower() != "time":
        df = df.rename(columns={time_col: "time"})

    df = (
        df.dropna()
        .drop_duplicates(subset=["time"], keep="first")
        .sort_values("time")
        .reset_index(drop=True)
    )

    if len(df) < 2:
        raise ValueError("Simulation output requires at least 2 valid time points.")
    return df


def is_digital_signal(name: str, values: np.ndarray) -> bool:
    """Classify a signal as digital/FPGA logic vs continuous analog."""
    lower_name = name.lower()
    if any(hint in lower_name for hint in DIGITAL_NAME_HINTS):
        return True

    v_min = float(np.min(values))
    v_max = float(np.max(values))
    vpp = v_max - v_min
    if vpp < 1e-6 or len(values) < 4:
        return False

    mid = (v_min + v_max) / 2.0
    logic = (values >= mid).astype(np.int8)
    transitions = int(np.sum(np.abs(np.diff(logic))))

    band = 0.1 * vpp
    near_rails = np.mean((values <= v_min + band) | (values >= v_max - band))
    return transitions >= 4 and float(near_rails) >= 0.85


def _first_rising_crossing(
    time_arr: np.ndarray, values: np.ndarray, threshold: float, start_idx: int = 0
) -> Tuple[Optional[float], Optional[int]]:
    """Find the first upward threshold crossing via linear interpolation."""
    sub = values[start_idx:]
    crossings = np.where((sub[:-1] < threshold) & (sub[1:] >= threshold))[0]
    if crossings.size == 0:
        return None, None

    idx = int(crossings[0]) + start_idx
    v0, v1 = float(values[idx]), float(values[idx + 1])
    t0, t1 = float(time_arr[idx]), float(time_arr[idx + 1])
    if abs(v1 - v0) < 1e-15:
        return t0, idx
    frac = (threshold - v0) / (v1 - v0)
    return t0 + frac * (t1 - t0), idx


def compute_rise_time(time_arr: np.ndarray, values: np.ndarray) -> Optional[float]:
    """Calculate 10% to 90% rise time using linear interpolation."""
    v_min = float(np.min(values))
    v_max = float(np.max(values))
    vpp = v_max - v_min
    if vpp < 1e-9:
        return None

    t10, idx10 = _first_rising_crossing(time_arr, values, v_min + 0.1 * vpp)
    if t10 is None or idx10 is None:
        return None

    t90, _ = _first_rising_crossing(time_arr, values, v_min + 0.9 * vpp, start_idx=idx10)
    if t90 is None or t90 < t10:
        return None
    return round(float(t90 - t10), 9)


def compute_settling_time(
    time_arr: np.ndarray, values: np.ndarray, tolerance_pct: float = 0.02
) -> Optional[float]:
    """Compute time until signal stays within +/-2% of its final steady-state value."""
    vpp = float(np.max(values) - np.min(values))
    if vpp < 1e-9 or len(values) < 10:
        return None

    tail_len = max(3, int(len(values) * 0.05))
    tail = values[-tail_len:]
    v_final = float(np.mean(tail))
    tol = tolerance_pct * vpp

    # Continuous periodic signals never settle inside the tail window
    if float(np.max(np.abs(tail - v_final))) > tol:
        return None

    outside = np.where(np.abs(values - v_final) > tol)[0]
    if outside.size == 0:
        return 0.0

    last_out = int(outside[-1])
    if last_out + 1 >= len(time_arr):
        return None

    # Measure from when the signal first leaves its initial value
    initial_dev = np.where(np.abs(values - values[0]) > 0.01 * vpp)[0]
    t_start = float(time_arr[int(initial_dev[0])]) if initial_dev.size > 0 else float(time_arr[0])
    settled = float(time_arr[last_out + 1]) - t_start
    return round(max(0.0, settled), 9)


def compute_fft(
    time_arr: np.ndarray, values: np.ndarray, max_bins: int = 256
) -> Tuple[Dict[str, List[float]], float]:
    """Interpolate onto a uniform grid and compute single-sided FFT spectrum."""
    duration = float(time_arr[-1] - time_arr[0])
    if duration <= 0 or len(time_arr) < 4:
        return {"frequencies": [], "magnitudes": []}, 0.0

    n_samples = int(min(max(len(time_arr), 1024), 4096))
    uniform_t = np.linspace(time_arr[0], time_arr[-1], n_samples)
    uniform_v = np.interp(uniform_t, time_arr, values)
    centered = uniform_v - float(np.mean(uniform_v))

    window = np.hanning(n_samples)
    spectrum = np.fft.rfft(centered * window)
    dt = duration / (n_samples - 1)
    freqs = np.fft.rfftfreq(n_samples, d=dt)
    mags = (2.0 / np.sum(window)) * np.abs(spectrum)

    dominant_freq = 0.0
    if len(mags) > 1 and float(np.max(mags[1:])) > 1e-6:
        peak_idx = int(np.argmax(mags[1:])) + 1
        dominant_freq = round(float(freqs[peak_idx]), 3)

    # Keep the informative low-to-mid frequency band instead of flat high-freq tail
    if dominant_freq > 0:
        cutoff = max(dominant_freq * 8.0, 2000.0)
        band_mask = freqs <= cutoff
        if int(np.sum(band_mask)) >= 16:
            freqs = freqs[band_mask]
            mags = mags[band_mask]

    if len(freqs) > max_bins:
        indices = np.linspace(0, len(freqs) - 1, max_bins, dtype=int)
        freqs = freqs[indices]
        mags = mags[indices]

    return (
        {
            "frequencies": [round(float(f), 3) for f in freqs],
            "magnitudes": [round(float(m), 6) for m in mags],
        },
        dominant_freq,
    )


def compute_digital_metrics(time_arr: np.ndarray, values: np.ndarray) -> Tuple[np.ndarray, Dict[str, Any]]:
    """Binarize a digital/FPGA trace and extract frequency, duty cycle, and transitions."""
    mid = (float(np.min(values)) + float(np.max(values))) / 2.0
    logic = (values >= mid).astype(np.int8)

    diffs = np.diff(logic)
    transitions = int(np.sum(np.abs(diffs)))
    rising_indices = np.where(diffs == 1)[0] + 1

    frequency_hz = 0.0
    if rising_indices.size >= 2:
        periods = np.diff(time_arr[rising_indices])
        mean_period = float(np.mean(periods))
        if mean_period > 0:
            frequency_hz = round(1.0 / mean_period, 3)

    dt = np.diff(time_arr)
    total_time = float(np.sum(dt))
    high_time = float(np.sum(dt[logic[:-1] == 1]))
    duty_cycle_pct = round((high_time / total_time) * 100.0, 2) if total_time > 0 else 0.0

    return logic, {
        "frequency_hz": frequency_hz,
        "duty_cycle_pct": duty_cycle_pct,
        "transitions": transitions,
    }


def lttb_downsample_indices(
    time_arr: np.ndarray, guide_values: np.ndarray, threshold: int = 1000
) -> np.ndarray:
    """Select visually important sample indices using Largest-Triangle-Three-Buckets."""
    n_points = len(time_arr)
    if threshold >= n_points or threshold < 3:
        return np.arange(n_points, dtype=int)

    selected = np.zeros(threshold, dtype=int)
    selected[0] = 0
    selected[-1] = n_points - 1

    bucket_size = (n_points - 2) / (threshold - 2)
    prev_idx = 0

    for i in range(threshold - 2):
        avg_start = int(np.floor((i + 1) * bucket_size)) + 1
        avg_end = min(int(np.floor((i + 2) * bucket_size)) + 1, n_points)
        avg_x = float(np.mean(time_arr[avg_start:avg_end]))
        avg_y = float(np.mean(guide_values[avg_start:avg_end]))

        range_start = int(np.floor(i * bucket_size)) + 1
        range_end = min(int(np.floor((i + 1) * bucket_size)) + 1, n_points - 1)

        px = float(time_arr[prev_idx])
        py = float(guide_values[prev_idx])

        cand_x = time_arr[range_start:range_end]
        cand_y = guide_values[range_start:range_end]
        areas = np.abs((px - avg_x) * (cand_y - py) - (px - cand_x) * (avg_y - py))

        best_offset = int(np.argmax(areas))
        prev_idx = range_start + best_offset
        selected[i + 1] = prev_idx

    return selected


def analyze_raw_output(
    raw_text: str,
    preset_name: str = "Custom Simulation",
    execution_time_ms: float = 0.0,
    logs: Optional[Dict[str, str]] = None,
    max_points: int = 1000,
) -> Dict[str, Any]:
    """Transform raw simulator output into the locked eSim Cloud Studio JSON schema."""
    start = time.perf_counter()
    df = parse_raw_output(raw_text)

    time_arr = df["time"].to_numpy(dtype=np.float64)
    signal_cols = [col for col in df.columns if col != "time"]

    # Build a normalized envelope across signals so LTTB preserves peaks for all channels
    envelope = np.zeros_like(time_arr)
    for col in signal_cols:
        arr = df[col].to_numpy(dtype=np.float64)
        span = float(np.max(arr) - np.min(arr))
        if span > 1e-12:
            envelope += (arr - float(np.min(arr))) / span

    keep_idx = lttb_downsample_indices(time_arr, envelope, threshold=max_points)

    analog_signals: Dict[str, Any] = {}
    digital_signals: Dict[str, Any] = {}

    for col in signal_cols:
        values = df[col].to_numpy(dtype=np.float64)
        if is_digital_signal(col, values):
            logic, metrics = compute_digital_metrics(time_arr, values)
            digital_signals[col] = {
                "values": [int(v) for v in logic[keep_idx]],
                "metrics": metrics,
            }
        else:
            v_min = float(np.min(values))
            v_max = float(np.max(values))
            fft_data, dom_freq = compute_fft(time_arr, values)
            analog_signals[col] = {
                "values": [round(float(v), 6) for v in values[keep_idx]],
                "metrics": {
                    "min": round(v_min, 6),
                    "max": round(v_max, 6),
                    "vpp": round(v_max - v_min, 6),
                    "rise_time_s": compute_rise_time(time_arr, values),
                    "settling_time_s": compute_settling_time(time_arr, values),
                    "dominant_freq_hz": dom_freq,
                },
                "fft": fft_data,
            }

    analytics_ms = (time.perf_counter() - start) * 1000.0
    total_ms = round(execution_time_ms + analytics_ms, 2)

    return {
        "simulation_id": f"sim_{uuid.uuid4().hex[:8]}",
        "preset_name": preset_name,
        "status": "success",
        "execution_time_ms": total_ms,
        "sample_count": int(len(time_arr)),
        "downsampled_count": int(len(keep_idx)),
        "time_axis": [round(float(t), 9) for t in time_arr[keep_idx]],
        "analog_signals": analog_signals,
        "digital_signals": digital_signals,
        "logs": logs or {"stdout": "Parsed raw simulation log cleanly.", "stderr": ""},
    }


def simulate_and_analyze(
    netlist_text: str,
    preset_name: str = "Custom Netlist",
    max_points: int = 1000,
    timeout_sec: int = 15,
) -> Dict[str, Any]:
    """Run Ngspice headlessly on a netlist and analyze the resulting waveforms."""
    sim_result = run_ngspice(netlist_text, timeout_sec=timeout_sec)
    if sim_result["status"] != "success":
        return {
            "simulation_id": f"sim_{uuid.uuid4().hex[:8]}",
            "preset_name": preset_name,
            "status": "error",
            "execution_time_ms": sim_result["execution_time_ms"],
            "sample_count": 0,
            "downsampled_count": 0,
            "time_axis": [],
            "analog_signals": {},
            "digital_signals": {},
            "logs": sim_result["logs"],
        }

    return analyze_raw_output(
        raw_text=sim_result["raw_output"],
        preset_name=preset_name,
        execution_time_ms=sim_result["execution_time_ms"],
        logs=sim_result["logs"],
        max_points=max_points,
    )


def main() -> None:
    """CLI entry point supporting .cir netlists, raw .txt logs, and --stdin."""
    parser = argparse.ArgumentParser(description="eSim Cloud Studio Signal Analytics Engine")
    parser.add_argument("input_path", nargs="?", help="Path to a .cir netlist or raw .txt output")
    parser.add_argument("--stdin", action="store_true", help="Read SPICE netlist from stdin")
    parser.add_argument("--mode", choices=["auto", "netlist", "raw"], default="auto")
    parser.add_argument("--preset", default=None, help="Preset label for the payload")
    parser.add_argument("--max-points", type=int, default=1000, help="Max downsampled points")
    parser.add_argument("--json", action="store_true", help="Print full JSON payload")
    args = parser.parse_args()

    try:
        if args.stdin:
            content = sys.stdin.read()
            preset = args.preset or "Live Netlist"
            if args.mode == "raw":
                payload = analyze_raw_output(content, preset_name=preset, max_points=args.max_points)
            else:
                payload = simulate_and_analyze(content, preset_name=preset, max_points=args.max_points)
        elif args.input_path:
            path = Path(args.input_path)
            preset = args.preset or path.stem.replace("_", " ").title()
            mode = args.mode
            if mode == "auto":
                mode = "netlist" if path.suffix.lower() in {".cir", ".sp", ".spice"} else "raw"

            if mode == "netlist":
                sim_res = run_netlist_file(str(path))
                if sim_res["status"] != "success":
                    payload = {
                        "simulation_id": f"sim_{uuid.uuid4().hex[:8]}",
                        "preset_name": preset,
                        "status": "error",
                        "execution_time_ms": sim_res["execution_time_ms"],
                        "sample_count": 0,
                        "downsampled_count": 0,
                        "time_axis": [],
                        "analog_signals": {},
                        "digital_signals": {},
                        "logs": sim_res["logs"],
                    }
                else:
                    payload = analyze_raw_output(
                        raw_text=sim_res["raw_output"],
                        preset_name=preset,
                        execution_time_ms=sim_res["execution_time_ms"],
                        logs=sim_res["logs"],
                        max_points=args.max_points,
                    )
            else:
                raw_text = path.read_text(encoding="utf-8")
                payload = analyze_raw_output(
                    raw_text=raw_text, preset_name=preset, max_points=args.max_points
                )
        else:
            parser.error("Provide an input_path or pass --stdin.")
            return
    except (FileNotFoundError, ValueError) as exc:
        error_payload = {
            "simulation_id": f"sim_{uuid.uuid4().hex[:8]}",
            "preset_name": args.preset or "Error",
            "status": "error",
            "execution_time_ms": 0.0,
            "sample_count": 0,
            "downsampled_count": 0,
            "time_axis": [],
            "analog_signals": {},
            "digital_signals": {},
            "logs": {"stdout": "", "stderr": str(exc)},
        }
        print(json.dumps(error_payload))
        sys.exit(1)

    if args.json:
        print(json.dumps(payload))
        sys.exit(0 if payload["status"] == "success" else 1)

    print(f"Preset         : {payload['preset_name']}")
    print(f"Status         : {payload['status']}")
    print(f"Total Time     : {payload['execution_time_ms']} ms")
    print(f"Samples        : {payload['sample_count']} -> {payload['downsampled_count']} (LTTB)")
    print("\nAnalog Signals :")
    for sig_name, sig_data in payload["analog_signals"].items():
        print(f"  {sig_name}: {sig_data['metrics']} (FFT bins: {len(sig_data['fft']['frequencies'])})")
    print("\nDigital Signals:")
    for sig_name, sig_data in payload["digital_signals"].items():
        print(f"  {sig_name}: {sig_data['metrics']}")
    sys.exit(0 if payload["status"] == "success" else 1)


if __name__ == "__main__":
    main()
