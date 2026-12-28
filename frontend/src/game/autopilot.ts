import { type Ride } from './rides'
import { LENGTH, STEP, at, road, type Road } from './track'
import { asked, grip, wrap, type Input, type Vehicle } from './vehicle'

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
const known = new Map<Road, Map<string, Float32Array>>()

/**
 * The fastest sensible speed at every STEP metres of the road: what each bend allows, then worked backwards so there
 * is always room to brake for the next one. pace 1 uses all the grip; sliding is for someone who drifts the bends. The
 * road studs and the autopilot both read it.
 */
export function paceNotes(ride: Ride, pace: number, sliding = false): Float32Array {
  // By what the notes are worked out from, not by the ride's name: its other bodies (styles.ts) grip and brake differently.
  const key = [ride.id, ride.boostSpeed, ride.grip, ride.down, ride.brake, ride.slide, pace, sliding].join(' ')
  const here = known.get(road) ?? known.set(road, new Map()).get(road)!
  let notes = here.get(key)
  if (notes) return notes
  notes = new Float32Array(LENGTH / STEP + (road.lap ? 0 : 1))
  const more = pace * (sliding ? ride.slide : 1)
  let next = ride.boostSpeed
  // Twice round an endless road, so the end of the lap knows about the bends at its start.
  for (let i = notes.length * (road.lap ? 2 : 1) - 1; i >= 0; i--) {
    const corner = Math.sqrt((ride.grip * more) / Math.max(Math.abs(at(i * STEP).k) - ride.down * more, 1e-4))
    next = Math.min(corner, Math.sqrt(next * next + 2 * ride.brake * 0.8 * STEP), ride.boostSpeed)
    notes[i % notes.length] = next
  }
  here.set(key, notes)
  return notes
}

/** Read the notes at s, which may be laps away. */
export const paceAt = (notes: Float32Array, s: number) => notes[((Math.round(s / STEP) % notes.length) + notes.length) % notes.length]

/**
 * Drives the run-out after the finish, and stands in for a player in tests. Lower pace brakes earlier and corners slower;
 * slides says whether it drifts the bends it can't grip through.
 */
export function autopilot(v: Vehicle, pace = 0.9, maxSpeed = 999, lane = 2.1, slides = false): Input {
  const speed = Math.max(v.speed, 0)
  // Look a quarter of a second ahead, the time it takes to act.
  const target = Math.min(paceAt(paceNotes(v.ride, pace, slides), v.s + speed * 0.25), maxSpeed)
  const k = at(v.s + speed * 0.12).k
  const far = Math.abs(at(v.s + speed * 0.3).k)
  const holds = grip(v.ride, speed)
  const drift = slides && speed > 24 && Math.max(far, Math.abs(k)) * speed ** 2 > holds * (v.drift ? 0.72 : 0.96)

  // Cross to the lane at a sensible angle, and ask for the turning that does it on top of what the road gives.
  const pace_ = Math.max(speed, 6)
  const off = wrap(v.h + v.slip - at(v.s).h)
  const aim = clamp((lane - v.d) * 1.3, -8, 8) / pace_
  const wanted = k * speed + (aim - off) * 3.6
  // The hold on the wheel that asks for that turn: more to the right always turns more to the right.
  let [left, right] = [-1, 1]
  let steer = 0
  for (let i = 0; i < 9; i++) {
    steer = (left + right) / 2
    if (asked(v, steer, k * speed, off) < wanted) left = steer
    else right = steer
  }
  return {
    steer: drift && !v.drift ? Math.sign(at(v.s + speed * 0.3).k) : clamp(steer, -1, 1),
    throttle: clamp((target - speed) * 0.5, 0, 1),
    brake: clamp((speed - target - 0.5) * 0.35, 0, 1),
    reverse: 0,
    drift,
    nitro: false,
  }
}
