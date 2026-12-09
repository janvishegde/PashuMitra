import { useEffect, useState, useSyncExternalStore } from 'react'
import { getActiveHouseholdId, setActiveHouseholdId } from '../animals/activeHousehold'
import { authStore } from '../auth/authStore'
import { pullHouseholdRecords } from '../offline/sync/recordsPull'
import { createApiClient } from '../services/apiClient'
import { useI18n } from '../i18n/useI18n'
import type { StringKey } from '../i18n/i18n'

interface Mine { household_id: string; role: string }
interface Member { user_id: string; phone: string; display_name: string | null; role: string }

const ROLE_KEY: Record<string, StringKey> = {
  owner: 'hh.role.owner',
  member: 'hh.role.member',
  paravet: 'hh.role.paravet',
}

/**
 * Households you belong to, which one this phone is working on, and (for owners) who else has
 * access. PROVISIONAL role design (MV-11.2): a paravet sees nothing until the owner also turns
 * on "Allow a helper to enter data for me" under Your consent.
 */
export function HouseholdPanel() {
  const { t } = useI18n()
  const roleText = (r: string) => (ROLE_KEY[r] ? t(ROLE_KEY[r]) : r)
  const auth = useSyncExternalStore(authStore.subscribe, authStore.getState)
  const [mine, setMine] = useState<Mine[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<'member' | 'paravet'>('member')
  const [msg, setMsg] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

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
      .catch(() => live && setLoadFailed(true))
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
    setMsg(t('hh.switching'))
    const r = await pullHouseholdRecords(id, { full: true })
    setMsg(r.outcome === 'failed' ? t('hh.switchedFail') : t('hh.switched', { n: r.applied }))
  }

  async function add() {
    if (!active) return
    setMsg(null)
    try {
      await api.postJson(`/api/v1/households/${active}/members`, { phone: phone.trim(), role })
      setPhone('')
      setMsg(role === 'paravet' ? t('hh.addedParavet') : t('hh.added'))
      setRefresh((n) => n + 1)
    } catch (e) {
      const status = (e as { status?: number | null }).status
      setMsg(status === 400 ? t('hh.add400') : t('hh.addFail'))
    }
  }

  async function remove(userId: string) {
    setMsg(null)
    try {
      await api.deleteRequest(`/api/v1/households/${active}/members/${userId}`)
      setRefresh((n) => n + 1)
    } catch {
      setMsg(t('hh.removeFail'))
    }
  }

  if (!auth.token) return null
  return (
    <section aria-labelledby="household-heading" className="settings-panel">
      <h2 id="household-heading">{t('hh.title')}</h2>
      <p role="note">{t('hh.draft')}</p>
      {mine.length === 0 ? <p>{t('hh.none')}</p> : (
        <label>{t('hh.working')}{' '}
          <select value={active ?? ''} onChange={(e) => void switchTo(e.target.value)}>
            {mine.map((h) => (
              <option key={h.household_id} value={h.household_id}>
                {h.household_id.slice(0, 8)} — {roleText(h.role)}
              </option>
            ))}
          </select>
        </label>
      )}
      {activeRole === 'owner' ? (
        <>
          <h3>{t('hh.who')}</h3>
          <ul>
            {members.map((m) => (
              <li key={m.user_id}>
                {m.display_name || m.phone} — {roleText(m.role)}{' '}
                {m.role !== 'owner' ? <button type="button" onClick={() => void remove(m.user_id)}>{t('hh.remove', { name: m.display_name || m.phone })}</button> : null}
              </li>
            ))}
          </ul>
          <label>{t('hh.phone')} <input value={phone} inputMode="tel" onChange={(e) => setPhone(e.target.value)} /></label>{' '}
          <label>{t('hh.roleLabel')}{' '}
            <select value={role} onChange={(e) => setRole(e.target.value as 'member' | 'paravet')}>
              <option value="member">{t('hh.roleMember')}</option>
              <option value="paravet">{t('hh.roleParavet')}</option>
            </select>
          </label>{' '}
          <button type="button" disabled={!phone.trim()} onClick={() => void add()}>{t('hh.add')}</button>
        </>
      ) : null}
      {loadFailed ? <p role="status">{t('hh.loadFail')}</p> : null}
      {msg ? <p role="status">{msg}</p> : null}
    </section>
  )
}
