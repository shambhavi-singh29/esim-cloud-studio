<div align="center">

# eSim Cloud Studio

**Browser-Based Mixed-Signal EDA Dashboard, Web Oscilloscope & Vectorized Signal Analytics**

*Built for the FOSSEE eSim Semester-Long Internship (IIT Bombay)*

[![CI](https://github.com/shambhavi-singh29/esim-cloud-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/shambhavi-singh29/esim-cloud-studio/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express%205-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-Vite%207%20%2B%20Plotly.js-61DAFB?style=flat-square&logo=react&logoColor=black)
![Simulator](https://img.shields.io/badge/Engine-Ngspice-0F172A?style=flat-square)
![Tests](https://img.shields.io/badge/pytest-11%2F11%20passing-10B981?style=flat-square)

<br />

<img src="docs/images/analog-oscilloscope.png" alt="eSim Cloud Studio — Mixed-Signal Analog Oscilloscope" width="100%" />

</div>

---

## Overview

**eSim Cloud Studio** transitions desktop SPICE circuit workflows into a browser-based mixed-signal oscilloscope and analytics platform. Users can edit SPICE netlists directly, upload `.cir` / `.sp` / `.spice` / `.txt` / `.dat` / `.csv` files (up to 5 MB), run headless **Ngspice** simulations, and inspect analog transients, stacked digital/FPGA clock traces, FFT frequency spectra, and real-time circuit KPIs—all rendered smoothly at 60 FPS via **LTTB downsampling**.

---

## Interface Showcase

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Digital / FPGA Logic View</strong><br />
      <sub>Stacked step waveforms for clock and enable signals (<code>v(clk)</code>, <code>v(fpga_en)</code>) alongside automatic analog/digital channel separation.</sub><br /><br />
      <img src="docs/images/digital-fpga.png" alt="Digital and FPGA Stacked Waveform View" width="100%" />
    </td>
    <td width="50%" valign="top">
      <strong>FFT Spectral Analysis</strong><br />
      <sub>Real-time <code>rfft</code> spectrum with Linear / dB toggle and automated dominant frequency detection (e.g., <code>499.51 Hz</code> peak on a 500 Hz RC circuit).</sub><br /><br />
      <img src="docs/images/fft-spectrum.png" alt="FFT Frequency Spectrum View" width="100%" />
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <strong>Built-In Vectorization &amp; LTTB Benchmark Suite</strong><br />
      <sub>Live interactive comparison of pure Python loops vs. vectorized NumPy analytics and Largest-Triangle-Three-Buckets (LTTB) downsampling up to 500,000 samples.</sub><br /><br />
      <img src="docs/images/benchmarks.png" alt="NumPy vs Python Performance Benchmarks" width="100%" />
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
    A[React + Plotly.js UI<br/>Vite 7 • Dark Oscilloscope] -->|POST /api/simulate<br/>Netlist or Raw Log| B[Express 5 API<br/>Multer 5 MB • CORS]
    B -->|child_process| C[Python Runner<br/>analytics/sim_runner.py]
    C -->|Batch Mode| D[Headless Ngspice<br/>Isolated Temp Dir]
    D -->|ASCII / wrdata| E[Signal Engine<br/>NumPy • SciPy FFT • LTTB]
    E -->|docs/data_contract.json| B
    B -->|Structured JSON| A
```

### Request Flow (Simulation Sequence)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as React + Plotly.js UI
    participant API as Express 5 API
    participant Run as sim_runner.py
    participant Sim as Headless Ngspice
    participant Eng as signal_engine.py

    User->>UI: Edit netlist or upload file (max 5 MB)
    UI->>API: POST /api/simulate
    API->>Run: Spawn via child_process
    alt Netlist Mode
        Run->>Sim: Batch run in isolated temp dir
        Sim-->>Run: ASCII / wrdata output
    else Raw Log Mode
        Note over Run: Read uploaded .txt, .dat, or .csv directly
    end
    Run->>Eng: Raw vectors + LTTB cap
    Eng-->>Run: Vpp, rise time, rfft spectrum, LTTB traces
    Run-->>API: JSON (docs/data_contract.json)
    API-->>UI: 200 OK structured payload
    UI-->>User: Render Analog, Digital/FPGA, FFT & KPI cards
```

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend** | React, Vite 7, Plotly.js | Netlist editor, circuit presets, Analog / Digital / FFT views, KPI cards, live Benchmarks modal |
| **Backend API** | Node.js, Express 5, Multer | File upload validation (`.cir`, `.sp`, `.spice`, `.txt`, `.dat`, `.csv`), Ngspice health checks, Python process orchestration |
| **Analytics Engine** | Python, NumPy, SciPy | Headless Ngspice runner, automatic analog/digital classification, Vpp / 10–90% rise time / settling time / FFT extraction, LTTB downsampling |
| **Quality & CI** | pytest, Pylint, GitHub Actions | 11 automated unit & regression tests, PEP 8 linting, LF line-ending enforcement via `.gitattributes` |

---

## Verified Performance Benchmarks

Measured via `analytics/benchmark.py` across synthetic transient waveforms:

| Sample Size | Python Loop | NumPy Vectorized | Speedup | LTTB Downsampling |
| :---: | :---: | :---: | :---: | :---: |
| **10,000** | `0.712 ms` | `0.239 ms` | **2.98×** | `18.72 ms` |
| **100,000** | `6.95 ms` | `0.470 ms` | **14.80×** | `18.93 ms` |
| **500,000** | `34.25 ms` | `2.64 ms` | **12.99×** | `23.08 ms` |

*Live end-to-end mixed-signal RC + FPGA clock run (`Mixed Signal Clock` preset): **192.0 ms** total latency, **3.33 V** Vpp, **601.38 µs** 10–90% rise time, **499.51 Hz** FFT peak.*

---

## Quick Start

### Prerequisites
* **Node.js** `20+`
* **Python** `3.10+`
* **Ngspice** installed and available on `PATH` (optional for Raw Log mode; required for live SPICE Netlist execution)

### 1. Clone & Set Up Python Analytics
```bash
git clone https://github.com/shambhavi-singh29/esim-cloud-studio.git
cd esim-cloud-studio

python -m venv analytics/.venv
# Windows (PowerShell):
analytics/.venv/Scripts/Activate.ps1
# macOS / Linux:
# source analytics/.venv/bin/activate

pip install -r analytics/requirements.txt
```

### 2. Install Backend & Frontend Dependencies
```bash
npm install
cd frontend && npm install && cd ..
```

### 3. Run Locally
Open two terminals at the repository root:

```bash
# Terminal 1 — Express 5 API (port 5000)
node backend/server.js
```
```bash
# Terminal 2 — Vite Dev Server (port 5173)
cd frontend && npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

## Project Structure

```text
esim-cloud-studio/
├── analytics/                  # Python simulation & vectorized signal engine
│   ├── sim_runner.py           # Headless Ngspice runner + isolated temp execution
│   ├── signal_engine.py        # NumPy/SciPy KPI extraction, FFT, LTTB downsampling
│   ├── benchmark.py            # Python loop vs. NumPy + LTTB benchmark harness
│   ├── test_analytics.py       # 11 pytest unit & parser regression tests
│   └── requirements.txt
├── backend/
│   └── server.js               # Express 5 REST API + Multer file ingestion
├── frontend/                   # React + Vite 7 + Plotly.js dark-mode UI
├── presets/                    # 4 ready-to-run Netlist & Raw Log presets
├── docs/
│   ├── data_contract.json      # Standardized JSON schema across Python/Node/React
│   └── images/                 # UI screenshots rendered in this README
└── .github/workflows/ci.yml    # Automated pytest + Pylint CI workflow
```

---

<details>
<summary><strong>REST API Endpoints</strong></summary>

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verifies Express server, Python interpreter, and Ngspice binary availability |
| `GET` | `/api/presets` | Returns built-in SPICE netlist and raw simulation log presets |
| `POST` | `/api/simulate` | Runs headless Ngspice (Netlist mode) or parses uploaded logs (Raw Log mode) and returns `data_contract.json` payload |
| `GET` | `/api/benchmarks` | Executes/returns Python vs. NumPy and LTTB benchmark metrics |

</details>

<details>
<summary><strong>Testing, Linting &amp; Windows ARM64 Notes</strong></summary>

```bash
# Run unit tests (11/11 passing)
python -m pytest analytics/test_analytics.py -v

# Run Pylint checks
python -m pylint analytics/
```

* **Windows ARM64 / Application Control:** If Rollup blocks native `.node` binaries during `vite build`, override Rollup with `@rollup/wasm-node@4` in `frontend/package.json`. On PowerShell with execution policy restrictions, invoke npm via `npm.cmd run dev`.

</details>

---

<div align="center">
  <sub>Developed by <strong>Shambhavi Singh</strong> (NIT Delhi) • FOSSEE eSim Semester-Long Internship, IIT Bombay</sub>
</div>
