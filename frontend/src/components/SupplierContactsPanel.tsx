import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { createApiClient } from '../services/apiClient'
import { getActiveHouseholdId } from '../animals/activeHousehold'

interface Mine { household_id: string; role: string }
interface Contact { contact_id: string; business_name: string; status: string }

/** The household's asks to suppliers. A supplier gets a name and phone only once the owner
 * approves here. */
export function SupplierContactsPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [household, setHousehold] = useState<Mine | null>(null)
  const [rows, setRows] = useState<Contact[]>([])
  const [tick, setTick] = useState(0)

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
        setRows(await api.getJson<Contact[]>(`/api/v1/households/${mine.household_id}/supplier-contacts`))
      })
      .catch(() => alive && setHousehold(null))
    return () => {
      alive = false
    }
  }, [auth.token, tick])

  if (!auth.token || !household || rows.length === 0) return null

  async function decide(id: string, approve: boolean) {
    await createApiClient({ token: auth.token }).postJson(`/api/v1/supplier-contacts/${id}/decision`, { approve })
    setTick((n) => n + 1)
  }

  return (
    <section className="sign-in" aria-labelledby="sc-heading">
      <h2 id="sc-heading">{t('sc.title')}</h2>
      <ul className="role-list">
        {rows.map((c) => (
          <li key={c.contact_id}>
            <strong>{c.business_name}</strong> · {t(`sc.status.${c.status}` as StringKey)}
            {c.status === 'awaiting_approval' ? (
              household.role === 'owner' ? (
                <>
                  <p>{t('sc.approveNote')}</p>
                  <button type="button" onClick={() => void decide(c.contact_id, true)}>{t('sc.approve')}</button>
                  <button type="button" onClick={() => void decide(c.contact_id, false)}>{t('tr.refuse')}</button>
                </>
              ) : (
                <p>{t('tr.ownerOnly')}</p>
              )
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
