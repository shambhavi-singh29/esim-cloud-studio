import { useState } from 'react'
import {
  Activity,
  Clock,
  Gauge,
  Radio,
  Timer,
  TrendingUp,
  Zap,
} from 'lucide-react'
import {
  formatCount,
  formatFrequency,
  formatPercent,
  formatTime,
  formatVoltage,
} from '../utils/formatters'

const ACCENT_STYLES = {
  cyan: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-400',
  emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
  amber: 'border-amber-500/25 bg-amber-500/10 text-amber-400',
  violet: 'border-violet-500/25 bg-violet-500/10 text-violet-400',
  sky: 'border-sky-500/25 bg-sky-500/10 text-sky-400',
}

function pickDefaultAnalog(names) {
  return names.find((name) => name.toLowerCase().includes('out')) || names[0] || ''
}

function MetricCard({ label, value, subtext, icon: Icon, accent = 'cyan' }) {
  const iconClasses = ACCENT_STYLES[accent] || ACCENT_STYLES.cyan

  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-slate-900/60 p-3.5 transition hover:border-slate-700/90">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${iconClasses}`}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className="mt-2 font-mono text-xl font-semibold tabular-nums tracking-tight text-slate-100">
        {value}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">{subtext}</p>
    </div>
  )
}

function SignalPills({ names, active, onSelect, accentClass }) {
  if (names.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {names.map((name) => {
        const isActive = name === active
        return (
          <button
            key={name}
            type="button"
            onClick={() => onSelect(name)}
            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
              isActive
                ? accentClass
                : 'border-slate-700/80 bg-slate-950 text-slate-400 hover:border-slate-600 hover:text-slate-200'
            }`}
          >
            {name}
          </button>
        )
      })}
    </div>
  )
}

export default function MetricCards({ simulation }) {
  const [selectedAnalog, setSelectedAnalog] = useState('')
  const [selectedDigital, setSelectedDigital] = useState('')

  if (!simulation) return null

  const analogSignals = simulation.analog_signals || {}
  const digitalSignals = simulation.digital_signals || {}
  const analogNames = Object.keys(analogSignals)
  const digitalNames = Object.keys(digitalSignals)

  if (analogNames.length === 0 && digitalNames.length === 0) return null

  const activeAnalog = analogNames.includes(selectedAnalog)
    ? selectedAnalog
    : pickDefaultAnalog(analogNames)
  const activeDigital = digitalNames.includes(selectedDigital)
    ? selectedDigital
    : digitalNames[0] || ''

  const analogMetrics = activeAnalog ? analogSignals[activeAnalog]?.metrics || {} : {}
  const digitalMetrics = activeDigital ? digitalSignals[activeDigital]?.metrics || {} : {}

  return (
    <section className="space-y-4">
      {/* Analog Metrics */}
      {analogNames.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Analog Metrics
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <SignalPills
                names={analogNames}
                active={activeAnalog}
                onSelect={setSelectedAnalog}
                accentClass="border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
              />
              {Number.isFinite(simulation.downsampled_count) &&
                Number.isFinite(simulation.sample_count) && (
                  <span className="rounded-md border border-slate-800 bg-slate-950 px-2 py-0.5 font-mono text-[10px] text-slate-500">
                    LTTB {formatCount(simulation.downsampled_count)} / {formatCount(simulation.sample_count)}
                  </span>
                )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Peak-to-Peak (Vpp)"
              value={formatVoltage(analogMetrics.vpp)}
              subtext={`Min ${formatVoltage(analogMetrics.min)} · Max ${formatVoltage(analogMetrics.max)}`}
              icon={TrendingUp}
              accent="cyan"
            />
            <MetricCard
              label="Rise Time (10–90%)"
              value={formatTime(analogMetrics.rise_time_s)}
              subtext="Transient rising edge"
              icon={Timer}
              accent="emerald"
            />
            <MetricCard
              label="Settling Time"
              value={formatTime(analogMetrics.settling_time_s)}
              subtext="Time to steady state"
              icon={Gauge}
              accent="amber"
            />
            <MetricCard
              label="Dominant Frequency"
              value={formatFrequency(analogMetrics.dominant_freq_hz)}
              subtext="FFT spectral peak"
              icon={Radio}
              accent="violet"
            />
          </div>
        </div>
      )}

      {/* Digital / Logic Metrics */}
      {digitalNames.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Digital / Logic Metrics
            </h2>
            <SignalPills
              names={digitalNames}
              active={activeDigital}
              onSelect={setSelectedDigital}
              accentClass="border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <MetricCard
              label="Clock Frequency"
              value={formatFrequency(digitalMetrics.frequency_hz)}
              subtext="Digital logic switching rate"
              icon={Clock}
              accent="emerald"
            />
            <MetricCard
              label="Duty Cycle"
              value={formatPercent(digitalMetrics.duty_cycle_pct)}
              subtext="High-state duration ratio"
              icon={Zap}
              accent="sky"
            />
            <MetricCard
              label="Transitions"
              value={formatCount(digitalMetrics.transitions)}
              subtext="Detected logic edges"
              icon={Activity}
              accent="amber"
            />
          </div>
        </div>
      )}
    </section>
  )
}