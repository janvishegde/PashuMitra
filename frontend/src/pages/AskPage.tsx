import { useState } from 'react'
import { AskPanel } from '../components/AskPanel'
import { TriagePanel } from '../components/TriagePanel'
import { useI18n } from '../i18n/useI18n'

/** "Ask PashuMitra": voice and chat for care questions, and the emergency check. */
export function AskPage({ onFindVet, startWithCheck = false }: { onFindVet: () => void; startWithCheck?: boolean }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'chat' | 'emergency'>(startWithCheck ? 'emergency' : 'chat')
  return (
    <section className="ask-page" aria-labelledby="ask-page-heading">
      <p className="page-eyebrow">{t('nav.ask')} · {t('nav.ask.hint')}</p>
      <h1 id="ask-page-heading">{t('ask.pageTitle')}</h1>
      <p role="note" className="ask-notice">
        <span aria-hidden="true">ℹ️ </span>{t('ask.note')}
      </p>
      <div className="seg" role="group" aria-label={t('ask.pageTitle')}>
        <button type="button" aria-pressed={tab === 'chat'} className={tab === 'chat' ? 'is-on' : ''} onClick={() => setTab('chat')}>
          {t('ask.tabChat')}
        </button>
        <button type="button" aria-pressed={tab === 'emergency'} className={tab === 'emergency' ? 'is-on is-warn' : 'is-warn'} onClick={() => setTab('emergency')}>
          {t('ask.tabEmerg')}
        </button>
      </div>
      {tab === 'chat' ? <AskPanel /> : <TriagePanel onFindVet={onFindVet} />}
    </section>
  )
}
