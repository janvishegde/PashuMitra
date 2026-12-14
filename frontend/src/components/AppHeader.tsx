import { ConnectivityBadge } from './ConnectivityBadge'
import { DeadLetterPanel } from './DeadLetterPanel'
import { ConflictPanel } from './ConflictPanel'
import { SyncStatusBadge } from './SyncStatusBadge'
import { LanguagePicker } from './LanguagePicker'
import { Icon } from './Icon'
import { useI18n } from '../i18n/useI18n'

export type NavSection = 'home' | 'know' | 'watch' | 'act' | 'ask' | 'more'

interface AppHeaderProps {
  onLogoClick: () => void
  onOpenMore: () => void
  moreActive: boolean
}

export function AppHeader({ onLogoClick, onOpenMore, moreActive }: AppHeaderProps) {
  const { t } = useI18n()
  return (
    <header className="app-header">
      <button
        type="button"
        className="brand-button"
        onClick={onLogoClick}
        aria-label={t('shell.goHome')}
      >
        <span className="brand-mark"><Icon name="heart" size={24} /></span>
        <span className="brand-text">
          <span className="brand-title">PashuMitra</span>
          <span className="brand-subtitle">{t('home.greeting')}</span>
        </span>
      </button>

      <button
        type="button"
        className="more-button"
        onClick={onOpenMore}
        aria-label={t('more.title')}
        aria-current={moreActive ? 'page' : undefined}
      >
        <Icon name="settings" size={20} />
      </button>

      <div className="header-status">
        <ConnectivityBadge />
        <SyncStatusBadge />
        <LanguagePicker />
      </div>
      <DeadLetterPanel />
      <ConflictPanel />
    </header>
  )
}
