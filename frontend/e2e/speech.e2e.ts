import { expect, test, type Page } from '@playwright/test'

// Read-aloud and mic behaviour with a fake phone voice and recogniser. Real voices differ from
// phone to phone and are checked by hand (MV register), not here.
interface Heard {
  said: { text: string; lang: string }[]
  cancels: number
}

async function fakeSpeech(page: Page, voices: string[]) {
  await page.addInitScript((installed) => {
    const heard = { said: [] as { text: string; lang: string }[], cancels: 0 }
    let current: { onend?: () => void } | null = null
    class Utterance {
      lang = ''
      onend?: () => void
      onerror?: (e: { error: string }) => void
      text: string
      constructor(text: string) {
        this.text = text
      }
    }
    Object.defineProperty(window, 'heard', { value: heard })
    Object.defineProperty(window, 'finishSpeaking', { value: () => current?.onend?.() })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true })
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => installed.map((lang) => ({ lang })),
        speak: (u: Utterance) => {
          current = u
          heard.said.push({ text: u.text, lang: u.lang })
        },
        cancel: () => {
          heard.cancels += 1
        },
      },
    })
    class Recognition {
      lang = ''
      onresult?: (e: unknown) => void
      onend?: () => void
      start() {
        setTimeout(() => {
          this.onresult?.({ results: [[{ transcript: 'my cow has a fever', confidence: 1 }]] })
          this.onend?.()
        }, 300)
      }
      stop() {}
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Recognition, configurable: true })
  }, voices)
  await page.route('**/api/v1/rag/answer', (route) =>
    route.fulfill({
      json: {
        mode: 'extractive',
        answer: 'Keep her in shade [1]. Call a vet today.',
        citations: [{ marker: 1, source_title: 'SAMPLE', publisher: 'SAMPLE', version: null }],
        uncertainty: 'General guidance only.',
      },
    }),
  )
}

const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: Heard }).heard)

async function openAsk(page: Page, language = 'en') {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption(language)
  await page.locator('.bottom-nav button, .side-nav button').filter({ hasText: /Assistant|ಸಹಾಯಕ|सहायक/ }).last().click()
}

test('a suggested question is asked in one tap, and the answer can be heard and stopped', async ({ page }) => {
  await fakeSpeech(page, ['en-IN'])
  await openAsk(page)
  await page.getByLabel('Your question').fill('half typed')
  await page.getByRole('button', { name: 'My cow has a fever and is not eating' }).click()
  await expect(page.getByText('Keep her in shade [1]. Call a vet today.')).toBeVisible()
  await expect(page.getByLabel('Your question')).toHaveValue('half typed')
  expect((await heard(page)).said).toEqual([]) // a tapped or typed question is not read by itself

  await page.getByRole('button', { name: 'Listen' }).click()
  expect((await heard(page)).said).toEqual([{ text: 'Keep her in shade .', lang: 'en-IN' }])
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByRole('button', { name: 'Listen' })).toBeVisible()
})

test('a question asked by voice is answered aloud, piece by piece', async ({ page }) => {
  await fakeSpeech(page, ['en-IN'])
  await openAsk(page)
  await page.getByRole('button', { name: /Speak/ }).click()
  await expect(page.locator('.mic-badge--on')).toBeVisible() // listening state
  await expect(page.getByLabel('Your question')).toHaveValue('my cow has a fever')
  await page.locator('.chat-row').getByRole('button', { name: 'Ask' }).click()
  await expect.poll(async () => (await heard(page)).said.length).toBe(1)
  await page.evaluate(() => (window as unknown as { finishSpeaking: () => void }).finishSpeaking())
  await expect.poll(async () => (await heard(page)).said.length).toBe(2)

  const before = (await heard(page)).cancels
  await page.getByRole('button', { name: /Speak/ }).click() // the mic silences the reading
  expect((await heard(page)).cancels).toBeGreaterThan(before)
})

test('an urgent warning is read out in the chosen language and stops on leaving', async ({ page }) => {
  await fakeSpeech(page, ['kn-IN'])
  await openAsk(page, 'kn')
  await page.getByRole('button', { name: 'ತುರ್ತು ಪರಿಶೀಲನೆ', exact: true }).click()
  await page.locator('.triage-answers').first().getByRole('button').first().click()
  await expect.poll(async () => (await heard(page)).said.length).toBeGreaterThan(0)
  expect((await heard(page)).said[0].lang).toBe('kn-IN')

  const before = (await heard(page)).cancels
  await page.getByRole('button', { name: 'ಧ್ವನಿ ಮತ್ತು ಚಾಟ್' }).click()
  expect((await heard(page)).cancels).toBeGreaterThan(before)
})

test('a phone without a voice for the language says so', async ({ page }) => {
  await fakeSpeech(page, ['en-IN'])
  await openAsk(page, 'kn')
  await page.getByRole('button', { name: 'ತುರ್ತು ಪರಿಶೀಲನೆ', exact: true }).click()
  await page.locator('.triage-answers').first().getByRole('button').first().click()
  await expect(page.getByRole('alert').filter({ hasText: 'ಓದಲಾರದು' })).toBeVisible()
})
