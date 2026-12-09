import { useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { createApiClient } from '../services/apiClient'

interface Summary { animals_by_species: Record<string, number | null>; cases_by_status: Record<string, number | null>; min_group_size: number }
interface Cell { lat: number; lon: number; cases: number; urgent: number }
interface Outbreak { days: number; cells: Cell[]; hidden_cells: number; min_cases_per_cell: number; note: string }

/** Cooperative view: aggregate counts and a basic area map. Online only; no household data. */
export function CoopPanel() {
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [outbreak, setOutbreak] = useState<Outbreak | null>(null)
  const [err, setErr] = useState(false)

  async function load() {
    setErr(false)
    try {
      const api = createApiClient({ token: auth.token })
      setSummary(await api.getJson<Summary>('/api/v1/coop/summary'))
      setOutbreak(await api.getJson<Outbreak>('/api/v1/coop/outbreak?days=30'))
    } catch {
      setErr(true)
    }
  }

  const show = (n: number | null) => (n === null ? 'hidden (small group)' : String(n))
  const size = 260
  const cells = outbreak?.cells ?? []
  const lats = cells.map((c) => c.lat)
  const lons = cells.map((c) => c.lon)
  const [minLat, maxLat] = [Math.min(...lats, 12.5), Math.max(...lats, 13.5)]
  const [minLon, maxLon] = [Math.min(...lons, 77.0), Math.max(...lons, 78.0)]
  const x = (lon: number) => 20 + ((lon - minLon) / (maxLon - minLon || 1)) * (size - 40)
  const y = (lat: number) => size - 20 - ((lat - minLat) / (maxLat - minLat || 1)) * (size - 40)

  return (
    <section aria-labelledby="coop-heading" className="settings-panel">
      <h2 id="coop-heading">Cooperative dashboard</h2>
      <p role="note">Counts only, no names or households. Cooperative staff access.</p>
      <button type="button" onClick={() => void load()}>Load cooperative view</button>
      {err ? <p role="alert">Could not load. You may not have cooperative access, or you are offline.</p> : null}
      {summary ? (
        <>
          <h3>Animals</h3>
          <ul>{Object.entries(summary.animals_by_species).map(([k, n]) => <li key={k}>{k}: {show(n)}</li>)}</ul>
          <h3>Cases</h3>
          <ul>{Object.entries(summary.cases_by_status).map(([k, n]) => <li key={k}>{k}: {show(n)}</li>)}</ul>
        </>
      ) : null}
      {outbreak ? (
        <figure>
          <svg viewBox={`0 0 ${size} ${size}`} width="100%" role="img"
            aria-label={`Reported cases by area, last ${outbreak.days} days`}>
            <rect width={size} height={size} fill="#f4f1ea" stroke="#9aa" />
            <text x={size / 2} y="14" textAnchor="middle" fontSize="11">N</text>
            {cells.map((c) => (
              <g key={`${c.lat},${c.lon}`}>
                <circle cx={x(c.lon)} cy={y(c.lat)} r={6 + Math.min(c.cases, 20)}
                  fill={c.urgent ? '#c62828' : '#f9a825'} fillOpacity="0.6" />
                <text x={x(c.lon) + 10} y={y(c.lat)} fontSize="10">{c.cases} ({c.urgent} urgent)</text>
              </g>
            ))}
          </svg>
          <figcaption>
            {outbreak.note} {outbreak.hidden_cells} area(s) hidden (fewer than {outbreak.min_cases_per_cell} cases).
            {cells.length === 0 ? ' No areas to show.' : ''}
          </figcaption>
        </figure>
      ) : null}
    </section>
  )
}
