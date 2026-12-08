import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import type { QuestionAnswer } from '../offline/types'
import { ApiError } from '../services/apiClient'
import { QuestionError, createAskService, validateQuestion } from './askService'

const ANSWER: QuestionAnswer = {
  mode: 'extractive', answer: 'Test [1]', uncertainty: 'General information.',
  citations: [], refusal_category: null, provider: 'none', note: null,
}

let testDb: PashuMitraDB
beforeEach(async () => {
  testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_ask_${crypto.randomUUID()}`)
  await ensureDbOpen(testDb)
})
afterEach(async () => {
  await testDb.delete()
})

describe('validateQuestion', () => {
  it('trims, collapses spaces and enforces length', () => {
    expect(validateQuestion('  how   is\nwater ')).toBe('how is water')
    expect(() => validateQuestion(' a ')).toThrowError(QuestionError)
    expect(() => validateQuestion('x'.repeat(1001))).toThrowError(QuestionError)
  })
})

describe('askService', () => {
  it('stores the answer when online', async () => {
    const calls: unknown[] = []
    const svc = createAskService(testDb, { postJson: (async (_p: string, b: unknown) => (calls.push(b), ANSWER)) as never })
    const out = await svc.ask('how often is water changed')
    expect(out.kind).toBe('answered')
    expect(calls).toEqual([{ question: 'how often is water changed' }])
    expect((await svc.list())[0].status).toBe('answered')
  })

  it('saves the question when the network is down, then answers it later', async () => {
    let online = false
    const svc = createAskService(testDb, {
      postJson: (async () => {
        if (!online) throw new ApiError('network', 'down')
        return ANSWER
      }) as never,
    })
    expect((await svc.ask('why is shade needed')).kind).toBe('saved_offline')
    expect(await svc.answerPending()).toBe(0)
    expect((await svc.list())[0].status).toBe('pending')
    online = true
    expect(await svc.answerPending()).toBe(1)
    const [q] = await svc.list()
    expect(q.status).toBe('answered')
    expect(q.answer?.mode).toBe('extractive')
  })

  it('does not save a question the server rejected', async () => {
    const svc = createAskService(testDb, {
      postJson: (async () => {
        throw new ApiError('http', 'bad', 422)
      }) as never,
    })
    await expect(svc.ask('valid question text')).rejects.toBeInstanceOf(ApiError)
    expect(await svc.list()).toEqual([])
  })

  it('keeps a pending question pending when the server errors on it, and continues', async () => {
    let fail = true
    const svc = createAskService(testDb, {
      postJson: (async (_p: string, b: { question: string }) => {
        if (fail) throw new ApiError('network', 'down')
        if (b.question.includes('bad')) throw new ApiError('http', 'x', 500)
        return ANSWER
      }) as never,
    })
    await svc.ask('first bad question')
    await svc.ask('second good question')
    fail = false
    expect(await svc.answerPending()).toBe(1)
    const statuses = Object.fromEntries((await svc.list()).map((q) => [q.text, q.status]))
    expect(statuses).toEqual({ 'first bad question': 'pending', 'second good question': 'answered' })
  })
})
