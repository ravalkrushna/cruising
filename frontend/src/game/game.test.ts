import { afterEach, describe, expect, test } from 'bun:test'
import { autopilot } from './autopilot'
import { clearLane, meet, newRivals, newTraffic, CROWDS, placeOf, stepRivals, type Other } from './traffic'
import { crash, newVehicle, recover, stepVehicle, type Input, type Vehicle } from './vehicle'
import { RIDES, type Ride } from './rides'
import { STYLES, tuned } from './styles'
import { clockText, newRace, tickRace } from './race'
import { COURSES, CRUISE_IDS, LAP, RACES, START, START_TIME } from './route'
import { REST, FULL, steerOf } from '../ui/tilt'
import { at, COUNT, LENGTH, place, project, road, ROADS, STEP, useRoad, type RoadId } from './track'

const idle: Input = { steer: 0, throttle: 0, brake: 0, reverse: 0, drift: false, nitro: false }

/** The same traffic every time. */
function dice(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}

interface Person {
  pace: number
  /** Fastest they dare to go, m/s. */
  nerve?: number
  slides?: boolean
  nitro?: boolean
  seed?: number
  /** Steers a phone by tilting it, with hands that take time to turn it and are never quite still. */
  tilts?: boolean
  /** With everyday traffic on the road, 0 to 1. */
  busy?: number
}
/** A person at a keyboard: only full presses, decided ten times a second and 0.13 s late, among traffic and rivals. */
function play(which: RoadId, ride: Ride, who: Person) {
  useRoad(ROADS[which])
  const v = newVehicle(road.start, 2.1, ride)
  const traffic = newTraffic(dice(who.seed ?? 1))
  const rivals = !road.lap ? newRivals(ride.id, road.start) : []
  const race = newRace()
  const late: [number, Input][] = []
  const seen = { near: 0, wreck: 0, drift: 0, air: 0, nitro: 0, hits: 0, gas: 0, fast: 0, company: 0 }
  let keys: Input = { ...idle, throttle: 1 }
  let lane = 2.1
  let owed = 0
  let hands = 0 // degrees
  const tremor = dice(who.seed ?? 7)
  let next = 0
  let t = 0
  const done = () => (!road.lap ? race.result !== 'running' : v.s > LENGTH + 900)
  for (; t < 400 && !done(); t += 1 / 60) {
    if (t >= next) {
      next = t + 0.1
      lane = clearLane(v, traffic.cars, lane)
      const want = autopilot(v, who.pace, who.nerve, lane, who.slides)
      owed += want.steer
      const tap = Math.abs(owed) > 0.5 ? Math.sign(owed) : 0
      owed = Math.min(Math.max(owed - tap, -0.6), 0.6)
      // Turned at most 12 degrees in a tenth of a second.
      const turn = Math.sign(want.steer) * (Math.abs(want.steer) > 0.02 ? REST + Math.abs(want.steer) * (FULL - REST) : 0) - hands
      hands += Math.min(Math.max(turn, -12), 12)
      const steer = who.tilts ? steerOf(hands + (tremor() - 0.5) * 4) : tap
      const fire = !!who.nitro && !v.boost && v.nitro > 0.45 && Math.abs(at(v.s + 80).k) < 0.003
      late.push([t + 0.13, { steer, throttle: want.throttle > 0.3 ? 1 : 0, brake: want.brake > 0.35 ? 1 : 0, drift: want.drift, nitro: fire }])
    }
    while (late.length && late[0][0] <= t) keys = late.shift()![1]
    for (let i = 0; i < 2; i++) {
      stepVehicle(v, keys, 1 / 120)
      if (v.hit > 1.5) seen.hits++
    }
    traffic.step(v, who.busy ?? 0, 1 / 60)
    stepRivals(rivals, v, traffic.cars, 1 / 60)
    if (v.wreck && v.wreck <= 0.001) recover(v, lane)
    if (!road.lap) tickRace(race, v.s, 1 / 60)
    if (rivals.some((r) => Math.abs(r.v.s - v.s) < 80)) seen.company += 1 / 60
    seen.gas += keys.throttle / 60
    if (v.speed > 200 / 3.6) seen.fast += 1 / 60
    for (const n of v.news.splice(0)) if (n.what in seen) seen[n.what as keyof typeof seen]++
  }
  return { v, race, seen, t, place: placeOf(v, rivals) }
}

afterEach(() => useRoad(ROADS.coast))

