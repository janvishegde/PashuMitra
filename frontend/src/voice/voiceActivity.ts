/** Whether the microphone is listening anywhere in the app. Nothing that is not part of the
 * task (the supplier offers panel, for one) may appear or move while someone is speaking. */
let active = false
const listeners = new Set<() => void>()

export const voiceActivity = {
  getSnapshot: (): boolean => active,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  set(next: boolean): void {
    if (next === active) return
    active = next
    listeners.forEach((l) => l())
  },
}
