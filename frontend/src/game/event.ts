import type { RideId } from './rides'
import { ALL, COURSES, CRUISES, type CourseId, type CruiseId } from './route'
import type { Crowd, Level } from './traffic'

// What a drive is for. A road can be driven as a race, as it always was, or in a few other ways; the daily drive and the
// career are lists of such drives, and the address of each says all of it: #bike-pass-mirror-drift.

export type Kind = 'race' | 'solo' | 'sprint' | 'drift' | 'overtake' | 'duel'

export interface Rules {
  name: string
  /** What to do, in a line. */
  brief: string
  /** Who else races: the whole field, one of them, or nobody. */
  rivals: 'field' | 'one' | 'none'
  /** Everyday traffic it brings with it, whatever the player's own choice. */
  traffic?: Crowd
  level?: Level
  /** It ends at this gate of the road (counted from 0) instead of at the line. */
  endsAt?: number
  /** Your best run drives beside you. */
  ghost: boolean
  /** What is counted, and kept as the best. */
  score: 'time' | 'drift' | 'passed'
}

export const KINDS: Record<Kind, Rules> = {
  race: { name: 'Race', brief: 'Beat the clock and four rivals to the line.', rivals: 'field', ghost: true, score: 'time' },
  solo: { name: 'Ghost run', brief: 'No rivals. Only the clock, and your own best run beside you.', rivals: 'none', ghost: true, score: 'time' },
  sprint: { name: 'Sprint', brief: 'A minute, flat out: the third checkpoint is the finish.', rivals: 'none', endsAt: 2, ghost: true, score: 'time' },
  drift: { name: 'Drift run', brief: 'Every metre you slide counts. Reach the line with as many as you can.', rivals: 'none', ghost: false, score: 'drift' },
  overtake: { name: 'Overtake', brief: 'The road is busy. Pass as many cars as you can before the line.', rivals: 'none', traffic: 'heavy', ghost: false, score: 'passed' },
  duel: { name: 'Duel', brief: 'One rival, and they don’t give up. Be first across the line.', rivals: 'one', level: 'hard', ghost: false, score: 'time' },
}
/** The ones anybody may choose for any road. A duel is the career's last night. */
export const OPEN: Kind[] = ['race', 'solo', 'sprint', 'drift', 'overtake']

export interface Event {
  course: CourseId
  kind: Kind
}
export interface Drive {
  ride: RideId
  /** A race of some kind, or the endless road. */
  event: Event | null
  /** Which road to cruise on, when it is no race. */
  cruise: CruiseId
}

/** The address of a drive. The first road and the plain race are left out, as they were when there was nothing else. */
export const hashOf = (ride: RideId, event: Event | null, cruise: CruiseId = 'endless') =>
  event ? [ride, ...(event.course === 'coast' ? [] : [event.course]), ...(event.kind === 'race' ? [] : [event.kind])].join('-') : `${ride}-${cruise}`

/** The drive an address asks for, or null if it is some other part of the page. */
export function driveOf(hash: string): Drive | null {
  const [ride, ...rest] = hash.replace(/^#/, '').split('-')
  if (ride !== 'car' && ride !== 'bike') return null
  if (rest.join('-') in CRUISES) return { ride, event: null, cruise: rest.join('-') as CruiseId }
  const kind = rest.at(-1)! in KINDS ? (rest.pop() as Kind) : 'race'
  const course = (rest.join('-') || 'coast') as CourseId
  return course in COURSES ? { ride, event: { course, kind }, cruise: 'endless' } : null
}

export const same = (a: Event, b: Event) => a.course === b.course && a.kind === b.kind

/** How a drive ended, as far as anything is kept of it. */
export interface Result {
  finished: boolean
  place: number
  /** Seconds left. */
  left: number
  /** Metres slid, and cars passed. */
  drift: number
  passed: number
}
/** What a kind counts, from a result. Higher is better. */
export const scoreOf = (kind: Kind, r: Result) => ({ time: r.left, drift: r.drift, passed: r.passed })[KINDS[kind].score]
export const scoreText = (kind: Kind, score: number) => ({ time: `${score.toFixed(1)} s left`, drift: `${Math.round(score)} m of drift`, passed: `${Math.round(score)} cars passed` })[KINDS[kind].score]

// ---- The daily drive -----------------------------------------------------------------------------------

/** 2026-12-28, in the player's own time: the day changes at their midnight. */
export const dayOf = (date: Date, shift = 0) => {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + shift)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** One drive a day, the same for everybody: which road, which way round, and what for. */
export function daily(day: string): Event {
  let h = 2166136261
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return { course: ALL[h % ALL.length], kind: OPEN[(h >>> 8) % OPEN.length] }
}
/** Days in a row, as kept: the last day it was driven and the run it was part of. */
export interface Streak {
  last: string
  run: number
}
/** How many days in a row stand today: yesterday's run is still alive, an older one is over. */
export const streakOn = (kept: Streak, today: Date) => (kept.last === dayOf(today) || kept.last === dayOf(today, -1) ? kept.run : 0)
export const drove = (kept: Streak, today: Date): Streak => (kept.last === dayOf(today) ? kept : { last: dayOf(today), run: streakOn(kept, today) + 1 })

// ---- The career ---------------------------------------------------------------------------------------------

export interface Night extends Event {
  /** What it takes, in words, and whether a result has it. */
  goal: string
  done: (r: Result) => boolean
}
const top = (n: number) => (r: Result) => r.finished && r.place <= n
const made = (r: Result) => r.finished
/** Twelve nights, each open once the one before is done. */
export const CAREER: Night[] = [
  { course: 'coast', kind: 'sprint', goal: 'Reach the third checkpoint', done: made },
  { course: 'coast', kind: 'race', goal: 'Finish in the first three', done: top(3) },
  { course: 'pass', kind: 'drift', goal: 'Slide 600 metres', done: (r) => r.finished && r.drift >= 600 },
  { course: 'storm', kind: 'overtake', goal: 'Pass 25 cars', done: (r) => r.finished && r.passed >= 25 },
  { course: 'noon', kind: 'race', goal: 'Finish in the first three', done: top(3) },
  { course: 'coast-mirror', kind: 'solo', goal: 'Reach the finish', done: made },
  { course: 'pass', kind: 'race', goal: 'Finish first or second', done: top(2) },
  { course: 'storm-reverse', kind: 'drift', goal: 'Slide 700 metres', done: (r) => r.finished && r.drift >= 700 },
  { course: 'noon-mirror', kind: 'overtake', goal: 'Pass 28 cars', done: (r) => r.finished && r.passed >= 28 },
  { course: 'pass-reverse', kind: 'race', goal: 'Finish first or second', done: top(2) },
  { course: 'storm', kind: 'race', goal: 'Win', done: top(1) },
  { course: 'noon', kind: 'duel', goal: 'Beat your rival to the line', done: top(1) },
]
/** Which night a drive is, if it is the next one or one already done. */
export const nightOf = (event: Event, done: number) => CAREER.findIndex((n, i) => i <= done && same(n, event))
