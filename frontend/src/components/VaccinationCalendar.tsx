import { useState } from 'react'
import { useLiveRecords, todayIso } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'
import { monthWeeks, vaccinationDays } from '../reminders/calendar'

/** A month view of recorded doses and due dates. It shows no schedule of its own: which
 * vaccines an animal needs, and when, is for a vet to say (MV-5.3). */
export function VaccinationCalendar() {
  const { t, bcp47 } = useI18n()
  const { vaccinations, reminders, nameOf } = useLiveRecords()
  const today = todayIso()
  const [month, setMonth] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }))
  const [picked, setPicked] = useState<string | null>(null)
  const days = vaccinationDays(vaccinations, reminders)

  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(bcp47, { timeZone: 'UTC', ...options }).format(date)
  const title = format(new Date(Date.UTC(month.y, month.m, 1)), { month: 'long', year: 'numeric' })
  const move = (by: number) => {
    const next = new Date(Date.UTC(month.y, month.m + by, 1))
    setMonth({ y: next.getUTCFullYear(), m: next.getUTCMonth() })
    setPicked(null)
  }
  const prefix = `${month.y}-${String(month.m + 1).padStart(2, '0')}`
  const inMonth = [...days.keys()].filter((d) => d.startsWith(prefix)).sort()
  const listed = picked ? [picked] : inMonth
  const describe = (day: string) =>
    (days.get(day) ?? []).map((e) =>
      t(e.kind === 'due' ? 'cal.due' : 'cal.given', { who: nameOf(e.animal_id) || t('know.unnamed'), vaccine: e.vaccine }),
    )

  return (
    <section aria-labelledby="cal-heading" className="records-panel">
      <h2 id="cal-heading">{t('cal.title')}</h2>
      <p className="muted">{t('cal.note')}</p>
      <div className="cal-head">
        <button type="button" aria-label={t('cal.prev')} onClick={() => move(-1)}>‹</button>
        <strong aria-live="polite">{title}</strong>
        <button type="button" aria-label={t('cal.next')} onClick={() => move(1)}>›</button>
      </div>
      <table className="cal">
        <thead>
          <tr>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              // 5 January 2026 is a Monday, so these are Monday to Sunday.
              <th key={i} scope="col">{format(new Date(Date.UTC(2026, 0, 5 + i)), { weekday: 'narrow' })}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month.y, month.m).map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => {
                const entries = day ? days.get(day) : undefined
                const due = entries?.some((e) => e.kind === 'due')
                const kind = due ? (day! < today ? 'late' : 'due') : 'given'
                return (
                  <td key={j} aria-current={day === today ? 'date' : undefined}>
                    {entries ? (
                      <button
                        type="button"
                        className={`cal-day cal-day--${kind}`}
                        aria-pressed={picked === day}
                        aria-label={`${day}: ${describe(day!).join('; ')}`}
                        onClick={() => setPicked(picked === day ? null : day)}
                      >
                        {Number(day!.slice(8))}
                        <span aria-hidden="true">{due ? '●' : '✓'}</span>
                      </button>
                    ) : day ? (
                      Number(day.slice(8))
                    ) : null}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {inMonth.length === 0 ? (
        <p>{t('cal.empty')}</p>
      ) : (
        <ul className="cal-list">
          {listed.flatMap((day) =>
            describe(day).map((line, i) => (
              <li key={`${day}-${i}`}><span className="mono muted">{day}</span> {line}</li>
            )),
          )}
        </ul>
      )}
    </section>
  )
}
