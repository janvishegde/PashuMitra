import { useI18n } from '../i18n/useI18n'
import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { buildCaseSummary } from '../cases/caseSummary'
import { db } from '../offline/db'
import type { AnimalRecord, CaseRecord } from '../offline/types'

/** Shows the summary a vet would get for the latest case so the family can check it. */
export function CaseSummaryPanel({
  location,
  shareLocation,
}: {
  location: { lat: number; lon: number } | null
  shareLocation: boolean
}) {
  const [c, setC] = useState<CaseRecord | null>(null)
  const [animal, setAnimal] = useState<AnimalRecord | undefined>()
  useEffect(() => {
    const sub = liveQuery(async () => {
      const cases = await db.cases.toArray()
      const latest = cases.sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0] ?? null
      return { latest, animal: latest ? await db.animals.get(latest.animal_id) : undefined }
    }).subscribe({ next: (r) => { setC(r.latest); setAnimal(r.animal) }, error: () => {} })
    return () => sub.unsubscribe()
  }, [])
  const { t } = useI18n()
  if (!c) return null
  const summary = buildCaseSummary(animal, c, location, shareLocation)
  return (
    <section aria-labelledby="summary-heading">
      <h2 id="summary-heading">{t('summary.title')}</h2>
      <pre style={{ whiteSpace: 'pre-wrap' }}>{summary.lines.join('\n')}</pre>
    </section>
  )
}
