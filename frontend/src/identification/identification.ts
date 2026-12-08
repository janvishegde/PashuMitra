/**
 * Identification decision logic (BL-3.5/3.6). No real model exists yet: this is
 * the safe wrapper around whatever produces embeddings later. Core rule: an
 * uncertain match is NEVER assigned silently.
 */

export interface Thresholds {
  /** At or above: propose a match (still shown for the owner to confirm in the UI). */
  autoMatch: number
  /** At or above (but below autoMatch): ask the owner to confirm. Below: unknown. */
  confirm: number
  /** Top two candidates closer than this are treated as ambiguous. */
  minMargin: number
}

/** Placeholders until MV-3.3 evaluates a real model. Do not treat as validated. */
export const PLACEHOLDER_THRESHOLDS: Thresholds = {
  autoMatch: 0.92,
  confirm: 0.8,
  minMargin: 0.05,
}

export interface ReferenceEmbedding {
  animal_id: string
  vector: number[]
}

export interface Candidate {
  animal_id: string
  score: number
}

export type IdentificationDecision =
  | { kind: 'match'; animal_id: string; score: number; needs_confirmation: false }
  | { kind: 'confirm'; candidates: Candidate[]; needs_confirmation: true }
  | { kind: 'unknown'; candidates: Candidate[]; needs_confirmation: true }
  | { kind: 'unavailable'; reason: string; needs_confirmation: true }

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (na === 0 || nb === 0) return 0
  return dot / (Math.sqrt(na) * Math.sqrt(nb))
}

/** Best score per animal (several reference images may exist), highest first. */
export function rankCandidates(query: number[], refs: ReferenceEmbedding[]): Candidate[] {
  const best = new Map<string, number>()
  for (const ref of refs) {
    const score = cosineSimilarity(query, ref.vector)
    if (score > (best.get(ref.animal_id) ?? -Infinity)) best.set(ref.animal_id, score)
  }
  return [...best.entries()]
    .map(([animal_id, score]) => ({ animal_id, score }))
    .sort((x, y) => y.score - x.score || x.animal_id.localeCompare(y.animal_id))
}

export function decide(
  candidates: Candidate[],
  thresholds: Thresholds = PLACEHOLDER_THRESHOLDS,
): IdentificationDecision {
  const top = candidates.slice(0, 3)
  if (top.length === 0) return { kind: 'unknown', candidates: [], needs_confirmation: true }

  const [first, second] = top
  const ambiguous = second !== undefined && first.score - second.score < thresholds.minMargin

  if (first.score >= thresholds.autoMatch && !ambiguous) {
    return { kind: 'match', animal_id: first.animal_id, score: first.score, needs_confirmation: false }
  }
  if (first.score >= thresholds.confirm) {
    return { kind: 'confirm', candidates: top, needs_confirmation: true }
  }
  return { kind: 'unknown', candidates: top, needs_confirmation: true }
}

/** Adapter for a future real model. Until then the app reports "unavailable". */
export interface Identifier {
  identify(image: Blob): Promise<IdentificationDecision>
}

export const unavailableIdentifier: Identifier = {
  async identify() {
    return {
      kind: 'unavailable',
      reason: 'Photo identification is not set up yet. Use the ear tag number.',
      needs_confirmation: true,
    }
  },
}

/**
 * Turns a photo into a numeric vector. No real embedder ships yet (MV-3.3): the only built-in
 * one returns null, which makes the flow say "unavailable" instead of guessing.
 */
export interface Embedder {
  readonly name: string
  embed(image: Blob): Promise<number[] | null>
}

export const noEmbedder: Embedder = { name: 'none', embed: async () => null }

export async function identifyWithEmbedder(
  embedder: Embedder,
  image: Blob,
  refs: ReferenceEmbedding[],
  thresholds: Thresholds = PLACEHOLDER_THRESHOLDS,
): Promise<IdentificationDecision> {
  const vector = await embedder.embed(image)
  if (vector === null) return (await unavailableIdentifier.identify(image))
  return decide(rankCandidates(vector, refs), thresholds)
}
