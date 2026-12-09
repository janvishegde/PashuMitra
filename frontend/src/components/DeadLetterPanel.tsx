import { useI18n } from '../i18n/useI18n'
import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '../offline/db'
import { discardDeadLetter, retryDeadLetter } from '../offline/queue'
import { defaultSyncCoordinator } from '../offline/sync/defaultSyncCoordinator'
import type { SyncQueueItemRecord } from '../offline/types'

/** Lists changes the server permanently rejected so the owner can retry or discard them. */
export function DeadLetterPanel() {
  const { t } = useI18n()
  const [items, setItems] = useState<SyncQueueItemRecord[]>([])

  useEffect(() => {
    const subscription = liveQuery(() =>
      db.sync_queue.where('sync_status').equals('dead_letter').toArray(),
    ).subscribe({ next: setItems, error: () => {} })
    return () => subscription.unsubscribe()
  }, [])

  if (items.length === 0) return null

  return (
    <section className="dead-letter-panel" aria-label={t('dl.aria')}>
      <h2 className="dead-letter-title">
        {t('dl.title', { n: items.length })}
      </h2>
      <ul className="dead-letter-list">
        {items.map((item) => (
          <li key={item.queue_item_id}>
            <span>
              {item.entity_type} · {item.last_error ?? t('dl.rejected')}
            </span>
            <button
              type="button"
              onClick={() =>
                void retryDeadLetter(item.queue_item_id).then(() =>
                  defaultSyncCoordinator.syncNow(),
                )
              }
            >
              {t('dl.retry')}
            </button>
            <button type="button" onClick={() => void discardDeadLetter(item.queue_item_id)}>
              {t('dl.discard')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
