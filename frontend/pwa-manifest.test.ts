import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { pwaManifest } from './pwa-manifest'

function pngSize(file: string): { width: number; height: number } {
  const buf = readFileSync(file)
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG')
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

describe('PWA manifest', () => {
  it('is installable: name, standalone display, start_url and 192/512 icons', () => {
    expect(pwaManifest.name).toBe('PashuMitra')
    expect(pwaManifest.display).toBe('standalone')
    expect(pwaManifest.start_url).toBe('/')
    const sizes = pwaManifest.icons.map((i) => i.sizes)
    expect(sizes).toContain('192x192')
    expect(sizes).toContain('512x512')
  })

  it('has a maskable icon', () => {
    expect(pwaManifest.icons.some((i) => i.purpose === 'maskable')).toBe(true)
  })

  it('every listed icon exists in public/ with the declared dimensions', () => {
    for (const icon of pwaManifest.icons) {
      const file = join(__dirname, 'public', icon.src)
      expect(existsSync(file), `${icon.src} missing`).toBe(true)
      const [w, h] = icon.sizes.split('x').map(Number)
      expect(pngSize(file)).toEqual({ width: w, height: h })
    }
  })

  it('apple touch icon exists and is 180x180', () => {
    const file = join(__dirname, 'public', 'apple-touch-icon.png')
    expect(pngSize(file)).toEqual({ width: 180, height: 180 })
  })
})
