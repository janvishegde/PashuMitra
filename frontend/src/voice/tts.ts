import { VoiceError } from './errors'

export interface TtsAdapter {
  isAvailable(): boolean
  /** True only if the phone has a voice for this language (checked, not assumed). */
  hasVoiceFor(bcp47: string): boolean
  speak(text: string, bcp47: string): Promise<void>
  cancel(): void
}

export interface SynthesisLike {
  getVoices(): Array<{ lang: string }>
  speak(utterance: unknown): void
  cancel(): void
}
export type UtteranceFactory = (text: string, lang: string) => {
  onend: (() => void) | null
  onerror: ((e: { error?: string }) => void) | null
}

function browserSynthesis(): SynthesisLike | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
    ? (window.speechSynthesis as unknown as SynthesisLike)
    : null
}

function browserUtterance(): UtteranceFactory {
  return (text, lang) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    return u as unknown as ReturnType<UtteranceFactory>
  }
}

const sameLanguage = (voiceLang: string, wanted: string) =>
  voiceLang.toLowerCase().split(/[-_]/)[0] === wanted.toLowerCase().split(/[-_]/)[0]

export function createTtsAdapter(
  synth: SynthesisLike | null = browserSynthesis(),
  makeUtterance: UtteranceFactory = browserUtterance(),
): TtsAdapter {
  // Browsers load the voice list late. Asking once now starts the loading, so it is there
  // by the time someone taps "Listen".
  synth?.getVoices()
  const hasVoiceFor = (bcp47: string) =>
    synth !== null && synth.getVoices().some((v) => sameLanguage(v.lang, bcp47))

  return {
    isAvailable: () => synth !== null,
    hasVoiceFor,
    speak(text, bcp47) {
      if (!synth) return Promise.reject(new VoiceError('unavailable', 'Speech output is not supported.'))
      if (!hasVoiceFor(bcp47)) {
        return Promise.reject(new VoiceError('unavailable', `No voice installed for ${bcp47}.`))
      }
      return new Promise<void>((resolve, reject) => {
        const u = makeUtterance(text, bcp47)
        u.onend = () => resolve()
        u.onerror = (e) => reject(new VoiceError('failed', `Speech failed: ${e.error ?? 'unknown'}`))
        synth.speak(u)
      })
    },
    cancel: () => synth?.cancel(),
  }
}
