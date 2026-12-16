import type { IconName } from '../components/Icon'

type Tone = 'case' | 'vet' | 'trip' | 'bad'

const BAD = new Set(['rejected', 'vet_declined', 'no_reply', 'call_yourself', 'failed', 'stopped', 'trip_cancelled'])

/** The picture and colour for one step of a case, so it can be followed without reading. */
export function stepStyle(kind: string): { icon: IconName; tone: Tone } {
  if (BAD.has(kind)) return { icon: 'alert', tone: 'bad' }
  if (kind === 'trip_delivered') return { icon: 'home', tone: 'trip' }
  if (kind.startsWith('trip_')) return { icon: 'pin', tone: 'trip' }
  if (kind === 'vet_accepted') return { icon: 'health', tone: 'vet' }
  if (kind === 'vet_note') return { icon: 'list', tone: 'vet' }
  if (kind.startsWith('vet_')) return { icon: 'vet', tone: 'vet' }
  if (kind === 'sent_simulated' || kind === 'retrying') return { icon: 'send', tone: 'vet' }
  if (kind === 'approval_pending') return { icon: 'eye', tone: 'case' }
  if (kind === 'requested') return { icon: 'send', tone: 'case' }
  if (kind === 'approved' || kind === 'closed') return { icon: 'heart', tone: 'case' }
  return { icon: 'paw', tone: 'case' }
}
