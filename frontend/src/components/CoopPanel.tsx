import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { createApiClient } from '../services/apiClient'
import { useI18n } from '../i18n/useI18n'

interface Summary { animals_by_species: Record<string, number | null>; cases_by_status: Record<string, number | null>; min_group_size: number }
interface Cell { lat: number; lon: number; cases: number; urgent: number }
interface Outbreak { days: number; cells: Cell[]; hidden_cells: number; min_cases_per_cell: number; note: string }

/** Cooperative view: aggregate counts and a basic area map. Online only; no household data. */
export function CoopPanel() {
  const { t } = useI18n()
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

  // Loads on opening and then keeps itself up to date.
  useEffect(() => {
    const first = window.setTimeout(() => void load())
    const timer = window.setInterval(() => void load(), 15_000)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.token])

  const show = (n: number | null) => (n === null ? t('coop.hidden') : String(n))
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
      <h2 id="coop-heading">{t('coop.title')}</h2>
      <p role="note">{t('coop.note')}</p>
      <button type="button" onClick={() => void load()}>{t('coop.load')}</button>
      {err ? <p role="alert">{t('coop.err')}</p> : null}
      {summary ? (
        <>
          <h3>{t('coop.animals')}</h3>
          <ul>{Object.entries(summary.animals_by_species).map(([k, n]) => <li key={k}>{k}: {show(n)}</li>)}</ul>
          <h3>{t('coop.cases')}</h3>
          <ul>{Object.entries(summary.cases_by_status).map(([k, n]) => <li key={k}>{k}: {show(n)}</li>)}</ul>
        </>
      ) : null}
      {outbreak ? (
        <figure>
          <svg viewBox={`0 0 ${size} ${size}`} width="100%" role="img"
            aria-label={t('coop.mapAria', { d: outbreak.days })}>
            <rect width={size} height={size} fill="#f4f1ea" stroke="#9aa" />
            <text x={size / 2} y="14" textAnchor="middle" fontSize="11">N</text>
            {cells.map((c) => (
              <g key={`${c.lat},${c.lon}`}>
                <circle cx={x(c.lon)} cy={y(c.lat)} r={6 + Math.min(c.cases, 20)}
                  fill={c.urgent ? '#c62828' : '#f9a825'} fillOpacity="0.6" />
                <text x={x(c.lon) + 10} y={y(c.lat)} fontSize="10">{t('coop.urgent', { c: c.cases, u: c.urgent })}</text>
              </g>
            ))}
          </svg>
          <figcaption>
            {t('coop.hiddenAreas', { h: outbreak.hidden_cells, m: outbreak.min_cases_per_cell })}
            {cells.length === 0 ? ` ${t('coop.noAreas')}` : ''}
          </figcaption>
        </figure>
      ) : null}
    </section>
  )
}
