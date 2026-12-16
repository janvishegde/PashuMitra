import { ConnectivityBadge } from './ConnectivityBadge'
import { DeadLetterPanel } from './DeadLetterPanel'
import { ConflictPanel } from './ConflictPanel'
import { SyncStatusBadge } from './SyncStatusBadge'
import { LanguagePicker } from './LanguagePicker'
import { Icon } from './Icon'
import { LogoMark } from './LogoMark'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import type { View } from '../roles/views'

export type NavSection = 'home' | 'know' | 'watch' | 'act' | 'ask' | 'more' | 'about' | 'work'

interface AppHeaderProps {
  onLogoClick: () => void
  onOpenMore: () => void
  moreActive: boolean
  view: View
  signedIn: boolean
  onLogin: () => void
  onLogout: () => void
  views: View[]
  onChangeView: (view: View) => void
}

export function AppHeader({ onLogoClick, onOpenMore, moreActive, view, views, onChangeView, signedIn, onLogin, onLogout }: AppHeaderProps) {
  const { t } = useI18n()
  return (
    <header className="app-header">
      <button
        type="button"
        className="brand-button"
        onClick={onLogoClick}
        aria-label={t('shell.goHome')}
      >
        <LogoMark size={36} />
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
        <button type="button" className="session-button" onClick={signedIn ? onLogout : onLogin}>
          {t(signedIn ? 'auth.logout' : 'auth.login')}
        </button>
        {views.length > 1 ? (
          <select className="view-switch" aria-label={t('login.viewAs')} value={view} onChange={(e) => onChangeView(e.target.value as View)}>
            {views.map((v) => (
              <option key={v} value={v}>{v === 'household' ? t('login.household') : t(`role.${v}` as StringKey)}</option>
            ))}
          </select>
        ) : null}
      </div>
      <DeadLetterPanel />
      <ConflictPanel />
    </header>
  )
}
