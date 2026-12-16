import { useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { LanguagePicker } from '../components/LanguagePicker'
import { LogoMark } from '../components/LogoMark'
import { RolesPanel } from '../components/RolesPanel'
import { markRolesAsked } from '../roles/rolesAsked'
import { SignInPanel } from '../components/SignInPanel'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { useRoles } from '../roles/useRoles'
import { writeView } from '../roles/views'

const KINDS = ['farmer', 'paravet', 'vet', 'cooperative_staff', 'insurer', 'supplier', 'driver', 'operator'] as const
type Kind = (typeof KINDS)[number]

/**
 * The first screen for someone not signed in: say who you are, then sign in. A farmer may skip
 * signing in, because the app works offline; every other role needs it, and a new role is only
 * a request until an operator verifies it.
 */
export function LoginPage({ onDone }: { onDone: (skipped: boolean) => void }) {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const { roles, loaded, userId } = useRoles()
  const [kind, setKind] = useState<Kind>('farmer')

  const mine = roles.find((r) => r.role === kind && r.status !== 'rejected')
  const label = (k: Kind) => (k === 'farmer' ? t('roles.farmer') : t(`role.${k}` as StringKey))

  function enter() {
    markRolesAsked(userId)
    writeView(kind === 'farmer' || kind === 'paravet' ? 'household' : kind)
    onDone(false)
  }

  return (
    <main className="login-page" id="main-content">
      <header className="login-head">
        <LogoMark />
        <h1>{t('login.title')}</h1>
        <LanguagePicker />
      </header>

      <fieldset className="role-cards">
        <legend>{t('roles.who')}</legend>
        {KINDS.map((k) => (
          <label key={k} className={`role-card${kind === k ? ' role-card--on' : ''}`}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
            <strong>{label(k)}</strong>
          </label>
        ))}
      </fieldset>

      <SignInPanel />

      {auth.token ? (
        <>
          {kind !== 'farmer' && loaded && !mine ? (
            kind === 'operator' ? (
              <p role="alert" className="form-error">{t('login.notOperator')}</p>
            ) : (
              <RolesPanel key={kind} initialRole={kind} />
            )
          ) : null}
          {mine && mine.status !== 'active' ? <p role="status">{t(`roles.status.${mine.status}` as StringKey)}</p> : null}
          <button type="button" className="btn-primary" onClick={enter}>{t('login.continue')}</button>
        </>
      ) : kind === 'farmer' ? (
        <button type="button" onClick={() => onDone(true)}>{t('login.skip')}</button>
      ) : null}
    </main>
  )
}
