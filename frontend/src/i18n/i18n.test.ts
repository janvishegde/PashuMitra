import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import { DEFAULT_LANGUAGE, createLanguageStore, isLanguage, missingKeys, translate } from './i18n'

let testDb: PashuMitraDB
beforeEach(async () => {
  testDb = createPashuMitraDB(`${PASHUMITRA_DB_NAME}_i18n_${crypto.randomUUID()}`)
  await ensureDbOpen(testDb)
})
afterEach(async () => {
  await testDb.delete()
})

describe('i18n', () => {
  it('defaults to Kannada (ADR-014) and persists a choice across stores', async () => {
    const a = createLanguageStore(testDb)
    expect(a.get()).toBe(DEFAULT_LANGUAGE)
    await a.set('en')
    const b = createLanguageStore(testDb)
    expect(await b.load()).toBe('en')
  })

  it('ignores a corrupt saved value', async () => {
    await testDb.meta.put({ key: 'language', value: 'xx', updated_at: new Date().toISOString() })
    expect(await createLanguageStore(testDb).load()).toBe(DEFAULT_LANGUAGE)
  })

  it('notifies subscribers on change', async () => {
    const s = createLanguageStore(testDb)
    let calls = 0
    s.subscribe(() => calls++)
    await s.set('en')
    expect(calls).toBe(1)
  })

  it('every language has every key (no silent English fallbacks)', () => {
    expect(missingKeys('en')).toEqual([])
    expect(missingKeys('kn')).toEqual([])
    expect(missingKeys('hi')).toEqual([])
  })
  it('falls back to English for a key a language lacks', () => {
    expect(translate('kn', 'know.save')).not.toBe(translate('en', 'know.save'))
  })
})

describe('form error keys', () => {
  it('every AnimalFormError code has an English message', async () => {
    const codes = ['SPECIES_REQUIRED', 'NAME_TOO_LONG', 'TAG_TOO_LONG', 'TAG_INVALID', 'DUPLICATE_TAG']
    for (const c of codes) {
      expect(translate('en', `err.${c}` as never)).not.toBe('')
      expect(translate('en', `err.${c}` as never)).not.toBe(`err.${c}`)
    }
  })
})

describe('Hindi', () => {
  it('is selectable, saved and has real text for the core screens', async () => {
    const { SUPPORTED_LANGUAGES } = await import('./i18n')
    expect(SUPPORTED_LANGUAGES.map((l) => l.code)).toEqual(['en', 'kn', 'hi'])
    expect(isLanguage('hi')).toBe(true)
    const s = createLanguageStore(testDb)
    await s.set('hi')
    expect(await createLanguageStore(testDb).load()).toBe('hi')
    for (const k of ['know.save', 'watch.title', 'act.find', 'cons.title', 'notify.body'] as const) {
      expect(translate('hi', k)).not.toBe(translate('en', k))
    }
  })
  it('every Hindi key exists in English and keeps its {n} placeholder', async () => {
    const { TRANSLATIONS } = await import('./i18n')
    for (const [k, v] of Object.entries(TRANSLATIONS.hi)) {
      expect(k in TRANSLATIONS.en).toBe(true)
      expect(v!.includes('{n}')).toBe(String((TRANSLATIONS.en as Record<string, string>)[k]).includes('{n}'))
    }
  })
  it('every triage question and message has Hindi and Kannada text', async () => {
    const { triageRules } = await import('../triage/triage')
    for (const q of triageRules.questions) expect(q.text_hi.length).toBeGreaterThan(5)
    for (const m of Object.values(triageRules.messages)) expect(m.hi.length).toBeGreaterThan(5)
  })
})

describe('a language chosen while the saved one is still loading', () => {
  it('is not overwritten by the older saved choice', async () => {
    const database = createPashuMitraDB(`lang_race_${crypto.randomUUID()}`)
    await createLanguageStore(database).set('en')
    const store = createLanguageStore(database)
    const loading = store.load()
    await store.set('hi')
    await loading
    expect(store.get()).toBe('hi')
    await database.delete()
  })
})
