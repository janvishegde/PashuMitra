import { useEffect } from 'react'
import { notifyDueReminders } from './phoneNotify'

const CHECK_EVERY_MS = 30 * 60_000

/** Checks for due reminders on start, every 30 minutes, and when the app returns to view. */
export function useReminderNotifications(): void {
  useEffect(() => {
    const check = () => void notifyDueReminders().catch(() => {})
    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}
