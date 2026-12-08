import { VoiceError } from './errors'
import { createSttAdapter, type SpeechResult, type SttAdapter } from './stt'

/**
 * Provider registry (BL-4.9, ADR-017). The app asks for "the best available recogniser" and
 * never names a vendor. Providers are tried in preference order; text input is always
 * available because the UI never depends on speech.
 */
export interface SpeechProvider {
  id: string
  label: string
  kind: 'on-device' | 'cloud'
  /** Honest status: nothing here has been tested with real Kannada speech (MV-4.2, MV-4.3). */
  kannada: 'unverified' | 'verified'
  stt: SttAdapter
}

const providers = new Map<string, SpeechProvider>()
let preference: string[] = []

export function registerSpeechProvider(provider: SpeechProvider): void {
  providers.set(provider.id, provider)
  if (!preference.includes(provider.id)) preference.push(provider.id)
}

export function unregisterSpeechProvider(id: string): void {
  providers.delete(id)
  preference = preference.filter((p) => p !== id)
}

export function setSpeechPreference(order: string[]): void {
  preference = [...order, ...preference.filter((p) => !order.includes(p))]
}

export function listSpeechProviders(): SpeechProvider[] {
  return preference.flatMap((id) => {
    const p = providers.get(id)
    return p ? [p] : []
  })
}

/** First registered provider that reports itself available, or null (use the text box). */
export function getActiveSpeechProvider(): SpeechProvider | null {
  return listSpeechProviders().find((p) => p.stt.isAvailable()) ?? null
}

export function resetSpeechProviders(): void {
  providers.clear()
  preference = []
  registerDefaultProviders()
}

/**
 * A cloud or on-device recogniser that works on recorded audio. The recorder and the
 * transcriber are injected, so no vendor, key or endpoint is built in.
 */
export interface AudioRecorder {
  isAvailable(): boolean
  /** Resolves with the audio of one utterance. */
  record(): Promise<Blob>
  stop(): void
}
export type Transcriber = (audio: Blob, bcp47: string) => Promise<SpeechResult>

export function createRecordedAudioStt(recorder: AudioRecorder, transcribe: Transcriber): SttAdapter {
  let busy = false
  return {
    isAvailable: () => recorder.isAvailable(),
    async listen(bcp47: string): Promise<SpeechResult> {
      if (!recorder.isAvailable()) throw new VoiceError('unavailable', 'Recording is not available.')
      if (busy) throw new VoiceError('failed', 'Already listening.')
      busy = true
      try {
        const audio = await recorder.record()
        let result: SpeechResult
        try {
          result = await transcribe(audio, bcp47)
        } catch (e) {
          if (e instanceof VoiceError) throw e
          throw new VoiceError('failed', 'Transcription failed.')
        }
        const text = result.transcript.trim()
        if (text === '') throw new VoiceError('no_speech', 'No speech was recognised.')
        return { transcript: text, confidence: result.confidence }
      } finally {
        busy = false
      }
    },
    stop: () => recorder.stop(),
  }
}

export function registerDefaultProviders(): void {
  registerSpeechProvider({
    id: 'browser',
    label: 'Browser speech recognition',
    kind: 'on-device',
    kannada: 'unverified',
    stt: createSttAdapter(),
  })
}

registerDefaultProviders()
