import { useEffect, useRef } from 'react'
import Plotly from 'plotly.js-basic-dist-min'

const DEFAULT_AXIS = {
  gridcolor: '#1e293b',
  zerolinecolor: '#334155',
  linecolor: '#334155',
  tickfont: { color: '#94a3b8', size: 11 },
  titlefont: { color: '#cbd5e1', size: 12 },
  showspikes: true,
  spikemode: 'across',
  spikecolor: '#475569',
  spikethickness: 1,
  spikedash: 'dot',
}

const DEFAULT_CONFIG = {
  responsive: true,
  displaylogo: false,
  modeBarButtonsToRemove: ['lasso2d', 'select2d'],
  toImageButtonOptions: {
    format: 'png',
    filename: 'esim-cloud-waveform',
    scale: 2,
  },
}

export default function PlotlyChart({
  data = [],
  layout = {},
  config = {},
  className = 'h-[360px] w-full',
}) {
  const containerRef = useRef(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const mergedLayout = {
      autosize: true,
      paper_bgcolor: 'transparent',
      plot_bgcolor: '#0b1120',
      font: {
        color: '#cbd5e1',
        family: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
        size: 12,
      },
      hovermode: 'x unified',
      hoverlabel: {
        bgcolor: '#0f172a',
        bordercolor: '#334155',
        font: { color: '#f8fafc', size: 12 },
      },
      margin: { t: 28, r: 24, b: 48, l: 60 },
      legend: {
        orientation: 'h',
        yanchor: 'bottom',
        y: 1.02,
        xanchor: 'left',
        x: 0,
        font: { color: '#cbd5e1', size: 11 },
      },
      ...layout,
      xaxis: { ...DEFAULT_AXIS, ...layout.xaxis },
      yaxis: { ...DEFAULT_AXIS, ...layout.yaxis },
    }

    if (layout.yaxis2) {
      mergedLayout.yaxis2 = { ...DEFAULT_AXIS, ...layout.yaxis2 }
    }

    Plotly.react(el, data, mergedLayout, { ...DEFAULT_CONFIG, ...config })
  }, [data, layout, config])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return undefined

    const observer = new ResizeObserver(() => {
      if (el.data && el.clientWidth > 0 && el.clientHeight > 0) {
        Plotly.Plots.resize(el)
      }
    })
    observer.observe(el)

    return () => {
      observer.disconnect()
      Plotly.purge(el)
    }
  }, [])

  return <div ref={containerRef} className={className} />
}