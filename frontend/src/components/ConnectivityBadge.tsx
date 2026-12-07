import { useOnlineStatus } from '../connectivity/useOnlineStatus'

export function ConnectivityBadge() {
  const isOnline = useOnlineStatus()
  const label = isOnline ? 'Online' : 'Offline'

  return (
    <span
      className={`connectivity-badge ${
        isOnline ? 'connectivity-badge--online' : 'connectivity-badge--offline'
      }`}
      role="status"
      aria-live="polite"
      aria-label={`Network status: ${label}`}
    >
      <span className="connectivity-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
