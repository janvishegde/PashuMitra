import { authStore } from '../auth/authStore'
import { ApiError, createApiClient } from '../services/apiClient'
import { db as defaultDb, type PashuMitraDB } from '../offline/db'
import type { QuestionAnswer, QuestionRecord } from '../offline/types'

export interface AskClient {
  postJson: <T>(path: string, body: unknown) => Promise<T>
}

export const MAX_QUESTION_LENGTH = 1000
export const MIN_QUESTION_LENGTH = 3

export class QuestionError extends Error {
  readonly code: 'tooShort' | 'tooLong'
  constructor(code: 'tooShort' | 'tooLong') {
    super(code)
    this.code = code
  }
}

export function validateQuestion(text: string): string {
  const q = text.trim().replace(/\s+/g, ' ')
  if (q.length < MIN_QUESTION_LENGTH) throw new QuestionError('tooShort')
  if (q.length > MAX_QUESTION_LENGTH) throw new QuestionError('tooLong')
  return q
}

export type AskOutcome =
  | { kind: 'answered'; record: QuestionRecord }
  | { kind: 'saved_offline'; record: QuestionRecord }

/** Network and timeout failures are retryable; an HTTP error from the server is not saved. */
function isOffline(e: unknown): boolean {
  return e instanceof ApiError && (e.kind === 'network' || e.kind === 'timeout')
}

export function createAskService(
  database: PashuMitraDB = defaultDb,
  client: AskClient = { postJson: (p, b) => createApiClient({ token: authStore.getToken() }).postJson(p, b) },
) {
  async function requestAnswer(text: string): Promise<QuestionAnswer> {
    return client.postJson<QuestionAnswer>('/api/v1/rag/answer', { question: text })
  }

  return {
    /**
     * Asks now if the backend answers; otherwise keeps the question on the phone so it is
     * never lost. Nothing is answered on the phone itself: there is no offline answer.
     */
    async ask(rawText: string): Promise<AskOutcome> {
      const text = validateQuestion(rawText)
      const record: QuestionRecord = {
        question_id: crypto.randomUUID(),
        text,
        status: 'pending',
        created_at: new Date().toISOString(),
      }
      try {
        const answer = await requestAnswer(text)
        const answered = { ...record, status: 'answered' as const, answer, answered_at: new Date().toISOString() }
        await database.questions.put(answered)
        return { kind: 'answered', record: answered }
      } catch (e) {
        if (!isOffline(e)) throw e
        await database.questions.put(record)
        return { kind: 'saved_offline', record }
      }
    },

    /** Tries each saved question once; stops at the first network failure. */
    async answerPending(): Promise<number> {
      const pending = await database.questions.where('status').equals('pending').sortBy('created_at')
      let done = 0
      for (const q of pending) {
        try {
          const answer = await requestAnswer(q.text)
          await database.questions.put({
            ...q,
            status: 'answered',
            answer,
            answered_at: new Date().toISOString(),
          })
          done += 1
        } catch (e) {
          if (isOffline(e)) break
          // A server error for this question: leave it pending and try the next one.
        }
      }
      return done
    },

    async list(): Promise<QuestionRecord[]> {
      const rows = await database.questions.toArray()
      return rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
    },
  }
}

export const askService = createAskService()
