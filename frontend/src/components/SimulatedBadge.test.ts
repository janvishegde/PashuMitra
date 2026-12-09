import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { languageStore } from '../i18n/i18n'
import { SimulatedBadge } from './SimulatedBadge'

describe('SimulatedBadge', () => {
  it('renders the label when shown and nothing otherwise', async () => {
    await languageStore.set('en')
    expect(renderToStaticMarkup(createElement(SimulatedBadge, {}))).toContain('SIMULATED')
    expect(renderToStaticMarkup(createElement(SimulatedBadge, { show: false }))).toBe('')
  })
})
