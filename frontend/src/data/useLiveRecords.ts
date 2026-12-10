import { useEffect, useMemo, useState } from 'react'
import { liveQuery } from 'dexie'
import { listActiveAnimals } from '../animals/activeHousehold'
import { summarizeLivestock } from '../animals/livestockSummary'
import { db } from '../offline/db'
import type { AnimalRecord, BreedingRecord, CaseRecord, VaccinationRecord } from '../offline/types'
import { computeReminders } from '../reminders/reminders'

export const todayIso = () => new Date().toISOString().slice(0, 10)

/** Live view of the household's animals, cases, vaccinations and the status worked out from them. */
export function useLiveRecords() {
  const [animals, setAnimals] = useState<AnimalRecord[]>([])
  const [cases, setCases] = useState<CaseRecord[]>([])
  const [vaccinations, setVaccinations] = useState<VaccinationRecord[]>([])
  const [breedings, setBreedings] = useState<BreedingRecord[]>([])
  useEffect(() => {
    const subs = [
      liveQuery(() => listActiveAnimals()).subscribe({ next: setAnimals, error: () => {} }),
      liveQuery(() => db.cases.toArray()).subscribe({ next: setCases, error: () => {} }),
      liveQuery(() => db.vaccinations.toArray()).subscribe({ next: setVaccinations, error: () => {} }),
      liveQuery(() => db.breedings.toArray()).subscribe({ next: setBreedings, error: () => {} }),
    ]
    return () => subs.forEach((s) => s.unsubscribe())
  }, [])
  return useMemo(() => {
    const ids = new Set(animals.map((a) => a.animal_id))
    const reminders = computeReminders(
      vaccinations.filter((v) => ids.has(v.animal_id)),
      breedings.filter((b) => ids.has(b.animal_id)),
      todayIso(),
    )
    return {
      animals,
      cases,
      reminders,
      summary: summarizeLivestock(animals, cases, reminders),
      nameOf: (id: string) => animals.find((a) => a.animal_id === id)?.name_or_label || '',
      tagOf: (id: string) => animals.find((a) => a.animal_id === id)?.gov_tag_id ?? null,
    }
  }, [animals, cases, vaccinations, breedings])
}
