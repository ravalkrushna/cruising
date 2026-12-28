import { COURSES, CRUISES, ENDLESS_START, LAP, START, type Course, type CourseId, type Cruise, type CruiseId } from './route'

export const STEP = 2

export interface Frame {
  x: number
  y: number
  z: number
  /** Heading in radians: 0 faces -Z, positive turns right (towards +X). */
  h: number
  /** Curvature, 1/m. Positive bends right. */
  k: number
  slope: number
  /** Banking: metres of height for each metre to the right. Bends lean inwards. */
  tilt: number
}

export interface Road {
  length: number
  start: number
  /** Checkpoints and the finish line; an endless road has none. */
  gates: number[]
  finish: number
  jumps: [number, number][]
  galleries: [number, number][]
  /** Stretches of city street, from and to. */
  towns: [number, number][]
  /** The town that is a harbour, if there is one. */
  docks?: [number, number]
  /** Metres from the centre line to the edge of the tarmac, and to the guardrail. */
  half: number
  rail: number
  /** The steepest its bends lean. */
  bank: number
  /** An endless road repeats: each lap lies this far [x, z] from the one before. null for a road with two ends. */
  lap: [number, number] | null
  xs: number[]
  ys: number[]
  zs: number[]
  hs: number[]
  ks: number[]
}

const smooth = (t: number) => t * t * (3 - 2 * t)
/** Curvature shape across one segment: eased ramps over the first and last quarter. Area 0.75. */
const bend = (t: number) => (t < 0.25 ? smooth(t * 4) : t > 0.75 ? smooth((1 - t) * 4) : 1)

/** Turns [length, turn] pairs into a centre line. height gives metres above the sea at s. */
function lay(route: [number, number][], height: (s: number, total: number) => number, rest: Omit<Road, 'length' | 'lap' | 'xs' | 'ys' | 'zs' | 'hs' | 'ks'>, repeats = false): Road {
  const total = route.reduce((sum, [len]) => sum + len, 0)
  const ks: number[] = []
  let seg = 0
  let segStart = 0
  for (let s = 0; s <= total; s += STEP) {
    while (seg < route.length - 1 && s >= segStart + route[seg][0]) segStart += route[seg++][0]
    const [len, turn] = route[seg]
    ks.push(((turn * Math.PI) / 180 / (len * 0.75)) * bend((s - segStart) / len))
  }
  // Adding up steps leaves a hair of heading at the end. Spread it out, or every lap would start with a kink.
  const astray = repeats ? ks.slice(0, -1).reduce((sum, k) => sum + k, 0) / (ks.length - 1) : 0
  const road: Road = { ...rest, length: (ks.length - 1) * STEP, lap: null, xs: [], ys: [], zs: [], hs: [], ks }
  let x = 0
  let z = 0
  let h = 0
  for (let i = 0; i < ks.length; i++) {
    const k = (ks[i] -= astray)
    road.xs.push(x)
    road.zs.push(z)
    road.ys.push(height(i * STEP, total))
    road.hs.push(h)
    const mid = h + (k * STEP) / 2
    x += Math.sin(mid) * STEP
    z -= Math.cos(mid) * STEP
    h += k * STEP
  }
  if (repeats) road.lap = [road.xs.at(-1)!, road.zs.at(-1)!]
  return road
}

const wave = (n: number, s: number, shift = 0) => Math.sin((2 * Math.PI * n * s) / LAP + shift)
/** Rounded crests, sharp enough to fly over at speed. */
const jumps = (list: [number, number][], s: number) =>
  list.reduce((up, [at, high]) => up + (Math.abs(s - at) < 58 ? high * Math.cos((Math.PI * (s - at)) / 116) ** 2 : 0), 0)
const WIDE = { half: 8.5, rail: 9, bank: 0.12 }

const race = ({ route, height: [from, to, hill], ...rest }: Course) =>
  lay(route, (s, total) => from + ((to - from) * s) / total + hill * Math.sin((Math.PI * s) / total) + 6 * Math.sin(s / 170) + 2 * Math.sin(s / 88 + 1) + jumps(rest.jumps, s), { start: START, ...rest, ...WIDE })

/** Up and down for ever: a level with waves on it that come round with the lap. */
const cruise = ({ route, rise: [level, waves], ...rest }: Cruise) =>
  lay(route, (s) => level + waves.reduce((up, [n, high, shift]) => up + high * wave(n, s, shift), 0) + jumps(rest.jumps, s), { start: ENDLESS_START, gates: [], finish: Infinity, jumps: rest.jumps, galleries: rest.galleries, towns: rest.towns, ...WIDE }, true)

