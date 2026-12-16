import { useEffect, useState } from 'react'

/** Counts up while the screen is being looked at, so lists shared between phones stay current. */
export function useTick(ms = 5000): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden && navigator.onLine) setTick((n) => n + 1)
    }, ms)
    return () => clearInterval(id)
  }, [ms])
  return tick
}
