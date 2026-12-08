import { layoutVets } from '../vets/mapLayout'
import type { NearbyVet } from '../vets/nearbyVets'

/** Schematic map: you in the centre, vets by direction and relative distance. No tiles. */
export function VetMap({ user, vets }: { user: { lat: number; lon: number }; vets: NearbyVet[] }) {
  const size = 300
  const points = layoutVets(user, vets, size)
  return (
    <figure>
      <svg viewBox={`0 0 ${size} ${size}`} width="100%" role="img"
        aria-label="Schematic map: you in the centre, vets around you. North is up.">
        <rect width={size} height={size} fill="#eef3ee" stroke="#9aa" />
        <text x={size / 2} y="14" textAnchor="middle" fontSize="11">N</text>
        <circle cx={size / 2} cy={size / 2} r="6" fill="#0d47a1" />
        <text x={size / 2 + 9} y={size / 2 + 4} fontSize="10">You</text>
        {points.map((p, i) => (
          <g key={p.id}>
            <circle cx={p.x} cy={p.y} r="6" fill={vets[i]?.is_simulated ? '#999' : '#2e7d32'} />
            <text x={p.x + 8} y={p.y + 4} fontSize="10">{p.label} · {p.distanceKm.toFixed(1)} km</text>
          </g>
        ))}
      </svg>
      <figcaption>Schematic only, not to scale for streets. Grey = simulated vet.</figcaption>
    </figure>
  )
}
