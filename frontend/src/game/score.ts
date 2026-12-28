import { road } from './track'
import { COURSES, type CourseId } from './route'
import type { News, Vehicle } from './vehicle'

/** The best of everything in one race, for the card at the end. */
export interface Feats {
  /** m/s */
  top: number
  /** Metres. */
  drift: number
  wheelie: number
  /** Seconds. */
  air: number
  perfect: number
  downed: number
}
export const newFeats = (): Feats => ({ top: 0, drift: 0, wheelie: 0, air: 0, perfect: 0, downed: 0 })

export function note(f: Feats, n: News) {
  if (n.what === 'drift' || n.what === 'air' || n.what === 'wheelie') f[n.what] = Math.max(f[n.what], n.much)
  if (n.what === 'perfect') f.perfect++
  if (n.what === 'knock' && n.much > 1) f.downed++
}

/** What each race gives a star for, and whether a finish in this place, with this many seconds left, has it. */
export const GOALS: [words: (course: CourseId) => string, done: (course: CourseId, place: number, left: number) => boolean][] = [
  [() => 'Reach the finish', () => true],
  [() => 'Come first', (_, place) => place === 1],
  [(id) => `Have ${COURSES[id].gold} s left`, (id, _, left) => left >= COURSES[id].gold],
]
/** As bits, so that stars from different runs add up. */
export const starsFor = (course: CourseId, place: number, left: number) => GOALS.reduce((bits, [, done], i) => bits | (done(course, place, left) ? 1 << i : 0), 0)
export const countStars = (bits: number) => GOALS.filter((_, i) => bits & (1 << i)).length

/** Turned round: how squarely it faces back along the road, from -1 (the right way) to 1. */
export const backwards = (v: Vehicle, roadHeading: number) => -Math.cos(v.h - roadHeading)

/** The same words for the road in use everywhere: how far it is to the finish. */
export const toGo = (s: number, finish = road.finish) => {
  const km = Math.max(finish - s, 10) / 1000
  return km < 1 ? `${Math.round(km * 100) * 10} metres` : `${km.toFixed(1)} km`
}
