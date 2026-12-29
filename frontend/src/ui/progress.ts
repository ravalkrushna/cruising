import { CAREER, dayOf, drove, same, streakOn, type Event, type Kind, type Result, type Streak } from '../game/event'
import type { RideId } from '../game/rides'
import type { CourseId } from '../game/route'

// What is kept between visits besides the races' own records (landing.ts): all of it in this browser, none of it sent anywhere.

/** Storage may be missing or blocked, as in private browsing. Then nothing is remembered. */
export const store = {
  get(key: string) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Carry on without it.
    }
  },
}

/** A choice out of a few, kept under a name: whatever was stored last, if it is still one of them. Where nothing may be stored it holds for this visit. */
export function kept<T extends string>(key: string, among: readonly T[], or: T) {
  let now = among.find((x) => x === store.get(key)) ?? or
  return {
    get: () => now,
    set: (to: T) => store.set(key, (now = to)),
  }
}

/** The best score in the kinds of drive that count something of their own. A race and a ghost run share the race's best time. */
const scoreKey = (kind: Kind, id: RideId, course: CourseId) => `cruising.score.${kind}.${id}.${course}`
export const getScore = (kind: Kind, id: RideId, course: CourseId) => Number(store.get(scoreKey(kind, id, course))) || 0
export const setScore = (kind: Kind, id: RideId, course: CourseId, score: number) => store.set(scoreKey(kind, id, course), String(score))

// ---- The logbook: everything ever driven, added up ---------------------------------------------------

export interface Log {
  metres: number
  seconds: number
  /** Races started, finished, won, and finished without a wreck. */
  starts: number
  finishes: number
  wins: number
  clean: number
  /** m/s, metres, seconds, metres. */
  top: number
  drift: number
  air: number
  wheelie: number
  perfect: number
  downed: number
  passed: number
}
const EMPTY: Log = { metres: 0, seconds: 0, starts: 0, finishes: 0, wins: 0, clean: 0, top: 0, drift: 0, air: 0, wheelie: 0, perfect: 0, downed: 0, passed: 0 }
const LOG = 'cruising.log'
export function getLog(): Log {
  try {
    return { ...EMPTY, ...(JSON.parse(store.get(LOG) ?? '{}') as Partial<Log>) }
  } catch {
    return { ...EMPTY }
  }
}
/** Add to the totals, and keep whichever record is higher. */
export function logged(add: Partial<Log>) {
  const log = getLog()
  for (const [k, v] of Object.entries(add) as [keyof Log, number][]) log[k] = k === 'top' || k === 'drift' || k === 'air' || k === 'wheelie' ? Math.max(log[k], v) : log[k] + v
  store.set(LOG, JSON.stringify(log))
}

// ---- The daily drive and the career --------------------------------------------------------------------

const DAILY = 'cruising.daily'
const streak = (): Streak => {
  const [last = '', run = '0'] = (store.get(DAILY) ?? '').split(' ')
  return { last, run: Number(run) || 0 }
}
/** Days in a row up to now, and whether today's is done. */
export const getStreak = (today = new Date()) => ({ run: streakOn(streak(), today), done: streak().last === dayOf(today) })
export function droveToday(today = new Date()) {
  const now = drove(streak(), today)
  store.set(DAILY, `${now.last} ${now.run}`)
}

const CAREER_KEY = 'cruising.career'
/** How many of the career's nights are done. */
export const getCareer = () => Math.min(Math.max(Math.floor(Number(store.get(CAREER_KEY)) || 0), 0), CAREER.length)
/** If this drive was the next night and met its goal, the career moves on. Says so. */
export function careerAfter(event: Event, result: Result) {
  const done = getCareer()
  const night = CAREER[done]
  if (!night || !same(night, event) || !night.done(result)) return false
  store.set(CAREER_KEY, String(done + 1))
  return true
}

// ---- Stickers: small things to be proud of, each earned once ----------------------------------------------

export interface Sticker {
  id: string
  name: string
  /** How it is earned, in a line. */
  how: string
  has: (log: Log, more: { career: number; days: number }) => boolean
}
export const STICKERS: Sticker[] = [
  { id: 'first', name: 'First finish', how: 'Reach a finish line', has: (l) => l.finishes >= 1 },
  { id: 'win', name: 'Winner', how: 'Win a race', has: (l) => l.wins >= 1 },
  { id: 'clean', name: 'Not a scratch', how: 'Finish without a wreck', has: (l) => l.clean >= 1 },
  { id: 'km10', name: 'Out for a drive', how: 'Drive 10 km', has: (l) => l.metres >= 10_000 },
  { id: 'km100', name: 'Road trip', how: 'Drive 100 km', has: (l) => l.metres >= 100_000 },
  { id: 'fast', name: '300 club', how: 'Reach 300 km/h', has: (l) => l.top * 3.6 >= 300 },
  { id: 'drift', name: 'Sideways', how: 'Hold one drift for 200 m', has: (l) => l.drift >= 200 },
  { id: 'air', name: 'Frequent flyer', how: 'Stay in the air for 1.5 s', has: (l) => l.air >= 1.5 },
  { id: 'perfect', name: 'Perfect timing', how: 'Light a perfect nitro', has: (l) => l.perfect >= 1 },
  { id: 'pass', name: 'Coming through', how: 'Pass 50 cars', has: (l) => l.passed >= 50 },
  { id: 'days', name: 'Three in a row', how: 'Do the daily drive three days running', has: (_, m) => m.days >= 3 },
  { id: 'career', name: 'Champion', how: 'Finish the career', has: (_, m) => m.career >= CAREER.length },
]
const STICKER_KEY = 'cruising.stickers'
export const getStickers = () => new Set((store.get(STICKER_KEY) ?? '').split(' ').filter(Boolean))
/** Which stickers have just been earned, now that the logbook says what it says. They are kept for good. */
export function newStickers(): Sticker[] {
  const have = getStickers()
  const more = { career: getCareer(), days: getStreak().run }
  const log = getLog()
  const fresh = STICKERS.filter((s) => !have.has(s.id) && s.has(log, more))
  if (fresh.length) store.set(STICKER_KEY, [...have, ...fresh.map((s) => s.id)].join(' '))
  return fresh
}
