import { CoopPanel } from '../components/CoopPanel'
import { HouseholdPanel } from '../components/HouseholdPanel'
import { ConsentPanel } from '../components/ConsentPanel'
import { NotificationCentre } from '../components/NotificationCentre'
import { SettingsPanel } from '../components/SettingsPanel'
import type { NavSection } from '../components/AppHeader'
import { Icon, type IconName } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'

interface HomePageProps {
  onSelectSection: (section: NavSection) => void
}

const STAGES: ReadonlyArray<{
  id: Exclude<NavSection, 'home'>
  title: StringKey
  description: StringKey
  icon: IconName
}> = [
  {
    id: 'know',
    title: 'nav.know',
    description: 'home.know.desc',
    icon: 'tag',
  },
  {
    id: 'watch',
    title: 'nav.watch',
    description: 'home.watch.desc',
    icon: 'eye',
  },
  {
    id: 'act',
    title: 'nav.act',
    description: 'home.act.desc',
    icon: 'pin',
  },
]

export function HomePage({ onSelectSection }: HomePageProps) {
  const { t } = useI18n()
  return (
    <section className="home-section" aria-labelledby="home-heading">
      <div className="hero-card">
        <svg className="hero-art" viewBox="0 0 220 140" aria-hidden="true" focusable="false">
          <circle cx="170" cy="38" r="22" fill="#ffe082" />
          <path d="M0 140V96c30-30 62-30 92-8s58 20 128-14v66z" fill="#a5d6a7" />
          <path d="M0 140v-26c40-22 78-18 112-2s70 10 108-6v34z" fill="#66bb6a" />
        </svg>
        <div className="hero-herd" aria-hidden="true">
          <span className="herd-cow">🐄</span>
          <span className="herd-buffalo">🐃</span>
          <span className="herd-bird">🐦</span>
          <span className="herd-sun">🌾</span>
        </div>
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
                <span className="stage-icon"><Icon name={stage.icon} size={24} /></span>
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
