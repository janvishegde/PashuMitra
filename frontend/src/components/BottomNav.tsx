import type { NavSection } from './AppHeader'

interface BottomNavProps {
  activeSection: NavSection
  onSelectSection: (section: NavSection) => void
}

const NAV_ITEMS: ReadonlyArray<{
  id: NavSection
  label: string
  hint: string
}> = [
  { id: 'home', label: 'Home', hint: 'Overview' },
  { id: 'know', label: 'KNOW', hint: 'Coming soon' },
  { id: 'watch', label: 'WATCH', hint: 'Coming soon' },
  { id: 'act', label: 'ACT', hint: 'Coming soon' },
]

export function BottomNav({ activeSection, onSelectSection }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {NAV_ITEMS.map((item) => {
        const isActive = activeSection === item.id
        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item${isActive ? ' nav-item--active' : ''}`}
            onClick={() => onSelectSection(item.id)}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="nav-label">{item.label}</span>
            <span className="nav-hint">{item.hint}</span>
          </button>
        )
      })}
    </nav>
  )
}
