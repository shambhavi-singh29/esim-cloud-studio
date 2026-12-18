const isValidNumber = (value) =>
  typeof value === 'number' && Number.isFinite(value)

export function formatTime(seconds, digits = 2) {
  if (!isValidNumber(seconds)) return '—'
  const abs = Math.abs(seconds)
  if (abs === 0) return '0 s'
  if (abs < 1e-6) return `${(seconds * 1e9).toFixed(digits)} ns`
  if (abs < 1e-3) return `${(seconds * 1e6).toFixed(digits)} µs`
  if (abs < 1) return `${(seconds * 1e3).toFixed(digits)} ms`
  return `${seconds.toFixed(digits)} s`
}

export function formatFrequency(hz, digits = 2) {
  if (!isValidNumber(hz)) return '—'
  const abs = Math.abs(hz)
  if (abs === 0) return '0 Hz'
  if (abs >= 1e6) return `${(hz / 1e6).toFixed(digits)} MHz`
  if (abs >= 1e3) return `${(hz / 1e3).toFixed(digits)} kHz`
  return `${hz.toFixed(digits)} Hz`
}

export function formatVoltage(volts, digits = 2) {
  if (!isValidNumber(volts)) return '—'
  const abs = Math.abs(volts)
  if (abs > 0 && abs < 0.1) return `${(volts * 1e3).toFixed(1)} mV`
  return `${volts.toFixed(digits)} V`
}

export function formatPercent(value, digits = 1) {
  if (!isValidNumber(value)) return '—'
  return `${value.toFixed(digits)}%`
}

export function formatMs(ms) {
  if (!isValidNumber(ms)) return '—'
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`
  return `${ms.toFixed(1)} ms`
}

export function formatCount(count) {
  if (!isValidNumber(count)) return '—'
  return count.toLocaleString()
}

export function chooseTimeScale(maxSeconds) {
  if (!isValidNumber(maxSeconds) || maxSeconds <= 0) {
    return { factor: 1, unit: 's' }
  }
  if (maxSeconds < 1e-6) return { factor: 1e9, unit: 'ns' }
  if (maxSeconds < 1e-3) return { factor: 1e6, unit: 'µs' }
  if (maxSeconds < 1) return { factor: 1e3, unit: 'ms' }
  return { factor: 1, unit: 's' }
}

export function chooseFreqScale(maxHz) {
  if (!isValidNumber(maxHz) || maxHz <= 0) {
    return { factor: 1, unit: 'Hz' }
  }
  if (maxHz >= 1e6) return { factor: 1e-6, unit: 'MHz' }
  if (maxHz >= 1e3) return { factor: 1e-3, unit: 'kHz' }
  return { factor: 1, unit: 'Hz' }
}