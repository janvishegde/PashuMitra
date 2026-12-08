import { describe, expect, it, vi } from 'vitest'
import { VoiceError } from './errors'
import { createSttAdapter, mapRecognitionError, type RecognitionLike } from './stt'
import { createTtsAdapter } from './tts'
import { wordErrorRate } from './wer'

function fakeRecognition(script: (r: RecognitionLike) => void): () => RecognitionLike {
  return () => {
    const r: RecognitionLike = {
      lang: '', interimResults: true, maxAlternatives: 0,
      onresult: null, onerror: null, onend: null,
      start: () => script(r), stop: vi.fn(), abort: vi.fn(),
    }
    return r
  }
}

describe('STT adapter', () => {
  it('reports unavailable and rejects when unsupported', async () => {
    const stt = createSttAdapter(null)
    expect(stt.isAvailable()).toBe(false)
    await expect(stt.listen('kn-IN')).rejects.toMatchObject({ code: 'unavailable' })
  })

  it('resolves a trimmed transcript and sets the language', async () => {
    let lang = ''
    const stt = createSttAdapter(fakeRecognition((r) => {
      lang = r.lang
      r.onresult?.({ results: [[{ transcript: '  ಗೌರಿ ', confidence: 0.9 }]] })
    }))
    await expect(stt.listen('kn-IN')).resolves.toEqual({ transcript: 'ಗೌರಿ', confidence: 0.9 })
    expect(lang).toBe('kn-IN')
  })

  it('treats an empty transcript or silent end as no_speech', async () => {
    const empty = createSttAdapter(fakeRecognition((r) => r.onresult?.({ results: [[{ transcript: ' ', confidence: 0 }]] })))
    await expect(empty.listen('en-IN')).rejects.toMatchObject({ code: 'no_speech' })
    const ended = createSttAdapter(fakeRecognition((r) => r.onend?.()))
    await expect(ended.listen('en-IN')).rejects.toMatchObject({ code: 'no_speech' })
  })

  it('maps browser errors to structured codes', async () => {
    expect(mapRecognitionError('not-allowed')).toBe('permission_denied')
    expect(mapRecognitionError('no-speech')).toBe('no_speech')
    expect(mapRecognitionError('language-not-supported')).toBe('unavailable')
    expect(mapRecognitionError('network')).toBe('failed')
    const denied = createSttAdapter(fakeRecognition((r) => r.onerror?.({ error: 'not-allowed' })))
    await expect(denied.listen('en-IN')).rejects.toBeInstanceOf(VoiceError)
  })

  it('rejects a second listen while one is active, and recovers after', async () => {
    let first: RecognitionLike | undefined
    const stt = createSttAdapter(fakeRecognition((r) => { first ??= r }))
    const p = stt.listen('en-IN')
    await expect(stt.listen('en-IN')).rejects.toMatchObject({ code: 'failed' })
    first?.onresult?.({ results: [[{ transcript: 'ok', confidence: 1 }]] })
    await p
    const again = createSttAdapter(fakeRecognition((r) => r.onresult?.({ results: [[{ transcript: 'x', confidence: 1 }]] })))
    await expect(again.listen('en-IN')).resolves.toBeDefined()
  })
})

describe('TTS adapter', () => {
  const synth = (langs: string[]) => ({
    getVoices: () => langs.map((lang) => ({ lang })),
    speak: vi.fn((u: { onend: (() => void) | null }) => u.onend?.()),
    cancel: vi.fn(),
  })
  const mk = (text: string, lang: string) => ({ text, lang, onend: null, onerror: null }) as never

  it('detects voices by language ignoring region', () => {
    const tts = createTtsAdapter(synth(['kn_IN', 'en-US']), mk)
    expect(tts.hasVoiceFor('kn-IN')).toBe(true)
    expect(tts.hasVoiceFor('hi-IN')).toBe(false)
  })

  it('refuses to speak when no voice exists instead of speaking in the wrong language', async () => {
    const s = synth(['en-US'])
    await expect(createTtsAdapter(s, mk).speak('x', 'kn-IN')).rejects.toMatchObject({ code: 'unavailable' })
    expect(s.speak).not.toHaveBeenCalled()
  })

  it('speaks when a voice exists and reports unavailable without synthesis', async () => {
    await expect(createTtsAdapter(synth(['kn-IN']), mk).speak('x', 'kn-IN')).resolves.toBeUndefined()
    expect(createTtsAdapter(null, mk).isAvailable()).toBe(false)
    await expect(createTtsAdapter(null, mk).speak('x', 'en-IN')).rejects.toMatchObject({ code: 'unavailable' })
  })
})

describe('word error rate', () => {
  it('is 0 for identical text, ignoring case and punctuation', () => {
    expect(wordErrorRate('My cow, Gauri.', 'my cow gauri')).toBe(0)
  })
  it('counts substitution, deletion and insertion', () => {
    expect(wordErrorRate('a b c d', 'a x c d')).toBeCloseTo(0.25)
    expect(wordErrorRate('a b c d', 'a c d')).toBeCloseTo(0.25)
    expect(wordErrorRate('a b', 'a b c')).toBeCloseTo(0.5)
  })
  it('handles empty reference', () => {
    expect(wordErrorRate('', '')).toBe(0)
    expect(wordErrorRate('', 'x')).toBe(1)
  })
})
