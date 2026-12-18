import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, Terminal, X } from 'lucide-react'
import BenchmarksPanel from './components/BenchmarksPanel'
import ControlSidebar from './components/ControlSidebar'
import Header from './components/Header'
import MetricCards from './components/MetricCards'
import OscilloscopePanel from './components/OscilloscopePanel'
import {
  fetchBenchmarks,
  fetchHealth,
  fetchPresets,
  runSimulation,
  uploadCircuitFile,
} from './utils/api'

const NETLIST_EXTS = ['.cir', '.sp', '.spice']

function formatFilenameLabel(filename = '') {
  const withoutExt = filename.replace(/\.[^.]+$/, '')
  return withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function getFileMode(filename = '') {
  const dotIdx = filename.lastIndexOf('.')
  const ext = dotIdx >= 0 ? filename.slice(dotIdx).toLowerCase() : ''
  return NETLIST_EXTS.includes(ext) ? 'netlist' : 'raw'
}

export default function App() {
  const [health, setHealth] = useState(null)
  const [healthError, setHealthError] = useState('')
  const [isCheckingHealth, setIsCheckingHealth] = useState(false)

  const [presets, setPresets] = useState([])
  const [isLoadingPresets, setIsLoadingPresets] = useState(true)
  const [selectedPresetId, setSelectedPresetId] = useState('')
  const [presetName, setPresetName] = useState('Live Netlist')
  const [mode, setMode] = useState('netlist')
  const [netlist, setNetlist] = useState('')
  const [maxPoints, setMaxPoints] = useState(1000)

  const [benchmarks, setBenchmarks] = useState([])
  const [isLoadingBenchmarks, setIsLoadingBenchmarks] = useState(true)
  const [benchmarksError, setBenchmarksError] = useState('')
  const [showBenchmarks, setShowBenchmarks] = useState(false)

  const [simulation, setSimulation] = useState(null)
  const [isSimulating, setIsSimulating] = useState(false)
  const [simError, setSimError] = useState('')
  const [uploadError, setUploadError] = useState('')

  const loadHealth = useCallback(async () => {
    setIsCheckingHealth(true)
    try {
      const data = await fetchHealth()
      setHealth(data)
      setHealthError('')
      return true
    } catch (err) {
      setHealth(null)
      setHealthError(err.message || 'Backend API unreachable.')
      return false
    } finally {
      setIsCheckingHealth(false)
    }
  }, [])

  const loadPresets = useCallback(async () => {
    setIsLoadingPresets(true)
    try {
      const list = await fetchPresets()
      setPresets(list)
      if (list.length > 0) {
        setSelectedPresetId((current) => {
          if (current) return current
          const first = list[0]
          setPresetName(first.name)
          setMode(first.mode === 'raw' ? 'raw' : 'netlist')
          setNetlist(first.content || '')
          return first.id
        })
      }
    } catch {
      setPresets([])
    } finally {
      setIsLoadingPresets(false)
    }
  }, [])

  const loadBenchmarks = useCallback(async () => {
    setIsLoadingBenchmarks(true)
    try {
      const rows = await fetchBenchmarks()
      setBenchmarks(rows)
      setBenchmarksError('')
    } catch (err) {
      setBenchmarks([])
      setBenchmarksError(err.message || 'Unable to load benchmark data.')
    } finally {
      setIsLoadingBenchmarks(false)
    }
  }, [])

  useEffect(() => {
    loadHealth()
    loadPresets()
    loadBenchmarks()
  }, [loadHealth, loadPresets, loadBenchmarks])

  async function handleRefreshHealth() {
    const ok = await loadHealth()
    if (ok) {
      if (presets.length === 0) loadPresets()
      if (benchmarks.length === 0) loadBenchmarks()
    }
  }

  function handleSelectPreset(presetId) {
    const preset = presets.find((item) => item.id === presetId)
    if (!preset) return
    setSelectedPresetId(preset.id)
    setPresetName(preset.name)
    setMode(preset.mode === 'raw' ? 'raw' : 'netlist')
    setNetlist(preset.content || '')
    setSimError('')
    setUploadError('')
  }

  function handleResetPreset() {
    const preset = presets.find((item) => item.id === selectedPresetId)
    if (!preset) return
    setPresetName(preset.name)
    setMode(preset.mode === 'raw' ? 'raw' : 'netlist')
    setNetlist(preset.content || '')
    setSimError('')
    setUploadError('')
  }

  async function handleRunSimulation() {
    if (!netlist.trim() || isSimulating) return
    setIsSimulating(true)
    setSimError('')
    setUploadError('')

    try {
      const result = await runSimulation({
        netlist,
        presetName: presetName || 'Live Netlist',
        mode,
        maxPoints,
      })
      setSimulation(result)
    } catch (err) {
      setSimError(err.message || 'Simulation failed.')
    } finally {
      setIsSimulating(false)
    }
  }

  async function handleUploadFile(file) {
    if (!file || isSimulating) return
    setIsSimulating(true)
    setSimError('')
    setUploadError('')

    const inferredMode = getFileMode(file.name)
    const label = formatFilenameLabel(file.name) || 'Uploaded File'

    try {
      const text = await file.text()
      setSelectedPresetId('')
      setPresetName(label)
      setMode(inferredMode)
      setNetlist(text)

      const result = await uploadCircuitFile(file, {
        presetName: label,
        mode: inferredMode,
        maxPoints,
      })
      setSimulation(result)
    } catch (err) {
      setUploadError(err.message || 'File upload failed.')
    } finally {
      setIsSimulating(false)
    }
  }

  const stdoutLog = simulation?.logs?.stdout?.trim() || ''
  const stderrLog = simulation?.logs?.stderr?.trim() || ''

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <Header
        health={health}
        healthError={healthError}
        simulation={simulation}
        showBenchmarks={showBenchmarks}
        onToggleBenchmarks={() => setShowBenchmarks((prev) => !prev)}
        onRefreshHealth={handleRefreshHealth}
        isCheckingHealth={isCheckingHealth}
      />

      <div className="mx-auto grid max-w-[1600px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <ControlSidebar
          presets={presets}
          selectedPresetId={selectedPresetId}
          onSelectPreset={handleSelectPreset}
          mode={mode}
          onModeChange={setMode}
          netlist={netlist}
          onNetlistChange={setNetlist}
          maxPoints={maxPoints}
          onMaxPointsChange={setMaxPoints}
          onRunSimulation={handleRunSimulation}
          onUploadFile={handleUploadFile}
          onResetPreset={handleResetPreset}
          isLoadingPresets={isLoadingPresets}
          isSimulating={isSimulating}
          uploadError={uploadError}
          onClearUploadError={() => setUploadError('')}
        />

        <main className="flex min-w-0 flex-col gap-5">
          {simError && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-rose-200">Simulation Error</p>
                  <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-rose-300/95">
                    {simError}
                  </pre>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSimError('')}
                aria-label="Dismiss error"
                className="rounded-md p-1 text-rose-300/70 transition hover:bg-rose-500/20 hover:text-rose-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {showBenchmarks && (
            <BenchmarksPanel
              benchmarks={benchmarks}
              isLoading={isLoadingBenchmarks}
              error={benchmarksError}
              onClose={() => setShowBenchmarks(false)}
            />
          )}

          <OscilloscopePanel simulation={simulation} isSimulating={isSimulating} />

          <MetricCards simulation={simulation} />

          {(stdoutLog || stderrLog) && (
            <details className="group rounded-xl border border-slate-800/90 bg-slate-900/50">
              <summary className="flex cursor-pointer items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-400 transition hover:text-slate-200">
                <Terminal className="h-3.5 w-3.5 text-cyan-400" />
                <span>Simulation Logs</span>
                {stderrLog && (
                  <span className="ml-auto rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                    stderr
                  </span>
                )}
              </summary>
              <div className="space-y-3 border-t border-slate-800/80 p-4">
                {stdoutLog && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      stdout
                    </span>
                    <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                      {stdoutLog}
                    </pre>
                  </div>
                )}
                {stderrLog && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                      stderr
                    </span>
                    <pre className="max-h-48 overflow-auto rounded-lg border border-amber-500/25 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-amber-200">
                      {stderrLog}
                    </pre>
                  </div>
                )}
              </div>
            </details>
          )}
        </main>
      </div>
    </div>
  )
}