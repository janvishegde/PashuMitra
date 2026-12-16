import { useEffect, useState, useSyncExternalStore } from 'react'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { createApiClient } from '../services/apiClient'

interface Section {
  key: string
  total: number
  columns: string[]
  rows: string[][]
}

/** For the people who run the app: every list, searchable. Read only. */
export function AdminPanel() {
  const { t } = useI18n()
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [sections, setSections] = useState<Section[]>([])
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState('users')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let alive = true
    createApiClient({ token: auth.token })
      .getJson<{ sections: Section[] }>('/api/v1/admin/overview')
      .then((o) => alive && setSections(o.sections))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [auth.token])

  if (failed) return <p role="alert" className="form-error">{t('adm.failed')}</p>
  const section = sections.find((s) => s.key === open)
  const q = query.trim().toLowerCase()
  const rows = section?.rows.filter((r) => !q || r.join(' ').toLowerCase().includes(q)) ?? []

  return (
    <div className="card">
      <div className="admin-tabs">
        {sections.map((s) => (
          <button key={s.key} type="button" aria-pressed={s.key === open} onClick={() => setOpen(s.key)}>
            {t(`adm.${s.key}` as StringKey)} ({s.total})
          </button>
        ))}
      </div>
      <input type="search" aria-label={t('adm.search')} placeholder={t('adm.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      {section ? (
        <>
          <p className="voice-note">{t('adm.showing', { n: String(rows.length), total: String(section.total) })}</p>
          <div className="admin-table" tabIndex={0} role="region" aria-label={t(`adm.${section.key}` as StringKey)}>
            <table>
              <thead>
                <tr>{section.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  )
}
