/** Today (or the given moment) as YYYY-MM-DD on the phone's own calendar. Using UTC here
 * would show yesterday in India until 5:30 in the morning. */
export function localIso(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
