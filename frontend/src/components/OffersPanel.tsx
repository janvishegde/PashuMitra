import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import {
  DISMISS_KEY,
  DISTRICT_KEY,
  dismissUntil,
  readDismissed,
  shouldShowOffers,
} from '../offers/offersLogic'
import { createApiClient } from '../services/apiClient'
import { voiceActivity } from '../voice/voiceActivity'
import { getActiveHouseholdId } from '../animals/activeHousehold'

interface Offer {
  offer_id: string
  kind: 'feed' | 'medicine'
  business_name: string
  area: string
  phone: string
  headline: string | null
  is_demo: boolean
}
interface Mine { household_id: string; role: string }

function readDistrict(): string {
  try {
    return localStorage.getItem(DISTRICT_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * A closable pop-up of nearby feed suppliers and veterinary medicine shops. It is an
 * advertisement and says so. It chooses what to show from the district alone, never from an
 * animal or a health case, and it stays away from anything urgent, from voice input and for a
 * week after being closed. Medicine shops are listed by name only: no products or prices.
 */
export function OffersPanel({
  openCase,
  justLoggedIn,
  onClose,
}: {
  openCase: boolean
  /** Shown to every user straight after logging in, whatever else is true. */
  justLoggedIn: boolean
  onClose: () => void
}) {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const voiceActive = useSyncExternalStore(voiceActivity.subscribe, voiceActivity.getSnapshot)
  const [household, setHousehold] = useState<Mine | null>(null)
  const [dismissed, setDismissed] = useState<number | null>(() => readDismissed())
  const [openedAt] = useState(() => Date.now())
  const [district, setDistrict] = useState(readDistrict)
  const [districts, setDistricts] = useState<string[]>([])
  const [tab, setTab] = useState<'feed' | 'medicine'>('feed')
  const [offers, setOffers] = useState<Offer[]>([])
  const [confirm, setConfirm] = useState<string | null>(null)
  const [msg, setMsg] = useState<StringKey | null>(null)

  useEffect(() => {
    if (!auth.token) return
    let alive = true
    const api = createApiClient({ token: auth.token })
    api
      .getJson<Mine[]>('/api/v1/auth/households')
      .then(async (list) => {
        const current = await getActiveHouseholdId()
        if (alive) setHousehold(list.find((h) => h.household_id === current) ?? list[0] ?? null)
      })
      .catch(() => alive && setHousehold(null))
    api
      .getJson<string[]>('/api/v1/offers/districts')
      .then((d) => {
        if (!alive) return
        setDistricts(d)
        // start with a district so the pop-up is never empty; it can be changed
        setDistrict((current) => current || (d[0] ?? ''))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [auth.token])

  useEffect(() => {
    if (!district) return
    let alive = true
    createApiClient({ token: auth.token })
      .getJson<Offer[]>(`/api/v1/offers?kind=${tab}&district=${encodeURIComponent(district)}`)
      .then((o) => alive && setOffers(o))
      .catch(() => alive && setOffers([]))
    return () => {
      alive = false
    }
  }, [auth.token, tab, district])

  const show = justLoggedIn || shouldShowOffers({
    inHousehold: household !== null,
    openCase,
    voiceActive,
    dismissedUntil: dismissed,
    now: openedAt,
  })
  if (!show) return null

  function close() {
    const until = dismissUntil(Date.now())
    try {
      localStorage.setItem(DISMISS_KEY, String(until))
    } catch {
      // storage blocked: it is closed for this visit only
    }
    setDismissed(until)
    onClose()
  }
  function pick(d: string) {
    setDistrict(d)
    try {
      localStorage.setItem(DISTRICT_KEY, d)
    } catch {
      // not remembered
    }
  }
  async function contact(offerId: string) {
    setMsg(null)
    try {
      await createApiClient({ token: auth.token }).postJson(`/api/v1/offers/${offerId}/contact-requests`, {
        household_id: household?.household_id,
        approve_now: household?.role === 'owner',
      })
      setMsg(household?.role === 'owner' ? 'offers.contactDone' : 'offers.contactWaits')
      setConfirm(null)
    } catch {
      setMsg('offers.err')
    }
  }

  // On the page body, so an animated parent cannot drag the pop-up out of view.
  return createPortal(
    <div role="dialog" className="offers-panel card" aria-labelledby="offers-heading">
      <div className="offers-head">
        <h2 id="offers-heading">
          <span className="offers-tag">{t('offers.ad')}</span> {t('offers.title')}
        </h2>
        <button type="button" aria-label={t('offers.close')} onClick={close}>×</button>
      </div>
      <div role="group" aria-label={t('offers.title')} className="offers-tabs">
        {(['feed', 'medicine'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>
            {t(`offers.tab.${k}` as StringKey)}
          </button>
        ))}
      </div>
      <label>
        {t('offers.district')}
        <select value={district} onChange={(e) => pick(e.target.value)}>
          <option value="">{t('op.choose')}</option>
          {districts.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      {!district ? <p className="voice-note">{t('offers.pickDistrict')}</p> : null}
      {district && offers.length === 0 ? <p>{t('offers.none')}</p> : null}
      <ul className="role-list">
        {offers.map((o, i) => (
          <li key={o.offer_id} data-testid="supplier-offer">
            <img className="offer-image" src={`/img/${o.kind}-${(i % 4) + 1}.svg`} alt="" />
            <strong>{o.business_name}</strong> · {o.area}
            {o.is_demo ? <span className="voice-note"> · {t('offers.demo')}</span> : null}
            {o.headline ? <p>{o.headline}</p> : null}
            <a href={`tel:${o.phone}`}>{t('tr.call')}</a>{' '}
            {!household ? null : confirm === o.offer_id ? (
              <>
                <span>{t('offers.confirm')}</span>{' '}
                <button type="button" onClick={() => void contact(o.offer_id)}>{t('offers.yes')}</button>
                <button type="button" onClick={() => setConfirm(null)}>{t('roles.cancel')}</button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirm(o.offer_id)}>{t('offers.contact')}</button>
            )}
          </li>
        ))}
      </ul>
      {msg ? <p role="status" className={msg === 'offers.err' ? 'form-error' : 'form-ok'}>{t(msg)}</p> : null}
      <p className="voice-note">{t('offers.note')}</p>
    </div>,
    document.body,
  )
}
