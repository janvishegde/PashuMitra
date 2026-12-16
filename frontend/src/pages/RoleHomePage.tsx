import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { SimulatedBadge } from '../components/SimulatedBadge'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import type { View } from '../roles/views'
import { createApiClient } from '../services/apiClient'

type WorkView = Exclude<View, 'household'>
type Get = <T>(path: string) => Promise<T>
/** Either words from the app's own strings, or words that came from the server. */
type Text = { key: StringKey } | { text: string }
type Tone = 'wait' | 'go' | 'done'
interface Row {
  id: string
  title: Text[]
  detail?: string
  chip?: { key: StringKey; tone: Tone }
}
interface Bar {
  label: StringKey
  n: number
}
interface Home {
  stats: Array<[StringKey, number]>
  rows: Row[]
  bars: Bar[]
}

const sum = (r: Record<string, number | null>) => Object.values(r).reduce<number>((a, n) => a + (n ?? 0), 0)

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
    const { sections } = await get<{ sections: Array<{ key: string; total: number; rows: string[][] }> }>('/api/v1/admin/overview')
    const total = (key: string) => sections.find((s) => s.key === key)?.total ?? 0
    const counts = (['users', 'households', 'animals', 'cases', 'trips', 'claims', 'shops'] as const).map(
      (k) => [`adm.${k}` as StringKey, total(k)] as [StringKey, number],
    )
    const history = sections.find((s) => s.key === 'roleHistory')?.rows ?? []
    return {
      stats: counts.slice(0, 4),
      rows: history.map(([who, role, action, by, date], i) => ({
        id: String(i),
        title: [{ text: who }],
        detail: `${role} · ${action} · ${by} · ${date}`,
      })),
      bars: counts.map(([label, n]) => ({ label, n })),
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
      rows: offers.map((o) => ({
        id: o.offer_id,
        title: [{ text: `${o.animal_count} × ` }, { key: 'rh.animalWord' }, { text: ` · ${o.distance_km} km` }],
        detail: o.pickup_label ?? undefined,
        chip:
          o.status === 'accepted'
            ? { key: `tr.status.${o.trip_status}` as StringKey, tone: o.trip_status === 'delivered' ? 'done' : 'go' }
            : { key: `drv.offer.${o.status}` as StringKey, tone: 'wait' },
      })),
      bars: [
        { label: 'rh.waiting', n: waiting.length },
        { label: 'rh.accepted', n: mine.length - done.length },
        { label: 'rh.delivered', n: done.length },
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
      rows: inbox.map((i) => ({
        id: i.run_id,
        title: [{ text: i.summary.animal?.name_or_label ?? '' }],
        detail: i.summary.farmer_observations ?? undefined,
        chip: i.outcome === 'pending' ? { key: 'rh.toSee', tone: 'wait' } : { key: 'rh.seen', tone: 'done' },
      })),
      bars: [
        { label: 'rh.toSee', n: waiting },
        { label: 'rh.seen', n: accepted },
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
      rows: [
        ...contacts.map((c) => ({
          id: c.contact_id,
          title: [{ text: c.name ?? c.phone }],
          detail: `${c.phone} · ${c.business_name}`,
          chip: { key: 'rh.askedYou' as StringKey, tone: 'go' as Tone },
        })),
        ...offers.map((o) => ({
          id: o.offer_id,
          title: [{ text: o.business_name }],
          detail: o.area,
          chip:
            o.status === 'active'
              ? { key: 'rh.shown' as StringKey, tone: 'done' as Tone }
              : { key: 'rh.notShown' as StringKey, tone: 'wait' as Tone },
        })),
      ],
      bars: [
        { label: 'rh.families', n: contacts.length },
        { label: 'rh.liveOffers', n: live },
      ],
    }
  },
  cooperative_staff: async (get) => {
    const s = await get<{ animals_by_species: Record<string, number | null>; cases_by_status: Record<string, number | null> }>('/api/v1/coop/summary')
    const open = s.cases_by_status.open ?? 0
    const closed = s.cases_by_status.closed ?? 0
    return {
      stats: [
        ['rh.animals', sum(s.animals_by_species)],
        ['rh.openCases', open],
        ['rh.closedCases', closed],
      ],
      rows: [],
      bars: [
        { label: 'rh.cattle', n: s.animals_by_species.cattle ?? 0 },
        { label: 'rh.buffalo', n: s.animals_by_species.buffalo ?? 0 },
        { label: 'rh.openCases', n: open },
        { label: 'rh.closedCases', n: closed },
      ],
    }
  },
  insurer: async (get) => {
    const claims = await get<Array<{ claim_id: string; reference: string; species: string; received_on: string }>>('/api/v1/insurer/claims')
    const recent = Date.now() - 7 * 86_400_000
    const cattle = claims.filter((c) => c.species === 'cattle').length
    return {
      stats: [
        ['rh.claims', claims.length],
        ['rh.thisWeek', claims.filter((c) => Date.parse(c.received_on) > recent).length],
      ],
      rows: claims.map((c) => ({
        id: c.claim_id,
        title: [{ text: c.reference }],
        detail: c.received_on.slice(0, 10),
        chip: { key: c.species === 'buffalo' ? 'rh.buffalo' : 'rh.cattle', tone: 'go' },
      })),
      bars: [
        { label: 'rh.cattle', n: cattle },
        { label: 'rh.buffalo', n: claims.length - cattle },
      ],
    }
  },
  operator: async (get) => {
    const [roles, offers] = await Promise.all([
      get<Array<{ role_id: string; role: string; details: Record<string, string> | null }>>('/api/v1/roles/requests'),
      get<Array<{ offer_id: string; business_name: string; area: string }>>('/api/v1/offers/review'),
    ])
    return {
      stats: [
        ['rh.roleRequests', roles.length],
        ['rh.offerRequests', offers.length],
        ['rh.toDo', roles.length + offers.length],
      ],
      rows: [
        ...roles.map((r) => ({
          id: r.role_id,
          title: [{ key: `role.${r.role}` as StringKey }],
          detail: Object.values(r.details ?? {}).join(' · '),
          chip: { key: 'rh.toCheck' as StringKey, tone: 'wait' as Tone },
        })),
        ...offers.map((o) => ({
          id: o.offer_id,
          title: [{ text: o.business_name }],
          detail: o.area,
          chip: { key: 'rh.toCheck' as StringKey, tone: 'wait' as Tone },
        })),
      ],
      bars: [
        { label: 'rh.roleRequests', n: roles.length },
        { label: 'rh.offerRequests', n: offers.length },
      ],
    }
  },
}

