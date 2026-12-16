import { AdminPanel } from '../components/AdminPanel'
import { CoopPanel } from '../components/CoopPanel'
import { InsurerPanel } from '../components/InsurerPanel'
import { DriverPanel } from '../components/DriverPanel'
import { OperatorPanel } from '../components/OperatorPanel'
import { SupplierPanel } from '../components/SupplierPanel'
import { VetInboxPanel } from '../components/VetInboxPanel'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'
import type { View } from '../roles/views'

/** The one screen of a working role: only what that role is for. */
export function WorkPage({ view }: { view: Exclude<View, 'household'> }) {
  const { t } = useI18n()
  return (
    <section className="more-page" aria-labelledby="work-heading">
      <h1 id="work-heading">{t(`role.${view}` as StringKey)}</h1>
      {view === 'driver' ? <DriverPanel /> : null}
      {view === 'vet' ? <VetInboxPanel /> : null}
      {view === 'supplier' ? <SupplierPanel /> : null}
      {view === 'cooperative_staff' ? <CoopPanel /> : null}
      {view === 'operator' ? <OperatorPanel /> : null}
      {view === 'admin' ? <AdminPanel /> : null}
      {view === 'insurer' ? <InsurerPanel /> : null}
    </section>
  )
}
