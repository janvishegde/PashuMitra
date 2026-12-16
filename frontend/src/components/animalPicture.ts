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

/** Real photos of other animals (see photoCredits.json), used for the made-up demo herd only, so
 * nobody mistakes a stranger's photo for their own animal. */
const CATTLE = ['gir', 'sahiwal', 'hallikar', 'jersey', 'hf', 'deoni']
const BUFFALO = ['1', '2', '4']

export function demoPhoto(species?: string, breed?: string | null, tag?: string | null): string | null {
  if (!tag?.startsWith('DEMO') || (species !== 'cattle' && species !== 'buffalo')) return null
  const n = Number(tag.slice(4)) || 0
  const name = (breed ?? '').toLowerCase()
  const pick =
    species === 'cattle'
      ? (CATTLE.find((c) => name.startsWith(c)) ?? CATTLE[n % CATTLE.length])
      : name.startsWith('jaffarabadi') ? '1' : name.startsWith('mehsana') ? '2' : BUFFALO[n % BUFFALO.length]
  return `/img/photos/${species}-${pick}.jpg`
}
