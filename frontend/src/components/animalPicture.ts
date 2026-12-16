/** Drawn stand-in pictures for an animal with no photo of its own. Picked from the id, so one
 * animal keeps the same picture. They are illustrations, never used to identify an animal. */
const DRAWINGS: Record<string, number> = { cattle: 4, buffalo: 2, goat: 2 }

export function animalDrawing(species: string | undefined, id: string | undefined): string | null {
  const count = species ? DRAWINGS[species] : undefined
  if (!count || !id) return null
  let hash = 0
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return `/img/${species}-${(hash % count) + 1}.svg`
}
