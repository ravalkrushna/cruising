import { at, place } from './track'
import { newVehicle, wrap, type Vehicle } from './vehicle'

// Your own best run, driving beside you. A run is written down ten times a second, as whole numbers in one short text.

const RATE = 10
/** Along the road (each as the way since the last), across it, nose off the road's direction, lean, body roll, height, front wheels. */
const FIELDS = 7
const SCALE = [100, 100, 1000, 1000, 1000, 100, 1000]

export interface Recorder {
  seconds: number
  marks: number[]
  /** How it was a frame ago. */
  last: number[]
}
export const newRecorder = (): Recorder => ({ seconds: 0, marks: [], last: [] })

const read = (v: Vehicle) => [v.s, v.d, wrap(v.h - at(v.s).h), v.lean, v.roll, v.y, v.angle].map((x, i) => x * SCALE[i])

/** Call after every step of a race. */
export function record(r: Recorder, v: Vehicle, dt: number) {
  const now = read(v)
  const { last } = r
  const was = r.seconds
  r.seconds += dt
  r.last = now
  // For the exact tenth of a second, which falls between two frames: a frame late here and there, and it would drive in jerks.
  for (let tick; (tick = r.marks.length / FIELDS / RATE) <= r.seconds; ) {
    const t = last.length ? (tick - was) / dt : 1
    r.marks.push(...now.map((x, i) => Math.round((last[i] ?? x) + (x - (last[i] ?? x)) * t)))
  }
}

export interface Ghost {
  /** Seconds left on the clock when it crossed the line. */
  left: number
  marks: number[]
}

/** As text, to be kept: about 25 KB for a race. */
export function pack(left: number, { marks }: Recorder) {
  const small = Int16Array.from(marks, (x, i) => (i % FIELDS ? x : x - marks[Math.max(i - FIELDS, 0)]))
  let text = ''
  for (const byte of new Uint8Array(small.buffer)) text += String.fromCharCode(byte)
  return `${left.toFixed(2)} ${marks[0]} ${btoa(text)}`
}

/** null for anything that isn't a whole run. */
export function unpack(text: string | null): Ghost | null {
  try {
    const [left, start, body] = (text ?? '').split(' ')
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
    const marks = [...new Int16Array(bytes.buffer)]
    marks[0] = Number(start)
    for (let i = FIELDS; i < marks.length; i += FIELDS) marks[i] += marks[i - FIELDS]
    return Number(left) > 0 && marks[0] >= 0 && marks.length >= FIELDS * 2 && marks.length % FIELDS === 0 ? { left: Number(left), marks } : null
  } catch {
    return null
  }
}

/** Seconds the ghost takes to its last mark. */
const lasts = (g: Ghost) => (g.marks.length / FIELDS - 1) / RATE

/** Puts v where the ghost was this many seconds into its race. False once it has finished. */
export function haunt(g: Ghost, v: Vehicle, seconds: number) {
  const t = Math.min(Math.max(seconds, 0), lasts(g)) * RATE
  const i = Math.min(Math.floor(t), g.marks.length / FIELDS - 2)
  const [s, d, off, lean, roll, y, angle] = SCALE.map((scale, k) => {
    const from = g.marks[i * FIELDS + k]
    return (from + (g.marks[(i + 1) * FIELDS + k] - from) * (t - i)) / scale
  })
  const ahead = (g.marks[(i + 1) * FIELDS] - g.marks[i * FIELDS]) / SCALE[0]
  const [x, , z] = place(s, d)
  Object.assign(v, { s, d, x, z, h: at(s).h + off, lean, roll, y, angle, air: y > 0.03 ? 1 : 0, speed: ahead * RATE })
  return seconds < lasts(g)
}

/** When the ghost came past here, in seconds from the start. */
export function cameBy(g: Ghost, s: number) {
  for (let i = FIELDS; i < g.marks.length; i += FIELDS) {
    const to = g.marks[i] / SCALE[0]
    const from = g.marks[i - FIELDS] / SCALE[0]
    if (to >= s) return (i / FIELDS - 1 + (s - from) / Math.max(to - from, 1e-6)) / RATE
  }
  return lasts(g)
}

export const newGhost = (ride: Vehicle['ride']) => newVehicle(0, 0, ride)
