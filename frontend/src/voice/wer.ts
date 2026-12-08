/** Word error rate = (substitutions + deletions + insertions) / reference words. */
export function wordErrorRate(reference: string, hypothesis: string): number {
  const norm = (s: string) => s.toLowerCase().replace(/[.,!?;:।]/g, '').split(/\s+/).filter(Boolean)
  const ref = norm(reference)
  const hyp = norm(hypothesis)
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1

  let prev = Array.from({ length: hyp.length + 1 }, (_, j) => j)
  for (let i = 1; i <= ref.length; i++) {
    const cur = [i]
    for (let j = 1; j <= hyp.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1),
      )
    }
    prev = cur
  }
  return prev[hyp.length] / ref.length
}
