import { useState } from 'react'
import './App.css'
import './theme.css'
import { AppHeader, type NavSection } from './components/AppHeader'
import { BottomNav } from './components/BottomNav'
import { HomePage } from './pages/HomePage'
import { ActPage } from './pages/ActPage'
import { WatchPage } from './pages/WatchPage'
import { KnowPage } from './pages/KnowPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { useI18n } from './i18n/useI18n'
import { useReminderNotifications } from './reminders/useReminderNotifications'

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('home')
  useReminderNotifications()
  const { t } = useI18n()

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">{t('shell.skip')}</a>
      <AppHeader onLogoClick={() => setActiveSection('home')} />

      <main className="app-content" id="main-content">
        {activeSection === 'home' ? (
          <HomePage onSelectSection={setActiveSection} />
        ) : activeSection === 'know' ? (
          <KnowPage onFindVet={() => setActiveSection('act')} />
        ) : activeSection === 'watch' ? (
          <WatchPage />
        ) : activeSection === 'act' ? (
          <ActPage />
        ) : (
          <PlaceholderPage
            section={activeSection}
            onBackHome={() => setActiveSection('home')}
          />
        )}
      </main>

      <BottomNav
        activeSection={activeSection}
        onSelectSection={setActiveSection}
      />
    </div>
  )
}

export default App