describe.each([...RACES, ...CRUISE_IDS] as const)('the %s road', (which) => {
  test('never runs into itself', () => {
    useRoad(ROADS[which])
    // An endless road has the next lap to stay clear of as well.
    const end = road.lap ? COUNT + 600 : COUNT
    const xs = Array.from({ length: end }, (_, i) => at(i * STEP))
    let closest = Infinity
    for (let i = 0; i < COUNT; i += 4) for (let j = i + 45; j < end; j += 4) closest = Math.min(closest, Math.hypot(xs[i].x - xs[j].x, xs[i].z - xs[j].z))
    expect(closest).toBeGreaterThan(44)
  })

  test('has hairpins wide enough for the cliff geometry', () => {
    useRoad(ROADS[which])
    let k = 0
    for (let s = 0; s < LENGTH; s += STEP) k = Math.max(k, Math.abs(at(s).k))
    expect(1 / k).toBeGreaterThan(25)
  })

  test('projects a world point back to the track coordinates it came from', () => {
    useRoad(ROADS[which])
    const beyond = road.lap ? 300 : -50
    for (let s = -beyond; s < LENGTH + beyond; s += 37)
      for (const d of [-5, 0, 5]) {
        const [x, , z] = place(s, d)
        const p = project(x, z, s + 4)
        expect(Math.abs(p.s - s)).toBeLessThan(0.2)
        expect(Math.abs(p.d - d)).toBeLessThan(0.1)
      }
  })
})

test.each(CRUISE_IDS)('one lap of %s runs into the next without a step, a kink or a change of slope', (id) => {
  useRoad(ROADS[id])
  const a = at(LENGTH - 0.01)
  const b = at(LENGTH + 0.01)
  expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.03)
  expect(Math.abs(a.h - b.h)).toBeLessThan(1e-4)
  expect(Math.abs(a.k)).toBeLessThan(1e-4)
  expect(Math.abs(a.slope - b.slope)).toBeLessThan(0.005)
})

test('every pattern along the road fits the endless lap', () => {
  expect(LENGTH).not.toBe(LAP)
  for (const id of CRUISE_IDS) {
    useRoad(ROADS[id])
    expect(LENGTH).toBe(LAP)
    expect(Math.abs(road.hs.at(-1)!)).toBeLessThan(1e-3) // the turns add up to nothing
    for (const [from, to] of road.towns) expect(from > 200 && to < LAP - 200 && to > from).toBe(true)
    expect(road.towns.length).toBeLessThanOrEqual(8)
  }
  // Pairs of lamps, dashes, studs, reflectors, posts, tarmac grain and patches, rock.
  for (const metres of [92, 24, 9, 4.5, 8, 4, 5, 2.3, 46, 60, 72, 13.8, 1.8, 1.15, 8280 / 1538, 8280 / 753, 8280 / 753 / 5]) expect(Math.abs(LAP / metres - Math.round(LAP / metres))).toBeLessThan(1e-6)
})

test('nothing the driver does on the keys leaves the road or beats the top speed', () => {
  const car = newVehicle(START)
  for (let i = 0; i < 120 * 60; i++) {
    stepVehicle(car, { ...idle, throttle: 1, steer: Math.sign(Math.sin(i / 90)), drift: i % 700 < 200, brake: i % 900 < 60 ? 1 : 0 }, 1 / 120)
    expect(Math.abs(car.d)).toBeLessThan(road.rail - 0.9)
    expect(car.speed).toBeLessThan(car.ride.topSpeed + 4)
    expect(Number.isFinite(car.x + car.z + car.h + car.y)).toBe(true)
  }
})

test('it stops: gas or reverse let go it rolls to rest, and the brake ends a slide', () => {
  for (const ride of [RIDES.car, RIDES.bike]) {
    /** Seconds until it stands. */
    const rest = (v: Vehicle, keys: Partial<Input> = {}) => {
      let t = 0
      for (; Math.abs(v.speed) > 0.01 && t < 60; t += 1 / 120) stepVehicle(v, { ...idle, ...keys }, 1 / 120)
      return t
    }
    expect(rest(newVehicle(900, 2.1, ride, 100 / 3.6))).toBeLessThan(6)
    expect(rest(newVehicle(900, 2.1, ride, -9))).toBeLessThan(1.5)
    const v = newVehicle(900, 2.1, ride, 45)
    const sliding = { steer: 1, drift: true }
    for (let i = 0; i < 60; i++) stepVehicle(v, { ...idle, ...sliding, throttle: 1 }, 1 / 120)
    expect(v.drift).not.toBe(0)
    expect(rest(v, { ...sliding, brake: 1 })).toBeLessThan(4)
  }
})

test('a gate adds ten seconds once', () => {
  const race = newRace()
  expect(tickRace(race, road.gates[0], 1)).toBe(true)
  expect(race.time).toBe(START_TIME + 9)
  expect(tickRace(race, road.gates[0] + 1, 1)).toBe(false)
  expect(race.time).toBe(START_TIME + 8)
})

