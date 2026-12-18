import { useRef, useState } from 'react'
import {
  FileCode2,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react'

const ALLOWED_EXTENSIONS = ['.cir', '.sp', '.spice', '.txt', '.dat', '.csv']
const MAX_FILE_BYTES = 5 * 1024 * 1024
const POINT_OPTIONS = [500, 1000, 2000, 5000]

function getFileExtension(name) {
  const dotIndex = name.lastIndexOf('.')
  return dotIndex >= 0 ? name.slice(dotIndex).toLowerCase() : ''
}

export default function ControlSidebar({
  presets = [],
  selectedPresetId = '',
  onSelectPreset,
  mode = 'netlist',
  onModeChange,
  netlist = '',
  onNetlistChange,
  maxPoints = 1000,
  onMaxPointsChange,
  onRunSimulation,
  onUploadFile,
  onResetPreset,
  isLoadingPresets = false,
  isSimulating = false,
  uploadError = '',
  onClearUploadError,
}) {
  const fileInputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [localError, setLocalError] = useState('')

  const lineCount = netlist ? netlist.split('\n').length : 0
  const displayedError = localError || uploadError

  function validateAndUpload(file) {
    if (!file) return
    setLocalError('')
    onClearUploadError?.()

    const ext = getFileExtension(file.name)
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setLocalError(
        `Unsupported file "${ext || 'unknown'}". Use: ${ALLOWED_EXTENSIONS.join(', ')}`
      )
      return
    }

    if (file.size > MAX_FILE_BYTES) {
      setLocalError('File exceeds the 5 MB upload limit.')
      return
    }

    onUploadFile?.(file)
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0]
    validateAndUpload(file)
    event.target.value = ''
  }

  function handleDragOver(event) {
    event.preventDefault()
    setIsDragging(true)
  }

  function handleDragLeave(event) {
    event.preventDefault()
    setIsDragging(false)
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files?.[0]
    validateAndUpload(file)
  }

  function handleEditorKeyDown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      if (!isSimulating && netlist.trim()) {
        onRunSimulation?.()
      }
    }
  }

  return (
    <aside className="flex flex-col gap-4 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 backdrop-blur-sm">
      {/* Circuit Preset Picker */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label
            htmlFor="preset-select"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"
          >
            <FileCode2 className="h-3.5 w-3.5 text-cyan-400" />
            Circuit Presets
          </label>
          {selectedPresetId && (
            <button
              type="button"
              onClick={onResetPreset}
              title="Restore original preset text"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 transition hover:text-cyan-300"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>

        <select
          id="preset-select"
          value={selectedPresetId}
          disabled={isLoadingPresets || presets.length === 0}
          onChange={(e) => onSelectPreset?.(e.target.value)}
          className="w-full rounded-lg border border-slate-700/90 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-cyan-500/70 focus:ring-1 focus:ring-cyan-500/40 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoadingPresets ? (
            <option value="">Loading presets...</option>
          ) : presets.length === 0 ? (
            <option value="">No presets available (API offline)</option>
          ) : (
            presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name} ({preset.mode.toUpperCase()})
              </option>
            ))
          )}
        </select>
      </div>

      {/* Mode & Downsampling Controls */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Input Mode
          </span>
          <div className="grid grid-cols-2 rounded-lg border border-slate-700/90 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onModeChange?.('netlist')}
              className={`rounded-md py-1.5 font-medium transition ${
                mode === 'netlist'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Netlist
            </button>
            <button
              type="button"
              onClick={() => onModeChange?.('raw')}
              className={`rounded-md py-1.5 font-medium transition ${
                mode === 'raw'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Raw Log
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="lttb-select"
            className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-slate-400"
          >
            <SlidersHorizontal className="h-3 w-3 text-cyan-400" />
            LTTB Cap
          </label>
          <select
            id="lttb-select"
            value={maxPoints}
            onChange={(e) => onMaxPointsChange?.(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-700/90 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 outline-none transition focus:border-cyan-500/70 focus:ring-1 focus:ring-cyan-500/40"
          >
            {POINT_OPTIONS.map((count) => (
              <option key={count} value={count}>
                {count.toLocaleString()} pts
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Netlist / Raw Editor */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <label htmlFor="netlist-editor" className="font-medium uppercase tracking-wider">
            {mode === 'netlist' ? 'SPICE Netlist Editor' : 'Raw Output Data'}
          </label>
          <span className="font-mono text-slate-500">{lineCount} lines</span>
        </div>

        <textarea
          id="netlist-editor"
          value={netlist}
          onChange={(e) => onNetlistChange?.(e.target.value)}
          onKeyDown={handleEditorKeyDown}
          spellCheck={false}
          placeholder={
            mode === 'netlist'
              ? '* Paste SPICE netlist (.cir / .sp) here...'
              : '* Paste raw tabular simulation log here...'
          }
          className="h-64 w-full resize-y rounded-lg border border-slate-700/90 bg-slate-950 p-3 font-mono text-xs leading-relaxed text-slate-200 placeholder-slate-600 outline-none transition focus:border-cyan-500/70 focus:ring-1 focus:ring-cyan-500/40"
        />

        <p className="text-[11px] text-slate-500">
          Tip: press <kbd className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-slate-300">Ctrl</kbd> + <kbd className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 font-mono text-[10px] text-slate-300">Enter</kbd> to run.
        </p>
      </div>

      {/* Run Simulation Button */}
      <button
        type="button"
        onClick={onRunSimulation}
        disabled={isSimulating || !netlist.trim()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/15 transition hover:bg-cyan-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
      >
        {isSimulating ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Simulating...</span>
          </>
        ) : (
          <>
            <Play className="h-4 w-4 fill-current" />
            <span>Run Simulation</span>
          </>
        )}
      </button>

      {/* Drag-and-Drop File Uploader */}
      <div className="border-t border-slate-800/80 pt-3">
        <input
          ref={fileInputRef}
          type="file"
          accept={ALLOWED_EXTENSIONS.join(',')}
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={isSimulating}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-4 text-center transition disabled:cursor-not-allowed disabled:opacity-50 ${
            isDragging
              ? 'border-cyan-400 bg-cyan-500/10 text-cyan-200'
              : 'border-slate-700 bg-slate-950/60 text-slate-400 hover:border-cyan-500/50 hover:bg-slate-950 hover:text-slate-200'
          }`}
        >
          <Upload className="h-5 w-5 text-cyan-400" />
          <span className="text-xs font-medium">
            Drop circuit file or click to upload
          </span>
          <span className="text-[11px] text-slate-500">
            .cir, .sp, .spice, .txt, .dat, .csv (max 5 MB)
          </span>
        </button>

        {displayedError && (
          <p className="mt-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300">
            {displayedError}
          </p>
        )}
      </div>
    </aside>
  )
}