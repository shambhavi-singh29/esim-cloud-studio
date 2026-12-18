import { useMemo, useState } from 'react'
import { BarChart3, Gauge, Layers, Loader2, X, Zap } from 'lucide-react'
import PlotlyChart from './PlotlyChart'
import { formatCount } from '../utils/formatters'

function formatBenchMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—'
  if (ms < 1) return `${ms.toFixed(3)} ms`
  if (ms < 100) return `${ms.toFixed(2)} ms`
  return `${ms.toFixed(1)} ms`
}

function formatSampleLabel(samples) {
  if (typeof samples !== 'number' || !Number.isFinite(samples)) return '—'
  if (samples >= 1000 && samples % 1000 === 0) {
    return `${samples / 1000}k pts`
  }
  return `${formatCount(samples)} pts`
}

function formatSpeedup(factor) {
  if (typeof factor !== 'number' || !Number.isFinite(factor)) return '—'
  return `${factor.toFixed(2)}×`
}

export default function BenchmarksPanel({
  benchmarks = [],
  isLoading = false,
  error = '',
  onClose,
}) {
  const [chartView, setChartView] = useState('runtime')

  const rows = useMemo(() => {
    if (!Array.isArray(benchmarks)) return []
    return [...benchmarks].sort((a, b) => (a.samples || 0) - (b.samples || 0))
  }, [benchmarks])

  const summary = useMemo(() => {
    if (rows.length === 0) return null

    const peakSpeedupRow = rows.reduce(
      (best, row) =>
        (Number(row.speedup_factor) || 0) > (Number(best.speedup_factor) || 0)
          ? row
          : best,
      rows[0]
    )
    const largestRow = rows[rows.length - 1]

    return { peakSpeedupRow, largestRow }
  }, [rows])

  const chart = useMemo(() => {
    const labels = rows.map((row) => formatSampleLabel(row.samples))

    if (chartView === 'speedup') {
      const speedups = rows.map((row) => Number(row.speedup_factor) || 0)
      const maxSpeedup = Math.max(...speedups, 1)

      return {
        data: [
          {
            type: 'bar',
            name: 'NumPy Speedup',
            x: labels,
            y: speedups,
            text: speedups.map((v) => `${v.toFixed(2)}×`),
            textposition: 'outside',
            textfont: { color: '#6ee7b7', size: 11, family: 'ui-monospace, monospace' },
            marker: { color: '#34d399', line: { color: '#10b981', width: 1 } },
            hovertemplate: '%{y:.2f}× faster<extra></extra>',
          },
        ],
        layout: {
          xaxis: {
            type: 'category',
            title: { text: 'Input Sample Size', font: { color: '#cbd5e1', size: 12 } },
          },
          yaxis: {
            title: { text: 'Speedup Factor (×)', font: { color: '#cbd5e1', size: 12 } },
            range: [0, maxSpeedup * 1.25],
          },
          margin: { t: 28, r: 24, b: 50, l: 64 },
        },
      }
    }

    return {
      data: [
        {
          type: 'bar',
          name: 'Python Loop',
          x: labels,
          y: rows.map((row) => Number(row.python_loop_ms) || 0),
          marker: { color: '#f59e0b' },
          hovertemplate: '%{y:.3f} ms<extra></extra>',
        },
        {
          type: 'bar',
          name: 'NumPy Vectorized',
          x: labels,
          y: rows.map((row) => Number(row.numpy_vectorized_ms) || 0),
          marker: { color: '#22d3ee' },
          hovertemplate: '%{y:.3f} ms<extra></extra>',
        },
      ],
      layout: {
        barmode: 'group',
        bargap: 0.28,
        bargroupgap: 0.12,
        xaxis: {
          type: 'category',
          title: { text: 'Input Sample Size', font: { color: '#cbd5e1', size: 12 } },
        },
        yaxis: {
          title: { text: 'Execution Time (ms)', font: { color: '#cbd5e1', size: 12 } },
        },
        margin: { t: 28, r: 24, b: 50, l: 64 },
      },
    }
  }, [rows, chartView])

  return (
    <section className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-4 backdrop-blur-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/25 bg-cyan-500/10 text-cyan-400">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              NumPy vs. Python Performance Benchmarks
            </h2>
            <p className="text-[11px] text-slate-400">
              Vectorized metric extraction &amp; LTTB downsampling latency
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {rows.length > 0 && (
            <div className="inline-flex rounded-lg border border-slate-700/80 bg-slate-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setChartView('runtime')}
                className={`rounded px-2.5 py-1 font-medium transition ${
                  chartView === 'runtime'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Runtime (ms)
              </button>
              <button
                type="button"
                onClick={() => setChartView('speedup')}
                className={`rounded px-2.5 py-1 font-medium transition ${
                  chartView === 'speedup'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Speedup (×)
              </button>
            </div>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close benchmarks panel"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950 text-slate-400 transition hover:border-slate-600 hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* States */}
      {isLoading ? (
        <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
          <span>Loading benchmark results...</span>
        </div>
      ) : error ? (
        <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-800 bg-slate-950/60 px-4 py-10 text-center text-xs text-slate-400">
          No benchmark records found. Run{' '}
          <span className="font-mono text-slate-300">analytics/benchmark.py</span>{' '}
          and refresh.
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* Summary Cards */}
          {summary && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Peak NumPy Speedup
                  </span>
                  <Zap className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-emerald-300">
                  {formatSpeedup(summary.peakSpeedupRow.speedup_factor)}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  At {formatCount(summary.peakSpeedupRow.samples)} samples
                </p>
              </div>

              <div className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Max Dataset Tested
                  </span>
                  <Layers className="h-4 w-4 text-cyan-400" />
                </div>
                <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-slate-100">
                  {formatCount(summary.largestRow.samples)} pts
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {formatBenchMs(summary.largestRow.python_loop_ms)} →{' '}
                  {formatBenchMs(summary.largestRow.numpy_vectorized_ms)}
                </p>
              </div>

              <div className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    LTTB Downsampling
                  </span>
                  <Gauge className="h-4 w-4 text-violet-400" />
                </div>
                <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-violet-300">
                  {formatBenchMs(summary.largestRow.lttb_downsample_ms)}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  On {formatCount(summary.largestRow.samples)} raw samples
                </p>
              </div>
            </div>
          )}

          {/* Chart */}
          <div className="overflow-hidden rounded-lg border border-slate-800/80 bg-[#0b1120] p-1">
            <PlotlyChart
              data={chart.data}
              layout={chart.layout}
              config={{
                toImageButtonOptions: {
                  format: 'png',
                  filename: `esim-cloud-benchmarks-${chartView}`,
                  scale: 2,
                },
              }}
              className="h-[300px] w-full"
            />
          </div>

          {/* Data Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-800/80">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Samples</th>
                  <th className="px-4 py-2.5 font-medium">Python Loop</th>
                  <th className="px-4 py-2.5 font-medium">NumPy Vectorized</th>
                  <th className="px-4 py-2.5 font-medium">Speedup</th>
                  <th className="px-4 py-2.5 font-medium">LTTB Downsample</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 bg-slate-950/40 font-mono tabular-nums">
                {rows.map((row) => (
                  <tr key={row.samples} className="transition hover:bg-slate-900/70">
                    <td className="px-4 py-2.5 text-slate-200">
                      {formatCount(row.samples)}
                    </td>
                    <td className="px-4 py-2.5 text-amber-300">
                      {formatBenchMs(row.python_loop_ms)}
                    </td>
                    <td className="px-4 py-2.5 text-cyan-300">
                      {formatBenchMs(row.numpy_vectorized_ms)}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-emerald-300">
                      {formatSpeedup(row.speedup_factor)}
                    </td>
                    <td className="px-4 py-2.5 text-violet-300">
                      {formatBenchMs(row.lttb_downsample_ms)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}