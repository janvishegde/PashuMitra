import { useState, useSyncExternalStore } from 'react'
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
import { LoginPage } from './pages/LoginPage'
import { WorkPage } from './pages/WorkPage'
import { AboutPage } from './pages/AboutPage'
import { RoleHomePage } from './pages/RoleHomePage'
import { authStore } from './auth/authStore'
import { useRoles } from './roles/useRoles'
import { pickView, readView, viewsFor, writeView, type View } from './roles/views'
import { OffersPanel } from './components/OffersPanel'
import { useLiveRecords } from './data/useLiveRecords'
import { isUrgentOpen } from './offers/offersLogic'

const SKIP_KEY = 'pm.loginSkipped'
function loginSkipped(): boolean {
  try {
    return localStorage.getItem(SKIP_KEY) === '1'
  } catch {
    return false
  }
}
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
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const { roles } = useRoles()
  const [loginOpen, setLoginOpen] = useState(() => !authStore.getToken() && !loginSkipped())
  const [lastToken, setLastToken] = useState(auth.token)
  if (auth.token !== lastToken) {
    setLastToken(auth.token)
    if (!auth.token) setLoginOpen(true) // signing out returns to the login page
  }
  const [chosenView, setChosenView] = useState(readView)
  const views = viewsFor(roles)
  const view = pickView(roles, chosenView)
  const changeView = (next: View) => {
    writeView(next)
    setChosenView(next)
    setActiveSection('home')
  }
  const leaveLogin = (skipped: boolean) => {
    try {
      if (skipped) localStorage.setItem(SKIP_KEY, '1')
    } catch {
      // asked again next time
    }
    setChosenView(readView())
    setActiveSection('home')
    setLoginOpen(false)
    setJustLoggedIn(!skipped)
  }
  const { cases } = useLiveRecords()
  const [justLoggedIn, setJustLoggedIn] = useState(false)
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

  if (loginOpen) return <LoginPage onDone={leaveLogin} />

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">{t('shell.skip')}</a>
      <AppHeader
        onLogoClick={() => select('home')}
        onOpenMore={() => setActiveSection('more')}
        moreActive={activeSection === 'more'}
        view={view}
        signedIn={Boolean(auth.token)}
        onLogin={() => setLoginOpen(true)}
        onLogout={() => {
          setJustLoggedIn(false)
          authStore.signOut()
        }}
        views={views}
        onChangeView={changeView}
      />

      <main className="app-content" id="main-content">
        {activeSection === 'about' ? (
          <AboutPage />
        ) : view !== 'household' && activeSection === 'work' ? (
          <WorkPage view={view} />
        ) : view !== 'household' && activeSection !== 'more' ? (
          <RoleHomePage key={view} view={view} onOpenWork={() => setActiveSection('work')} />
        ) : activeSection === 'home' ? (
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
          <MorePage household={view === 'household'} onShowWelcome={() => showWelcome(true)} />
        )}
      </main>

      {justLoggedIn || (view === 'household' && (activeSection === 'home' || activeSection === 'know')) ? (
        <OffersPanel
          openCase={cases.some(isUrgentOpen)}
          justLoggedIn={justLoggedIn}
          onClose={() => setJustLoggedIn(false)}
        />
      ) : null}

      <BottomNav
        work={view === 'household' ? undefined : view}
        activeSection={activeSection}
        onSelectSection={select}
      />
    </div>
  )
}

export default App
