import type { AnimalSummary } from '../animals/livestockSummary'
import { useI18n } from '../i18n/useI18n'

export function StatusBadge({ status }: { status: AnimalSummary['status'] }) {
  const { t } = useI18n()
  const label = status === 'healthy' ? t('status.healthy') : status === 'attention' ? t('status.attention') : t('status.vaccine')
  return <span className={`pill pill--${status}`}>{label}</span>
}
