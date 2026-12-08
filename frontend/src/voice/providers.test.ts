import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VoiceError } from './errors'
import {
  createRecordedAudioStt,
  getActiveSpeechProvider,
  listSpeechProviders,
  registerSpeechProvider,
  resetSpeechProviders,
  setSpeechPreference,
  unregisterSpeechProvider,
  type AudioRecorder,
} from './providers'
import type { SttAdapter } from './stt'

const stt = (available: boolean): SttAdapter => ({
  isAvailable: () => available,
  listen: () => Promise.resolve({ transcript: 'x', confidence: null }),
  stop: () => {},
})

beforeEach(() => resetSpeechProviders())

describe('speech provider registry', () => {
  it('has the browser provider registered and marked Kannada-unverified', () => {
    const [p] = listSpeechProviders()
    expect(p.id).toBe('browser')
    expect(p.kannada).toBe('unverified')
  })

  it('returns null when nothing is available so the UI falls back to text', () => {
    // node test environment has no browser speech API
    expect(getActiveSpeechProvider()).toBeNull()
  })

  it('picks providers by preference and skips unavailable ones', () => {
    registerSpeechProvider({ id: 'cloud', label: 'Cloud', kind: 'cloud', kannada: 'unverified', stt: stt(true) })
    expect(getActiveSpeechProvider()?.id).toBe('cloud')
    registerSpeechProvider({ id: 'device', label: 'Device', kind: 'on-device', kannada: 'unverified', stt: stt(true) })
    setSpeechPreference(['device'])
    expect(getActiveSpeechProvider()?.id).toBe('device')
    unregisterSpeechProvider('device')
    expect(getActiveSpeechProvider()?.id).toBe('cloud')
  })
})

describe('recorded-audio adapter', () => {
  const recorder = (available = true): AudioRecorder => ({
    isAvailable: () => available,
    record: () => Promise.resolve(new Blob(['a'])),
    stop: vi.fn(),
  })

  it('records, transcribes with the language and trims', async () => {
    const transcribe = vi.fn().mockResolvedValue({ transcript: ' hello ', confidence: 0.8 })
    const adapter = createRecordedAudioStt(recorder(), transcribe)
    await expect(adapter.listen('kn-IN')).resolves.toEqual({ transcript: 'hello', confidence: 0.8 })
    expect(transcribe.mock.calls[0][1]).toBe('kn-IN')
  })

  it('maps failures and empty results to VoiceError codes', async () => {
    const failing = createRecordedAudioStt(recorder(), () => Promise.reject(new Error('net')))
    await expect(failing.listen('en-IN')).rejects.toMatchObject({ code: 'failed' })
    const empty = createRecordedAudioStt(recorder(), () => Promise.resolve({ transcript: ' ', confidence: null }))
    await expect(empty.listen('en-IN')).rejects.toMatchObject({ code: 'no_speech' })
    const none = createRecordedAudioStt(recorder(false), () => Promise.reject(new Error('unused')))
    expect(none.isAvailable()).toBe(false)
    await expect(none.listen('en-IN')).rejects.toBeInstanceOf(VoiceError)
  })

  it('refuses a second concurrent listen', async () => {
    let release: (b: Blob) => void = () => {}
    const slow: AudioRecorder = {
      isAvailable: () => true,
      record: () => new Promise((r) => (release = r)),
      stop: () => {},
    }
    const adapter = createRecordedAudioStt(slow, () => Promise.resolve({ transcript: 'ok', confidence: null }))
    const first = adapter.listen('en-IN')
    await expect(adapter.listen('en-IN')).rejects.toMatchObject({ code: 'failed' })
    release(new Blob())
    await expect(first).resolves.toMatchObject({ transcript: 'ok' })
  })
})
