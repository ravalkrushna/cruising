import { keyOf } from './input'

// What has been explained, and how often, so that nobody is told twice.

const KEY = 'cruising.tips'
let known: Record<string, number> = {}
try {
  known = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
} catch {} // private windows may refuse: then every visit is a first one

/** Nothing has ever been explained here: somebody's first drive. Asked once, as the page opens. */
export const ROOKIE = Object.keys(known).length === 0

export const isNew = (what: string, times = 1) => (known[what] ?? 0) < times
export function learnt(what: string) {
  known[what] = (known[what] ?? 0) + 1
  try {
    localStorage.setItem(KEY, JSON.stringify(known))
  } catch {}
}

type Doing = 'nitro' | 'drift' | 'brake'
/** What the player's own hands press for it. */
export function keyFor(what: Doing, bike: boolean) {
  const { classList } = document.body
  if (classList.contains('touch')) return { nitro: 'Nitro', drift: bike ? 'Slide' : 'Drift', brake: 'Brake' }[what]
  return keyOf(what)
}
