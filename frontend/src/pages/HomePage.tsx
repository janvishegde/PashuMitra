import { CoopPanel } from '../components/CoopPanel'
import { HouseholdPanel } from '../components/HouseholdPanel'
import { ConsentPanel } from '../components/ConsentPanel'
import { NotificationCentre } from '../components/NotificationCentre'
import { SettingsPanel } from '../components/SettingsPanel'
import type { NavSection } from '../components/AppHeader'
import { Icon } from '../components/Icon'
import { StatusBadge } from '../components/StatusBadge'
import { speciesEmoji } from '../animals/speciesEmoji'
import { useStatusNote } from '../data/useStatusNote'
import { useLiveRecords } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'

interface HomePageProps {
  onSelectSection: (section: NavSection) => void
}

/** Overview: what the household has, what needs a look today, and quick actions. */
export function HomePage({ onSelectSection }: HomePageProps) {
  const { t } = useI18n()
  const { animals, summary, nameOf } = useLiveRecords()
  const note = useStatusNote()
  const attention = summary.attentionIds
  const names = attention.map(nameOf).filter(Boolean).slice(0, 2).join(' & ')

  return (
    <section className="home-section" aria-labelledby="home-heading">
      <div className="welcome-card">
        <h1 id="home-heading">{t('home.hero')}</h1>
        <p className="muted">{t('home.heroSub')}</p>
        <div className="welcome-actions">
          <button type="button" className="btn-primary" onClick={() => onSelectSection('know')}>
            <Icon name="plus" size={18} /> {t('home.addAnimal')}
          </button>
          <button type="button" className="btn-sage" onClick={() => onSelectSection('ask')}>
            <Icon name="mic" size={18} /> {t('home.askBtn')}
          </button>
        </div>
      </div>

      <div className="metrics">
        <button type="button" className="metric" onClick={() => onSelectSection('know')}>
          <span className="metric-label">{t('home.mTotal')}</span>
          <span className="metric-value">{summary.total}</span>
          <span className="metric-sub">{t('home.mSplit', { c: summary.cattle, b: summary.buffalo })}</span>
        </button>
        <button type="button" className="metric metric--warn" onClick={() => onSelectSection('know')}>
          <span className="metric-label">{t('home.mAttention')}</span>
          <span className="metric-value">{attention.length}</span>
          <span className="metric-sub">{names || t('home.mAllWell')}</span>
        </button>
        <button type="button" className="metric metric--amber" onClick={() => onSelectSection('watch')}>
          <span className="metric-label">{t('home.mVacc')}</span>
          <span className="metric-value">{summary.vaccinesNeeded}</span>
          <span className="metric-sub">
            {summary.vaccinesOverdue > 0 ? t('home.mOverdue', { n: summary.vaccinesOverdue }) : t('home.mNoneOverdue')}
          </span>
        </button>
        <button type="button" className="metric" onClick={() => onSelectSection('act')}>
          <span className="metric-label">{t('home.mCases')}</span>
          <span className="metric-value">{summary.activeCases}</span>
          <span className="metric-sub">{summary.activeCases > 0 ? t('home.mOpen') : t('home.mNoneOpen')}</span>
        </button>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>{t('home.today')}</h2>
          <button type="button" className="link-button" onClick={() => onSelectSection('watch')}>{t('home.viewAll')}</button>
        </div>
        {attention.length === 0 ? (
          <p className="muted">{t('home.nothing')}</p>
        ) : (
          <ul className="attn-list">
            {attention.map((id) => {
              const s = summary.byAnimal.get(id)
              return (
                <li key={id} className={s?.status === 'attention' ? 'attn attn--warn' : 'attn attn--amber'}>
                  <strong>{nameOf(id) || t('know.unnamed')}</strong>
                  <span>{note(s)}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {animals.length > 0 ? (
        <div className="stack">
          <h2>{t('home.livestock')}</h2>
          {animals.slice(0, 4).map((a) => {
            const s = summary.byAnimal.get(a.animal_id)
            return (
              <article key={a.animal_id} className={`animal-card${s?.status === 'attention' ? ' animal-card--warn' : ''}`}>
                <span className="animal-emoji" aria-hidden="true">{speciesEmoji(a.species)}</span>
                <div className="animal-card-main">
                  <div className="animal-card-top">
                    <h3>{a.name_or_label || t('know.unnamed')}</h3>
                    {s ? <StatusBadge status={s.status} /> : null}
                  </div>
                  <p className="mono muted">{a.gov_tag_id ? `${t('know.tagLabel')} ${a.gov_tag_id}` : t('know.noTag')}</p>
                  <p className="muted">{note(s)}</p>
                </div>
              </article>
            )
          })}
        </div>
      ) : null}

      <button type="button" className="emergency-link" onClick={() => onSelectSection('ask')}>
        <span aria-hidden="true">🚨</span>
        <span className="emergency-text">
          <strong>{t('home.emerg')}</strong>
          <span>{t('home.emergSub')}</span>
        </span>
        <Icon name="chevron" size={20} />
      </button>

      <NotificationCentre />
      <SettingsPanel />
      <HouseholdPanel />
      <ConsentPanel />
      <CoopPanel />
    </section>
  )
}
