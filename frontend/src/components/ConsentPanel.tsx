import { useEffect, useState, useSyncExternalStore } from 'react'
import { liveQuery } from 'dexie'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import { db } from '../offline/db'
import { forgetUploads } from '../photos/photoUpload'
import { createApiClient } from '../services/apiClient'
import type { StringKey } from '../i18n/i18n'

const PURPOSES = [
  'location_sharing',
  'history_sharing',
  'external_submission',
  'assisted_entry',
  'photo_backup',
] as const

/** Household consent choices. Needs sign-in and network; nothing is assumed granted. */
export function ConsentPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [householdId, setHouseholdId] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, boolean>>({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const sub = liveQuery(() => db.animals.toCollection().first()).subscribe({
      next: (a) => setHouseholdId(a?.household_id ?? null),
      error: () => {},
    })
    return () => sub.unsubscribe()
  }, [])

  const api = createApiClient({ token: auth.token })
  const base = householdId ? `/api/v1/households/${householdId}/consents` : null

  useEffect(() => {
    if (!base || !auth.token) return
    createApiClient({ token: auth.token })
      .getJson<Record<string, boolean>>(base)
      .then((v) => { setValues(v); setFailed(false) })
      .catch(() => setFailed(true))
  }, [base, auth.token])

  async function toggle(purpose: string, granted: boolean) {
    if (!base) return
    try {
      setValues(await api.putJson<Record<string, boolean>>(`${base}/${purpose}`, { granted }))
      // The server deleted its photo copies, so the phone must offer them for upload again.
      if (purpose === 'photo_backup' && !granted) await forgetUploads()
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <section aria-labelledby="consent-heading" className="settings-panel">
      <h2 id="consent-heading" className="section-heading">{t('cons.title')}</h2>
      {!householdId ? <p>{t('cons.noHousehold')}</p> : !auth.token ? <p>{t('cons.needSignIn')}</p> : (
        <ul>
          {PURPOSES.map((p) => (
            <li key={p}>
              <label>
                <input type="checkbox" checked={Boolean(values[p])}
                  onChange={(e) => void toggle(p, e.target.checked)} />{' '}
                {t(`cons.${p}` as StringKey)}
              </label>
            </li>
          ))}
        </ul>
      )}
      {failed ? <p role="alert">{t('cons.failed')}</p> : null}
      <p>{t('cons.note')}</p>
    </section>
  )
}
