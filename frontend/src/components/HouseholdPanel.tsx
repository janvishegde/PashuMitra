import { useEffect, useState, useSyncExternalStore } from 'react'
import { getActiveHouseholdId, setActiveHouseholdId } from '../animals/activeHousehold'
import { authStore } from '../auth/authStore'
import { pullHouseholdRecords } from '../offline/sync/recordsPull'
import { createApiClient } from '../services/apiClient'

interface Mine { household_id: string; role: string }
interface Member { user_id: string; phone: string; display_name: string | null; role: string }

const ROLE_TEXT: Record<string, string> = {
  owner: 'owner',
  member: 'family member',
  paravet: 'paravet (assisted entry)',
}

/**
 * Households you belong to, which one this phone is working on, and (for owners) who else has
 * access. PROVISIONAL role design (MV-11.2): a paravet sees nothing until the owner also turns
 * on "Allow a helper to enter data for me" under Your consent.
 */
export function HouseholdPanel() {
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [mine, setMine] = useState<Mine[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<'member' | 'paravet'>('member')
  const [msg, setMsg] = useState<string | null>(null)

  const api = createApiClient({ token: auth.token })
  const activeRole = mine.find((m) => m.household_id === active)?.role

  const [refresh, setRefresh] = useState(0) // bump to reload after a change

  useEffect(() => {
    if (!auth.token) return
    let live = true
    createApiClient({ token: auth.token })
      .getJson<Mine[]>('/api/v1/auth/households')
      .then(async (list) => {
        const current = await getActiveHouseholdId()
        if (!live) return
        setMine(list)
        setActive(current && list.some((h) => h.household_id === current) ? current : (list[0]?.household_id ?? null))
      })
      .catch(() => live && setMsg('Could not load your households. Check the internet.'))
    return () => { live = false }
  }, [auth.token])

  useEffect(() => {
    if (!auth.token || !active || activeRole !== 'owner') return
    let live = true
    createApiClient({ token: auth.token })
      .getJson<Member[]>(`/api/v1/households/${active}/members`)
      .then((list) => live && setMembers(list))
      .catch(() => live && setMembers([]))
    return () => { live = false }
  }, [auth.token, active, activeRole, refresh])

  async function switchTo(id: string) {
    await setActiveHouseholdId(id)
    setActive(id)
    setMsg('Switching… downloading this household’s records.')
    const r = await pullHouseholdRecords(id, { full: true })
    setMsg(r.outcome === 'failed' ? 'Switched. Could not download records now; they will come when online.' : `Switched. ${r.applied} record(s) downloaded.`)
  }

  async function add() {
    if (!active) return
    setMsg(null)
    try {
      await api.postJson(`/api/v1/households/${active}/members`, { phone: phone.trim(), role })
      setPhone('')
      setMsg(role === 'paravet'
        ? 'Added. A paravet sees nothing until you also turn on "Allow a helper (paravet) to enter data for me" under Your consent.'
        : 'Added.')
      setRefresh((n) => n + 1)
    } catch (e) {
      const status = (e as { status?: number | null }).status
      setMsg(status === 400 ? 'Could not add. That person must have signed in once, and cannot be the owner.' : 'Could not add. Only the owner can, and you must be online.')
    }
  }

  async function remove(userId: string) {
    setMsg(null)
    try {
      await api.deleteRequest(`/api/v1/households/${active}/members/${userId}`)
      setRefresh((n) => n + 1)
    } catch {
      setMsg('Could not remove this person.')
    }
  }

  if (!auth.token) return null
  return (
    <section aria-labelledby="household-heading" className="settings-panel">
      <h2 id="household-heading">Households and helpers</h2>
      <p role="note">Roles are a first draft and have not been reviewed with real families.</p>
      {mine.length === 0 ? <p>You are not the owner or member of any household yet. Use “Make me the owner” on the ACT page.</p> : (
        <label>Working on household{' '}
          <select value={active ?? ''} onChange={(e) => void switchTo(e.target.value)}>
            {mine.map((h) => (
              <option key={h.household_id} value={h.household_id}>
                {h.household_id.slice(0, 8)} — {ROLE_TEXT[h.role] ?? h.role}
              </option>
            ))}
          </select>
        </label>
      )}
      {activeRole === 'owner' ? (
        <>
          <h3>Who has access</h3>
          <ul>
            {members.map((m) => (
              <li key={m.user_id}>
                {m.display_name || m.phone} — {ROLE_TEXT[m.role] ?? m.role}{' '}
                {m.role !== 'owner' ? <button type="button" onClick={() => void remove(m.user_id)}>Remove {m.display_name || m.phone}</button> : null}
              </li>
            ))}
          </ul>
          <label>Phone number of the person to add <input value={phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} /></label>{' '}
          <label>Role{' '}
            <select value={role} onChange={(e) => setRole(e.target.value as 'member' | 'paravet')}>
              <option value="member">Family member</option>
              <option value="paravet">Paravet (assisted entry)</option>
            </select>
          </label>{' '}
          <button type="button" disabled={!phone.trim()} onClick={() => void add()}>Add person</button>
        </>
      ) : null}
      {msg ? <p role="status">{msg}</p> : null}
    </section>
  )
}
