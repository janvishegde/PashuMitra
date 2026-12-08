import type { AnimalRecord, CaseRecord } from '../offline/types'

export interface CaseSummary {
  lines: string[]
  includesLocation: boolean
}

/**
 * Plain-text summary a vet would receive (BL-7.4). Built on the phone so it works offline.
 * Location is added only when the caller says the family agreed. No diagnosis is generated.
 */
export function buildCaseSummary(
  animal: AnimalRecord | undefined,
  c: CaseRecord,
  location: { lat: number; lon: number } | null,
  shareLocation: boolean,
): CaseSummary {
  const lines = [
    `Animal: ${animal?.name_or_label || 'unnamed'} (${animal?.species ?? 'unknown'})`,
    ...(animal?.gov_tag_id ? [`Ear tag: ${animal.gov_tag_id}`] : []),
    `Reported by the farmer: ${c.farmer_observations}`,
    ...(c.triage_urgency ? [`Checklist result (draft rules): ${c.triage_urgency}`] : []),
  ]
  const share = shareLocation && location !== null
  if (share && location) lines.push(`Location: ${location.lat.toFixed(4)}, ${location.lon.toFixed(4)}`)
  else lines.push('Location: not shared')
  lines.push('This is what the family reported. It is not a diagnosis.')
  return { lines, includesLocation: share }
}
