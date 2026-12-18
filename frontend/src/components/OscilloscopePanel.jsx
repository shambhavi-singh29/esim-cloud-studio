import { useMemo, useState } from 'react'
import { Activity, Binary, Loader2, Radio, Waves } from 'lucide-react'
import PlotlyChart from './PlotlyChart'
import {
  chooseFreqScale,
  chooseTimeScale,
  formatCount,
} from '../utils/formatters'

const TRACE_COLORS = [
  '#22d3ee', // cyan-400
  '#f59e0b', // amber-500
  '#34d399', // emerald-400
  '#a78bfa', // violet-400
  '#fb7185', // rose-400
  '#38bdf8', // sky-400
]

const TABS = [
  { id: 'analog', label: 'Analog', icon: Waves },
  { id: 'digital', label: 'Digital / FPGA', icon: Binary },
  { id: 'fft', label: 'FFT Spectrum', icon: Radio },
]

function getArrayMax(values) {
  let maxVal = 0
  for (let i = 0; i < values.length; i += 1) {
    const num = Number(values[i])
    if (Number.isFinite(num) && Math.abs(num) > maxVal) {
      maxVal = Math.abs(num)
    }
  }
  return maxVal
}

export default function OscilloscopePanel({ simulation, isSimulating = false }) {
  const [selectedTab, setSelectedTab] = useState('analog')
  const [hiddenChannels, setHiddenChannels] = useState({})
  const [fftScale, setFftScale] = useState('linear')

  const analogSignals = useMemo(
    () => simulation?.analog_signals || {},
    [simulation]
  )
  const digitalSignals = useMemo(
    () => simulation?.digital_signals || {},
    [simulation]
  )
  const timeAxis = useMemo(
    () => (Array.isArray(simulation?.time_axis) ? simulation.time_axis : []),
    [simulation]
  )

  const analogNames = useMemo(() => Object.keys(analogSignals), [analogSignals])
  const digitalNames = useMemo(() => Object.keys(digitalSignals), [digitalSignals])
  const fftNames = useMemo(
    () =>
      analogNames.filter((name) => {
        const fft = analogSignals[name]?.fft
        return (
          Array.isArray(fft?.frequencies) &&
          fft.frequencies.length > 0 &&
          Array.isArray(fft?.magnitudes) &&
          fft.magnitudes.length > 0
        )
      }),
    [analogNames, analogSignals]
  )

  const tabCounts = {
    analog: analogNames.length,
    digital: digitalNames.length,
    fft: fftNames.length,
  }

  // Pick a populated tab automatically if the active tab has no data
  const activeTab =
    tabCounts[selectedTab] > 0
      ? selectedTab
      : TABS.find((t) => tabCounts[t.id] > 0)?.id || selectedTab

  function toggleChannel(scope, name) {
    const key = `${scope}:${name}`
    setHiddenChannels((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  function isHidden(scope, name) {
    return Boolean(hiddenChannels[`${scope}:${name}`])
  }

  const timeScale = useMemo(
    () => chooseTimeScale(getArrayMax(timeAxis)),
    [timeAxis]
  )

  const scaledTime = useMemo(
    () => timeAxis.map((t) => t * timeScale.factor),
    [timeAxis, timeScale]
  )

  const analogChart = useMemo(() => {
    const data = analogNames
      .map((name, idx) => ({ name, color: TRACE_COLORS[idx % TRACE_COLORS.length] }))
      .filter(({ name }) => !hiddenChannels[`analog:${name}`])
      .map(({ name, color }) => ({
        type: 'scatter',
        mode: 'lines',
        name,
        x: scaledTime,
        y: analogSignals[name]?.values || [],
        line: { color, width: 2 },
        hovertemplate: '%{y:.3f} V<extra></extra>',
      }))

    const layout = {
      xaxis: {
        title: {
          text: `Time (${timeScale.unit})`,
          font: { color: '#cbd5e1', size: 12 },
        },
      },
      yaxis: {
        title: {
          text: 'Voltage (V)',
          font: { color: '#cbd5e1', size: 12 },
        },
      },
      margin: { t: 28, r: 24, b: 50, l: 64 },
    }

    return { data, layout }
  }, [analogNames, analogSignals, hiddenChannels, scaledTime, timeScale.unit])

  const digitalChart = useMemo(() => {
    const visible = digitalNames
      .map((name, idx) => ({ name, color: TRACE_COLORS[(idx + 2) % TRACE_COLORS.length] }))
      .filter(({ name }) => !hiddenChannels[`digital:${name}`])

    const spacing = 1.6
    const shapes = []
    const tickvals = []
    const ticktext = []

    const data = visible.map(({ name, color }, plotIdx) => {
      const offset = (visible.length - 1 - plotIdx) * spacing
      const rawValues = digitalSignals[name]?.values || []
      const cleanLogic = rawValues.map((v) => (Number(v) ? 1 : 0))

      tickvals.push(offset + 0.5)
      ticktext.push(name)

      shapes.push(
        {
          type: 'line',
          xref: 'paper',
          x0: 0,
          x1: 1,
          yref: 'y',
          y0: offset,
          y1: offset,
          line: { color: '#1e293b', width: 1, dash: 'dot' },
        },
        {
          type: 'line',
          xref: 'paper',
          x0: 0,
          x1: 1,
          yref: 'y',
          y0: offset + 1,
          y1: offset + 1,
          line: { color: '#1e293b', width: 1, dash: 'dot' },
        }
      )

      return {
        type: 'scatter',
        mode: 'lines',
        name,
        x: scaledTime,
        y: cleanLogic.map((bit) => offset + bit),
        customdata: cleanLogic,
        line: { color, width: 2.2, shape: 'hv' },
        hovertemplate: 'Logic %{customdata}<extra></extra>',
      }
    })

    const maxY = visible.length > 0 ? (visible.length - 1) * spacing + 1.35 : 1.5

    const layout = {
      xaxis: {
        title: {
          text: `Time (${timeScale.unit})`,
          font: { color: '#cbd5e1', size: 12 },
        },
      },
      yaxis: {
        title: { text: '' },
        range: [-0.35, maxY],
        tickmode: 'array',
        tickvals,
        ticktext,
        showgrid: false,
        zeroline: false,
        tickfont: { color: '#e2e8f0', size: 11, family: 'ui-monospace, monospace' },
      },
      shapes,
      margin: { t: 28, r: 24, b: 50, l: 84 },
    }

    return { data, layout }
  }, [digitalNames, digitalSignals, hiddenChannels, scaledTime, timeScale.unit])

  const fftChart = useMemo(() => {
    let globalMaxFreq = 0
    fftNames.forEach((name) => {
      const fMax = getArrayMax(analogSignals[name]?.fft?.frequencies || [])
      if (fMax > globalMaxFreq) globalMaxFreq = fMax
    })

    const freqScale = chooseFreqScale(globalMaxFreq)
    const isDb = fftScale === 'db'

    const data = fftNames
      .map((name, idx) => ({ name, color: TRACE_COLORS[idx % TRACE_COLORS.length] }))
      .filter(({ name }) => !hiddenChannels[`fft:${name}`])
      .map(({ name, color }) => {
        const fft = analogSignals[name].fft
        const freqs = fft.frequencies.map((f) => f * freqScale.factor)
        const mags = isDb
          ? fft.magnitudes.map((m) => 20 * Math.log10(Math.max(Math.abs(m), 1e-9)))
          : fft.magnitudes

        return {
          type: 'scatter',
          mode: 'lines',
          name,
          x: freqs,
          y: mags,
          line: { color, width: 1.9 },
          fill: isDb ? 'none' : 'tozeroy',
          fillcolor: `${color}1A`,
          hovertemplate: isDb
            ? '%{y:.1f} dB<extra></extra>'
            : '%{y:.4f}<extra></extra>',
        }
      })

    const layout = {
      xaxis: {
        title: {
          text: `Frequency (${freqScale.unit})`,
          font: { color: '#cbd5e1', size: 12 },
        },
      },
      yaxis: {
        title: {
          text: isDb ? 'Magnitude (dB)' : 'Magnitude',
          font: { color: '#cbd5e1', size: 12 },
        },
      },
      margin: { t: 28, r: 24, b: 50, l: 64 },
    }

    return { data, layout }
  }, [fftNames, analogSignals, fftScale, hiddenChannels])

  const activeNames =
    activeTab === 'analog'
      ? analogNames
      : activeTab === 'digital'
        ? digitalNames
        : fftNames

  const activeChart =
    activeTab === 'analog'
      ? analogChart
      : activeTab === 'digital'
        ? digitalChart
        : fftChart

  const activeScope = activeTab

  return (
    <section className="relative flex flex-col gap-3 rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 backdrop-blur-sm">
      {/* Toolbar: Tabs & Metadata */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const count = tabCounts[tab.id]
            const isActive = activeTab === tab.id
            const disabled = Boolean(simulation && count === 0)

            return (
              <button
                key={tab.id}
                type="button"
                disabled={disabled}
                onClick={() => setSelectedTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                    : disabled
                      ? 'cursor-not-allowed border-slate-800/60 bg-slate-950/40 text-slate-600'
                      : 'border-slate-700/80 bg-slate-950 text-slate-300 hover:border-slate-600 hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {simulation && (
                  <span
                    className={`rounded px-1.5 py-0.2 font-mono text-[10px] ${
                      isActive
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'bg-slate-800/80 text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'fft' && fftNames.length > 0 && (
            <div className="inline-flex rounded-lg border border-slate-700/80 bg-slate-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setFftScale('linear')}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  fftScale === 'linear'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Linear
              </button>
              <button
                type="button"
                onClick={() => setFftScale('db')}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  fftScale === 'db'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                dB
              </button>
            </div>
          )}

          {simulation?.preset_name && (
            <span className="hidden rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 sm:inline-flex">
              {simulation.preset_name}
              {Number.isFinite(simulation.downsampled_count)
                ? ` · ${formatCount(simulation.downsampled_count)} plotted`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* Empty State */}
      {!simulation ? (
        <div className="flex h-[380px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-800 bg-slate-950/60 px-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-500/20 bg-cyan-500/10 text-cyan-400">
            <Activity className="h-6 w-6" />
          </div>
          <h3 className="text-sm font-semibold text-slate-200">
            Oscilloscope Ready
          </h3>
          <p className="max-w-sm text-xs text-slate-400">
            Pick a circuit preset on the left or upload a{' '}
            <span className="font-mono text-slate-300">.cir</span> /{' '}
            <span className="font-mono text-slate-300">.txt</span> file and click{' '}
            <span className="font-medium text-cyan-300">Run Simulation</span> to
            inspect waveforms and FFT spectra.
          </p>
        </div>
      ) : (
        <>
          {/* Channel Toggle Strip */}
          {activeNames.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Channels:
              </span>
              {activeNames.map((name, idx) => {
                const color =
                  activeTab === 'digital'
                    ? TRACE_COLORS[(idx + 2) % TRACE_COLORS.length]
                    : TRACE_COLORS[idx % TRACE_COLORS.length]
                const hidden = isHidden(activeScope, name)

                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleChannel(activeScope, name)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
                      hidden
                        ? 'border-slate-800 bg-slate-950/60 text-slate-500 line-through'
                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        backgroundColor: hidden ? '#475569' : color,
                      }}
                    />
                    {name}
                  </button>
                )
              })}
            </div>
          )}

          {/* Chart Canvas */}
          <div className="relative overflow-hidden rounded-lg border border-slate-800/80 bg-[#0b1120] p-1">
            {activeChart.data.length === 0 ? (
              <div className="flex h-[380px] items-center justify-center text-xs text-slate-400">
                {activeNames.length === 0
                  ? `No ${activeTab.toUpperCase()} signals in this simulation.`
                  : 'All channels are hidden. Click a channel pill above to show it.'}
              </div>
            ) : (
              <PlotlyChart
                data={activeChart.data}
                layout={activeChart.layout}
                className="h-[380px] w-full"
              />
            )}

            {isSimulating && (
              <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-950/65 text-xs font-medium text-cyan-200 backdrop-blur-[2px]">
                <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                <span>Running Ngspice &amp; signal analytics...</span>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}