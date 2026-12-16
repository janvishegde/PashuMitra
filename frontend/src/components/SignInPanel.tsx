import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { animalService } from '../animals/animalService'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'

type Step = 'phone' | 'code'
type Msg = 'auth.badPhone' | 'auth.badCode' | 'auth.failed' | 'auth.offline' | 'auth.claimed' | 'auth.claimedElsewhere'

/**
 * Development sign-in with a MOCK code (no SMS). It is labelled everywhere so nobody mistakes
 * it for real authentication. Signing in lets the household owner approve actions verifiably
 * and, when the server requires it, sync.
 */
export function SignInPanel({ bare = false }: { bare?: boolean }) {
  const { t } = useI18n()
  const state = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [mockCode, setMockCode] = useState<string | null>(null)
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
      setMsg(
        kind === 'network' || kind === 'timeout'
          ? 'auth.offline'
          : status === 400
            ? step === 'phone' ? 'auth.badPhone' : 'auth.badCode'
            : 'auth.failed',
      )
    } finally {
      setBusy(false)
    }
  }

  const sendCode = (e: FormEvent) => {
    e.preventDefault()
    void wrap(async () => {
      const res = await authStore.requestCode(phone)
      setMockCode(res.mock_code)
      setStep('code')
    })
  }
  const verify = (e: FormEvent) => {
    e.preventDefault()
    void wrap(async () => {
      await authStore.verifyCode(phone, code)
      setCode('')
      setMockCode(null)
      setStep('phone')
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
      <p className="voice-note">{t('auth.mockNotice')}</p>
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
      ) : step === 'phone' ? (
        <form onSubmit={sendCode}>
          <label>
            {t('auth.phone')}
            <input value={phone} inputMode="tel" maxLength={20} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <button type="submit" disabled={busy}>{t('auth.sendCode')}</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          {mockCode ? <p role="status" className="coming-soon-pill">MOCK: {mockCode}</p> : null}
          <label>
            {t('auth.code')}
            <input value={code} inputMode="numeric" maxLength={8} onChange={(e) => setCode(e.target.value)} />
          </label>
          <button type="submit" disabled={busy}>{t('auth.verify')}</button>
          <button type="button" onClick={() => setStep('phone')}>{t('auth.back')}</button>
        </form>
      )}
      {msg ? <p role="alert" className={msg.startsWith('auth.claimed') ? 'form-ok' : 'form-error'}>{t(msg)}</p> : null}
    </section>
  )
}
