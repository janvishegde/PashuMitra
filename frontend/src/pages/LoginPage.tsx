import { useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { LanguagePicker } from '../components/LanguagePicker'
import { Icon, type IconName } from '../components/Icon'
import { LogoMark } from '../components/LogoMark'
import { RegisterForm } from '../components/RegisterForm'
import { RolesPanel } from '../components/RolesPanel'
import { markRolesAsked } from '../roles/rolesAsked'
import { SignInPanel } from '../components/SignInPanel'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { useRoles } from '../roles/useRoles'
import { writeView } from '../roles/views'

const KINDS = ['farmer', 'paravet', 'vet', 'cooperative_staff', 'insurer', 'supplier', 'driver'] as const
type Kind = (typeof KINDS)[number]
const ICONS: Record<Kind, IconName> = {
  farmer: 'paw', paravet: 'health', vet: 'health', cooperative_staff: 'home', insurer: 'scan', supplier: 'pin', driver: 'pin',
}

/**
 * The first screen for someone not signed in. A returning person signs in with their number; a
 * new person says who they are, signs in and gives a few details. A farmer may skip signing in,
 * because the app works offline. A new working role is only a request until an operator
 * verifies it.
 */
export function LoginPage({ onDone }: { onDone: (skipped: boolean) => void }) {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const { roles, loaded, userId } = useRoles()
  const [isNew, setIsNew] = useState(false)
  const [kind, setKind] = useState<Kind>('farmer')

  const mine = roles.find((r) => r.role === kind && r.status !== 'rejected')
  const label = (k: Kind) => (k === 'farmer' ? t('roles.farmer') : t(`role.${k}` as StringKey))
  const needsDetails = Boolean(auth.token) && auth.user?.registered === false

  function enter() {
    markRolesAsked(userId)
    if (isNew) writeView(kind === 'farmer' || kind === 'paravet' ? 'household' : kind)
    onDone(false)
  }

  return (
    <main className="login-page" id="main-content">
      <aside className="login-hero">
        <div className="login-brand">
          <LogoMark />
          <strong>PashuMitra</strong>
        </div>
        <p>{t('login.tagline')}</p>
        <img src="/img/cattle-1.svg" alt="" />
      </aside>

      <div className="login-body">
        <header className="login-head">
          <h1>{t('login.title')}</h1>
          <LanguagePicker />
        </header>

        {!auth.token ? (
          <div className="login-tabs" role="group" aria-label={t('login.title')}>
            {[false, true].map((v) => (
              <button key={String(v)} type="button" aria-pressed={isNew === v} onClick={() => setIsNew(v)}>
                {t(v ? 'login.new' : 'login.returning')}
              </button>
            ))}
          </div>
        ) : null}

        {isNew || needsDetails ? (
          <fieldset className="role-cards">
            <legend>{t('roles.who')}</legend>
            {KINDS.map((k) => (
              <label key={k} className={`role-card${kind === k ? ' role-card--on' : ''}`}>
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
                <Icon name={ICONS[k]} />
                <strong>{label(k)}</strong>
              </label>
            ))}
          </fieldset>
        ) : null}

        <SignInPanel key={String(isNew)} bare signUp={isNew} />

        {needsDetails ? <RegisterForm farmer={kind === 'farmer'} /> : null}

        {auth.token && !needsDetails ? (
          <>
            {isNew && kind !== 'farmer' && loaded && !mine ? <RolesPanel key={kind} initialRole={kind} /> : null}
            {isNew && mine && mine.status !== 'active' ? <p role="status">{t(`roles.status.${mine.status}` as StringKey)}</p> : null}
            <button type="button" className="btn-primary" onClick={enter}>{t('login.continue')}</button>
          </>
        ) : null}
        {!auth.token && (!isNew || kind === 'farmer') ? (
          <button type="button" className="link-button" onClick={() => onDone(true)}>{t('login.skip')}</button>
        ) : null}
      </div>
    </main>
  )
}
