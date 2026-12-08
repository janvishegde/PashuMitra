import { useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { SUPPORTED_LANGUAGES, isLanguage } from '../i18n/i18n'
import { useI18n } from '../i18n/useI18n'

/** Language, sign-in state and the standing "drafts, not reviewed" disclosure. */
export function SettingsPanel() {
  const { t, lang, setLanguage } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  return (
    <section aria-labelledby="settings-heading" className="settings-panel">
      <h2 id="settings-heading" className="section-heading">{t('set.title')}</h2>
      <label>
        {t('lang.label')}{' '}
        <select
          value={lang}
          onChange={(e) => isLanguage(e.target.value) && void setLanguage(e.target.value)}
        >
          {SUPPORTED_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>{l.label}</option>
          ))}
        </select>
      </label>
      <p>
        {auth.user ? `${t('set.signedIn')}: ${auth.user.display_name ?? auth.user.phone}` : t('set.signedOut')}
        {auth.user && (
          <>{' '}<button type="button" onClick={() => authStore.signOut()}>{t('auth.signOut')}</button></>
        )}
      </p>
      <p>{t('set.disclosure')}</p>
    </section>
  )
}