test('the clock ends the race, but the finish line wins a tie', () => {
  const late = newRace()
  tickRace(late, 0, START_TIME + 1)
  expect(late.result).toBe('over')
  expect(late.time).toBe(0)
  const tie = { ...newRace(), nextGate: road.gates.length }
  tickRace(tie, road.finish, START_TIME)
  expect(tie.result).toBe('finished')
})

for (const ride of Object.values(RIDES)) {
  for (const course of RACES) {
    // With open roads nothing is left to chance: the same keys give the same race, so one run of each says it all.
    test(`a good ${ride.id} race on ${course} is won, with the gas down and time to spare`, () => {
      const run = play(course, ride, { pace: 0.9, slides: true, nitro: true })
      expect(run.race.result).toBe('finished')
      expect(run.race.time).toBeGreaterThan(8)
      expect(run.race.time).toBeLessThan(42)
      // Playing well is nearly enough for the third star.
      expect(Math.abs(run.race.time - COURSES[course].gold)).toBeLessThan(8)
      expect(run.seen.gas / run.t).toBeGreaterThan(0.6)
      expect(run.seen.fast / run.t).toBeGreaterThan(0.65)
      expect(run.seen.drift).toBeGreaterThan(5)
      expect(run.seen.air).toBeGreaterThan(0)
      expect(run.place).toBe(1)
      expect(run.seen.company / run.t).toBeGreaterThan(0.85) // a race, not a drive alone
    })

    test(`a first try at ${course} on the ${ride.id}, without slides or nitro, beats the clock, but does not win`, () => {
      const run = play(course, ride, { pace: 0.86 })
      expect(run.race.result).toBe('finished')
      expect(run.place).toBeGreaterThan(1)
    })

    test(`tilting a phone wins ${course} on the ${ride.id} as well as keys do`, () => {
      for (const seed of [1, 2, 3]) {
        const run = play(course, ride, { pace: 0.9, slides: true, nitro: true, seed, tilts: true })
        expect(run.race.result).toBe('finished')
        expect(run.race.time).toBeGreaterThan(8)
        expect(run.seen.drift).toBeGreaterThan(5)
        expect(run.seen.wreck).toBeLessThan(5)
      }
    })

    test(`a timid ${ride.id} run at ${course} is out of time`, () => {
      expect(play(course, ride, { pace: 0.7, nerve: 50 }).race.result).toBe('over')
    })
  }

  test.each(CRUISE_IDS)(`the ${ride.id} goes round %s and on into the next lap`, (id) => {
    const run = play(id, ride, { pace: 0.85, slides: true })
    expect(run.v.s).toBeGreaterThan(LENGTH + 899)
    expect(run.seen.wreck).toBe(0)
    expect(run.seen.hits).toBeLessThan(40)
  })

  test(`with the traffic turned on, the ${ride.id} meets some of it and still gets round`, () => {
    for (const busy of [CROWDS.light, CROWDS.heavy]) {
      const run = play('endless', ride, { pace: 0.85, slides: true, busy })
      expect(run.v.s).toBeGreaterThan(LENGTH + 899)
      expect(run.seen.near).toBeGreaterThan(3)
      expect(run.seen.wreck).toBeLessThan(16)
    }
  })
}

// Rivals only gave way to traffic, so with the roads open they ground along the player's door for hundreds of metres, and each touch turned the player.
describe.each([RIDES.car, RIDES.bike])('a rival beside the $id', (ride) => {
  const together = (mine: number, theirs: number) => {
    useRoad(ROADS.coast)
    const me = newVehicle(1450, mine, ride, 58)
    const r = { ...newRivals(ride.id, 0, 1)[0], lane: 6.2, hold: [0, 0] as [number, number], v: newVehicle(1450, theirs, ride, 58) }
    return { me, r }
  }
  test('keeps off the doors of a player who is half in its lane, or drops back where there is no room', () => {
    const { me, r } = together(6.2 - ride.halfWidth, 6.2 + ride.halfWidth)
    let crowded = 0
    for (let t = 0; t < 2; t += 1 / 60) {
      for (let i = 0; i < 2; i++) stepVehicle(me, autopilot(me, 0.86, 84, 6.2 - ride.halfWidth, true), 1 / 120)
      stepRivals([r], me, [], 1 / 60)
      if (t > 0.6 && Math.abs(r.v.s - me.s) < ride.halfLength * 2 && Math.abs(r.v.d - me.d) < ride.halfWidth * 2 + 0.2) crowded += 1 / 60
    }
    expect(crowded).toBeLessThan(0.35)
  })
  test('gives way when leant on, and does not turn the player off their line', () => {
    const { me, r } = together(2, 2 + ride.halfWidth)
    const [h, d] = [me.h, r.v.d]
    let turned = 0
    for (let i = 0; i < 20; i++) {
      const before = me.h
      stepRivals([r], me, [], 1 / 60)
      turned += Math.abs(me.h - before)
    }
    expect(Math.abs(me.h - h)).toBeLessThan(0.02)
    expect(turned).toBeLessThan(0.02)
    expect(r.v.d).toBeGreaterThan(d)
  })
})

