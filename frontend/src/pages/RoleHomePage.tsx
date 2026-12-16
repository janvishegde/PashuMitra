import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import type { View } from '../roles/views'
import { createApiClient } from '../services/apiClient'
import { WorkPage } from './WorkPage'

type WorkView = Exclude<View, 'household'>
type Get = <T>(path: string) => Promise<T>
interface Home {
  stats: Array<[StringKey, number]>
}

interface Offer {
  offer_id: string
  status: string
  trip_status: string
  animal_count: number
  distance_km: number
  pickup_label: string | null
}
interface Inbox {
  run_id: string
  outcome: string
  summary: { animal?: { name_or_label?: string | null }; farmer_observations?: string | null }
}

/** What each role sees on Home, built from what that role is already allowed to read. */
const LOAD: Record<WorkView, (get: Get) => Promise<Home>> = {
  admin: async (get) => {
    const [roles, offers, overview] = await Promise.all([
      get<unknown[]>('/api/v1/roles/requests'),
      get<unknown[]>('/api/v1/offers/review'),
      // Only an administrator may read this; an operator sees the requests alone.
      get<{ sections: Array<{ key: string; total: number }> }>('/api/v1/admin/overview').catch(() => ({ sections: [] })),
    ])
    const totals = overview.sections
      .filter((s) => ['users', 'households', 'animals'].includes(s.key))
      .map((s) => [`adm.${s.key}` as StringKey, s.total] as [StringKey, number])
    return {
      stats: [...totals, ['rh.roleRequests', roles.length], ['rh.offerRequests', offers.length]],
    }
  },
  driver: async (get) => {
    const offers = await get<Offer[]>('/api/v1/driver/offers')
    const waiting = offers.filter((o) => o.status === 'offered')
    const mine = offers.filter((o) => o.status === 'accepted')
    const done = mine.filter((o) => o.trip_status === 'delivered')
    return {
      stats: [
        ['rh.waiting', waiting.length],
        ['rh.accepted', mine.length - done.length],
        ['rh.delivered', done.length],
        ['rh.moved', done.reduce((a, o) => a + o.animal_count, 0)],
      ],
    }
  },
  vet: async (get) => {
    const inbox = await get<Inbox[]>('/api/v1/vet/inbox')
    const waiting = inbox.filter((i) => i.outcome === 'pending').length
    const accepted = inbox.filter((i) => i.outcome === 'accepted').length
    return {
      stats: [
        ['rh.waiting', waiting],
        ['rh.recorded', accepted],
        ['rh.cases', inbox.length],
      ],
    }
  },
  supplier: async (get) => {
    const [offers, contacts] = await Promise.all([
      get<Array<{ offer_id: string; business_name: string; area: string; status: string }>>('/api/v1/supplier/offers'),
      get<Array<{ contact_id: string; name: string | null; phone: string; business_name: string }>>('/api/v1/supplier/contacts'),
    ])
    const live = offers.filter((o) => o.status === 'active').length
    return {
      stats: [
        ['rh.liveOffers', live],
        ['rh.families', contacts.length],
        ['rh.listings', offers.length],
      ],
    }
  },
}

const PHOTO: Record<WorkView, string> = {
  admin: 'cattle-hf',
  driver: 'cattle-hallikar',
  vet: 'cattle-gir',
  supplier: 'cattle-jersey',
}

/** A working role's one page: today's numbers, the work itself, and how it goes. */
export function RoleHomePage({ view }: { view: WorkView }) {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [home, setHome] = useState<Home | null>(null)

  useEffect(() => {
    let alive = true
    const api = createApiClient({ token: auth.token })
    const load = () =>
      LOAD[view]((path) => api.getJson(path))
        .then((h) => alive && setHome(h))
        .catch(() => undefined)
    void load()
    const timer = window.setInterval(() => void load(), 15_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [view, auth.token])


  return (
    <section className="more-page role-home" aria-labelledby="rh-heading">
      <div className="role-hero">
        <img src={`/img/photos/${PHOTO[view]}.jpg`} alt="" />
        <div>
          <h1 id="rh-heading">{t('rh.welcome')} {auth.user?.display_name ?? ''}</h1>
          <p>{t(`about.does.${view}` as StringKey)}</p>
        </div>
      </div>

      <ul className="role-stats">
        {home?.stats.map(([key, n]) => (
          <li key={key} className="card">
            <strong>{n}</strong>
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>

      <WorkPage view={view} />

      <div className="role-grid">
        <div className="card">
          <h2>{t('rh.how')}</h2>
          <ol className="role-steps">
            {[1, 2, 3].map((i) => (
              <li key={i}>{t(`rh.step.${view}.${i}` as StringKey)}</li>
            ))}
          </ol>
        </div>

        <div className="card role-tip">
          <h2>{t('rh.good')}</h2>
          <p>{t(`rh.tip.${view}` as StringKey)}</p>
        </div>
      </div>
    </section>
  )
}
