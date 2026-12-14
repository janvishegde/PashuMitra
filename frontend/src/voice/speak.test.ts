import { describe, expect, it, vi } from 'vitest'
import { createSpeaker, speechChunks, speechLang } from './speak'
import type { TtsAdapter } from './tts'
import { VoiceError } from './errors'

function fakeTts(over: Partial<TtsAdapter> = {}) {
  return {
    isAvailable: () => true,
    hasVoiceFor: () => true,
    speak: vi.fn(async (_text: string, _lang: string) => {}),
    cancel: vi.fn(),
    ...over,
  }
}

describe('speechLang', () => {
  it('judges the language by script, not by the screen language', () => {
    expect(speechLang('ಹಸುವಿಗೆ ನೀರು ಕೊಡಿ')).toBe('kn-IN')
    expect(speechLang('गाय को पानी दें।')).toBe('hi-IN')
    expect(speechLang('Give her water.', 'kn-IN')).toBe('en-IN')
    expect(speechLang('123', 'kn-IN')).toBe('kn-IN')
  })
})

describe('speechChunks', () => {
  it('splits sentences and drops citation marks', () => {
    expect(speechChunks('Keep her in shade [1]. Call a vet!\nToday.')).toEqual([
      'Keep her in shade .',
      'Call a vet!',
      'Today.',
    ])
    expect(speechChunks('पानी दें। पशु चिकित्सक को बुलाएँ।')).toHaveLength(2)
  })

  it('keeps every word of a very long sentence in pieces under the limit', () => {
    const long = Array.from({ length: 100 }, (_, i) => `word${i}`).join(' ')
    const chunks = speechChunks(long, 50)
    expect(chunks.every((c) => c.length <= 50)).toBe(true)
    expect(chunks.join(' ')).toBe(long)
  })
})

describe('speaker', () => {
  it('reads each piece in its own language and then is idle', async () => {
    const speak = vi.fn(async (_text: string, _lang: string) => {})
    const s = createSpeaker(fakeTts({ speak }))
    await s.speak('a', 'ನೀರು ಕೊಡಿ. Call a vet.', 'kn-IN')
    expect(speak.mock.calls).toEqual([
      ['ನೀರು ಕೊಡಿ.', 'kn-IN'],
      ['Call a vet.', 'en-IN'],
    ])
    expect(s.getState()).toEqual({ speakingId: null, failedId: null })
  })

  it('stops reading when asked, without reporting a failure', async () => {
    let release: (error: Error) => void = () => {}
    const tts = fakeTts({
      speak: vi.fn(() => new Promise<void>((_, reject) => (release = reject))),
    })
    const s = createSpeaker(tts)
    const done = s.speak('a', 'One. Two.')
    expect(s.getState().speakingId).toBe('a')
    s.stop()
    release(new VoiceError('failed', 'interrupted'))
    await done
    expect(tts.speak).toHaveBeenCalledTimes(1)
    expect(s.getState()).toEqual({ speakingId: null, failedId: null })
  })

  it('reports a phone that cannot read the language', async () => {
    const s = createSpeaker(
      fakeTts({ speak: async () => Promise.reject(new VoiceError('unavailable', 'no voice')) }),
    )
    await s.speak('a', 'ನೀರು')
    expect(s.getState()).toEqual({ speakingId: null, failedId: 'a' })
  })
})
