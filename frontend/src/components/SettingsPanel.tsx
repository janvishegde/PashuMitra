import { useState, useSyncExternalStore } from 'react'
import { pullHouseholdRecords } from '../offline/sync/recordsPull'
import { createApiClient } from '../services/apiClient'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'

/** Language, sign-in state and the standing "drafts, not reviewed" disclosure. */
export function SettingsPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [pullMsg, setPullMsg] = useState<string | null>(null)

  async function download(full = false) {
    setPullMsg('…')
    try {
      const mine = await createApiClient({ token: auth.token }).getJson<Array<{ household_id: string }>>(
        '/api/v1/auth/households',
      )
      let applied = 0
      let kept = 0
      for (const h of mine) {
        const r = await pullHouseholdRecords(h.household_id, { full })
        if (r.outcome === 'failed') throw new Error(r.error)
        applied += r.applied
        kept += r.skippedUnsent
      }
      setPullMsg(
        t(full ? 'set.pull.full' : 'set.pull.checked', { n: applied, k: kept }),
      )
    } catch {
      setPullMsg(t('set.pull.fail'))
    }
  }
  return (
    <section aria-labelledby="settings-heading" className="settings-panel">
      <h2 id="settings-heading" className="section-heading">{t('set.title')}</h2>
      <p>
        {auth.user ? `${t('set.signedIn')}: ${auth.user.display_name ?? auth.user.phone}` : t('set.signedOut')}
        {auth.user && (
          <>{' '}<button type="button" onClick={() => authStore.signOut()}>{t('auth.signOut')}</button></>
        )}
      </p>
      {auth.user ? (
        <p>
          <button type="button" onClick={() => void download()}>{t('set.pull')}</button>{' '}
          <button type="button" onClick={() => void download(true)}>{t('set.pullFull')}</button>{' '}
          {pullMsg ? <span role="status">{pullMsg}</span> : null}
        </p>
      ) : null}
      <p>{t('set.disclosure')}</p>
    </section>
  )
}
