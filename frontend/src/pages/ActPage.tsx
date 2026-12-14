import { ClaimPanel } from '../components/ClaimPanel'
import { CaseTimeline } from '../components/CaseTimeline'
import { VetProfile } from '../components/VetProfile'
import { SimulatedBadge } from '../components/SimulatedBadge'
import { useState } from 'react'
import { SignInPanel } from '../components/SignInPanel'
import { ApprovalsPanel } from '../components/ApprovalsPanel'
import { VetMap } from '../components/VetMap'
import { CaseSummaryPanel } from '../components/CaseSummaryPanel'
import { useI18n } from '../i18n/useI18n'
import { DISTRICTS, type DistrictId } from '../vets/districts'
import { findNearbyVets, type NearbyResult } from '../vets/nearbyVets'

type Status = 'idle' | 'locating' | 'searching' | 'done' | 'denied' | 'unsupported' | 'error'

export function ActPage({ onCheckSigns }: { onCheckSigns?: () => void }) {
  const { t } = useI18n()
  const [consent, setConsent] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [result, setResult] = useState<NearbyResult | null>(null)
  const [openVet, setOpenVet] = useState<string | null>(null)
  const [district, setDistrict] = useState<DistrictId | ''>('')
  const [caseId, setCaseId] = useState('')
  const [version, setVersion] = useState(0)
  const changed = () => setVersion((n) => n + 1)
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null)

  async function show(lat: number, lon: number) {
    setStatus('searching')
    setOpenVet(null)
    try {
      // Coordinates stay in memory for this screen only and are never saved.
      setHere({ lat, lon })
      setResult(await findNearbyVets(lat, lon, { radiusKm: 100 }))
      setStatus('done')
    } catch {
      setStatus('error')
    }
  }

  function chooseDistrict(id: DistrictId | '') {
    setDistrict(id)
    const d = DISTRICTS.find((x) => x.id === id)
    if (d) void show(d.lat, d.lon)
  }

  function search() {
    if (!consent) return
    if (!('geolocation' in navigator)) {
      setStatus('unsupported')
      return
    }
    setStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDistrict('')
        void show(pos.coords.latitude, pos.coords.longitude)
      },
      (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error'),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
    )
  }

  const busy = status === 'locating' || status === 'searching'
  return (
    <section className="act-page" aria-labelledby="act-heading">
      <div className="page-head">
        <div>
          <p className="page-eyebrow">{t('nav.act')} · {t('nav.act.hint')}</p>
          <h1 id="act-heading">{t('act.title')}</h1>
        </div>
      </div>
      <p className="triage-notice" role="note">{t('act.simulated')}</p>

      <label className="consent-row">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        {t('act.consent')}
      </label>
      <button type="button" disabled={!consent || busy} onClick={search}>
        {busy ? t('act.searching') : t('act.find')}
      </button>
      <label className="district-pick">
        {t('act.orDistrict')}
        <select value={district} disabled={busy} onChange={(e) => chooseDistrict(e.target.value as DistrictId | '')}>
          <option value="">{t('act.choose')}</option>
          {DISTRICTS.map((d) => (
            <option key={d.id} value={d.id}>{t(`district.${d.id}`)}</option>
          ))}
        </select>
      </label>

      {status === 'denied' ? <p role="alert" className="form-error">{t('act.denied')}</p> : null}
      {status === 'unsupported' ? <p role="alert" className="form-error">{t('act.unsupported')}</p> : null}
      {status === 'error' ? <p role="alert" className="form-error">{t('act.error')}</p> : null}

      {status === 'done' && result ? (
        <>
          {result.source === 'offline_cache' ? <p className="voice-note">{t('act.offlineList')}</p> : null}
          {district ? <p className="voice-note">{t('act.fromDistrict', { d: t(`district.${district}`) })}</p> : null}
          {here && result.vets.length > 0 ? <VetMap user={here} vets={result.vets} centre={district ? t(`district.${district}`) : undefined} /> : null}
          {result.vets.length === 0 ? (
            <p>{t('act.none')}</p>
          ) : (
            <ul className="vet-list">
              {result.vets.map((v) => (
                <li key={v.vet_id} className="vet-card">
                  <span className="vet-avatar" aria-hidden="true">{v.name.replace(/^Dr\.?\s*/i, '').charAt(0)}</span>
                  <div className="vet-main">
                    <div className="vet-top">
                      <span className="pill pill--healthy">{v.role === 'paravet' ? t('act.paravet') : t('act.vet')}</span>
                      <span className="mono muted">{v.distance_km.toFixed(1)} km</span>
                    </div>
                    <h2 className="card-title">{v.name}</h2>
                    <SimulatedBadge show={Boolean(v.is_simulated)} />
                    <a href={`tel:${v.contact_phone}`}>{v.contact_phone}</a>
                  </div>
                  <button
                    type="button"
                    className="btn-primary vet-pick"
                    aria-expanded={openVet === v.vet_id}
                    onClick={() => setOpenVet(openVet === v.vet_id ? null : v.vet_id)}
                  >
                    {t(openVet === v.vet_id ? 'vet.hide' : 'vet.details', { name: v.name })}
                  </button>
                  {openVet === v.vet_id ? (
                    <VetProfile
                      vet={v}
                      position={here}
                      onCheckSigns={onCheckSigns}
                      onAsked={(id) => { setCaseId(id); changed() }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
      <ApprovalsPanel refreshKey={version} onDecided={changed} />
      <CaseTimeline caseId={caseId} onPick={setCaseId} refreshKey={version} onChange={changed} />
      <CaseSummaryPanel location={district ? null : here} shareLocation={consent} />
      <ClaimPanel />
      <SignInPanel />
    </section>
  )
}
