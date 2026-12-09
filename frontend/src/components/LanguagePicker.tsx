import { SUPPORTED_LANGUAGES, isLanguage } from '../i18n/i18n'
import { useI18n } from '../i18n/useI18n'

/** The one language control, in the green header. The whole interface follows it. */
export function LanguagePicker() {
  const { t, lang, setLanguage } = useI18n()
  return (
    <select
      className="lang-select"
      aria-label={t('lang.label')}
      value={lang}
      onChange={(e) => isLanguage(e.target.value) && void setLanguage(e.target.value)}
    >
      {SUPPORTED_LANGUAGES.map((l) => (
        <option key={l.code} value={l.code}>{l.label}</option>
      ))}
    </select>
  )
}
