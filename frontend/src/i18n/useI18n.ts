import { useEffect, useSyncExternalStore } from 'react'
import { SUPPORTED_LANGUAGES, languageStore, translate, type StringKey } from './i18n'

export function useI18n() {
  const lang = useSyncExternalStore(languageStore.subscribe, languageStore.get, languageStore.get)
  useEffect(() => {
    void languageStore.load()
  }, [])
  return {
    lang,
    bcp47: SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.bcp47 ?? 'en-IN',
    t: (key: StringKey, params?: Record<string, string | number>) => {
      let text = translate(lang, key)
      if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v))
      return text
    },
    setLanguage: languageStore.set,
  }
}
