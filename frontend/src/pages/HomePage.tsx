import { CoopPanel } from '../components/CoopPanel'
import { HouseholdPanel } from '../components/HouseholdPanel'
import { ConsentPanel } from '../components/ConsentPanel'
import { NotificationCentre } from '../components/NotificationCentre'
import { SettingsPanel } from '../components/SettingsPanel'
import type { NavSection } from '../components/AppHeader'

interface HomePageProps {
  onSelectSection: (section: NavSection) => void
}

const STAGES: ReadonlyArray<{
  id: Exclude<NavSection, 'home'>
  title: string
  description: string
}> = [
  {
    id: 'know',
    title: 'KNOW',
    description:
      'Identify animals with muzzle or face photos, maintain per-animal records, and link ear-tag IDs.',
  },
  {
    id: 'watch',
    title: 'WATCH',
    description:
      'Track vaccinations and breeding cycles, run spoken emergency checklists, and ask guideline-based questions.',
  },
  {
    id: 'act',
    title: 'ACT',
    description:
      'Find nearby vets or paravets, prepare case summaries, coordinate assistance, and draft approved claims.',
  },
]

export function HomePage({ onSelectSection }: HomePageProps) {
  return (
    <section className="home-section" aria-labelledby="home-heading">
      <div className="hero-card">
        <p className="hero-eyebrow">PWA Shell Ready</p>
        <h1 id="home-heading" className="hero-title">
          Welcome to PashuMitra
        </h1>
        <p className="hero-description">
          A voice-first, offline-first livestock health assistant built for
          rural farmers, paravets, and dairy cooperatives.
        </p>
      </div>

      <div className="stages-block">
        <h2 className="section-heading">Planned Workflow Stages</h2>
        <div className="stage-list">
          {STAGES.map((stage) => (
            <button
              key={stage.id}
              type="button"
              className="stage-card"
              onClick={() => onSelectSection(stage.id)}
            >
              <div className="stage-card-header">
                <span className="stage-badge">{stage.title}</span>
                <span className="coming-soon-pill">{stage.id === 'know' || stage.id === 'watch' || stage.id === 'act' ? 'Available' : 'Coming Soon'}</span>
              </div>
              <p className="stage-description">{stage.description}</p>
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
