import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { useRoles } from '../roles/useRoles'
import { createApiClient } from '../services/apiClient'
import { SimulatedBadge } from './SimulatedBadge'

interface Profile {
  is_available: boolean
  share_on_call_list: boolean
  has_location: boolean
  latitude: number | null
  longitude: number | null
}
interface Offer {
  offer_id: string
  request_id: string
  status: string
  distance_km: number
  animal_count: number
  urgent: boolean
  simulated: boolean
  trip_status: string
  pickup_label: string | null
  contact_phone: string | null
  note: string | null
}

const NEXT: Record<string, 'on_the_way' | 'picked_up' | 'delivered'> = {
  assigned: 'on_the_way',
  on_the_way: 'picked_up',
  picked_up: 'delivered',
}

/** For a verified driver: when you can be asked, nearby requests, and the trip steps. */
export function DriverPanel() {
  const { t } = useI18n()
  const { has } = useRoles()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const driver = has('driver')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [offers, setOffers] = useState<Offer[]>([])
  const [tick, setTick] = useState(0)
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [consent, setConsent] = useState(false)
  const [msg, setMsg] = useState<StringKey | null>(null)
  const reload = () => setTick((n) => n + 1)

  useEffect(() => {
    if (!driver || !auth.token) return
    let alive = true
    const api = createApiClient({ token: auth.token })
    Promise.all([api.getJson<Profile>('/api/v1/driver/profile'), api.getJson<Offer[]>('/api/v1/driver/offers')])
      .then(([p, o]) => {
        if (!alive) return
        setProfile(p)
        setOffers(o)
      })
      .catch(() => alive && setProfile(null))
    return () => {
      alive = false
    }
  }, [driver, auth.token, tick])

  if (!driver || !profile) return null
  const api = createApiClient({ token: auth.token })

  async function run(fn: () => Promise<unknown>, ok?: StringKey) {
    setMsg(null)
    try {
      await fn()
      if (ok) setMsg(ok)
      reload()
    } catch {
      setMsg('drv.err')
    }
  }
  const useGps = () =>
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(5))
        setLon(p.coords.longitude.toFixed(5))
      },
      () => setMsg('tr.noGps'),
    )

  return (
    <section className="sign-in" aria-labelledby="drv-heading">
      <h2 id="drv-heading">{t('drv.title')}</h2>
      <p className="voice-note">{t('drv.note')}</p>
      <label className="check-row">
        <input
          type="checkbox"
          checked={profile.is_available}
          onChange={(e) => void run(() => api.putJson('/api/v1/driver/profile', { is_available: e.target.checked }))}
        />
        <span>{t('drv.available')}</span>
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={profile.share_on_call_list}
          onChange={(e) => void run(() => api.putJson('/api/v1/driver/profile', { share_on_call_list: e.target.checked }))}
        />
        <span>{t('drv.callList')}</span>
      </label>
      <p>{profile.has_location ? t('drv.hasPlace') : t('drv.noPlace')}</p>
      <button type="button" onClick={useGps}>{t('tr.useGps')}</button>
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
      <label className="check-row">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>{t('drv.consent')}</span>
      </label>
      <button
        type="button"
        disabled={!consent || lat === '' || lon === ''}
        onClick={() =>
          void run(
            () => api.putJson('/api/v1/driver/profile', { latitude: Number(lat), longitude: Number(lon), location_consent: true }),
            'drv.saved',
          )
        }
      >
        {t('drv.savePlace')}
      </button>
      {profile.has_location ? (
        <button type="button" onClick={() => void run(() => api.putJson('/api/v1/driver/profile', { clear_location: true }))}>
          {t('drv.removePlace')}
        </button>
      ) : null}
      {msg ? <p role="status" className={msg === 'drv.err' || msg === 'tr.noGps' ? 'form-error' : 'form-ok'}>{t(msg)}</p> : null}

      <h3>{t('drv.offers')}</h3>
      <button type="button" onClick={reload}>{t('tr.refresh')}</button>
      {offers.length === 0 ? <p>{t('drv.noOffers')}</p> : null}
      <ul className="role-list">
        {offers.map((o) => (
          <li key={o.offer_id} data-testid="driver-offer">
            <strong>{t('tr.animals', { n: String(o.animal_count) })}</strong> · {o.distance_km} km
            {o.urgent ? ` · ${t('tr.urgentTag')}` : ''}
            {o.simulated ? <SimulatedBadge /> : null}
            <p>{t(`drv.offer.${o.status}` as StringKey)}</p>
            {o.status === 'offered' ? (
              <>
                <p className="voice-note">{t('drv.beforeAccept')}</p>
                <button type="button" onClick={() => void run(() => api.postJson(`/api/v1/driver/offers/${o.offer_id}/accept`, {}))}>
                  {t('drv.accept')}
                </button>
                <button type="button" onClick={() => void run(() => api.postJson(`/api/v1/driver/offers/${o.offer_id}/decline`, {}))}>
                  {t('drv.decline')}
                </button>
              </>
            ) : null}
            {o.status === 'accepted' && o.pickup_label ? (
              <>
                <p>{t('drv.pickup')}: {o.pickup_label}</p>
                {o.note ? <p>{o.note}</p> : null}
                {o.contact_phone ? <a href={`tel:${o.contact_phone}`}>{t('tr.call')}</a> : null}
                <p>{t(`tr.status.${o.trip_status}` as StringKey)}</p>
                {NEXT[o.trip_status] ? (
                  <button
                    type="button"
                    onClick={() =>
                      void run(() => api.postJson(`/api/v1/driver/trips/${o.request_id}/status`, { status: NEXT[o.trip_status] }))
                    }
                  >
                    {t(`drv.step.${NEXT[o.trip_status]}` as StringKey)}
                  </button>
                ) : null}
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
