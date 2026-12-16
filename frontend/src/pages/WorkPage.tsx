import { AdminPanel } from '../components/AdminPanel'
import { CoopPanel } from '../components/CoopPanel'
import { DriverPanel } from '../components/DriverPanel'
import { OperatorPanel } from '../components/OperatorPanel'
import { SupplierPanel } from '../components/SupplierPanel'
import { VetInboxPanel } from '../components/VetInboxPanel'
import { useI18n } from '../i18n/useI18n'
import { useRoles } from '../roles/useRoles'
import type { StringKey } from '../i18n/i18n'
import type { View } from '../roles/views'

/** The tools of a working role, shown on its Home: only what that role is for. */
export function WorkPage({ view }: { view: Exclude<View, 'household'> }) {
  const { t } = useI18n()
  const { has } = useRoles()
  return (
    <section className="more-page work-page" aria-label={t(`role.${view}` as StringKey)}>
      {view === 'driver' ? <DriverPanel /> : null}
      {view === 'vet' ? <VetInboxPanel /> : null}
      {view === 'supplier' ? <SupplierPanel /> : null}
      {view === 'admin' ? (
        <>
          <OperatorPanel />
          {has('cooperative_staff') ? <CoopPanel /> : null}
          {has('admin') ? <AdminPanel /> : null}
        </>
      ) : null}
    </section>
  )
}
