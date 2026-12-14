import { useI18n } from '../i18n/useI18n'

const PERMISSIONS = [
  { icon: '🎤', name: 'perm.mic', why: 'perm.mic.why' },
  { icon: '📷', name: 'perm.camera', why: 'perm.camera.why' },
  { icon: '📍', name: 'perm.location', why: 'perm.location.why' },
  { icon: '🔔', name: 'perm.notify', why: 'perm.notify.why' },
] as const

/** What the phone may ask for, and why, in plain words. Nothing is requested here. */
export function PermissionList() {
  const { t } = useI18n()
  return (
    <>
      <ul className="info-list">
        {PERMISSIONS.map((p) => (
          <li key={p.name}>
            <span aria-hidden="true">{p.icon}</span>
            <span>
              <strong>{t(p.name)}</strong> {t(p.why)}
            </span>
          </li>
        ))}
      </ul>
      <p>{t('perm.note')}</p>
    </>
  )
}
