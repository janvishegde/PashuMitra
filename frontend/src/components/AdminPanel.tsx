import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { createApiClient } from '../services/apiClient'
import { toCsv } from './adminCsv'

interface Section {
  key: string
  total: number
  columns: string[]
  rows: string[][]
  ids: string[]
}
interface Account {
  name: string
  protected: boolean
  sessions: number
  roles: Array<{ role_id: string; role: string; status: string }>
}

/** A button that must be pressed twice, so nothing happens on a slip of the finger. */
function Confirm({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const { t } = useI18n()
  const [armed, setArmed] = useState(false)
  return (
    <button
      type="button"
      className={armed ? 'danger' : undefined}
      onClick={() => {
        setArmed(!armed)
        if (armed) onConfirm()
      }}
      onBlur={() => setArmed(false)}
    >
      {armed ? t('adm.confirm') : label}
    </button>
  )
}

/** For the people who run the app: every list, searchable, and the few things they can change. */
export function AdminPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [sections, setSections] = useState<Section[]>([])
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState('users')
  const [query, setQuery] = useState('')
  const [userId, setUserId] = useState<string | null>(null)
  const [account, setAccount] = useState<Account | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    const api = createApiClient({ token: auth.token })
    api
      .getJson<{ sections: Section[] }>('/api/v1/admin/overview')
      .then((o) => alive && setSections(o.sections))
      .catch(() => alive && setFailed(true))
    if (userId) {
      api
        .getJson<Account>(`/api/v1/admin/users/${userId}`)
        .then((a) => alive && setAccount(a))
        .catch(() => alive && setAccount(null))
    }
    return () => {
      alive = false
    }
  }, [auth.token, userId, tick])

  async function act(path: string) {
    setNote(null)
    try {
      const r = await createApiClient({ token: auth.token }).postJson<{ password?: string }>(`/api/v1/admin/${path}`, {})
      setNote(r.password ? t('adm.newPassword', { p: r.password }) : t('adm.done'))
    } catch {
      setNote(t('adm.refused'))
    }
    setTick((n) => n + 1)
  }

  function manage(id: string | null) {
    setNote(null)
    setAccount(null)
    setUserId(id)
  }

  if (failed) return <p role="alert" className="form-error">{t('adm.failed')}</p>
  const section = sections.find((s) => s.key === open)
  const q = query.trim().toLowerCase()
  const rows = (section?.rows ?? [])
    .map((cells, i) => ({ cells, id: section?.ids[i] }))
    .filter((r) => !q || r.cells.join(' ').toLowerCase().includes(q))

  function download() {
    if (!section) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([toCsv(section.columns, rows.map((r) => r.cells))], { type: 'text/csv' }))
    link.download = `pashumitra-${section.key}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <div className="card">
      <div className="admin-tabs">
        {sections.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={s.key === open}
            onClick={() => {
              setOpen(s.key)
              manage(null)
            }}
          >
            {t(`adm.${s.key}` as StringKey)} ({s.total})
          </button>
        ))}
      </div>
      <input type="search" aria-label={t('adm.search')} placeholder={t('adm.search')} value={query} onChange={(e) => setQuery(e.target.value)} />

      {userId && account ? (
        <div className="admin-manage">
          <div className="admin-row">
            <strong>{account.name}</strong>
            <span>{t('adm.signedIn', { n: String(account.sessions) })}</span>
            <button type="button" onClick={() => manage(null)}>{t('adm.close')}</button>
          </div>
          {account.protected ? (
            <p>{t('adm.protected')}</p>
          ) : (
            <>
              <div className="admin-row">
                <Confirm label={t('adm.reset')} onConfirm={() => void act(`users/${userId}/password`)} />
                <Confirm label={t('adm.signOut')} onConfirm={() => void act(`users/${userId}/sign-out`)} />
              </div>
              <strong>{t('adm.roles')}</strong>
              {account.roles.length === 0 ? <p>{t('adm.noRoles')}</p> : null}
              {account.roles.map((r) => (
                <div key={r.role_id} className="admin-row">
                  <span>{t(`role.${r.role}` as StringKey)} · {r.status}</span>
                  {r.status === 'active' ? (
                    <Confirm label={t('adm.suspend')} onConfirm={() => void act(`roles/${r.role_id}/suspend`)} />
                  ) : null}
                  {r.status === 'suspended' ? (
                    <Confirm label={t('adm.restore')} onConfirm={() => void act(`roles/${r.role_id}/restore`)} />
                  ) : null}
                </div>
              ))}
            </>
          )}
          {note ? <p role="status" className="form-ok">{note}</p> : null}
        </div>
      ) : null}

      {section ? (
        <>
          <p className="voice-note">{t('adm.showing', { n: String(rows.length), total: String(section.total) })}</p>
          <button type="button" disabled={rows.length === 0} onClick={download}>{t('adm.download')}</button>
          <div className="admin-table" tabIndex={0} role="region" aria-label={t(`adm.${section.key}` as StringKey)}>
            <table>
              <thead>
                <tr>
                  {section.ids.length ? <th scope="col">{t('adm.manage')}</th> : null}
                  {section.columns.map((c) => <th key={c} scope="col">{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id ?? i}>
                    {r.id ? (
                      <td>
                        {section.key === 'users' ? (
                          <button type="button" onClick={() => manage(r.id!)}>{t('adm.manage')}</button>
                        ) : r.cells.at(-1) !== 'withdrawn' ? (
                          <Confirm label={t('adm.hide')} onConfirm={() => void act(`shops/${r.id}/hide`)} />
                        ) : null}
                      </td>
                    ) : null}
                    {r.cells.map((v, j) => <td key={j}>{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  )
}