const PHOTO: Record<WorkView, string> = {
  admin: 'cattle-hf',
  driver: 'cattle-hallikar',
  vet: 'cattle-gir',
  supplier: 'cattle-jersey',
  cooperative_staff: 'buffalo-2',
  insurer: 'cattle-sahiwal',
  operator: 'cattle-deoni',
}

/** A working role's Home: today's numbers, what happened lately, and how the work goes. */
export function RoleHomePage({ view, onOpenWork }: { view: WorkView; onOpenWork: () => void }) {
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

  const words = (parts: Text[]) => parts.map((p) => ('key' in p ? t(p.key) : p.text)).join('')
  const top = Math.max(1, ...(home?.bars.map((b) => b.n) ?? []))

  return (
    <section className="more-page role-home" aria-labelledby="rh-heading">
      <div className="role-hero">
        <img src={`/img/photos/${PHOTO[view]}.jpg`} alt="" />
        <div>
          <h1 id="rh-heading">{t('rh.welcome')} {auth.user?.display_name ?? ''}</h1>
          <p>{t(`about.does.${view}` as StringKey)}</p>
          <button type="button" className="btn-primary" onClick={onOpenWork}>{t('rh.open')}</button>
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

      <div className="role-grid">
        {view !== 'cooperative_staff' ? (
          <div className="card">
            <h2>{t('rh.recent')} <SimulatedBadge /></h2>
            {home && home.rows.length === 0 ? <p>{t('rh.none')}</p> : null}
            <ul className="role-feed">
              {home?.rows.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <div>
                    <strong>{words(r.title)}</strong>
                    {r.detail ? <p>{r.detail}</p> : null}
                  </div>
                  {r.chip ? <span className={`chip chip--${r.chip.tone}`}>{t(r.chip.key)}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="card">
          <h2>{t('rh.glance')}</h2>
          <ul className="role-bars">
            {home?.bars.map((b) => (
              <li key={b.label}>
                <span>{t(b.label)}</span>
                <strong>{b.n}</strong>
                <span className="role-bar" aria-hidden="true">
                  <span style={{ width: `${(b.n / top) * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>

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
