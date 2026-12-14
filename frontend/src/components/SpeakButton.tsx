import { useSyncExternalStore } from 'react'
import { useI18n } from '../i18n/useI18n'
import { speaker } from '../voice/speak'

/** "Listen" for any text the farmer should be able to hear. Hidden if the phone cannot speak. */
export function SpeakButton({ id, text }: { id: string; text: string }) {
  const { t, bcp47 } = useI18n()
  const state = useSyncExternalStore(speaker.subscribe, speaker.getState)
  if (!speaker.isAvailable()) return null
  const reading = state.speakingId === id

  return (
    <div className="speak">
      <button
        type="button"
        className={`speak-button${reading ? ' speak-button--on' : ''}`}
        aria-pressed={reading}
        onClick={() => (reading ? speaker.stop() : void speaker.speak(id, text, bcp47))}
      >
        <span aria-hidden="true">{reading ? '⏹ ' : '🔊 '}</span>
        {reading ? t('voice.stopReading') : t('voice.listen')}
      </button>
      {state.failedId === id ? (
        <p role="alert" className="form-error">{t('voice.noVoice')}</p>
      ) : null}
    </div>
  )
}
