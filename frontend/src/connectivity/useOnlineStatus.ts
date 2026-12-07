import { useEffect, useState } from 'react'

function getInitialOnlineStatus(): boolean {
  if (typeof navigator === 'undefined') {
    return true
  }
  return navigator.onLine
}

/**
 * Tracks browser-reported network connectivity via navigator.onLine
 * and window online/offline events.
 *
 * Note: navigator.onLine only reflects whether the browser reports an active
 * network interface; it does not guarantee backend or internet reachability.
 */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(getInitialOnlineStatus)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return isOnline
}
