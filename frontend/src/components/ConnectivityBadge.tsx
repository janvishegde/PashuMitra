import { useOnlineStatus } from '../connectivity/useOnlineStatus'
import { useI18n } from '../i18n/useI18n'

export function ConnectivityBadge() {
  const { t } = useI18n()
  const isOnline = useOnlineStatus()
  const label = isOnline ? t('conn.online') : t('conn.offline')

  return (
    <span
      className={`connectivity-badge ${
        isOnline ? 'connectivity-badge--online' : 'connectivity-badge--offline'
      }`}
      role="status"
      aria-live="polite"
      aria-label={t('conn.aria', { s: label })}
    >
      <span className="connectivity-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
