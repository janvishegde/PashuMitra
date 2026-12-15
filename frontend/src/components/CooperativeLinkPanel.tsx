import { useEffect, useState, useSyncExternalStore } from 'react'
import { animalService } from '../animals/animalService'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import { createApiClient } from '../services/apiClient'

interface Coop { cooperative_id: string; name: string }

/** The household owner chooses whether a cooperative counts this household. Off by default. */
export function CooperativeLinkPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [coops, setCoops] = useState<Coop[]>([])
  const [value, setValue] = useState('')
  const [msg, setMsg] = useState<'coop.link.saved' | 'coop.link.owner' | null>(null)

  useEffect(() => {
    if (!auth.token) return
    createApiClient({ token: auth.token })
      .getJson<Coop[]>('/api/v1/cooperatives')
      .then(setCoops)
      .catch(() => setCoops([]))
  }, [auth.token])

  if (!auth.token || coops.length === 0) return null

  async function choose(id: string) {
    setValue(id)
    setMsg(null)
    try {
      const household = await animalService.getHouseholdId()
      await createApiClient({ token: auth.token }).putJson(`/api/v1/households/${household}/cooperative`, {
        cooperative_id: id || null,
      })
      setMsg('coop.link.saved')
    } catch {
      setMsg('coop.link.owner')
    }
  }

  return (
    <section className="sign-in" aria-labelledby="link-heading">
      <h2 id="link-heading">{t('coop.link.title')}</h2>
      <p className="voice-note">{t('coop.link.note')}</p>
      <label>
        {t('coop.link.choose')}
        <select value={value} onChange={(e) => void choose(e.target.value)}>
          <option value="">{t('coop.link.none')}</option>
          {coops.map((c) => <option key={c.cooperative_id} value={c.cooperative_id}>{c.name}</option>)}
        </select>
      </label>
      {msg ? <p role="status" className={msg === 'coop.link.saved' ? 'form-ok' : 'form-error'}>{t(msg)}</p> : null}
    </section>
  )
}
