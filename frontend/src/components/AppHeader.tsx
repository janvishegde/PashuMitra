import { ConnectivityBadge } from './ConnectivityBadge'
import { DeadLetterPanel } from './DeadLetterPanel'
import { ConflictPanel } from './ConflictPanel'
import { SyncStatusBadge } from './SyncStatusBadge'

export type NavSection = 'home' | 'know' | 'watch' | 'act'

interface AppHeaderProps {
  onLogoClick: () => void
}

export function AppHeader({ onLogoClick }: AppHeaderProps) {
  return (
    <header className="app-header">
      <button
        type="button"
        className="brand-button"
        onClick={onLogoClick}
        aria-label="Go to PashuMitra home"
      >
        <span className="brand-title">PashuMitra</span>
        <span className="brand-subtitle">Livestock Health Assistant</span>
      </button>

      <div className="header-status">
        <ConnectivityBadge />
        <SyncStatusBadge />
      </div>
      <DeadLetterPanel />
      <ConflictPanel />
    </header>
  )
}
