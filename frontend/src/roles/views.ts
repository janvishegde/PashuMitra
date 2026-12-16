import type { MyRole } from './rolesStore'

/**
 * Which app a person sees. A household (farmer, family, paravet) gets the animal app; a verified
 * working role gets its own screen instead. This only decides what is shown: the server refuses
 * anything a role may not do, whatever the screen says.
 */
export const WORK_VIEWS = ['admin', 'vet', 'driver', 'supplier'] as const
export type View = 'household' | (typeof WORK_VIEWS)[number]

const KEY = 'pm.view'

export function viewsFor(roles: MyRole[]): View[] {
  const active = new Set(roles.filter((r) => r.status === 'active').map((r) => r.role))
  // Checking requests is part of the administrator's screen.
  if (active.has('operator')) active.add('admin')
  return ['household', ...WORK_VIEWS.filter((v) => active.has(v))]
}

/** The remembered choice if it is still allowed; else the first working role; else household. */
export function pickView(roles: MyRole[], stored: string | null): View {
  const views = viewsFor(roles)
  return views.find((v) => v === stored) ?? views[1] ?? 'household'
}

export function readView(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function writeView(view: string): void {
  try {
    localStorage.setItem(KEY, view)
  } catch {
    // not remembered
  }
}
