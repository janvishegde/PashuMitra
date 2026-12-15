import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { createApiClient } from '../services/apiClient'

interface Pending {
  role_id: string
  role: string
  user_id: string
  phone: string
  display_name: string | null
  details: Record<string, string> | null
}
interface PendingOffer { offer_id: string; kind: string; business_name: string; district: string; headline: string | null }
interface Coop { cooperative_id: string; name: string }
interface DirectoryVet { vet_id: string; name: string }

/**
 * The operator verifies people who asked for a role. It appears only for someone the server
 * lets in (a 403 hides it), and nobody can decide their own request.
 */
export function OperatorPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [allowed, setAllowed] = useState(false)
  const [pending, setPending] = useState<Pending[]>([])
  const [coops, setCoops] = useState<Coop[]>([])
  const [offers, setOffers] = useState<PendingOffer[]>([])
  const [vets, setVets] = useState<DirectoryVet[]>([])
  const [pick, setPick] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [newCoop, setNewCoop] = useState('')
  const [msg, setMsg] = useState<'op.done' | 'op.err' | null>(null)

  const [tick, setTick] = useState(0)
  const load = () => setTick((n) => n + 1)
  useEffect(() => {
    if (!auth.token) return
    let alive = true
    const api = createApiClient({ token: auth.token })
    Promise.all([
      api.getJson<Pending[]>('/api/v1/roles/requests'),
      api.getJson<Coop[]>('/api/v1/cooperatives'),
      api.getJson<{ vets: DirectoryVet[] }>('/api/v1/sync/vets'),
      api.getJson<PendingOffer[]>('/api/v1/offers/review'),
    ])
      .then(([requests, cooperatives, directory, pendingOffers]) => {
        if (!alive) return
        setPending(requests)
        setCoops(cooperatives)
        setVets(directory.vets)
        setOffers(pendingOffers)
        setAllowed(true)
      })
      .catch(() => alive && setAllowed(false))
    return () => {
      alive = false
    }
  }, [auth.token, tick])

  if (!auth.token || !allowed) return null

  async function decide(p: Pending, approve: boolean) {
    setMsg(null)
    try {
      await createApiClient({ token: auth.token }).postJson(`/api/v1/roles/${p.role_id}/decision`, {
        approve,
        note: notes[p.role_id] || null,
        cooperative_id: p.role === 'cooperative_staff' ? pick[p.role_id] || null : null,
        vet_id: p.role === 'vet' ? pick[p.role_id] || null : null,
      })
      setMsg('op.done')
      load()
    } catch {
      setMsg('op.err')
    }
  }
  async function decideOffer(id: string, approve: boolean) {
    setMsg(null)
    try {
      await createApiClient({ token: auth.token }).postJson(`/api/v1/offers/${id}/decision`, { approve })
      setMsg('op.done')
      load()
    } catch {
      setMsg('op.err')
    }
  }
  async function createCoop() {
    if (!newCoop.trim()) return
    await createApiClient({ token: auth.token }).postJson('/api/v1/cooperatives', { name: newCoop.trim() })
    setNewCoop('')
    load()
  }

  return (
    <section className="sign-in" aria-labelledby="op-heading">
      <h2 id="op-heading">{t('op.title')}</h2>
      <button type="button" onClick={load}>{t('op.refresh')}</button>
      {pending.length === 0 ? <p>{t('op.none')}</p> : null}
      <ul className="role-list">
        {pending.map((p) => (
          <li key={p.role_id} data-testid="role-request">
            <strong>{t(`role.${p.role}` as StringKey)}</strong> · {t('op.who')}: {p.phone}
            {p.display_name ? ` (${p.display_name})` : ''}
            <dl>
              {Object.entries(p.details ?? {}).map(([k, v]) => (
                <div key={k}>
                  <dt>{t(`rolefield.${k}` as StringKey)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {p.role === 'cooperative_staff' ? (
              <label>
                {t('op.coop')}
                <select value={pick[p.role_id] ?? ''} onChange={(e) => setPick({ ...pick, [p.role_id]: e.target.value })}>
                  <option value="">{t('op.choose')}</option>
                  {coops.map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}
                </select>
              </label>
            ) : null}
            {p.role === 'vet' ? (
              <label>
                {t('op.vet')}
                <select value={pick[p.role_id] ?? ''} onChange={(e) => setPick({ ...pick, [p.role_id]: e.target.value })}>
                  <option value="">{t('op.choose')}</option>
                  {vets.map((v) => <option key={v.vet_id} value={v.vet_id}>{v.name}</option>)}
                </select>
              </label>
            ) : null}
            <label>
              {t('op.note')}
              <input value={notes[p.role_id] ?? ''} maxLength={200} onChange={(e) => setNotes({ ...notes, [p.role_id]: e.target.value })} />
            </label>
            <button type="button" onClick={() => void decide(p, true)}>{t('op.approve')}</button>
            <button type="button" onClick={() => void decide(p, false)}>{t('op.reject')}</button>
          </li>
        ))}
      </ul>
      <h3>{t('op.offers')}</h3>
      {offers.length === 0 ? <p>{t('op.noOffers')}</p> : null}
      <ul className="role-list">
        {offers.map((o) => (
          <li key={o.offer_id} data-testid="offer-request">
            <strong>{o.business_name}</strong> · {t(`offers.tab.${o.kind}` as StringKey)} · {o.district}
            {o.headline ? <p>{o.headline}</p> : null}
            <button type="button" onClick={() => void decideOffer(o.offer_id, true)}>{t('op.approve')}</button>
            <button type="button" onClick={() => void decideOffer(o.offer_id, false)}>{t('op.reject')}</button>
          </li>
        ))}
      </ul>
      <label>
        {t('op.coopNew')}
        <input value={newCoop} maxLength={120} onChange={(e) => setNewCoop(e.target.value)} />
      </label>
      <button type="button" onClick={() => void createCoop()}>{t('op.coopCreate')}</button>
      {msg ? <p role="status" className={msg === 'op.done' ? 'form-ok' : 'form-error'}>{t(msg)}</p> : null}
    </section>
  )
}
