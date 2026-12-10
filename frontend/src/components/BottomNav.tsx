import type { NavSection } from './AppHeader'
import { Icon, type IconName } from './Icon'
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
  icon: IconName
}> = [
  { id: 'home', label: 'nav.home', hint: 'nav.home.hint', icon: 'home' },
  { id: 'know', label: 'nav.know', hint: 'nav.know.hint', icon: 'tag' },
  { id: 'watch', label: 'nav.watch', hint: 'nav.watch.hint', icon: 'eye' },
  { id: 'act', label: 'nav.act', hint: 'nav.act.hint', icon: 'pin' },
  { id: 'ask', label: 'nav.ask', hint: 'nav.ask.hint', icon: 'mic' },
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
            <span className="nav-icon"><Icon name={item.icon} /></span>
            <span className="nav-text">
              <span className="nav-label">{t(item.label)}</span>
              <span className="nav-hint">{t(item.hint)}</span>
            </span>
          </button>
        )
      })}
    </nav>
  )
}
