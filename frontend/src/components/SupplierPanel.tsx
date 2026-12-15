import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { useRoles } from '../roles/useRoles'
import { createApiClient } from '../services/apiClient'

interface Mine { offer_id: string; kind: string; business_name: string; district: string; headline: string | null; status: string }
interface Contact { contact_id: string; business_name: string; name: string | null; phone: string }

/** For a verified supplier: propose an offer (an operator approves it first) and see the
 * families who asked to be contacted and whose owner agreed. */
export function SupplierPanel() {
  const { t } = useI18n()
  const { has } = useRoles()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const supplier = has('supplier')
  const [mine, setMine] = useState<Mine[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [district, setDistrict] = useState('')
  const [headline, setHeadline] = useState('')
  const [tick, setTick] = useState(0)
  const [msg, setMsg] = useState<StringKey | null>(null)
  const reload = () => setTick((n) => n + 1)

  useEffect(() => {
    if (!supplier || !auth.token) return
    let alive = true
    const api = createApiClient({ token: auth.token })
    Promise.all([api.getJson<Mine[]>('/api/v1/supplier/offers'), api.getJson<Contact[]>('/api/v1/supplier/contacts')])
      .then(([o, c]) => {
        if (!alive) return
        setMine(o)
        setContacts(c)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [supplier, auth.token, tick])

  if (!supplier) return null

  async function submit(e: FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      await createApiClient({ token: auth.token }).postJson('/api/v1/supplier/offers', {
        district,
        headline: headline || null,
      })
      setHeadline('')
      setMsg('sup.sent')
      reload()
    } catch {
      setMsg('offers.err')
    }
  }

  return (
    <section className="sign-in" aria-labelledby="sup-heading">
      <h2 id="sup-heading">{t('sup.title')}</h2>
      <p className="voice-note">{t('sup.note')}</p>
      <form onSubmit={(e) => void submit(e)}>
        <label>
          {t('offers.district')}
          <input required maxLength={80} value={district} onChange={(e) => setDistrict(e.target.value)} />
        </label>
        <label>
          {t('sup.headline')}
          <input maxLength={120} value={headline} onChange={(e) => setHeadline(e.target.value)} />
        </label>
        <button type="submit">{t('sup.propose')}</button>
      </form>
      {msg ? <p role="status" className={msg === 'offers.err' ? 'form-error' : 'form-ok'}>{t(msg)}</p> : null}
      <ul className="role-list">
        {mine.map((o) => (
          <li key={o.offer_id}>
            <strong>{o.business_name}</strong> · {o.district} · {t(`sup.status.${o.status}` as StringKey)}
          </li>
        ))}
      </ul>
      <h3>{t('sup.contacts')}</h3>
      {contacts.length === 0 ? <p>{t('sup.noContacts')}</p> : null}
      <ul className="role-list">
        {contacts.map((c) => (
          <li key={c.contact_id}>
            {c.name ?? c.phone} · <a href={`tel:${c.phone}`}>{t('tr.call')}</a>
          </li>
        ))}
      </ul>
    </section>
  )
}
