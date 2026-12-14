import { useEffect, useRef, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { askService, QuestionError } from '../ask/askService'
import { useI18n } from '../i18n/useI18n'
import { accessErrorKey } from '../services/accessErrors'
import { db } from '../offline/db'
import type { QuestionRecord } from '../offline/types'
import { VoiceInput } from './VoiceInput'


/**
 * "Ask PashuMitra": a chat for general livestock-care questions (voice or typed) beside an
 * emergency warning checklist. A "Yes" or "Not sure" only ever advises calling a vet.
 */
export function AskPanel() {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [rows, setRows] = useState<QuestionRecord[]>([])
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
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
      setErrorKey(e instanceof QuestionError ? `ask.${e.code}` : (accessErrorKey(e) ?? 'ask.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label={t('ask.conversation')} className="ask-panel">
      <div className="ask-grid ask-grid--one">
        <div className="ask-card">
          <div className="ask-card-head">
            <h2 className="card-title">{t('ask.conversation')}</h2>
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

      </div>
    </section>
  )
}
