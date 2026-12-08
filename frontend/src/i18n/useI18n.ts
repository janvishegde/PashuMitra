import { useEffect, useSyncExternalStore } from 'react'
import { SUPPORTED_LANGUAGES, languageStore, translate, type StringKey } from './i18n'

export function useI18n() {
  const lang = useSyncExternalStore(languageStore.subscribe, languageStore.get)
  useEffect(() => {
    void languageStore.load()
  }, [])
  return {
    lang,
    bcp47: SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.bcp47 ?? 'en-IN',
    t: (key: StringKey) => translate(lang, key),
    setLanguage: languageStore.set,
  }
}
