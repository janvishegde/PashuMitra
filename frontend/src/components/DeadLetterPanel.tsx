import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '../offline/db'
import { discardDeadLetter, retryDeadLetter } from '../offline/queue'
import { defaultSyncCoordinator } from '../offline/sync/defaultSyncCoordinator'
import type { SyncQueueItemRecord } from '../offline/types'

/** Lists changes the server permanently rejected so the owner can retry or discard them. */
export function DeadLetterPanel() {
  const [items, setItems] = useState<SyncQueueItemRecord[]>([])

  useEffect(() => {
    const subscription = liveQuery(() =>
      db.sync_queue.where('sync_status').equals('dead_letter').toArray(),
    ).subscribe({ next: setItems, error: () => {} })
    return () => subscription.unsubscribe()
  }, [])

  if (items.length === 0) return null

  return (
    <section className="dead-letter-panel" aria-label="Changes that could not be saved">
      <h2 className="dead-letter-title">
        {items.length} change{items.length === 1 ? '' : 's'} could not be saved
      </h2>
      <ul className="dead-letter-list">
        {items.map((item) => (
          <li key={item.queue_item_id}>
            <span>
              {item.entity_type} · {item.last_error ?? 'Rejected by the server.'}
            </span>
            <button
              type="button"
              onClick={() =>
                void retryDeadLetter(item.queue_item_id).then(() =>
                  defaultSyncCoordinator.syncNow(),
                )
              }
            >
              Retry
            </button>
            <button type="button" onClick={() => void discardDeadLetter(item.queue_item_id)}>
              Discard
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
