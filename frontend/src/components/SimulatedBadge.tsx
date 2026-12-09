import { useI18n } from '../i18n/useI18n'

/** Marks anything that is simulated (fictional vets, mock messages, mock claims). BL-10.8. */
export function SimulatedBadge({ show = true }: { show?: boolean }) {
  const { t } = useI18n()
  return show ? (
    <span className="coming-soon-pill" role="note" aria-label={t('sim.aria')}>
      {t('sim.label')}
    </span>
  ) : null
}
