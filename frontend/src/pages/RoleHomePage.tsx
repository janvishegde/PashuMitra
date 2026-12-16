import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import type { View } from '../roles/views'
import { createApiClient } from '../services/apiClient'

type WorkView = Exclude<View, 'household'>
type Stat = [StringKey, number]
type Get = <T>(path: string) => Promise<T>

/** The numbers each role cares about, from what that role is already allowed to read. */
const LOAD: Record<WorkView, (get: Get) => Promise<Stat[]>> = {
  driver: async (get) => {
    const offers = await get<Array<{ status: string; trip_status: string }>>('/api/v1/driver/offers')
    const mine = offers.filter((o) => o.status === 'accepted')
    return [
      ['rh.waiting', offers.filter((o) => o.status === 'offered').length],
      ['rh.accepted', mine.filter((o) => o.trip_status !== 'delivered').length],
      ['rh.delivered', mine.filter((o) => o.trip_status === 'delivered').length],
    ]
  },
  vet: async (get) => {
    const inbox = await get<Array<{ outcome: string }>>('/api/v1/vet/inbox')
    return [
      ['rh.waiting', inbox.filter((i) => i.outcome === 'pending').length],
      ['rh.cases', inbox.length],
    ]
  },
  supplier: async (get) => {
    const [offers, contacts] = await Promise.all([
      get<Array<{ status: string }>>('/api/v1/supplier/offers'),
      get<unknown[]>('/api/v1/supplier/contacts'),
    ])
    return [
      ['rh.liveOffers', offers.filter((o) => o.status === 'active').length],
      ['rh.families', contacts.length],
    ]
  },
  cooperative_staff: async (get) => {
    const s = await get<{ animals_by_species: Record<string, number | null>; cases_by_status: Record<string, number | null> }>('/api/v1/coop/summary')
    const sum = (r: Record<string, number | null>) => Object.values(r).reduce<number>((a, n) => a + (n ?? 0), 0)
    return [
      ['rh.animals', sum(s.animals_by_species)],
      ['rh.openCases', s.cases_by_status.open ?? 0],
    ]
  },
  insurer: async (get) => [['rh.claims', (await get<unknown[]>('/api/v1/insurer/claims')).length]],
  operator: async (get) => {
    const [roles, offers] = await Promise.all([
      get<unknown[]>('/api/v1/roles/requests'),
      get<unknown[]>('/api/v1/offers/review'),
    ])
    return [
      ['rh.roleRequests', roles.length],
      ['rh.offerRequests', offers.length],
    ]
  },
}

/** A working role's Home: who you are, today's numbers, and the way to your work. */
export function RoleHomePage({ view, onOpenWork }: { view: WorkView; onOpenWork: () => void }) {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [stats, setStats] = useState<Stat[]>([])

  useEffect(() => {
    let alive = true
    const api = createApiClient({ token: auth.token })
    const load = () =>
      LOAD[view]((path) => api.getJson(path))
        .then((s) => alive && setStats(s))
        .catch(() => undefined)
    void load()
    const timer = window.setInterval(() => void load(), 15_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [view, auth.token])

  return (
    <section className="more-page" aria-labelledby="rh-heading">
      <h1 id="rh-heading">{t('rh.welcome')} {auth.user?.display_name ?? ''}</h1>
      <p>{t(`about.does.${view}` as StringKey)}</p>
      <ul className="role-stats">
        {stats.map(([key, n]) => (
          <li key={key} className="card">
            <strong>{n}</strong>
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn-primary" onClick={onOpenWork}>{t('rh.open')}</button>
    </section>
  )
}
