import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { animalService } from '../animals/animalService'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'

type Msg = 'auth.badLogin' | 'auth.taken' | 'auth.badDetails' | 'auth.tooMany' | 'auth.failed' | 'auth.offline' | 'auth.claimed' | 'auth.claimedElsewhere'

const BY_STATUS: Record<number, Msg> = { 400: 'auth.badDetails', 401: 'auth.badLogin', 409: 'auth.taken', 422: 'auth.badDetails', 429: 'auth.tooMany' }

/**
 * Sign in, or create an account, with a username or email and a password. Signing in lets the
 * household owner approve actions and, when the server requires it, sync.
 */
export function SignInPanel({ bare = false, signUp = false }: { bare?: boolean; signUp?: boolean }) {
  const { t } = useI18n()
  const state = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState(state.user?.display_name ?? '')
  const [msg, setMsg] = useState<Msg | null>(null)
  const [busy, setBusy] = useState(false)

  async function wrap(fn: () => Promise<void>) {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
    } catch (e) {
      const status = (e as { status?: number | null }).status
      const kind = (e as { kind?: string }).kind
      setMsg(kind === 'network' || kind === 'timeout' ? 'auth.offline' : (BY_STATUS[status ?? 0] ?? 'auth.failed'))
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void wrap(async () => {
      await (signUp ? authStore.signUp(username, password, phone) : authStore.signIn(username, password))
      setPassword('')
    })
  }
  const saveName = (e: FormEvent) => {
    e.preventDefault()
    void wrap(() => authStore.setDisplayName(name))
  }
  const claim = () =>
    void wrap(async () => {
      const id = await animalService.getHouseholdId()
      const result = await authStore.claimHousehold(id)
      setMsg(result === 'claimed' ? 'auth.claimed' : 'auth.claimedElsewhere')
    })

  return (
    <section className="sign-in" aria-labelledby="signin-heading">
      <h2 id="signin-heading">{t('auth.title')}</h2>
      {state.token ? (
        <>
          <p role="status">{t('auth.signedInAs')} {state.user?.display_name ?? state.user?.phone}</p>
          {bare ? (
            <button type="button" onClick={() => authStore.signOut()}>{t('auth.signOut')}</button>
          ) : (
          <>
          <form onSubmit={saveName}>
            <label>
              {t('auth.name')}
              <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="submit" disabled={busy || name.trim() === ''}>{t('auth.saveName')}</button>
          </form>
          <button type="button" disabled={busy} onClick={claim}>{t('auth.claim')}</button>
          <button type="button" onClick={() => authStore.signOut()}>{t('auth.signOut')}</button>
          </>
          )}
        </>
      ) : (
        <form onSubmit={submit}>
          <label>
            {t('auth.username')}
            <input required minLength={3} maxLength={120} autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label>
            {t('auth.password')}
            <input required type="password" minLength={signUp ? 8 : 1} maxLength={128} autoComplete={signUp ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {signUp ? (
            <>
              <p className="voice-note">{t('auth.passwordHint')}</p>
              <label>
                {t('auth.phone')}
                <input required inputMode="tel" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </label>
            </>
          ) : null}
          <button type="submit" disabled={busy}>{t(signUp ? 'auth.next' : 'auth.title')}</button>
        </form>
      )}
      {msg ? <p role="alert" className={msg.startsWith('auth.claimed') ? 'form-ok' : 'form-error'}>{t(msg)}</p> : null}
    </section>
  )
}
