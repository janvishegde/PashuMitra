import { ConsentPanel } from '../components/ConsentPanel'
import { CoopPanel } from '../components/CoopPanel'
import { CooperativeLinkPanel } from '../components/CooperativeLinkPanel'
import { DriverPanel } from '../components/DriverPanel'
import { HouseholdPanel } from '../components/HouseholdPanel'
import { OperatorPanel } from '../components/OperatorPanel'
import { PermissionList } from '../components/PermissionList'
import { RolesPanel } from '../components/RolesPanel'
import { SettingsPanel } from '../components/SettingsPanel'
import { SignInPanel } from '../components/SignInPanel'
import { SupplierContactsPanel } from '../components/SupplierContactsPanel'
import { SupplierPanel } from '../components/SupplierPanel'
import { TransportPanel } from '../components/TransportPanel'
import { VetInboxPanel } from '../components/VetInboxPanel'
import { useI18n } from '../i18n/useI18n'

const HELP = [
  ['help.q.add', 'help.a.add'],
  ['help.q.offline', 'help.a.offline'],
  ['help.q.sick', 'help.notVet'],
  ['help.q.sent', 'help.a.sent'],
] as const

/** Profile, household, privacy, help and About: everything that is not daily work. */
export function MorePage({ onShowWelcome }: { onShowWelcome: () => void }) {
  const { t } = useI18n()
  return (
    <section className="more-page" aria-labelledby="more-heading">
      <h1 id="more-heading">{t('more.title')}</h1>
      <SignInPanel />
      <RolesPanel />
      <VetInboxPanel />
      <OperatorPanel />
      <DriverPanel />
      <SupplierPanel />
      <HouseholdPanel />
      <TransportPanel />
      <SupplierContactsPanel />
      <CooperativeLinkPanel />
      <ConsentPanel />
      <SettingsPanel />
      <CoopPanel />

      <section className="card" aria-labelledby="help-heading">
        <h2 id="help-heading">{t('help.title')}</h2>
        {HELP.map(([q, a]) => (
          <details key={q}>
            <summary>{t(q)}</summary>
            <p>{t(a)}</p>
          </details>
        ))}
        <details>
          <summary>{t('welcome.perms')}</summary>
          <PermissionList />
        </details>
        <button type="button" onClick={onShowWelcome}>{t('help.again')}</button>
      </section>

      <section className="card" aria-labelledby="about-heading">
        <h2 id="about-heading">{t('about.title')}</h2>
        <p>{t('about.who')}</p>
        <p>{t('about.demo')}</p>
      </section>
    </section>
  )
}
