import { describeSyncState } from '../offline/sync/syncCoordinator'
import { useSyncStatus } from '../offline/sync/useSyncStatus'

export function SyncStatusBadge() {
  const { status, syncNow } = useSyncStatus()
  const { label, detail } = describeSyncState(status)
  const canRetry =
    status.online && (status.phase === 'error' || status.phase === 'pending')

  return (
    <span className="sync-status-group">
      <span
        className={`sync-badge sync-badge--${status.phase}`}
        role="status"
        aria-live="polite"
        title={detail}
        aria-label={`Sync status: ${label}. ${detail}`}
      >
        {label}
      </span>
      {canRetry ? (
        <button type="button" className="sync-retry-button" onClick={syncNow}>
          Send now
        </button>
      ) : null}
    </span>
  )
}
