import { useEffect, useRef, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { askService, QuestionError } from '../ask/askService'
import { useI18n } from '../i18n/useI18n'
import { accessErrorKey } from '../services/accessErrors'
import { db } from '../offline/db'
import type { QuestionRecord } from '../offline/types'
import { speaker } from '../voice/speak'
import { SpeakButton } from './SpeakButton'
import { VoiceInput } from './VoiceInput'

const SUGGESTIONS = ['ask.q.fever', 'ask.q.calf', 'ask.q.vaccine'] as const

/**
 * "Ask PashuMitra": a chat for general livestock-care questions (voice or typed) beside an
 * emergency warning checklist. A "Yes" or "Not sure" only ever advises calling a vet.
 */
export function AskPanel() {
  const { t, lang, bcp47 } = useI18n()
  const [text, setText] = useState('')
  const [rows, setRows] = useState<QuestionRecord[]>([])
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  // A question asked by voice gets its answer read back.
  const askedByVoice = useRef(false)
  const onScreen = useRef(true)

  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])

  // Leaving the screen or changing language stops whatever is being read.
  useEffect(() => () => speaker.stop(), [lang])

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

  async function send(question: string, byVoice: boolean) {
    setErrorKey(null)
    setBusy(true)
    speaker.stop()
    try {
      const outcome = await askService.ask(question)
      // A tapped suggestion must not erase something half typed.
      if (question === text) askedByVoice.current = false
      setText((old) => (old === question ? '' : old))
      const answer = outcome.kind === 'answered' ? outcome.record.answer : undefined
      if (byVoice && answer && onScreen.current) {
        void speaker.speak(outcome.record.question_id, `${answer.answer}\n${answer.uncertainty}`, bcp47)
      }
    } catch (e) {
      setErrorKey(e instanceof QuestionError ? `ask.${e.code}` : (accessErrorKey(e) ?? 'ask.failed'))
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void send(text, askedByVoice.current)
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
                    <p className="answer-text">{q.answer.answer}</p>
                    <SpeakButton id={q.question_id} text={`${q.answer.answer}\n${q.answer.uncertainty}`} />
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
          <div className="suggestions">
            <span className="suggestions-title">{t('ask.suggest')}</span>
            {SUGGESTIONS.map((key) => (
              <button key={key} type="button" className="chip" disabled={busy} onClick={() => void send(t(key), false)}>
                {t(key)}
              </button>
            ))}
          </div>
          <form onSubmit={onSubmit} className="chat-form">
            <label className="visually-hidden" htmlFor="ask-input">{t('ask.label')}</label>
            <div className="chat-row">
              <input
                id="ask-input"
                value={text}
                maxLength={1000}
                placeholder={t('ask.placeholder')}
                onChange={(e) => {
                  setText(e.target.value)
                  if (!e.target.value) askedByVoice.current = false
                }}
              />
              <button type="submit" disabled={busy}>{t('ask.send')}</button>
            </div>
            <VoiceInput
              onListening={(on) => {
                setListening(on)
                if (on) speaker.stop() // the mic must not hear the app reading
              }}
              onTranscript={(spoken) => {
                askedByVoice.current = true
                setText((old) => (old.trim() ? `${old.trim()} ${spoken}` : spoken))
              }}
            />
            {errorKey ? <p role="alert" className="form-error">{t(errorKey as never)}</p> : null}
          </form>
        </div>

      </div>
    </section>
  )
}
