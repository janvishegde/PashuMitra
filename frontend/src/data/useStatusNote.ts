import type { AnimalSummary } from '../animals/livestockSummary'
import { useI18n } from '../i18n/useI18n'

/** One short line saying why an animal needs a look, from its summary. */
export function useStatusNote() {
  const { t } = useI18n()
  return (s: AnimalSummary | undefined): string => {
    if (!s) return ''
    if (s.followUp) return t('status.followUp')
    if (s.activeCaseId) return t('status.activeCase')
    const v = s.vaccine
    if (!v) return ''
    const n = Math.abs(v.days_until)
    if (v.status === 'overdue') return t('status.vaccLate', { name: v.detail, n })
    return v.days_until === 0 ? t('status.vaccToday', { name: v.detail }) : t('status.vaccIn', { name: v.detail, n })
  }
}
