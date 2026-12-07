import { useState } from 'react'
import './App.css'
import { AppHeader, type NavSection } from './components/AppHeader'
import { BottomNav } from './components/BottomNav'
import { HomePage } from './pages/HomePage'
import { PlaceholderPage } from './pages/PlaceholderPage'

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('home')

  return (
    <div className="app-shell">
      <AppHeader onLogoClick={() => setActiveSection('home')} />

      <main className="app-content" id="main-content">
        {activeSection === 'home' ? (
          <HomePage onSelectSection={setActiveSection} />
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
