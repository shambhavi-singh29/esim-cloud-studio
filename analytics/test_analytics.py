"""Automated pytest regression suite for simulation runner and signal analytics."""

from pathlib import Path

import numpy as np
import pytest

from analytics.signal_engine import (
    analyze_raw_output,
    compute_digital_metrics,
    compute_fft,
    compute_rise_time,
    compute_settling_time,
    lttb_downsample_indices,
    parse_raw_output,
    simulate_and_analyze,
)
from analytics.sim_runner import ensure_wrdata_block, sanitize_netlist

PROJECT_ROOT = Path(__file__).resolve().parent.parent
PRESETS_DIR = PROJECT_ROOT / "presets"


def test_parse_sample_output_file() -> None:
    """Verify raw ASCII sample log parses into expected time and signal columns."""
    raw_text = (PRESETS_DIR / "sample_output.txt").read_text(encoding="utf-8")
    df = parse_raw_output(raw_text)
    assert list(df.columns) == ["time", "v(sig_in)", "v(analog_out)", "v(clk)", "v(fpga_en)"]
    assert len(df) == 9


def test_parse_rejects_empty_and_non_numeric_input() -> None:
    """Verify parser raises ValueError on empty or malformed logs."""
    with pytest.raises(ValueError):
        parse_raw_output("")
    with pytest.raises(ValueError):
        parse_raw_output("header only\nno numbers here\n")


def test_rise_and_settling_time_accuracy() -> None:
    """Verify 10%-90% rise time and 2% settling time on an analytical RC step curve."""
    tau = 0.001
    time_arr = np.linspace(0.0, 0.01, 5000)
    volt_arr = 5.0 * (1.0 - np.exp(-time_arr / tau))

    rise_time = compute_rise_time(time_arr, volt_arr)
    settling_time = compute_settling_time(time_arr, volt_arr)

    assert rise_time is not None
    assert settling_time is not None
    assert rise_time == pytest.approx(2.197 * tau, rel=0.02)
    assert settling_time == pytest.approx(3.912 * tau, rel=0.03)


def test_fft_detects_dominant_sine_frequency() -> None:
    """Verify FFT identifies a 500 Hz sine wave accurately."""
    time_arr = np.linspace(0.0, 0.02, 2000)
    volt_arr = 2.5 + 2.0 * np.sin(2.0 * np.pi * 500.0 * time_arr)

    fft_data, dom_freq = compute_fft(time_arr, volt_arr)
    assert len(fft_data["frequencies"]) > 0
    assert len(fft_data["frequencies"]) == len(fft_data["magnitudes"])
    assert dom_freq == pytest.approx(500.0, rel=0.05)


def test_digital_clock_metrics() -> None:
    """Verify digital binarization, frequency, duty cycle, and transitions."""
    time_arr = np.linspace(0.0, 0.005, 5000)
    clk_volt = np.where(np.sin(2.0 * np.pi * 1000.0 * time_arr) >= 0, 3.3, 0.0)

    logic, metrics = compute_digital_metrics(time_arr, clk_volt)
    assert set(np.unique(logic)).issubset({0, 1})
    assert metrics["frequency_hz"] == pytest.approx(1000.0, rel=0.03)
    assert metrics["duty_cycle_pct"] == pytest.approx(50.0, abs=3.0)
    assert metrics["transitions"] >= 8


def test_lttb_downsampling_preserves_endpoints_and_target_size() -> None:
    """Verify LTTB reduces dense arrays cleanly while keeping start and end points."""
    time_arr = np.linspace(0.0, 1.0, 5000)
    values = np.sin(2.0 * np.pi * 5.0 * time_arr)

    idx = lttb_downsample_indices(time_arr, values, threshold=500)
    assert len(idx) == 500
    assert idx[0] == 0
    assert idx[-1] == 4999
    assert np.all(np.diff(idx) > 0)


def test_sanitize_netlist_blocks_unsafe_shell_directives() -> None:
    """Verify security filter blocks shell execution directives inside SPICE netlists."""
    malicious = "* Bad netlist\n.control\nshell rm -rf /\n.endc\n.end\n"
    with pytest.raises(ValueError, match="Blocked unsafe SPICE directive"):
        sanitize_netlist(malicious)


def test_ensure_wrdata_injects_control_block_when_missing() -> None:
    """Verify minimal netlists without .control automatically receive wrdata export."""
    minimal = "* Minimal RC\nV1 in 0 5\nR1 in 0 1k\n.end"
    prepared = ensure_wrdata_block(minimal)
    assert "wrdata sim_out.txt all" in prepared
    assert prepared.strip().endswith(".end")


def test_live_ngspice_rc_lowpass_pipeline() -> None:
    """End-to-end test running Ngspice on rc_lowpass.cir and checking JSON contract."""
    netlist = (PRESETS_DIR / "rc_lowpass.cir").read_text(encoding="utf-8")
    payload = simulate_and_analyze(netlist, preset_name="RC Low-Pass")

    assert payload["status"] == "success"
    assert payload["sample_count"] > 100
    assert "v(out)" in payload["analog_signals"]
    assert payload["analog_signals"]["v(out)"]["metrics"]["vpp"] == pytest.approx(5.0, abs=0.1)


def test_live_ngspice_mixed_signal_separation() -> None:
    """End-to-end test verifying analog and digital/FPGA channels separate automatically."""
    netlist = (PRESETS_DIR / "mixed_signal_clock.cir").read_text(encoding="utf-8")
    payload = simulate_and_analyze(netlist, preset_name="Mixed Signal Clock")

    assert payload["status"] == "success"
    assert "v(analog_out)" in payload["analog_signals"]
    assert "v(clk)" in payload["digital_signals"]
    assert "v(fpga_en)" in payload["digital_signals"]
    assert payload["digital_signals"]["v(clk)"]["metrics"]["frequency_hz"] == pytest.approx(
        1000.0, rel=0.05
    )


def test_analyze_raw_output_contract_keys() -> None:
    """Verify output payload strictly matches docs/data_contract.json top-level keys."""
    raw_text = (PRESETS_DIR / "sample_output.txt").read_text(encoding="utf-8")
    payload = analyze_raw_output(raw_text, preset_name="Sample Log")

    expected_keys = {
        "simulation_id",
        "preset_name",
        "status",
        "execution_time_ms",
        "sample_count",
        "downsampled_count",
        "time_axis",
        "analog_signals",
        "digital_signals",
        "logs",
    }
    assert expected_keys.issubset(payload.keys())
