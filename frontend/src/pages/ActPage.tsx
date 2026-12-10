import { ClaimPanel } from '../components/ClaimPanel'
import { AgentRunViewer } from '../components/AgentRunViewer'
import { SimulatedBadge } from '../components/SimulatedBadge'
import { useState } from 'react'
import { useLiveRecords } from '../data/useLiveRecords'
import { SignInPanel } from '../components/SignInPanel'
import { ApprovalsPanel } from '../components/ApprovalsPanel'
import { VetMap } from '../components/VetMap'
import { CaseSummaryPanel } from '../components/CaseSummaryPanel'
import { useI18n } from '../i18n/useI18n'
import { findNearbyVets, type NearbyResult } from '../vets/nearbyVets'

type Status = 'idle' | 'locating' | 'searching' | 'done' | 'denied' | 'unsupported' | 'error'

export function ActPage() {
  const { t } = useI18n()
  const [consent, setConsent] = useState(false)
  const [status, setStatus] = useState<Status>('idle')
  const [result, setResult] = useState<NearbyResult | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const { summary, nameOf } = useLiveRecords()
  const [here, setHere] = useState<{ lat: number; lon: number } | null>(null)

  function search() {
    if (!consent) return
    if (!('geolocation' in navigator)) {
      setStatus('unsupported')
      return
    }
    setStatus('locating')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setStatus('searching')
        try {
          // Coordinates stay in memory for this screen only and are never saved.
          setHere({ lat: pos.coords.latitude, lon: pos.coords.longitude })
          setResult(await findNearbyVets(pos.coords.latitude, pos.coords.longitude, { radiusKm: 100 }))
          setStatus('done')
        } catch {
          setStatus('error')
        }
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

      {status === 'denied' ? <p role="alert" className="form-error">{t('act.denied')}</p> : null}
      {status === 'unsupported' ? <p role="alert" className="form-error">{t('act.unsupported')}</p> : null}
      {status === 'error' ? <p role="alert" className="form-error">{t('act.error')}</p> : null}

      {status === 'done' && result ? (
        <>
          {result.source === 'offline_cache' ? <p className="voice-note">{t('act.offlineList')}</p> : null}
          {here && result.vets.length > 0 ? <VetMap user={here} vets={result.vets} /> : null}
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
                  <button type="button" className="btn-primary vet-pick" onClick={() => setTarget(v.name)}>
                    {t('act.prepare', { name: v.name })}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
      {target ? <p role="status" className="vet-target">{t('act.to', { name: target })}{summary.attentionIds[0] ? ` · ${nameOf(summary.attentionIds[0])}` : ''}</p> : null}
      <CaseSummaryPanel location={here} shareLocation={consent} />
      <ClaimPanel />
      <SignInPanel />
      <ApprovalsPanel />
      <AgentRunViewer />
    </section>
  )
}
