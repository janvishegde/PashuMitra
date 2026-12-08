import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SimulatedBadge } from './SimulatedBadge'

describe('SimulatedBadge', () => {
  it('renders the label when shown and nothing otherwise', () => {
    expect(renderToStaticMarkup(createElement(SimulatedBadge, {}))).toContain('SIMULATED')
    expect(renderToStaticMarkup(createElement(SimulatedBadge, { show: false }))).toBe('')
  })
})
