import { useState } from 'react'
import { CaseTimeline } from '../components/CaseTimeline'
import { NotificationCentre } from '../components/NotificationCentre'
import type { NavSection } from '../components/AppHeader'
import type { KnowTarget } from './KnowPage'
import { AnimalPhoto } from '../components/AnimalPhoto'
import { Icon, type IconName } from '../components/Icon'
import { StatusBadge } from '../components/StatusBadge'
import { useAnimalPhotos } from '../data/useAnimalPhotos'
import { useStatusNote } from '../data/useStatusNote'
import { useLiveRecords } from '../data/useLiveRecords'
import { useI18n } from '../i18n/useI18n'

interface HomePageProps {
  onSelectSection: (section: NavSection) => void
  onOpenKnow: (target?: KnowTarget) => void
  onCheckSigns: () => void
}

/** Overview: what the household has, what needs a look today, and quick actions. */
export function HomePage({ onSelectSection, onOpenKnow, onCheckSigns }: HomePageProps) {
  const { t, bcp47 } = useI18n()
  const { animals, cases, events, vaccinations, reminders, summary, nameOf } = useLiveRecords()
  const photos = useAnimalPhotos()
  const [caseId, setCaseId] = useState('')
  const [changes, setChanges] = useState(0)
  const hasOpenCase = cases.some((c) => c.status !== 'closed' && c.status !== 'resolved')
  const note = useStatusNote()
  const attention = summary.attentionIds
  const names = attention.map(nameOf).filter(Boolean).slice(0, 2).join(' & ')
  const called = (id: string) => nameOf(id) || t('know.unnamed')
  const day = (iso: string) =>
    new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(bcp47, { day: 'numeric', month: 'short' })
  const speciesName = (s: string) => (s === 'buffalo' ? t('know.buffalo') : s === 'cattle' ? t('know.cow') : s)

  const upcoming = reminders
    .filter((r) => r.kind === 'vaccination_due')
    .sort((a, b) => a.days_until - b.days_until)
    .slice(0, 4)
  const ids = new Set(animals.map((a) => a.animal_id))
  const activity: Array<{ id: string; at: string; icon: IconName; text: string }> = [
    ...animals.map((a) => ({
      id: a.animal_id, at: a.created_at, icon: 'paw' as const, text: t('home.didAnimal', { name: called(a.animal_id) }),
    })),
    ...cases.filter((c) => ids.has(c.animal_id)).map((c) => ({
      id: c.case_id, at: c.created_at, icon: 'vet' as const, text: t('home.didCase', { name: called(c.animal_id) }),
    })),
    ...events.filter((e) => e.event_type !== 'follow_up').map((e) => ({
      id: e.record_id, at: e.created_at, icon: 'health' as const, text: t('home.didEvent', { name: called(e.animal_id) }),
    })),
    ...vaccinations.map((v) => ({
      id: v.record_id, at: v.created_at, icon: 'syringe' as const,
      text: t('home.didVacc', { name: called(v.animal_id), vaccine: v.vaccine_name }),
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5)

  const actions: Array<{ icon: IconName; tone: string; title: string; text: string; go: () => void }> = [
    { icon: 'scan', tone: 'sage', title: t('home.qIdentify'), text: t('home.qIdentifySub'), go: () => onOpenKnow({ to: 'photo' }) },
    { icon: 'plus', tone: 'amber', title: t('home.addAnimal'), text: t('home.qAddSub'), go: () => onOpenKnow({ to: 'add' }) },
    { icon: 'health', tone: 'red', title: t('home.emerg'), text: t('home.emergSub'), go: onCheckSigns },
    { icon: 'pin', tone: 'blue', title: t('home.qVet'), text: t('home.qVetSub'), go: () => onSelectSection('act') },
    { icon: 'list', tone: 'plain', title: t('home.qRecords'), text: t('home.qRecordsSub'), go: () => onSelectSection('watch') },
  ]

  return (
    <section className="home-section" aria-labelledby="home-heading">
      <header className="home-head">
        <p className="home-hello">{t('home.hello')}</p>
        <h1 id="home-heading">{t('home.hero')}</h1>
        <p className="page-sub">{t('home.heroSub')}</p>
      </header>


      {hasOpenCase ? (
        <div className="stack">
          <CaseTimeline caseId={caseId} onPick={setCaseId} refreshKey={changes} onChange={() => setChanges((n) => n + 1)} />
          <p className="tl-answer">
            <button type="button" className="btn-primary" onClick={() => onSelectSection('act')}>{t('tl.askVet')}</button>
            <button type="button" onClick={() => onSelectSection('more')}>{t('tl.vehicle')}</button>
          </p>
        </div>
      ) : null}

      <div className="voice-banner">
        <div>
          <p className="voice-eyebrow">{t('home.voiceTag')}</p>
          <h2>{t('home.voiceTitle')}</h2>
          <p>{t('home.voiceText')}</p>
        </div>
        <button type="button" className="talk-button" onClick={() => onSelectSection('ask')}>
          <span className="talk-mic"><Icon name="mic" size={28} /></span>
          {t('home.talk')}
          <Icon name="chevron" size={20} />
        </button>
      </div>

      <div className="metrics">
        <button type="button" className="metric" onClick={() => onOpenKnow()}>
          <span className="tile tile--sage"><Icon name="paw" size={20} /></span>
          <span className="metric-value">{summary.total}</span>
          <span className="metric-label">{t('home.mTotal')}</span>
          <span className="metric-sub">{t('home.mSplit', { c: summary.cattle, b: summary.buffalo })}</span>
        </button>
        <button type="button" className="metric" onClick={() => onOpenKnow()}>
          <span className="tile tile--amber"><Icon name="alert" size={20} /></span>
          <span className="metric-value">{attention.length}</span>
          <span className="metric-label">{t('home.mAttention')}</span>
          <span className="metric-sub">{names || t('home.mAllWell')}</span>
        </button>
        <button type="button" className="metric" onClick={() => onSelectSection('watch')}>
          <span className="tile tile--blue"><Icon name="syringe" size={20} /></span>
          <span className="metric-value">{summary.vaccinesNeeded}</span>
          <span className="metric-label">{t('home.mVacc')}</span>
          <span className="metric-sub">
            {summary.vaccinesOverdue > 0 ? t('home.mOverdue', { n: summary.vaccinesOverdue }) : t('home.mNoneOverdue')}
          </span>
        </button>
        <button type="button" className="metric" onClick={() => onSelectSection('act')}>
          <span className="tile tile--red"><Icon name="vet" size={20} /></span>
          <span className="metric-value">{summary.activeCases}</span>
          <span className="metric-label">{t('home.mCases')}</span>
          <span className="metric-sub">{summary.activeCases > 0 ? t('home.mOpen') : t('home.mNoneOpen')}</span>
        </button>
      </div>

      {attention.length > 0 ? (
        <div className="notice-card">
          <div className="card-head">
            <h2>{t('home.today')}</h2>
            <button type="button" className="link-button" onClick={() => onSelectSection('watch')}>{t('home.viewAll')}</button>
          </div>
          <ul className="attn-list">
            {attention.map((id) => (
              <li key={id} className="attn">
                <strong>{called(id)}</strong>
                <span>{note(summary.byAnimal.get(id))}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="stack">
        <h2>{t('home.what')}</h2>
        <div className="actions-grid">
          {actions.map((a) => (
            <button key={a.title} type="button" className="action-card" onClick={a.go}>
              <span className={`tile tile--${a.tone}`}><Icon name={a.icon} size={24} /></span>
              <span>
                <strong>{a.title}</strong>
                <span className="muted">{a.text}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {animals.length > 0 ? (
        <div className="stack">
          <div className="card-head">
            <h2>{t('home.livestock')}</h2>
            <button type="button" className="link-button" onClick={() => onOpenKnow()}>{t('home.viewAll')}</button>
          </div>
          <div className="herd">
            {animals.map((a) => {
              const s = summary.byAnimal.get(a.animal_id)
              return (
                <button key={a.animal_id} type="button" className="herd-card" onClick={() => onOpenKnow({ to: 'animal', id: a.animal_id })}>
                  <AnimalPhoto url={photos.get(a.animal_id)} species={a.species} id={a.animal_id} breed={a.breed} tag={a.gov_tag_id} />
                  {s && s.status !== 'healthy' ? <StatusBadge status={s.status} /> : null}
                  <span className="herd-name">
                    <strong>{called(a.animal_id)}</strong>
                    <span>{speciesName(a.species)}{a.breed ? ` · ${a.breed}` : ''}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      <div className="two-up">
        <div className="card">
          <div className="card-head">
            <h2>{t('home.upcoming')}</h2>
            <button type="button" className="link-button" onClick={() => onSelectSection('watch')}>{t('home.calendar')}</button>
          </div>
          {upcoming.length === 0 ? <p className="muted">{t('home.noUpcoming')}</p> : (
            <ul className="rows">
              {upcoming.map((r) => (
                <li key={r.id}>
                  <span className="tile tile--sage"><Icon name="syringe" size={20} /></span>
                  <span className="row-main">
                    <strong>{r.detail} · {called(r.animal_id)}</strong>
                    <span className="muted">{day(r.due_on)}</span>
                  </span>
                  <span className={`pill pill--${r.status}`}>
                    {r.status === 'overdue' ? t('home.late') : r.status === 'due_soon' ? t('home.soon') : t('home.planned')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h2>{t('home.recent')}</h2></div>
          {activity.length === 0 ? <p className="muted">{t('home.noRecent')}</p> : (
            <ul className="rows">
              {activity.map((item) => (
                <li key={item.id}>
                  <span className="tile tile--plain"><Icon name={item.icon} size={18} /></span>
                  <span className="row-main">
                    <span>{item.text}</span>
                    <span className="muted">{day(item.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <NotificationCentre />
    </section>
  )
}
