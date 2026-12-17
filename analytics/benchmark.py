"""Benchmark vectorized NumPy signal analytics vs plain Python loops."""

import json
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np

try:
    from analytics.signal_engine import compute_rise_time, lttb_downsample_indices
except ImportError:
    from signal_engine import compute_rise_time, lttb_downsample_indices


def python_loop_metrics(time_list: List[float], volt_list: List[float]) -> Dict[str, Optional[float]]:
    """Compute min, max, Vpp, and 10%-90% rise time using standard Python loops."""
    v_min = volt_list[0]
    v_max = volt_list[0]
    for v in volt_list:
        v_min = min(v_min, v)
        v_max = max(v_max, v)

    vpp = v_max - v_min
    v10 = v_min + 0.1 * vpp
    v90 = v_min + 0.9 * vpp

    t10: Optional[float] = None
    t90: Optional[float] = None
    for i in range(len(volt_list) - 1):
        v0, v1 = volt_list[i], volt_list[i + 1]
        if t10 is None and v0 < v10 <= v1:
            t10 = time_list[i] + ((v10 - v0) / (v1 - v0)) * (time_list[i + 1] - time_list[i])
        if t10 is not None and t90 is None and v0 < v90 <= v1:
            t90 = time_list[i] + ((v90 - v0) / (v1 - v0)) * (time_list[i + 1] - time_list[i])
            break

    rise_time = (t90 - t10) if (t10 is not None and t90 is not None) else None
    return {"min": v_min, "max": v_max, "vpp": vpp, "rise_time_s": rise_time}


def numpy_vectorized_metrics(time_arr: np.ndarray, volt_arr: np.ndarray) -> Dict[str, Optional[float]]:
    """Compute min, max, Vpp, and 10%-90% rise time using vectorized NumPy."""
    v_min = float(np.min(volt_arr))
    v_max = float(np.max(volt_arr))
    rise_time = compute_rise_time(time_arr, volt_arr)
    return {"min": v_min, "max": v_max, "vpp": v_max - v_min, "rise_time_s": rise_time}


def run_benchmarks() -> List[Dict[str, Any]]:
    """Execute timing comparisons across multiple dataset scales."""
    sizes = [10_000, 100_000, 500_000]
    results: List[Dict[str, Any]] = []

    header = (
        f"{'Samples':>10} | {'Python Loop (ms)':>16} | "
        f"{'NumPy Vec (ms)':>14} | {'Speedup':>9} | {'LTTB->1k (ms)':>13}"
    )
    print(header)
    print("-" * 74)

    for size in sizes:
        t_arr = np.linspace(0.0, 0.01, size, dtype=np.float64)
        v_arr = 5.0 * (1.0 - np.exp(-t_arr / 0.001))
        t_list = t_arr.tolist()
        v_list = v_arr.tolist()

        t0 = time.perf_counter()
        python_loop_metrics(t_list, v_list)
        loop_ms = (time.perf_counter() - t0) * 1000.0

        t1 = time.perf_counter()
        numpy_vectorized_metrics(t_arr, v_arr)
        vec_ms = (time.perf_counter() - t1) * 1000.0

        t2 = time.perf_counter()
        lttb_downsample_indices(t_arr, v_arr, threshold=1000)
        lttb_ms = (time.perf_counter() - t2) * 1000.0

        speedup = loop_ms / vec_ms if vec_ms > 0 else 0.0
        row = {
            "samples": size,
            "python_loop_ms": round(loop_ms, 3),
            "numpy_vectorized_ms": round(vec_ms, 3),
            "speedup_factor": round(speedup, 2),
            "lttb_downsample_ms": round(lttb_ms, 3),
        }
        results.append(row)
        print(
            f"{size:>10,} | {row['python_loop_ms']:>16.3f} | "
            f"{row['numpy_vectorized_ms']:>14.3f} | {row['speedup_factor']:>8.1f}x | "
            f"{row['lttb_downsample_ms']:>13.3f}"
        )

    out_path = Path(__file__).resolve().parent.parent / "docs" / "benchmark_results.json"
    out_path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(f"\nSaved benchmark data to: {out_path}")
    return results


if __name__ == "__main__":
    run_benchmarks()
