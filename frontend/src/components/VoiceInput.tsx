import { voiceActivity } from '../voice/voiceActivity'
import { useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import { VoiceError } from '../voice/errors'
import { getActiveSpeechProvider } from '../voice/providers'

interface VoiceInputProps {
  onTranscript: (text: string) => void
  /** Tells the parent when the mic starts and stops listening. */
  onListening?: (listening: boolean) => void
}

/** Mic button that fills a text field. Typing always remains possible. */
export function VoiceInput({ onTranscript, onListening }: VoiceInputProps) {
  const { t, bcp47 } = useI18n()
  const provider = useMemo(() => getActiveSpeechProvider(), [])
  const stt = provider?.stt
  const [state, setState] = useState<'idle' | 'listening'>('idle')
  const [message, setMessage] = useState<string | null>(null)
  const busy = useRef(false)

  if (!stt) {
    return <p className="voice-note">{t('voice.unavailable')}</p>
  }

  async function start() {
    if (busy.current || !stt) return
    busy.current = true
    setMessage(null)
    setState('listening')
    onListening?.(true)
    voiceActivity.set(true)
    try {
      const result = await stt.listen(bcp47)
      onTranscript(result.transcript)
    } catch (e) {
      const code = e instanceof VoiceError ? e.code : 'failed'
      setMessage(
        code === 'permission_denied'
          ? t('voice.denied')
          : code === 'no_speech'
            ? t('voice.noSpeech')
            : code === 'aborted'
              ? null
              : code === 'unavailable'
                ? t('voice.unavailable')
                : t('voice.failed'),
      )
    } finally {
      busy.current = false
      setState('idle')
      onListening?.(false)
      voiceActivity.set(false)
    }
  }

  return (
    <div className="voice-input">
      <button
        type="button"
        onClick={state === 'listening' ? () => stt.stop() : start}
        aria-pressed={state === 'listening'}
      >
        {state === 'listening' ? `${t('voice.stop')} · ${t('voice.listening')}` : `🎤 ${t('voice.speak')}`}
      </button>
      {message ? <p role="alert" className="form-error">{message}</p> : null}
    </div>
  )
}
