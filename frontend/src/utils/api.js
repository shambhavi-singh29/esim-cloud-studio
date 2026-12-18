const BASE_URL = '/api'

async function parseResponse(response) {
  const rawText = await response.text()
  let data = null

  if (rawText) {
    try {
      data = JSON.parse(rawText)
    } catch {
      data = null
    }
  }

  if (!response.ok) {
    const serverMessage =
      data?.error ||
      data?.logs?.stderr?.trim() ||
      (response.status >= 500
        ? 'Cannot reach the Express API. Make sure backend/server.js is running on port 5000.'
        : `Request failed with status ${response.status}`)
    const error = new Error(serverMessage)
    error.status = response.status
    error.payload = data
    throw error
  }

  if (data === null) {
    throw new Error('Server returned an unexpected empty or non-JSON response.')
  }

  return data
}

export async function fetchHealth() {
  const res = await fetch(`${BASE_URL}/health`)
  return parseResponse(res)
}

export async function fetchPresets() {
  const res = await fetch(`${BASE_URL}/presets`)
  const data = await parseResponse(res)
  return data.presets || []
}

export async function fetchBenchmarks() {
  const res = await fetch(`${BASE_URL}/benchmarks`)
  const data = await parseResponse(res)
  return data.results || []
}

export async function runSimulation({
  netlist,
  presetName = 'Live Netlist',
  mode = 'netlist',
  maxPoints,
}) {
  const body = {
    netlist,
    preset_name: presetName,
    mode,
  }
  if (Number.isFinite(maxPoints) && maxPoints > 0) {
    body.max_points = maxPoints
  }

  const res = await fetch(`${BASE_URL}/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return parseResponse(res)
}

export async function uploadCircuitFile(file, { presetName, mode, maxPoints } = {}) {
  const formData = new FormData()
  formData.append('file', file)
  if (presetName) formData.append('preset_name', presetName)
  if (mode === 'raw' || mode === 'netlist') formData.append('mode', mode)
  if (Number.isFinite(maxPoints) && maxPoints > 0) {
    formData.append('max_points', String(maxPoints))
  }

  const res = await fetch(`${BASE_URL}/upload`, {
    method: 'POST',
    body: formData,
  })
  return parseResponse(res)
}