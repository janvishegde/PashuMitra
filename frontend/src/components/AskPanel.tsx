import { useEffect, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { askService, QuestionError } from '../ask/askService'
import { useI18n } from '../i18n/useI18n'
import { db } from '../offline/db'
import type { QuestionRecord } from '../offline/types'
import { VoiceInput } from './VoiceInput'

/** Ask a general livestock-care question. Answers come only from verified sources. */
export function AskPanel() {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [rows, setRows] = useState<QuestionRecord[]>([])
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const sub = liveQuery(() => db.questions.toArray()).subscribe({
      next: (r) => setRows([...r].sort((a, b) => b.created_at.localeCompare(a.created_at))),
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

  return (
    <section aria-labelledby="ask-heading" className="ask-panel">
      <h2 id="ask-heading">{t('ask.title')}</h2>
      <p className="voice-note">{t('ask.note')}</p>
      <form onSubmit={onSubmit}>
        <label>
          {t('ask.label')}
          <textarea value={text} maxLength={1000} rows={3} onChange={(e) => setText(e.target.value)} />
        </label>
        <VoiceInput onTranscript={(spoken) => setText((old) => (old.trim() ? `${old.trim()} ${spoken}` : spoken))} />
        <button type="submit" disabled={busy}>{t('ask.send')}</button>
        {errorKey ? <p role="alert" className="form-error">{t(errorKey as never)}</p> : null}
      </form>
      <ul className="ask-list">
        {rows.map((q) => (
          <li key={q.question_id}>
            <strong>{q.text}</strong>
            {q.status === 'pending' || !q.answer ? (
              <p role="status">{t('ask.saved')}</p>
            ) : (
              <>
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
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
