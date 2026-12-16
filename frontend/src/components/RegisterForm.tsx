import { useState, type FormEvent } from 'react'
import { animalService } from '../animals/animalService'
import { authStore } from '../auth/authStore'
import { useI18n } from '../i18n/useI18n'

/** The details asked the first time someone signs in. */
export function RegisterForm({ farmer }: { farmer: boolean }) {
  const { t, lang } = useI18n()
  const [f, setF] = useState({ name: '', village: '', taluk: '', district: '', pin: '', count: '' })
  const [mine, setMine] = useState(true)
  const [consent, setConsent] = useState(false)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const field = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [key]: e.target.value }),
  })

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setFailed(false)
    try {
      if (farmer && mine) {
        await authStore.claimHousehold(await animalService.getHouseholdId())
      }
      await authStore.register({
        display_name: f.name.trim(),
        village: f.village.trim(),
        taluk: f.taluk.trim(),
        district: f.district.trim(),
        ...(f.pin ? { pin_code: f.pin } : {}),
        ...(farmer && f.count ? { animals_count: Number(f.count) } : {}),
        language: lang,
        consent,
      })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="register-form" onSubmit={(e) => void save(e)} aria-labelledby="register-heading">
      <h2 id="register-heading">{t('reg.title')}</h2>
      <label>{t('reg.name')}<input required maxLength={80} autoComplete="name" {...field('name')} /></label>
      <div className="register-row">
        <label>{t('reg.village')}<input required maxLength={80} {...field('village')} /></label>
        <label>{t('reg.taluk')}<input maxLength={80} {...field('taluk')} /></label>
      </div>
      <div className="register-row">
        <label>{t('reg.district')}<input required maxLength={80} {...field('district')} /></label>
        <label>{t('reg.pin')}<input inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} {...field('pin')} /></label>
      </div>
      {farmer ? (
        <>
          <label>{t('reg.count')}<input type="number" min={0} max={10000} {...field('count')} /></label>
          <label className="check-row"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />{t('reg.mine')}</label>
        </>
      ) : null}
      <label className="check-row"><input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t('reg.consent')}</label>
      {failed ? <p role="alert" className="form-error">{t('auth.failed')}</p> : null}
      <button type="submit" className="btn-primary" disabled={busy}>{t('reg.save')}</button>
    </form>
  )
}
