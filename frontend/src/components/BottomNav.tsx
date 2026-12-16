import type { NavSection } from './AppHeader'
import { Icon, type IconName } from './Icon'
import { LogoMark } from './LogoMark'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'

interface BottomNavProps {
  /** A working role has one screen of its own instead of the household menu. */
  work?: string
  activeSection: NavSection
  onSelectSection: (section: NavSection) => void
}

const NAV_ITEMS: ReadonlyArray<{ id: NavSection; label: StringKey; icon: IconName }> = [
  { id: 'home', label: 'nav.home', icon: 'home' },
  { id: 'know', label: 'nav.know', icon: 'paw' },
  { id: 'watch', label: 'nav.watch', icon: 'health' },
  { id: 'ask', label: 'nav.ask', icon: 'mic' },
  { id: 'act', label: 'nav.act', icon: 'pin' },
  { id: 'about', label: 'nav.about', icon: 'list' },
]

const workItems = (work: string): typeof NAV_ITEMS => [
  { id: 'home', label: 'nav.home', icon: 'home' },
  { id: 'work', label: `role.${work}` as StringKey, icon: 'pin' },
  { id: 'about', label: 'nav.about', icon: 'list' },
]

/** A bottom bar on phones; the same buttons become the side menu on wide screens. */
export function BottomNav({ work, activeSection, onSelectSection }: BottomNavProps) {
  const { t } = useI18n()
  return (
    <div className="side-bar">
      <div className="side-brand">
        <LogoMark />
        <span>
          <strong>PashuMitra</strong>
          <span>Know · Watch · Act</span>
        </span>
      </div>
      <nav className="bottom-nav" aria-label={t('nav.aria')}>
        {(work ? workItems(work) : NAV_ITEMS).map((item) => {
          const isActive = activeSection === item.id
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item nav-item--${item.id}${isActive ? ' nav-item--active' : ''}`}
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="nav-icon"><Icon name={item.icon} /></span>
              <span className="nav-label">{t(item.label)}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
