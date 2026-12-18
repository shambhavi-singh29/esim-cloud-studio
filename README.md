# eSim Cloud Studio

A standalone, browser-based mixed-signal EDA workbench and dark-mode web oscilloscope built to transition **eSim / Ngspice** simulation workflows to the web. It pairs headless SPICE execution and vectorized NumPy/SciPy analytics with an Express 5 backend and an interactive React + Plotly.js dashboard.

## Features

- **Mixed-Signal Oscilloscope UI:** Switch between **Analog**, **Digital / FPGA** (stacked step waveforms), and **FFT Spectrum** (Linear / dB toggle) views powered by Plotly.js.
- **Live Netlist Editing & File Uploads:** Edit SPICE netlists in the browser (`Ctrl + Enter` to run), switch between built-in **Netlist** and **Raw Log** modes, or upload `.cir`, `.sp`, `.spice`, `.txt`, `.dat`, and `.csv` files (up to 5 MB).
- **LTTB Downsampling:** Cap plotted waveforms (e.g., `500 pts`, `1,000 pts`) using Largest-Triangle-Three-Buckets downsampling to keep browser rendering responsive on large datasets.
- **Automated Circuit Metrics:** Displays extracted analog KPIs (Peak-to-Peak `Vpp`, 10–90% Rise Time, Settling Time, Dominant FFT Frequency) and digital/logic metrics (Clock Frequency, Duty Cycle, Transitions) alongside collapsible `stdout`/`stderr` simulation logs.
- **Built-in Benchmark Dashboard:** Visualizes NumPy vectorized vs. Python loop performance and LTTB downsampling latency with Runtime (ms) / Speedup (×) chart toggles and `2×` PNG export.
- **Live Health Telemetry:** Displays backend/Ngspice readiness, simulation duration, and raw vs. plotted sample counts.

## Project Structure

```text
esim-cloud-studio/
├── .github/                  # CI/CD workflows (pytest & Pylint checks)
├── .pylintrc                 # Pylint configuration
├── analytics/                # Python analytics engine, benchmarks & pytest suite
│   ├── benchmark.py          # Python loop vs. NumPy & LTTB benchmark script
│   └── test_analytics.py     # Unit tests (11 tests)
├── backend/
│   └── server.js             # Express 5 REST API server (port 5000)
├── docker/                   # Containerization configuration
├── docs/
│   ├── benchmark_results.json
│   └── data_contract.json    # Standardized JSON schema between layers
├── frontend/                 # React + Vite 7 + Tailwind CSS v4 + Plotly.js UI (port 5173)
│   └── src/
│       ├── components/       # Header, ControlSidebar, OscilloscopePanel, MetricCards, BenchmarksPanel, PlotlyChart
│       └── utils/            # api.js, formatters.js
└── presets/                  # Ready-to-run circuit netlists & sample output log
    ├── mixed_signal_clock.cir
    ├── rc_lowpass.cir
    ├── rlc_oscillator.cir
    └── sample_output.txt
```

## Prerequisites

- **Python** (tested with Python 3.14.6 and virtual environment dependencies)
- **Node.js & npm** (tested with Node.js v24.18.0)
- **Ngspice** available in your environment (tested with Ngspice-47)

## Quick Start (Local Development)

Run the backend and frontend in two separate terminals.

### 1. Start the Backend API (Terminal 1)

From the repository root:

```bash
node backend/server.js
```

The Express API server starts on `http://localhost:5000`.

### 2. Start the Frontend Dev Server (Terminal 2)

```bash
cd frontend
npm install
npm run dev
```

*(On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`.)*

Open `http://localhost:5173` in your browser. Vite proxies `/api` requests to port `5000`.

### Production Build

```bash
cd frontend
npm run build
```

Outputs the optimized static bundle to `frontend/dist/`.

## Testing & Benchmarks

Run the Python test suite from the repository root (with your virtual environment activated):

```bash
python -m pytest
```

Re-generate benchmark metrics:

```bash
python analytics/benchmark.py
```

## Performance Benchmarks

Measured from `docs/benchmark_results.json` (comparing pure Python loop metric extraction against vectorized NumPy, plus LTTB downsampling time):

| Samples | Python Loop | NumPy Vectorized | Speedup | LTTB Downsample |
| ---: | ---: | ---: | ---: | ---: |
| 10,000 | 0.712 ms | 0.239 ms | 2.98× | 18.722 ms |
| 100,000 | 6.948 ms | 0.470 ms | 14.80× | 18.927 ms |
| 500,000 | 34.246 ms | 2.636 ms | 12.99× | 23.076 ms |

## Windows ARM64 / Application Control Notes

On Windows 11 systems where Application Control blocks unsigned native binaries (`.node` / `.exe`):

- **Vite / Rollup:** `frontend/package.json` uses **Vite 7** (`vite@7`, `@vitejs/plugin-react@5`) with an npm override routing `rollup` to its WebAssembly package (`npm:@rollup/wasm-node@4`), avoiding native Rollup/Rolldown binary blocks while remaining cross-platform on macOS and Linux.
- **pytest:** Invoke `python -m pytest` instead of `pytest` directly if `pytest.exe` is blocked by Application Control.