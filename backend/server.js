/**
 * eSim Cloud Studio — Express 5 REST API Server.
 */

const fs = require("fs/promises");
const path = require("path");
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const { ROOT_DIR, checkEngineHealth, runAnalytics } = require("./pythonBridge");

const app = express();
const PORT = Number.parseInt(process.env.PORT, 10) || 5000;
const PRESETS_DIR = path.join(ROOT_DIR, "presets");
const BENCHMARK_FILE = path.join(ROOT_DIR, "docs", "benchmark_results.json");

const NETLIST_EXTENSIONS = new Set([".cir", ".sp", ".spice"]);
const RAW_EXTENSIONS = new Set([".txt", ".dat", ".csv"]);
const ALLOWED_EXTENSIONS = new Set([...NETLIST_EXTENSIONS, ...RAW_EXTENSIONS]);

app.use(cors());
app.use(express.json({ limit: "2mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      const err = new Error(
        `Unsupported file type "${ext || "unknown"}". Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}`
      );
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  },
});

function formatLabel(filename) {
  return path
    .parse(filename)
    .name.replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

async function listPresetEntries() {
  const files = await fs.readdir(PRESETS_DIR);
  const entries = [];

  for (const filename of files.sort()) {
    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) continue;

    const fullPath = path.join(PRESETS_DIR, filename);
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) continue;

    const content = await fs.readFile(fullPath, "utf8");
    entries.push({
      id: path.parse(filename).name,
      name: formatLabel(filename),
      filename,
      mode: NETLIST_EXTENSIONS.has(ext) ? "netlist" : "raw",
      size_bytes: stat.size,
      content,
    });
  }

  return entries;
}

app.get("/api/health", async (_req, res) => {
  const engine = await checkEngineHealth();
  res.json({
    status: "ok",
    service: "esim-cloud-studio-api",
    timestamp: new Date().toISOString(),
    ...engine,
  });
});

app.get("/api/presets", async (_req, res) => {
  const presets = await listPresetEntries();
  res.json({ status: "ok", count: presets.length, presets });
});

app.get("/api/presets/:id", async (req, res) => {
  const presets = await listPresetEntries();
  const match = presets.find((item) => item.id === req.params.id);
  if (!match) {
    return res.status(404).json({ status: "error", error: `Preset "${req.params.id}" not found.` });
  }
  return res.json({ status: "ok", preset: match });
});

app.get("/api/benchmarks", async (_req, res) => {
  try {
    const raw = await fs.readFile(BENCHMARK_FILE, "utf8");
    return res.json({ status: "ok", results: JSON.parse(raw) });
  } catch {
    return res.status(404).json({
      status: "error",
      error: "Benchmark data not found. Run analytics/benchmark.py first.",
    });
  }
});

app.post("/api/simulate", async (req, res) => {
  const { netlist, preset_name: presetName, mode, max_points: maxPoints } = req.body || {};

  if (typeof netlist !== "string" || !netlist.trim()) {
    return res.status(400).json({
      status: "error",
      error: "Request body must include a non-empty 'netlist' string.",
    });
  }

  const payload = await runAnalytics(netlist, {
    mode: mode === "raw" ? "raw" : "netlist",
    presetName: presetName || "Live Netlist",
    maxPoints,
  });

  const httpStatus = payload.status === "success" ? 200 : 400;
  return res.status(httpStatus).json(payload);
});

app.post("/api/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      status: "error",
      error: "Attach a .cir, .sp, .spice, .txt, .dat, or .csv file under field name 'file'.",
    });
  }

  const content = req.file.buffer.toString("utf8");
  if (!content.trim()) {
    return res.status(400).json({
      status: "error",
      error: "Uploaded file is empty.",
    });
  }

  const ext = path.extname(req.file.originalname).toLowerCase();
  const inferredMode = NETLIST_EXTENSIONS.has(ext) ? "netlist" : "raw";
  const requestedMode = req.body?.mode;
  const finalMode = requestedMode === "raw" || requestedMode === "netlist" ? requestedMode : inferredMode;

  const payload = await runAnalytics(content, {
    mode: finalMode,
    presetName: req.body?.preset_name || formatLabel(req.file.originalname),
    maxPoints: req.body?.max_points,
  });

  const httpStatus = payload.status === "success" ? 200 : 400;
  return res.status(httpStatus).json(payload);
});

app.use((req, res) => {
  res.status(404).json({
    status: "error",
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ status: "error", error: err.message });
  }
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({ status: "error", error: "Malformed JSON request body." });
  }
  const statusCode = Number.isInteger(err.status) ? err.status : 500;
  return res.status(statusCode).json({
    status: "error",
    error: err.message || "Internal server error.",
  });
});

app.listen(PORT, () => {
  console.log(`eSim Cloud Studio API listening on http://localhost:${PORT}`);
});