test('traffic keeps its distance: nothing drives through anything, and two never block our side together', () => {
  const v = newVehicle(START, 2.1, RIDES.car, 60)
  const traffic = newTraffic(dice(7))
  for (let i = 0; i < 60 * 80; i++) {
    v.s += v.speed / 60
    v.d = -30 // out of everyone's way
    traffic.step(v, 1, 1 / 60)
    const ours = traffic.cars.filter((c) => c.speed > 0 && c.s > v.s).sort((a, b) => a.s - b.s)
    for (let k = 1; k < ours.length; k++) expect(ours[k].s - ours[k - 1].s).toBeGreaterThan(20)
  }
  expect(traffic.cars.length).toBeGreaterThan(5)
})

describe('meeting a car', () => {
  const other = (s: number, d: number, speed = 28): Other => ({ kind: 0, s, d, lane: d, speed, paint: 0, knocked: 0, y: 0, vd: 0, vy: 0, tilt: [0, 0, 0], spin: [0, 0, 0], gap: 999 })
  const pass = (ride: Ride, aside: number, set: Partial<Vehicle> = {}, speed = 28) => {
    const v = Object.assign(newVehicle(420, 2.1, ride, 70), set)
    const cars = [other(speed > 0 ? 440 : 480, v.d + aside, speed)]
    const news: string[] = []
    for (let i = 0; i < 150; i++) {
      stepVehicle(v, { ...idle, throttle: 1 }, 1 / 120)
      for (const c of cars) if (!c.knocked) c.s += c.speed / 120
      meet(v, cars, 1 / 120)
      for (const n of v.news.splice(0)) news.push(n.what + n.much.toFixed(0))
    }
    return { v, c: cars[0], news }
  }
  test('passing close pays, and pays double head on', () => {
    expect(pass(RIDES.car, 2.8).news).toContain('near1')
    expect(pass(RIDES.car, 2.8, {}, -28).news).toContain('near2')
    expect(pass(RIDES.car, 4.1).news.join()).not.toContain('near')
  })
  test('running into one wrecks you; with nitro lit the car goes straight through it', () => {
    expect(pass(RIDES.car, 0).news.join()).toContain('wreck')
    const lit = pass(RIDES.car, 0, { boost: 1, nitro: 1 })
    expect(lit.news.join()).toContain('knock')
    expect(lit.c.knocked).toBeGreaterThan(0)
    expect(lit.v.speed).toBeGreaterThan(58)
    expect(pass(RIDES.bike, 0, { boost: 1, nitro: 1 }).news.join()).toContain('wreck')
  })
  test('a wreck costs seconds, not the run', () => {
    const v = newVehicle(420, 2.1, RIDES.bike, 70)
    crash(v, 1)
    let t = 0
    for (; v.wreck > 0.001; t += 1 / 120) stepVehicle(v, idle, 1 / 120)
    recover(v, 2.1)
    expect(t).toBeLessThan(1.7)
    expect(v.speed).toBeGreaterThan(20)
    expect(v.safe).toBeGreaterThan(1)
  })
})

test('the trip timer counts minutes, then hours', () => {
  expect([0, 59.9, 60, 247, 3599, 3847].map(clockText)).toEqual(['0:00', '0:59', '1:00', '4:07', '59:59', '1:04:07'])
})

describe('the other bodies of each ride', () => {
  for (const [id, styles] of Object.entries(STYLES) as [keyof typeof STYLES, (typeof STYLES)['car']][])
    for (const style of styles.slice(1)) {
      const ride = tuned(id, style)
      test(`the ${style.name} is the same machine set up differently, never by more than a third`, () => {
        for (const [what, by] of Object.entries(style.tune)) {
          expect(by).toBeGreaterThan(0.75)
          expect(by).toBeLessThan(1.34)
          expect(ride[what as keyof typeof style.tune]).toBeCloseTo(RIDES[id][what as keyof typeof style.tune] * by!, 6)
        }
        expect(ride.gears.at(-1)!).toBeGreaterThan(ride.topSpeed)
      })
      test(`a good race in the ${style.name} is still won, and a timid one still runs out of time`, () => {
        const good = play('coast', ride, { pace: 0.9, slides: true, nitro: true })
        expect(good.race.result).toBe('finished')
        expect(good.place).toBe(1)
        expect(good.seen.wreck).toBeLessThan(3)
        expect(play('pass', ride, { pace: 0.7, nerve: 50 }).race.result).toBe('over')
      })
    }
})
