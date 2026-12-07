import type { NavSection } from '../components/AppHeader'

interface PlaceholderPageProps {
  section: Exclude<NavSection, 'home'>
  onBackHome: () => void
}

const SECTION_DETAILS: Record<
  Exclude<NavSection, 'home'>,
  { title: string; summary: string }
> = {
  know: {
    title: 'KNOW — Animal Identity & Records',
    summary:
      'Placeholder for muzzle/face identification, ear-tag linking, and per-animal health records.',
  },
  watch: {
    title: 'WATCH — Monitoring, Triage & Q&A',
    summary:
      'Placeholder for vaccination reminders, breeding tracking, emergency checklist triage, and guideline Q&A.',
  },
  act: {
    title: 'ACT — Vet Coordination & Claims',
    summary:
      'Placeholder for nearby vet lookup, case summaries, family approval gates, and insurance claim drafts.',
  },
}

export function PlaceholderPage({ section, onBackHome }: PlaceholderPageProps) {
  const details = SECTION_DETAILS[section]

  return (
    <section className="placeholder-section" aria-labelledby="placeholder-heading">
      <div className="placeholder-card">
        <span className="coming-soon-pill">Coming Soon</span>
        <h1 id="placeholder-heading" className="placeholder-title">
          {details.title}
        </h1>
        <p className="placeholder-summary">{details.summary}</p>
        <p className="placeholder-note">
          This section is a non-functional PWA shell placeholder and will be
          implemented in upcoming tasks.
        </p>
        <button type="button" className="primary-button" onClick={onBackHome}>
          Back to Home
        </button>
      </div>
    </section>
  )
}
