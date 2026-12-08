import { VoiceError, type VoiceErrorCode } from './errors'

export interface SpeechResult {
  transcript: string
  confidence: number | null
}

export interface SttAdapter {
  isAvailable(): boolean
  /** Resolves with one utterance. Rejects with VoiceError. Never returns an empty transcript. */
  listen(bcp47: string): Promise<SpeechResult>
  stop(): void
}

/** Minimal slice of the browser SpeechRecognition API that we rely on. */
export interface RecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
export type RecognitionFactory = () => RecognitionLike

export function mapRecognitionError(error: string): VoiceErrorCode {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'permission_denied'
    case 'no-speech':
      return 'no_speech'
    case 'aborted':
      return 'aborted'
    case 'language-not-supported':
    case 'audio-capture':
      return 'unavailable'
    default:
      return 'failed' // includes 'network' (browser STT often needs the internet)
  }
}

export function browserRecognitionFactory(): RecognitionFactory | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as Record<string, unknown>
  const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as
    | (new () => RecognitionLike)
    | undefined
  return Ctor ? () => new Ctor() : null
}

export function createSttAdapter(
  factory: RecognitionFactory | null = browserRecognitionFactory(),
): SttAdapter {
  let active: RecognitionLike | null = null

  return {
    isAvailable: () => factory !== null,

    listen(bcp47: string): Promise<SpeechResult> {
      if (!factory) {
        return Promise.reject(new VoiceError('unavailable', 'Speech recognition is not supported.'))
      }
      if (active) {
        return Promise.reject(new VoiceError('failed', 'Already listening.'))
      }
      return new Promise<SpeechResult>((resolve, reject) => {
        const rec = factory()
        active = rec
        let settled = false
        const finish = (fn: () => void) => {
          if (settled) return
          settled = true
          active = null
          fn()
        }
        rec.lang = bcp47
        rec.interimResults = false
        rec.maxAlternatives = 1
        rec.onresult = (e) => {
          const alt = e.results[0]?.[0]
          const text = alt?.transcript?.trim() ?? ''
          finish(() =>
            text === ''
              ? reject(new VoiceError('no_speech', 'No speech was recognised.'))
              : resolve({
                  transcript: text,
                  confidence: typeof alt.confidence === 'number' ? alt.confidence : null,
                }),
          )
        }
        rec.onerror = (e) =>
          finish(() => reject(new VoiceError(mapRecognitionError(e.error), `Recognition error: ${e.error}`)))
        rec.onend = () => finish(() => reject(new VoiceError('no_speech', 'Recognition ended with no result.')))
        try {
          rec.start()
        } catch {
          finish(() => reject(new VoiceError('failed', 'Could not start the microphone.')))
        }
      })
    },

    stop() {
      active?.stop()
    },
  }
}