export const ROADS: Record<CourseId | CruiseId, Road> = {
  ...(Object.fromEntries(Object.entries(COURSES).map(([id, course]) => [id, race(course)])) as Record<CourseId, Road>),
  ...(Object.fromEntries(Object.entries(CRUISES).map(([id, c]) => [id, cruise(c)])) as Record<CruiseId, Road>),
}
export type RoadId = keyof typeof ROADS

/** The road everything below measures along. Scenery is built, and the ride is driven, on whichever is in use. */
export let road: Road = ROADS.coast
export let COUNT = road.xs.length
export let LENGTH = road.length
export function useRoad(next: Road) {
  road = next
  COUNT = road.xs.length
  LENGTH = road.length
}

/** How many laps on s is; always 0 on a road with two ends. */
export const lapOf = (s: number) => (road.lap ? Math.floor(s / LENGTH) : 0)

const mix = (a: number[], i: number, f: number) => a[i] + (a[i + 1] - a[i]) * f

/** The road at arc length s. On an endless road any s will do, behind the start as well. */
export function at(s: number): Frame {
  const lap = lapOf(s)
  const p = Math.min(Math.max((s - lap * LENGTH) / STEP, 0), COUNT - 1.001)
  const i = Math.floor(p)
  const f = p - i
  const k = mix(road.ks, i, f)
  return {
    x: mix(road.xs, i, f) + (lap && lap * road.lap![0]),
    y: mix(road.ys, i, f),
    z: mix(road.zs, i, f) + (lap && lap * road.lap![1]),
    h: mix(road.hs, i, f),
    k,
    tilt: -road.bank * Math.tanh(k * 230),
    slope: (road.ys[i + 1] - road.ys[i]) / STEP,
  }
}

/** How the road curves up and down at s, 1/m: positive in a dip, negative over a crest. */
export const crest = (s: number) => (at(s + 6).y - 2 * at(s).y + at(s - 6).y) / 36

/** How much higher than the centre line a banked road is d metres to the right. Beyond the rails the ground stays level. */
export const lift = (c: Frame, d: number) => c.tilt * Math.min(Math.max(d, -road.rail - 1), road.rail + 1)

/** World position at arc length s, d metres to the right of the centre line. */
export function place(s: number, d: number, up = 0): [number, number, number] {
  const c = at(s)
  return [c.x + Math.cos(c.h) * d, c.y + lift(c, d) + up, c.z + Math.sin(c.h) * d]
}

/** Track coordinates of a world point, searching from a nearby arc length. */
export function project(x: number, z: number, near: number): { s: number; d: number } {
  let s = near
  let d = 0
  for (let i = 0; i < 4; i++) {
    const c = at(s)
    const dx = x - c.x
    const dz = z - c.z
    d = dx * Math.cos(c.h) + dz * Math.sin(c.h)
    s += (dx * Math.sin(c.h) - dz * Math.cos(c.h)) / Math.max(1 - c.k * d, 0.3)
  }
  return { s: road.lap ? s : Math.min(Math.max(s, 0), LENGTH), d }
}

/** Every third sample of the road in use, running on past both ends of an endless lap. */
let samples: { road: Road; s: number[]; x: number[]; z: number[] } | null = null
function sampled() {
  if (samples?.road === road) return samples
  const over = road.lap ? Math.round(COUNT / 9) * 3 : 0
  samples = { road, s: [], x: [], z: [] }
  for (let i = -over; i < COUNT + over; i += 3) {
    const c = at(i * STEP)
    samples.s.push(i * STEP)
    samples.x.push(c.x)
    samples.z.push(c.z)
  }
  return samples
}

/** Nearest sample, looked for in coarse steps and then closely; for building scenery, not for per-frame use. */
export function nearest(x: number, z: number): { s: number; d: number; dist: number } {
  const all = sampled()
  let best = Infinity
  let near = 0
  const look = (from: number, to: number, step: number) => {
    for (let i = Math.max(from, 0); i < Math.min(to, all.s.length); i += step) {
      const q = (all.x[i] - x) ** 2 + (all.z[i] - z) ** 2
      if (q < best) {
        best = q
        near = i
      }
    }
  }
  look(0, all.s.length, 6)
  look(near - 6, near + 7, 1)
  const s = all.s[near]
  const h = at(s).h
  return { s, d: (x - all.x[near]) * Math.cos(h) + (z - all.z[near]) * Math.sin(h), dist: Math.sqrt(best) }
}
