import { GATE_BONUS, START_TIME } from './route'
import { road } from './track'

export interface Race {
  time: number
  nextGate: number
  result: 'running' | 'finished' | 'over'
  /** How many of the road's gates are checkpoints, and where the run ends. */
  gates: number
  finish: number
}

/** A race over the road in use: all of it, or a sprint that ends at one of its gates (counted from 0). */
export const newRace = (endsAt?: number): Race => ({ time: START_TIME, nextGate: 0, result: 'running', gates: endsAt ?? road.gates.length, finish: endsAt === undefined ? road.finish : road.gates[endsAt] })

/** Run the clock and score gates for a car now at arc length s. Returns true when a gate was passed. */
export function tickRace(race: Race, s: number, dt: number): boolean {
  if (race.result !== 'running') return false
  race.time -= dt
  let passed = false
  while (race.nextGate < race.gates && s >= road.gates[race.nextGate]) {
    race.nextGate++
    race.time += GATE_BONUS
    passed = true
  }
  // The line beats the clock: crossing it on the same tick the time runs out still counts.
  if (s >= race.finish) race.result = 'finished'
  else if (race.time <= 0) race.result = 'over'
  race.time = Math.max(race.time, 0)
  return passed
}

/** An endless drive: no clock to beat and nowhere to be, just how long and how far. */
export interface Trip {
  seconds: number
  metres: number
}

export const newTrip = (): Trip => ({ seconds: 0, metres: 0 })

/** 4:07, or 1:04:07 once it has been an hour. */
export function clockText(seconds: number) {
  const s = Math.floor(seconds)
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}
