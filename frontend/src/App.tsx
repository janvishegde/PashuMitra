import { useState } from 'react'
import './App.css'
import { AppHeader, type NavSection } from './components/AppHeader'
import { BottomNav } from './components/BottomNav'
import { HomePage } from './pages/HomePage'
import { ActPage } from './pages/ActPage'
import { WatchPage } from './pages/WatchPage'
import { KnowPage } from './pages/KnowPage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { useReminderNotifications } from './reminders/useReminderNotifications'

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('home')
  useReminderNotifications()

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <AppHeader onLogoClick={() => setActiveSection('home')} />

      <main className="app-content" id="main-content">
        {activeSection === 'home' ? (
          <HomePage onSelectSection={setActiveSection} />
        ) : activeSection === 'know' ? (
          <KnowPage />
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
