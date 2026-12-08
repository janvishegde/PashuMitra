import { describe, expect, it } from 'vitest'
import {
  PLACEHOLDER_THRESHOLDS as T,
  cosineSimilarity,
  decide,
  rankCandidates,
  identifyWithEmbedder,
  noEmbedder,
  unavailableIdentifier,
} from './identification'

describe('cosine and ranking', () => {
  it('scores identical 1, orthogonal 0, mismatched/zero 0', () => {
    expect(cosineSimilarity([1, 2], [1, 2])).toBeCloseTo(1)
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0)
    expect(cosineSimilarity([1], [1, 2])).toBe(0)
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0)
  })

  it('keeps the best reference per animal and orders by score', () => {
    const ranked = rankCandidates(
      [1, 0],
      [
        { animal_id: 'a', vector: [0, 1] },
        { animal_id: 'a', vector: [1, 0.1] },
        { animal_id: 'b', vector: [1, 1] },
      ],
    )
    expect(ranked.map((c) => c.animal_id)).toEqual(['a', 'b'])
    expect(ranked).toHaveLength(2)
  })
})

describe('decide - never assign an uncertain identity silently', () => {
  it('matches only at/above autoMatch with a clear margin', () => {
    expect(decide([{ animal_id: 'a', score: T.autoMatch }, { animal_id: 'b', score: 0.5 }]).kind).toBe('match')
  })
  it('asks to confirm just below autoMatch', () => {
    const d = decide([{ animal_id: 'a', score: T.autoMatch - 0.001 }])
    expect(d.kind).toBe('confirm')
    expect(d.needs_confirmation).toBe(true)
  })
  it('asks to confirm when the top two are too close, even if high', () => {
    expect(decide([{ animal_id: 'a', score: 0.97 }, { animal_id: 'b', score: 0.96 }]).kind).toBe('confirm')
  })
  it('is unknown below the confirm threshold and with no candidates', () => {
    expect(decide([{ animal_id: 'a', score: T.confirm - 0.001 }]).kind).toBe('unknown')
    expect(decide([]).kind).toBe('unknown')
  })
  it('boundary: exactly confirm threshold asks to confirm', () => {
    expect(decide([{ animal_id: 'a', score: T.confirm }]).kind).toBe('confirm')
  })
  it('placeholder identifier reports unavailable, requiring confirmation', async () => {
    const d = await unavailableIdentifier.identify(new Blob(['x']))
    expect(d.kind).toBe('unavailable')
    expect(d.needs_confirmation).toBe(true)
  })
})

describe('identifyWithEmbedder', () => {
  it('says unavailable when there is no real embedder', async () => {
    const d = await identifyWithEmbedder(noEmbedder, new Blob(['x']), [{ animal_id: 'a', vector: [1, 0] }])
    expect(d.kind).toBe('unavailable')
  })
  it('uses the decision rules with a TEST-ONLY fake embedder', async () => {
    const fake = { name: 'test-only', embed: async () => [1, 0] }
    const d = await identifyWithEmbedder(fake, new Blob(['x']), [{ animal_id: 'a', vector: [1, 0] }])
    expect(d.kind).toBe('match')
  })
})
