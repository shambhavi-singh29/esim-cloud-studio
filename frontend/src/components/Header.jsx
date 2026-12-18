import { Activity, BarChart3, Cpu, RefreshCw } from 'lucide-react'
import { formatCount, formatMs } from '../utils/formatters'

export default function Header({
  health,
  healthError,
  simulation,
  showBenchmarks,
  onToggleBenchmarks,
  onRefreshHealth,
  isCheckingHealth,
}) {
  const apiOnline = Boolean(health && health.status === 'ok' && !healthError)
  const ngspiceReady = Boolean(apiOnline && health.ngspice_available)

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-100 sm:text-lg">
              eSim Cloud Studio
            </h1>
            <p className="text-xs text-slate-400">
              Mixed-Signal Web Oscilloscope &amp; Analytics
            </p>
          </div>
        </div>

        {/* Status Pills & Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Active simulation runtime pill */}
          {simulation && (
            <div className="hidden items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/90 px-3 py-1 text-xs text-slate-300 md:flex">
              <span className="font-medium text-cyan-300">
                {formatMs(simulation.execution_time_ms)}
              </span>
              <span className="text-slate-600">|</span>
              <span>{formatCount(simulation.sample_count)} pts</span>
            </div>
          )}

          {/* Ngspice / API Health Pill */}
          <button
            type="button"
            onClick={onRefreshHealth}
            title={
              ngspiceReady
                ? `Ngspice ready: ${health.ngspice_binary || 'detected'}`
                : healthError || 'Click to re-check backend connection'
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
              ngspiceReady
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
                : apiOnline
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/15'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/15'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                ngspiceReady
                  ? 'bg-emerald-400'
                  : apiOnline
                    ? 'bg-amber-400'
                    : 'bg-rose-400'
              }`}
            />
            <Cpu className="h-3.5 w-3.5" />
            <span>
              {ngspiceReady
                ? 'Ngspice Ready'
                : apiOnline
                  ? 'API Online (No Ngspice)'
                  : 'API Offline'}
            </span>
            <RefreshCw
              className={`h-3 w-3 opacity-70 ${isCheckingHealth ? 'animate-spin' : ''}`}
            />
          </button>

          {/* Benchmarks Toggle */}
          <button
            type="button"
            onClick={onToggleBenchmarks}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              showBenchmarks
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Benchmarks</span>
          </button>
        </div>
      </div>
    </header>
  )
}