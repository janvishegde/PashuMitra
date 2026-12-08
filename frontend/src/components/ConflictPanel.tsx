import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '../offline/db'
import { resolveConflict } from '../offline/conflicts'
import { defaultSyncCoordinator } from '../offline/sync/defaultSyncCoordinator'
import { useI18n } from '../i18n/useI18n'
import type { ConflictRecord } from '../offline/types'

/** Lists changes the server refused because someone else changed the record first. */
export function ConflictPanel() {
  const { t } = useI18n()
  const [items, setItems] = useState<ConflictRecord[]>([])
  useEffect(() => {
    const sub = liveQuery(() => db.conflicts.where('status').equals('open').toArray()).subscribe({
      next: setItems,
      error: () => {},
    })
    return () => sub.unsubscribe()
  }, [])
  if (items.length === 0) return null
  const label = (r: Record<string, unknown> | null) =>
    r ? JSON.stringify(r) : 'Not available'
  return (
    <section className="dead-letter-panel" aria-label="Changes that clash">
      <h2 className="dead-letter-title">{t('conf.title')} ({items.length})</h2>
      <ul className="dead-letter-list">
        {items.map((c) => (
          <li key={c.conflict_id}>
            <div>{c.entity_type}</div>
            <div>{t('conf.yours')}: {label(c.local_payload)}</div>
            <div>{t('conf.saved')}: {label(c.server_record)}</div>
            <button
              type="button"
              onClick={() => void resolveConflict(c.conflict_id, 'keep_mine').then(() => defaultSyncCoordinator.syncNow())}
            >
              {t('conf.keepMine')}
            </button>
            <button type="button" onClick={() => void resolveConflict(c.conflict_id, 'use_server')}>
              {t('conf.keepSaved')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
