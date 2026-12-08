import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASHUMITRA_DB_NAME, createPashuMitraDB, ensureDbOpen, type PashuMitraDB } from '../offline'
import { DEFAULT_LANGUAGE, createLanguageStore, missingKeys, translate } from './i18n'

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

  it('falls back to English for untranslated keys and lists them', () => {
    expect(translate('kn', 'know.save')).not.toBe(translate('en', 'know.save'))
    expect(translate('kn', 'voice.denied')).toBe(translate('en', 'voice.denied'))
    expect(missingKeys('en')).toEqual([])
    expect(missingKeys('kn').length).toBeGreaterThan(0)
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
