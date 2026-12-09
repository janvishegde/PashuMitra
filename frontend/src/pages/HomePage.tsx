import { CoopPanel } from '../components/CoopPanel'
import { HouseholdPanel } from '../components/HouseholdPanel'
import { ConsentPanel } from '../components/ConsentPanel'
import { NotificationCentre } from '../components/NotificationCentre'
import { SettingsPanel } from '../components/SettingsPanel'
import type { NavSection } from '../components/AppHeader'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'

interface HomePageProps {
  onSelectSection: (section: NavSection) => void
}

const STAGES: ReadonlyArray<{
  id: Exclude<NavSection, 'home'>
  title: StringKey
  description: StringKey
}> = [
  {
    id: 'know',
    title: 'nav.know',
    description: 'home.know.desc',
  },
  {
    id: 'watch',
    title: 'nav.watch',
    description: 'home.watch.desc',
  },
  {
    id: 'act',
    title: 'nav.act',
    description: 'home.act.desc',
  },
]

export function HomePage({ onSelectSection }: HomePageProps) {
  const { t } = useI18n()
  return (
    <section className="home-section" aria-labelledby="home-heading">
      <div className="hero-card">
        <p className="hero-eyebrow">{t('home.eyebrow')}</p>
        <h1 id="home-heading" className="hero-title">
          {t('home.title')}
        </h1>
        <p className="hero-description">
          {t('home.desc')}
        </p>
      </div>

      <div className="stages-block">
        <h2 className="section-heading">{t('home.stages')}</h2>
        <div className="stage-list">
          {STAGES.map((stage) => (
            <button
              key={stage.id}
              type="button"
              className="stage-card"
              onClick={() => onSelectSection(stage.id)}
            >
              <div className="stage-card-header">
                <span className="stage-badge">{t(stage.title)}</span>
                <span className="coming-soon-pill">{t('home.available')}</span>
              </div>
              <p className="stage-description">{t(stage.description)}</p>
            </button>
          ))}
        </div>
      </div>
      <NotificationCentre />
      <SettingsPanel />
      <HouseholdPanel />
      <ConsentPanel />
      <CoopPanel />
    </section>
  )
}
