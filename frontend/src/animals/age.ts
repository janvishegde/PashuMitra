/** Farmers give an age, not a date, so a birth date is worked out to the month. */
const pad = (n: number) => String(n).padStart(2, '0')

export function birthDateFromAge(totalMonths: number, today = new Date()): string {
  const d = new Date(today.getFullYear(), today.getMonth() - totalMonths, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`
}

export function ageOf(birthDate: string | null | undefined, today = new Date()) {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(birthDate ?? '')
  if (!m) return null
  const total = Math.max(0, (today.getFullYear() - Number(m[1])) * 12 + today.getMonth() + 1 - Number(m[2]))
  return { years: Math.floor(total / 12), months: total % 12 }
}
