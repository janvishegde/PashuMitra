import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'

const WHO = ['farmer', 'paravet', 'vet', 'cooperative_staff', 'insurer', 'supplier', 'driver', 'operator'] as const

/** What the app is and what each kind of user does with it. The same for everyone. */
export function AboutPage() {
  const { t } = useI18n()
  return (
    <section className="more-page" aria-labelledby="about-page-heading">
      <h1 id="about-page-heading">{t('about.title')}</h1>
      <div className="card">
        <p>{t('about.what')}</p>
        <p>{t('about.who')}</p>
      </div>
      <div className="card">
        <h2>{t('about.roles')}</h2>
        <dl className="about-roles">
          {WHO.map((r) => (
            <div key={r}>
              <dt>{r === 'farmer' ? t('roles.farmer') : t(`role.${r}` as StringKey)}</dt>
              <dd>{t(`about.does.${r}` as StringKey)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="card">
        <h2>{t('about.honest')}</h2>
        <p>{t('about.demo')}</p>
      </div>
    </section>
  )
}
