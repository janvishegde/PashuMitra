import { useEffect, useState, type FormEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { rolesStore, type RoleForm, type RoleForms } from '../roles/rolesStore'
import { useRoles } from '../roles/useRoles'

const asked = (userId: string) => `pm.rolesAsked.${userId}`
const wasAsked = (userId: string | null) => {
  try {
    return userId ? localStorage.getItem(asked(userId)) === '1' : true
  } catch {
    return true
  }
}
const markAsked = (userId: string | null) => {
  try {
    if (userId) localStorage.setItem(asked(userId), '1')
  } catch {
    // storage blocked: the chooser will simply show again
  }
}

/**
 * Who you are besides a household. Choosing a role only sends a request: it gives no access
 * until an operator verifies the person, and farmers have nothing to set up.
 */
export function RolesPanel() {
  const { t } = useI18n()
  const { signedIn, userId, roles, loaded } = useRoles()
  const [forms, setForms] = useState<RoleForms | null>(null)
  const [asking, setAsking] = useState(false)
  const [role, setRole] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<'roles.sent' | 'roles.failed' | null>(null)

  // First sign-in: ask who they are once, so nobody has to hunt for this.
  const firstTime = signedIn && loaded && roles.length === 0 && !wasAsked(userId)
  const choosing = asking || firstTime
  useEffect(() => {
    if (choosing && !forms) void rolesStore.forms().then(setForms).catch(() => undefined)
  }, [choosing, forms])

  if (!signedIn) return null

  const form: RoleForm | undefined = forms?.forms.find((f) => f.role === role)
  const taken = new Set(roles.filter((r) => r.status !== 'rejected').map((r) => r.role))
  const choices = forms?.forms.filter((f) => !taken.has(f.role)) ?? []

  const close = () => {
    markAsked(userId)
    setAsking(false)
    setRole(null)
    setValues({})
    setAgreed(false)
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!role) return
    setBusy(true)
    setMsg(null)
    try {
      await rolesStore.request(role, values)
      setMsg('roles.sent')
      close()
    } catch {
      setMsg('roles.failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="sign-in" aria-labelledby="roles-heading">
      <h2 id="roles-heading">{choosing && !role ? t('roles.who') : t('roles.title')}</h2>
      {roles.length === 0 && !choosing ? <p>{t('roles.none')}</p> : null}
      <ul className="role-list">
        {roles.map((r) => (
          <li key={r.role_id}>
            <strong>{t(`role.${r.role}` as StringKey)}</strong>{' '}
            <span className={r.status === 'active' ? 'form-ok' : 'voice-note'}>
              {t(`roles.status.${r.status}` as StringKey)}
            </span>
          </li>
        ))}
      </ul>

      {choosing && !role ? (
        <div className="role-cards">
          <button type="button" className="role-card" onClick={close}>
            <strong>{t('roles.farmer')}</strong>
            <span>{t('roles.farmerNote')}</span>
          </button>
          {choices.map((f) => (
            <button key={f.role} type="button" className="role-card" onClick={() => setRole(f.role)}>
              <strong>{t(`role.${f.role}` as StringKey)}</strong>
            </button>
          ))}
          {forms?.reserved.map((r) => (
            <button key={r} type="button" className="role-card" disabled>
              <strong>{t(`role.${r}` as StringKey)}</strong>
              <span>{t('roles.soon')}</span>
            </button>
          ))}
        </div>
      ) : null}

      {form ? (
        <form onSubmit={(e) => void submit(e)}>
          <h3>{t(`role.${form.role}` as StringKey)}</h3>
          <p>{t('roles.fillIn')}</p>
          <p className="voice-note">{t('roles.why')}</p>
          {form.fields.map((f) => (
            <label key={f.key}>
              {t(`rolefield.${f.key}` as StringKey)}
              {f.choices ? (
                <select
                  required={f.required}
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                >
                  <option value="">{t('op.choose')}</option>
                  {f.choices.map((c) => (
                    <option key={c} value={c}>{t(`rolechoice.${c}` as StringKey)}</option>
                  ))}
                </select>
              ) : (
                <input
                  required={f.required}
                  maxLength={f.max_length}
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              )}
            </label>
          ))}
          <label className="check-row">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>{t('roles.notice')}</span>
          </label>
          <button type="submit" disabled={busy || !agreed}>{t('roles.submit')}</button>
          <button type="button" onClick={() => setRole(null)}>{t('roles.cancel')}</button>
        </form>
      ) : null}

      {!choosing ? (
        <button type="button" onClick={() => setAsking(true)}>{t('roles.add')}</button>
      ) : !role ? (
        <button type="button" onClick={close}>{t('roles.cancel')}</button>
      ) : null}
      {msg ? <p role="status" className={msg === 'roles.sent' ? 'form-ok' : 'form-error'}>{t(msg)}</p> : null}
    </section>
  )
}
