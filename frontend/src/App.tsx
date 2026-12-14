import { useState } from 'react'
import './theme.css'
import { AppHeader, type NavSection } from './components/AppHeader'
import { BottomNav } from './components/BottomNav'
import { HomePage } from './pages/HomePage'
import { ActPage } from './pages/ActPage'
import { WatchPage } from './pages/WatchPage'
import { AskPage } from './pages/AskPage'
import { KnowPage, type KnowTarget } from './pages/KnowPage'
import { MorePage } from './pages/MorePage'
import { WelcomePage } from './pages/WelcomePage'
import { hasSeenWelcome, setWelcomeSeen } from './onboarding/welcomeSeen'
import { useI18n } from './i18n/useI18n'
import { useReminderNotifications } from './reminders/useReminderNotifications'

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('home')
  useReminderNotifications()
  const { t } = useI18n()
  const [welcomed, setWelcomed] = useState(hasSeenWelcome)
  const [checkSigns, setCheckSigns] = useState(false)
  const [knowTarget, setKnowTarget] = useState<KnowTarget>()
  const openKnow = (target?: KnowTarget) => {
    setKnowTarget(target)
    setActiveSection('know')
  }
  const openCheck = () => {
    setCheckSigns(true)
    setActiveSection('ask')
  }
  const select = (section: NavSection) => {
    setCheckSigns(false)
    setKnowTarget(undefined)
    setActiveSection(section)
  }

  const showWelcome = (show: boolean) => {
    setWelcomeSeen(!show)
    setWelcomed(!show)
    setActiveSection('home')
  }

  if (!welcomed) return <WelcomePage onDone={() => showWelcome(false)} />

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">{t('shell.skip')}</a>
      <AppHeader
        onLogoClick={() => select('home')}
        onOpenMore={() => setActiveSection('more')}
        moreActive={activeSection === 'more'}
      />

      <main className="app-content" id="main-content">
        {activeSection === 'home' ? (
          <HomePage onSelectSection={select} onOpenKnow={openKnow} onCheckSigns={openCheck} />
        ) : activeSection === 'know' ? (
          <KnowPage target={knowTarget} />
        ) : activeSection === 'watch' ? (
          <WatchPage onCheckSigns={openCheck} />
        ) : activeSection === 'act' ? (
          <ActPage onCheckSigns={openCheck} />
        ) : activeSection === 'ask' ? (
          <AskPage startWithCheck={checkSigns} onFindVet={() => select('act')} />
        ) : (
          <MorePage onShowWelcome={() => showWelcome(true)} />
        )}
      </main>

      <BottomNav
        activeSection={activeSection}
        onSelectSection={select}
      />
    </div>
  )
}

export default App
