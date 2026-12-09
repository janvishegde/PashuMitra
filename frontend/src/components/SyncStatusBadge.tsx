import { describeSyncKeys } from '../offline/sync/syncCoordinator'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import { useSyncStatus } from '../offline/sync/useSyncStatus'

export function SyncStatusBadge() {
  const { status, syncNow } = useSyncStatus()
  const { t } = useI18n()
  const keys = describeSyncKeys(status)
  const label = t(keys.label as StringKey, { n: keys.n })
  const detail = t(keys.detail as StringKey, { n: keys.n })
  const canRetry =
    status.online && (status.phase === 'error' || status.phase === 'pending')

  return (
    <span className="sync-status-group">
      <span
        className={`sync-badge sync-badge--${status.phase}`}
        role="status"
        aria-live="polite"
        title={detail}
        aria-label={t('sync.aria', { label, detail })}
      >
        {label}
      </span>
      {canRetry ? (
        <button type="button" className="sync-retry-button" onClick={syncNow}>
          {t('sync.send')}
        </button>
      ) : null}
    </span>
  )
}
