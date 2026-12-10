import { useEffect, useRef, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { askService, QuestionError } from '../ask/askService'
import { useI18n } from '../i18n/useI18n'
import { db } from '../offline/db'
import type { QuestionRecord } from '../offline/types'
import type { StringKey } from '../i18n/i18n'
import { VoiceInput } from './VoiceInput'

const CHECKLIST: ReadonlyArray<StringKey> = ['ask.q1', 'ask.q2', 'ask.q3']
type Answer = 'yes' | 'no' | 'unsure'

/**
 * "Ask PashuMitra": a chat for general livestock-care questions (voice or typed) beside an
 * emergency warning checklist. A "Yes" or "Not sure" only ever advises calling a vet.
 */
export function AskPanel({ onFindVet }: { onFindVet?: () => void }) {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [rows, setRows] = useState<QuestionRecord[]>([])
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [checks, setChecks] = useState<Record<number, Answer>>({})
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const sub = liveQuery(() => db.questions.toArray()).subscribe({
      next: (r) => setRows([...r].sort((a, b) => a.created_at.localeCompare(b.created_at))),
      error: () => {},
    })
    void askService.answerPending()
    const retry = () => void askService.answerPending()
    window.addEventListener('online', retry)
    return () => {
      sub.unsubscribe()
      window.removeEventListener('online', retry)
    }
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [rows.length])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setErrorKey(null)
    setBusy(true)
    try {
      await askService.ask(text)
      setText('')
    } catch (e) {
      setErrorKey(e instanceof QuestionError ? `ask.${e.code}` : 'ask.failed')
    } finally {
      setBusy(false)
    }
  }

  const urgent = Object.values(checks).some((a) => a === 'yes' || a === 'unsure')
  const answerLabel: Record<Answer, StringKey> = { yes: 'ask.yes', no: 'ask.no', unsure: 'ask.notSure' }

  return (
    <section aria-labelledby="ask-heading" className="ask-panel">
      <h2 id="ask-heading" className="ask-heading">{t('ask.title')}</h2>
      <p role="note" className="ask-notice">
        <span aria-hidden="true">ℹ️ </span>{t('ask.note')}
      </p>
      <div className="ask-grid">
        <div className="ask-card">
          <div className="ask-card-head">
            <h3>{t('ask.conversation')}</h3>
            <span className={`mic-badge${listening ? ' mic-badge--on' : ''}`} role="status">
              <span aria-hidden="true">{listening ? '🎙️' : '🎤'} </span>
              {listening ? t('voice.listening') : t('ask.micReady')}
            </span>
          </div>
          <ul className="chat" aria-label={t('ask.conversation')}>
            {rows.length === 0 ? <li className="chat-empty">{t('ask.empty')}</li> : null}
            {rows.map((q) => (
              <li key={q.question_id} className="chat-pair">
                <p className="bubble bubble--user">{q.text}</p>
                {q.status === 'pending' || !q.answer ? (
                  <p role="status" className="bubble bubble--bot">{t('ask.saved')}</p>
                ) : (
                  <div className="bubble bubble--bot">
                    <p className="bubble-label"><span aria-hidden="true">🐄 </span>{t('ask.guidance')}</p>
                    <p>{q.answer.answer}</p>
                    {q.answer.citations.length > 0 ? (
                      <ul className="citations">
                        {q.answer.citations.map((c) => (
                          <li key={c.marker}>
                            [{c.marker}] {c.source_title} — {c.publisher}
                            {c.version ? ` (${c.version})` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <small>{q.answer.uncertainty}</small>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div ref={endRef} />
          <form onSubmit={onSubmit} className="chat-form">
            <label className="visually-hidden" htmlFor="ask-input">{t('ask.label')}</label>
            <div className="chat-row">
              <input
                id="ask-input"
                value={text}
                maxLength={1000}
                placeholder={t('ask.placeholder')}
                onChange={(e) => setText(e.target.value)}
              />
              <button type="submit" disabled={busy}>{t('ask.send')}</button>
            </div>
            <VoiceInput
              onListening={setListening}
              onTranscript={(spoken) => setText((old) => (old.trim() ? `${old.trim()} ${spoken}` : spoken))}
            />
            {errorKey ? <p role="alert" className="form-error">{t(errorKey as never)}</p> : null}
          </form>
        </div>

        <div className="ask-card ask-card--warn">
          <h3><span aria-hidden="true">🚨 </span>{t('ask.checklistTitle')}</h3>
          <p className="muted">{t('ask.checklistHint')}</p>
          {CHECKLIST.map((q, i) => (
            <fieldset key={q} className="check-q">
              <legend>{i + 1}. {t(q)}</legend>
              <div className="check-opts">
                {(['yes', 'no', 'unsure'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={checks[i] === a}
                    className={`check-opt check-opt--${a}${checks[i] === a ? ' is-on' : ''}`}
                    onClick={() => setChecks((c) => ({ ...c, [i]: a }))}
                  >
                    {t(answerLabel[a])}
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          {urgent ? (
            <div role="alert" className="escalation">
              <p><strong><span aria-hidden="true">⚠️ </span>{t('ask.escalateTitle')}</strong></p>
              <p>{t('ask.escalateBody')}</p>
              {onFindVet ? (
                <button type="button" onClick={onFindVet}>{t('ask.findVet')}</button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}
