import { createTtsAdapter, type TtsAdapter } from './tts'

/** Long utterances are cut off by some phone browsers, so text is spoken in short pieces. */
export const MAX_CHUNK_LENGTH = 180

/** The language to read a piece of text in, judged by its script. */
export function speechLang(text: string, fallback = 'en-IN'): string {
  if (/[ಀ-೿]/.test(text)) return 'kn-IN'
  if (/[ऀ-ॿ]/.test(text.replace(/[।॥]/g, ''))) return 'hi-IN'
  if (/[A-Za-z]/.test(text)) return 'en-IN'
  return fallback
}

/** Splits into sentences (and lines), without the "[1]" citation marks. */
export function speechChunks(text: string, max = MAX_CHUNK_LENGTH): string[] {
  const sentences = text
    .replace(/\[\d+\]/g, '')
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
  return sentences.flatMap((sentence) => {
    const pieces: string[] = []
    let piece = ''
    for (const word of sentence.split(/\s+/)) {
      if (piece && `${piece} ${word}`.length > max) {
        pieces.push(piece)
        piece = word
      } else {
        piece = piece ? `${piece} ${word}` : word
      }
    }
    if (piece) pieces.push(piece)
    return pieces
  })
}

export interface SpeakerState {
  /** Id of what is being read aloud now. */
  speakingId: string | null
  /** Id of the last thing that could not be read (usually no voice for the language). */
  failedId: string | null
}

/** One voice for the whole app: starting something new stops what was being read. */
export function createSpeaker(tts: TtsAdapter = createTtsAdapter()) {
  let state: SpeakerState = { speakingId: null, failedId: null }
  let turn = 0
  const listeners = new Set<() => void>()
  const set = (next: SpeakerState) => {
    state = next
    listeners.forEach((listener) => listener())
  }

  return {
    isAvailable: () => tts.isAvailable(),
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async speak(id: string, text: string, fallbackLang?: string): Promise<void> {
      if (!tts.isAvailable()) return
      const mine = ++turn
      tts.cancel()
      set({ speakingId: id, failedId: null })
      try {
        for (const chunk of speechChunks(text)) {
          await tts.speak(chunk, speechLang(chunk, fallbackLang))
          if (mine !== turn) return
        }
      } catch {
        // Stopping also ends the utterance with an error; that is not a failure.
        if (mine === turn) set({ speakingId: null, failedId: id })
        return
      }
      if (mine === turn) set({ speakingId: null, failedId: null })
    },
    stop() {
      turn += 1
      tts.cancel()
      if (state.speakingId) set({ speakingId: null, failedId: null })
    },
  }
}

export const speaker = createSpeaker()
