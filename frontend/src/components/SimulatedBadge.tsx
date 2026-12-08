/** Marks anything that is simulated (fictional vets, mock messages, mock claims). BL-10.8. */
export function SimulatedBadge({ show = true }: { show?: boolean }) {
  return show ? (
    <span className="coming-soon-pill" role="note" aria-label="Simulated, not real">
      SIMULATED
    </span>
  ) : null
}
