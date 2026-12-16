import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { createApiClient } from '../services/apiClient'
import { getActiveHouseholdId } from '../animals/activeHousehold'

interface Mine { household_id: string; role: string }
interface Req {
  request_id: string
  animal_count: number
  pickup_label: string
  urgent: boolean
  status: string
  radius_km: number
  max_radius_km: number
  offers_sent: number
  driver: { name: string | null; phone: string } | null
}
interface Call { name: string | null; phone: string; distance_km: number }

/**
 * Ask for a vehicle when the household has none. Nothing goes to a driver until the owner
 * approves sharing the pickup place and phone. No fares: the family and the driver settle it.
 */
export function TransportPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [household, setHousehold] = useState<Mine | null>(null)
  const [reqs, setReqs] = useState<Req[]>([])
  const [calls, setCalls] = useState<Record<string, Call[]>>({})
  const [tick, setTick] = useState(0)
  const [count, setCount] = useState('1')
  const [place, setPlace] = useState('')
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [note, setNote] = useState('')
  const [urgent, setUrgent] = useState(false)
  const [msg, setMsg] = useState<StringKey | null>(null)
  const reload = () => setTick((n) => n + 1)
  const owner = household?.role === 'owner'

  useEffect(() => {
    if (!auth.token) return
    let alive = true
    const api = createApiClient({ token: auth.token })
    api
      .getJson<Mine[]>('/api/v1/auth/households')
      .then(async (list) => {
        const current = await getActiveHouseholdId()
        const mine = list.find((h) => h.household_id === current) ?? list[0] ?? null
        if (!alive || !mine) return
        setHousehold(mine)
        setReqs(await api.getJson<Req[]>(`/api/v1/households/${mine.household_id}/transport-requests`))
      })
      .catch(() => alive && setHousehold(null))
    return () => {
      alive = false
    }
  }, [auth.token, tick])

  if (!auth.token || !household) return null
  const api = createApiClient({ token: auth.token })

  async function act(path: string, body?: unknown) {
    setMsg(null)
    try {
      await api.postJson(path, body ?? {})
      reload()
    } catch {
      setMsg('tr.err')
    }
  }
  function useMyPlace() {
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(5))
        setLon(p.coords.longitude.toFixed(5))
      },
      () => setMsg('tr.noGps'),
    )
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    setMsg(null)
    if (!lat.trim() || !lon.trim()) return setMsg('tr.needPlace')
    try {
      await api.postJson(`/api/v1/households/${household?.household_id}/transport-requests`, {
        animal_count: Number(count),
        pickup_label: place,
        latitude: Number(lat),
        longitude: Number(lon),
        note: note || null,
        urgent,
      })
      setPlace('')
      setNote('')
      setMsg('tr.sent')
      reload()
    } catch {
      setMsg('tr.err')
    }
  }
  async function showCalls(id: string) {
    try {
      setCalls({ ...calls, [id]: await api.getJson<Call[]>(`/api/v1/transport-requests/${id}/call-list`) })
    } catch {
      setMsg('tr.err')
    }
  }

  const open = (r: Req) => !['delivered', 'cancelled'].includes(r.status)
  return (
    <section className="sign-in" aria-labelledby="tr-heading">
      <h2 id="tr-heading">{t('tr.title')}</h2>
      <p className="voice-note">{t('tr.note')}</p>
      <form onSubmit={(e) => void submit(e)}>
        <label>
          {t('tr.count')}
          <input type="number" min={1} max={20} required value={count} onChange={(e) => setCount(e.target.value)} />
        </label>
        <label>
          {t('tr.place')}
          <input required maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} />
        </label>
        <button type="button" onClick={useMyPlace}>{t('tr.useGps')}</button>
        {lat && lon ? <p role="status" className="form-ok">{t('tr.placeAdded')}</p> : null}
        <details>
          <summary>{t('tr.typeNumbers')}</summary>
          <label>
            {t('tr.lat')}
            <input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
          </label>
          <label>
            {t('tr.lon')}
            <input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} />
          </label>
        </details>
        <label>
          {t('tr.extra')}
          <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <label className="check-row">
          <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
          <span>{t('tr.urgent')}</span>
        </label>
        <p className="voice-note">{t('tr.vetNote')}</p>
        <button type="submit">{t('tr.ask')}</button>
      </form>
      {msg ? <p role="status" className={msg === 'tr.sent' ? 'form-ok' : 'form-error'}>{t(msg)}</p> : null}

      <ul className="role-list">
        {reqs.map((r) => (
          <li key={r.request_id} data-testid="transport-request">
            <strong>{r.pickup_label}</strong> · {t('tr.animals', { n: String(r.animal_count) })}
            {r.urgent ? ` · ${t('tr.urgentTag')}` : ''}
            <p>{t(`tr.status.${r.status}` as StringKey)}</p>
            {r.status === 'awaiting_approval' ? (
              owner ? (
                <>
                  <p>{t('tr.approveNote')}</p>
                  <button type="button" onClick={() => void act(`/api/v1/transport-requests/${r.request_id}/decision`, { approve: true })}>
                    {t('tr.approve')}
                  </button>
                  <button type="button" onClick={() => void act(`/api/v1/transport-requests/${r.request_id}/decision`, { approve: false })}>
                    {t('tr.refuse')}
                  </button>
                </>
              ) : (
                <p>{t('tr.ownerOnly')}</p>
              )
            ) : null}
            {r.status === 'searching' ? (
              <>
                <p>{t('tr.asked', { n: String(r.offers_sent), km: String(r.radius_km) })}</p>
                {r.radius_km < r.max_radius_km ? (
                  <button type="button" onClick={() => void act(`/api/v1/transport-requests/${r.request_id}/widen`)}>
                    {t('tr.widen')}
                  </button>
                ) : null}
                <button type="button" onClick={() => void showCalls(r.request_id)}>{t('tr.callList')}</button>
                <button type="button" onClick={reload}>{t('tr.refresh')}</button>
                {calls[r.request_id]?.length === 0 ? <p>{t('tr.noCalls')}</p> : null}
                <ul>
                  {(calls[r.request_id] ?? []).map((c) => (
                    <li key={c.phone}>
                      {c.name ?? c.phone} · {c.distance_km} km · <a href={`tel:${c.phone}`}>{t('tr.call')}</a>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {r.driver ? (
              <p>
                {t('tr.driver')}: {r.driver.name ?? r.driver.phone} · <a href={`tel:${r.driver.phone}`}>{t('tr.call')}</a>
              </p>
            ) : null}
            {open(r) && ['awaiting_approval', 'searching', 'assigned'].includes(r.status) ? (
              <button type="button" onClick={() => void act(`/api/v1/transport-requests/${r.request_id}/cancel`)}>
                {t('tr.cancel')}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
