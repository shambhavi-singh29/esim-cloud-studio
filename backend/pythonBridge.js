/**
 * Cross-platform bridge between Node.js/Express and the Python analytics engine.
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const SIGNAL_ENGINE_PATH = path.join(ROOT_DIR, "analytics", "signal_engine.py");
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_BUFFER_BYTES = 15 * 1024 * 1024;

function resolvePythonBinary() {
  if (process.env.PYTHON_BIN && fs.existsSync(process.env.PYTHON_BIN)) {
    return process.env.PYTHON_BIN;
  }

  const venvCandidates = [
    path.join(ROOT_DIR, "analytics", ".venv", "Scripts", "python.exe"),
    path.join(ROOT_DIR, "analytics", ".venv", "bin", "python"),
  ];

  for (const candidate of venvCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return process.platform === "win32" ? "python" : "python3";
}

function clampMaxPoints(rawValue) {
  const parsed = Number.parseInt(rawValue, 10);
  if (Number.isNaN(parsed)) {
    return 1000;
  }
  return Math.min(Math.max(parsed, 100), 5000);
}

function runPythonProcess(args, { input = "", timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const pythonBin = resolvePythonBinary();

  return new Promise((resolve, reject) => {
    const child = spawn(pythonBin, args, {
      cwd: ROOT_DIR,
      env: { ...process.env, PYTHONUTF8: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let totalBytes = 0;
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      reject(new Error(`Analytics process timed out after ${timeoutMs / 1000}s.`));
    }, timeoutMs);

    const handleChunk = (target, chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BUFFER_BYTES) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          child.kill("SIGKILL");
          reject(new Error("Simulation output exceeded the 15 MB safety limit."));
        }
        return;
      }
      if (target === "stdout") stdout += chunk.toString("utf8");
      else stderr += chunk.toString("utf8");
    };

    child.stdout.on("data", (chunk) => handleChunk("stdout", chunk));
    child.stderr.on("data", (chunk) => handleChunk("stderr", chunk));

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Failed to launch Python (${pythonBin}): ${err.message}`));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim(), pythonBin });
    });

    child.stdin.on("error", () => {
      // Ignore EPIPE when Python exits early on invalid input
    });

    if (input) {
      child.stdin.write(input, "utf8");
    }
    child.stdin.end();
  });
}

async function checkEngineHealth() {
  const pythonBin = resolvePythonBinary();
  try {
    const checkScript =
      "import json; from analytics.sim_runner import find_ngspice_binary; " +
      "print(json.dumps({'ngspice_binary': find_ngspice_binary()}))";
    const result = await runPythonProcess(["-c", checkScript], { timeoutMs: 8000 });
    if (result.code === 0 && result.stdout) {
      const info = JSON.parse(result.stdout);
      return {
        python_binary: pythonBin,
        ngspice_available: true,
        ngspice_binary: info.ngspice_binary,
      };
    }
    return {
      python_binary: pythonBin,
      ngspice_available: false,
      ngspice_binary: null,
      error: result.stderr || "Ngspice binary check returned a non-zero status.",
    };
  } catch (err) {
    return {
      python_binary: pythonBin,
      ngspice_available: false,
      ngspice_binary: null,
      error: err.message,
    };
  }
}

async function runAnalytics(content, { mode = "netlist", presetName = "Live Netlist", maxPoints = 1000 } = {}) {
  const safeMode = mode === "raw" ? "raw" : "netlist";
  const safeMaxPoints = clampMaxPoints(maxPoints);
  const args = [
    SIGNAL_ENGINE_PATH,
    "--stdin",
    "--json",
    "--mode",
    safeMode,
    "--preset",
    String(presetName).slice(0, 80),
    "--max-points",
    String(safeMaxPoints),
  ];

  const { stdout, stderr } = await runPythonProcess(args, { input: content });

  if (!stdout) {
    throw new Error(stderr || "Analytics engine returned no output.");
  }

  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error(`Invalid JSON from analytics engine: ${stdout.slice(0, 200)}`);
  }
}

module.exports = {
  ROOT_DIR,
  resolvePythonBinary,
  checkEngineHealth,
  runAnalytics,
};