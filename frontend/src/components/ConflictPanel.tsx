import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { db } from '../offline/db'
import { resolveConflict } from '../offline/conflicts'
import { defaultSyncCoordinator } from '../offline/sync/defaultSyncCoordinator'
import type { ConflictRecord } from '../offline/types'

/** Lists changes the server refused because someone else changed the record first. */
export function ConflictPanel() {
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
      <h2 className="dead-letter-title">{items.length} change(s) clash with newer data</h2>
      <ul className="dead-letter-list">
        {items.map((c) => (
          <li key={c.conflict_id}>
            <div>{c.entity_type}</div>
            <div>Your change: {label(c.local_payload)}</div>
            <div>Saved earlier: {label(c.server_record)}</div>
            <button
              type="button"
              onClick={() => void resolveConflict(c.conflict_id, 'keep_mine').then(() => defaultSyncCoordinator.syncNow())}
            >
              Keep my change
            </button>
            <button type="button" onClick={() => void resolveConflict(c.conflict_id, 'use_server')}>
              Keep the saved one
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
