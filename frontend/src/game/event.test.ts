import { afterEach, expect, test } from 'bun:test'
import { CAREER, daily, dayOf, driveOf, drove, hashOf, KINDS, OPEN, streakOn, type Kind } from './event'
import { newRace, tickRace } from './race'
import { ALL, COURSES, CRUISE_IDS } from './route'
import { at, COUNT, ROADS, STEP, useRoad, road } from './track'
import { newRivals } from './traffic'

afterEach(() => useRoad(ROADS.coast))

test('every drive has an address, and the address leads back to it', () => {
  for (const ride of ['car', 'bike'] as const) {
    for (const cruise of CRUISE_IDS) expect(driveOf(`#${hashOf(ride, null, cruise)}`)).toEqual({ ride, event: null, cruise })
    expect(hashOf(ride, null)).toBe(`${ride}-endless`) // as it always was
    for (const course of ALL)
      for (const kind of Object.keys(KINDS) as Kind[]) expect(driveOf(`#${hashOf(ride, { course, kind })}`)).toEqual({ ride, event: { course, kind }, cruise: 'endless' })
  }
  expect(hashOf('car', { course: 'coast', kind: 'race' })).toBe('car') // as it always was
  expect(hashOf('bike', { course: 'pass', kind: 'race' })).toBe('bike-pass')
  for (const other of ['#career', '#garage', '#car-nowhere', '#bikes', '']) expect(driveOf(other)).toBeNull()
})

test.each(ALL)('%s, a road made from another, still has its gates in order, its line on a straight and room beside itself', (id) => {
  useRoad(ROADS[id])
  const { gates, finish, towns, galleries } = COURSES[id]
  const { start } = road
  expect([...gates].sort((a, b) => a - b)).toEqual(gates)
  expect(gates[0]).toBeGreaterThan(start + 600)
  expect(finish).toBeGreaterThan(gates.at(-1)! + 200)
  expect(finish).toBeLessThan(road.length - 600)
  for (let s = finish - 150; s < finish + 60; s += 10) expect(Math.abs(at(s).k)).toBeLessThan(0.0005)
  for (const [a, b] of [...towns, ...galleries]) expect(b).toBeGreaterThan(a)
  expect(towns[0][0]).toBeLessThan(start)
  expect(towns.at(-1)![1]).toBeGreaterThan(finish)
  const xs = Array.from({ length: COUNT }, (_, i) => at(i * STEP))
  let closest = Infinity
  for (let i = 0; i < COUNT; i += 6) for (let j = i + 45; j < COUNT; j += 6) closest = Math.min(closest, Math.hypot(xs[i].x - xs[j].x, xs[i].z - xs[j].z))
  expect(closest).toBeGreaterThan(44)
})

test('a sprint ends at its gate, with the gates before it counted', () => {
  useRoad(ROADS.coast)
  const race = newRace(KINDS.sprint.endsAt)
  expect(race.finish).toBe(road.gates[2])
  tickRace(race, road.gates[1] + 1, 1)
  expect(race.nextGate).toBe(2)
  expect(race.result).toBe('running')
  tickRace(race, road.gates[2] + 1, 1)
  expect(race.result).toBe('finished')
  expect(race.nextGate).toBe(2)
})

test('the daily drive is the same all day, changes with the day, and is one anybody may choose', () => {
  const days = Array.from({ length: 60 }, (_, i) => dayOf(new Date(2026, 11, 1 + i)))
  expect(new Set(days).size).toBe(60)
  expect(daily(days[0])).toEqual(daily(dayOf(new Date(2026, 11, 1, 23, 59))))
  const seen = days.map(daily)
  expect(new Set(seen.map((e) => e.course)).size).toBeGreaterThan(6)
  expect(new Set(seen.map((e) => e.kind)).size).toBe(OPEN.length)
  for (const e of seen) expect(OPEN).toContain(e.kind)
})

test('days in a row grow by one a day, wait a day, and start again after a day missed', () => {
  const day = (n: number) => new Date(2026, 11, n, 12)
  let kept = drove({ last: '', run: 0 }, day(1))
  expect(kept.run).toBe(1)
  kept = drove(kept, day(1))
  expect(kept.run).toBe(1) // twice in a day is still a day
  kept = drove(kept, day(2))
  expect(kept.run).toBe(2)
  expect(streakOn(kept, day(3))).toBe(2) // not yet driven, still alive
  expect(streakOn(kept, day(4))).toBe(0)
  expect(drove(kept, day(4)).run).toBe(1)
  expect(drove(drove({ last: '', run: 0 }, new Date(2026, 11, 31, 12)), new Date(2027, 0, 1, 12)).run).toBe(2)
})

test('the career is twelve different nights that end in a duel, and each asks for something a finish can give', () => {
  expect(CAREER.length).toBe(12)
  expect(new Set(CAREER.map((n) => `${n.course} ${n.kind}`)).size).toBe(12)
  expect(CAREER.at(-1)!.kind).toBe('duel')
  const best = { finished: true, place: 1, left: 30, drift: 5000, passed: 500 }
  for (const night of CAREER) {
    expect(night.done(best)).toBe(true)
    expect(night.done({ ...best, finished: false })).toBe(false)
  }
})

test('easy rivals mean to be behind where normal ones are, hard ones ahead, and a duel is one rival', () => {
  const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map((level) => newRivals('car', 330, 4, level))
  for (let i = 0; i < 4; i++) {
    expect(easy[i].hold[1]).toBeLessThan(normal[i].hold[1])
    expect(hard[i].hold[1]).toBeGreaterThan(normal[i].hold[1])
    expect(easy[i].pace).toBeLessThan(hard[i].pace)
  }
  const duel = newRivals('bike', 330, 4, 'hard', true)
  expect(duel.length).toBe(1)
  expect(duel[0].name).toBe(normal[0].name)
})
