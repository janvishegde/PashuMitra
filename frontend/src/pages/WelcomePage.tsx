import { useEffect, useRef, useState } from 'react'
import { PermissionList } from '../components/PermissionList'
import { SUPPORTED_LANGUAGES } from '../i18n/i18n'
import { useI18n } from '../i18n/useI18n'

const FEATURES = [
  { icon: '🐄', name: 'nav.know', what: 'welcome.know' },
  { icon: '👁️', name: 'nav.watch', what: 'welcome.watch' },
  { icon: '📍', name: 'nav.act', what: 'welcome.act' },
  { icon: '💬', name: 'nav.ask', what: 'welcome.ask' },
] as const

const STEPS = 3

/** First-run screens: pick a language, see what the app does, learn what it may ask for. */
export function WelcomePage({ onDone }: { onDone: () => void }) {
  const { t, lang, setLanguage } = useI18n()
  const [step, setStep] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (step > 0) heading.current?.focus()
  }, [step])

  const title = step === 0 ? 'welcome.title' : step === 1 ? 'welcome.can' : 'welcome.perms'

  return (
    <div className="app-shell">
      <main className="app-content welcome">
        <p className="muted">{t('welcome.step', { n: step + 1, total: STEPS })}</p>
        <h1 ref={heading} tabIndex={-1}>{t(title)}</h1>

        {step === 0 ? (
          <>
            <p>{t('welcome.lead')}</p>
            <div role="group" aria-label={t('lang.label')} className="welcome-languages">
              {SUPPORTED_LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  lang={l.code}
                  aria-pressed={lang === l.code}
                  onClick={() => void setLanguage(l.code)}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </>
        ) : step === 1 ? (
          <ul className="info-list">
            {FEATURES.map((f) => (
              <li key={f.name}>
                <span aria-hidden="true">{f.icon}</span>
                <span>
                  <strong>{t(f.name)}</strong> {t(f.what)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <PermissionList />
            <p className="triage-notice" role="note">{t('help.notVet')}</p>
          </>
        )}

        <div className="welcome-nav">
          <button
            type="button"
            className="btn-primary"
            onClick={step === STEPS - 1 ? onDone : () => setStep(step + 1)}
          >
            {step === STEPS - 1 ? t('welcome.start') : t('welcome.next')}
          </button>
          {step > 0 ? <button type="button" onClick={() => setStep(step - 1)}>{t('auth.back')}</button> : null}
          {step < STEPS - 1 ? (
            <button type="button" className="link-button" onClick={onDone}>{t('welcome.skip')}</button>
          ) : null}
        </div>
      </main>
    </div>
  )
}
