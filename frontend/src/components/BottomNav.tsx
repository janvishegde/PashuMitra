import type { NavSection } from './AppHeader'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'

interface BottomNavProps {
  activeSection: NavSection
  onSelectSection: (section: NavSection) => void
}

const NAV_ITEMS: ReadonlyArray<{
  id: NavSection
  label: StringKey
  hint: StringKey
}> = [
  { id: 'home', label: 'nav.home', hint: 'nav.home.hint' },
  { id: 'know', label: 'nav.know', hint: 'nav.know.hint' },
  { id: 'watch', label: 'nav.watch', hint: 'nav.watch.hint' },
  { id: 'act', label: 'nav.act', hint: 'nav.act.hint' },
]

export function BottomNav({ activeSection, onSelectSection }: BottomNavProps) {
  const { t } = useI18n()
  return (
    <nav className="bottom-nav" aria-label={t('nav.aria')}>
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
            <span className="nav-label">{t(item.label)}</span>
            <span className="nav-hint">{t(item.hint)}</span>
          </button>
        )
      })}
    </nav>
  )
}
