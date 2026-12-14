/** The pilot districts (ADR-014) with the approximate position of each district's main town,
 * for a farmer who does not want to share the phone's location. Names are in i18n. */
export const DISTRICTS = [
  { id: 'bengaluruUrban', lat: 12.97, lon: 77.59 },
  { id: 'bengaluruRural', lat: 13.25, lon: 77.71 },
  { id: 'ramanagara', lat: 12.72, lon: 77.28 },
  { id: 'kolar', lat: 13.14, lon: 78.13 },
  { id: 'chikkaballapura', lat: 13.43, lon: 77.73 },
  { id: 'tumakuru', lat: 13.34, lon: 77.1 },
  { id: 'mandya', lat: 12.52, lon: 76.9 },
] as const

export type DistrictId = (typeof DISTRICTS)[number]['id']
