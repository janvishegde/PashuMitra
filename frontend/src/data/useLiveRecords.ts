import { useEffect, useMemo, useState } from 'react'
import { liveQuery } from 'dexie'
import { listActiveAnimals } from '../animals/activeHousehold'
import { localIso } from '../dates'
import { summarizeLivestock } from '../animals/livestockSummary'
import { db } from '../offline/db'
import type {
  AnimalRecord, BreedingRecord, CaseRecord, HealthEventRecord, VaccinationRecord,
} from '../offline/types'
import { computeReminders, reminderRules } from '../reminders/reminders'

export const todayIso = () => localIso()

/** Live view of the household's animals, cases, vaccinations and the status worked out from them. */
export function useLiveRecords() {
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [cases, setCases] = useState<CaseRecord[]>([])
  const [vaccinations, setVaccinations] = useState<VaccinationRecord[]>([])
  const [breedings, setBreedings] = useState<BreedingRecord[]>([])
  const [events, setEvents] = useState<HealthEventRecord[]>([])
  useEffect(() => {
    const subs = [
      liveQuery(() => listActiveAnimals()).subscribe({ next: setAnimals, error: () => {} }),
      liveQuery(() => db.cases.toArray()).subscribe({ next: setCases, error: () => {} }),
      liveQuery(() => db.vaccinations.toArray()).subscribe({ next: setVaccinations, error: () => {} }),
      liveQuery(() => db.breedings.toArray()).subscribe({ next: setBreedings, error: () => {} }),
      liveQuery(() => db.health_events.toArray()).subscribe({ next: setEvents, error: () => {} }),
    ]
    return () => subs.forEach((s) => s.unsubscribe())
  }, [])
  return useMemo(() => {
    const ids = new Set(animals.map((a) => a.animal_id))
    const reminders = computeReminders(
      vaccinations.filter((v) => ids.has(v.animal_id)),
      breedings.filter((b) => ids.has(b.animal_id)),
      todayIso(),
      reminderRules,
      events.filter((e) => ids.has(e.animal_id)),
    )
    return {
      vaccinations: vaccinations.filter((v) => ids.has(v.animal_id)),
      breedings: breedings.filter((b) => ids.has(b.animal_id)),
      events: events.filter((e) => ids.has(e.animal_id)),
      animals,
      cases: cases.filter((c) => ids.has(c.animal_id)),
      reminders,
      summary: summarizeLivestock(animals, cases.filter((c) => ids.has(c.animal_id)), reminders),
      nameOf: (id: string) => animals.find((a) => a.animal_id === id)?.name_or_label || '',
      tagOf: (id: string) => animals.find((a) => a.animal_id === id)?.gov_tag_id ?? null,
    }
  }, [animals, cases, vaccinations, breedings, events])
}
