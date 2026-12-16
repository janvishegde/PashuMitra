import { useI18n } from '../i18n/useI18n'
import credits from './photoCredits.json'

/** Who took the demo animal photos, as their licences require. Resized to 640 px wide. */
export function PhotoCredits() {
  const { t } = useI18n()
  return (
    <details className="card">
      <summary>{t('credits.title')}</summary>
      <p>{t('credits.note')}</p>
      <ul>
        {credits.map((c) => (
          <li key={c.file}>
            <a href={c.page} target="_blank" rel="noreferrer">{c.title}</a> · {c.author} · {c.licence}
          </li>
        ))}
      </ul>
    </details>
  )
}
