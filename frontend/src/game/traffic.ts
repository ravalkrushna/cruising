import { autopilot } from './autopilot'
import { RIDES, type RideId } from './rides'
import { at, LENGTH, lift, road } from './track'
import { crash, height, newVehicle, recover, stepVehicle, type Vehicle } from './vehicle'

// Everyone else on the road. Traffic lives in track coordinates only: it needs no handling, just a place and a speed.
// Rivals are real vehicles driven by the autopilot, so they slide, fly, boost and crash by the same rules as the player.

/** Half length, half width and height in metres, and how common each is. Order matches the models in scene/others.ts. */
export const KINDS = [
  { name: 'sedan', long: 2.3, wide: 0.9, high: 1.4, share: 0.42 },
  { name: 'suv', long: 2.25, wide: 0.96, high: 1.55, share: 0.3 },
  { name: 'van', long: 2.45, wide: 1.0, high: 2, share: 0.16 },
  { name: 'truck', long: 3.4, wide: 1.2, high: 2.9, share: 0.12 },
] as const

/** How busy the road is, 0 to 1. Off unless the player asks for it in the pause menu: open roads are what this game is about. */
export const CROWDS = { off: 0, light: 0.15, heavy: 0.5 }
export type Crowd = keyof typeof CROWDS

/** Lane centres. Traffic keeps right, so the left half of the road comes towards you. */
export const LANES = { ours: [2.1, 6.2], theirs: [-2.1, -6.2] }
/** How far ahead traffic appears, beyond where its lamps show. */
const AHEAD = 640

export interface Other {
  kind: number
  s: number
  d: number
  /** Along the road; negative comes towards you. */
  speed: number
  lane: number
  /** 0 to 1: which colour it is painted. */
  paint: number
  /** Seconds since it was hit, 0 while it drives; then it flies on its own. */
  knocked: number
  y: number
  vd: number
  vy: number
  tilt: [number, number, number]
  spin: [number, number, number]
  /** Metres ahead of the player on the last step. */
  gap: number
}

const toward = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const sign = (x: number) => (x < 0 ? -1 : 1)

export function newTraffic(rand = Math.random) {
  const cars: Other[] = []
  const spawn = (s: number, ours: boolean): Other => {
    let pick = rand()
    const kind = Math.max(KINDS.findIndex((k) => (pick -= k.share) < 0), 0)
    // Lorries keep to the outside lane.
    const lane = (ours ? LANES.ours : LANES.theirs)[KINDS[kind].name === 'truck' || rand() < 0.5 ? 1 : 0]
    return { kind, s, d: lane, lane, speed: (ours ? 1 : -1) * (24 + rand() * 9), paint: rand(), knocked: 0, y: 0, vd: 0, vy: 0, tilt: [0, 0, 0], spin: [0, 0, 0], gap: 999 }
  }
  return {
    cars,
    /** busy runs from 0, an empty road, to 1, rush hour. */
    step(v: Vehicle, busy: number, dt: number) {
      for (let i = cars.length - 1; i >= 0; i--) {
        const c = cars[i]
        const { k } = at(c.s)
        if (c.knocked) {
          c.knocked += dt
          c.vy -= 15 * dt
          c.y += c.vy * dt
          c.d += c.vd * dt
          if (c.y < 0) {
            c.y = 0
            c.vy = c.vy < -3 ? -c.vy * 0.35 : 0
            c.vd *= 0.8
            c.speed *= Math.exp(-1.1 * dt)
            for (let a = 0; a < 3; a++) c.spin[a] *= c.vy ? 0.6 : Math.exp(-3 * dt)
          }
          for (let a = 0; a < 3; a++) c.tilt[a] += c.spin[a] * dt
          const edge = road.rail - KINDS[c.kind].wide
          if (Math.abs(c.d) > edge) {
            c.d = sign(c.d) * edge
            c.vd *= -0.4
          }
        } else {
          c.d += Math.min(Math.max(c.lane - c.d, -1.6 * dt), 1.6 * dt)
          // Keep a distance from the next one, whichever lane it is in, so two never block the road side by side.
          for (const o of cars) if (o !== c && !o.knocked && o.speed * c.speed > 0) {
            const gap = (o.s - c.s) * sign(c.speed)
            if (gap > 0 && gap < 34) c.speed = sign(c.speed) * Math.min(Math.abs(c.speed), Math.abs(o.speed) * (gap < 26 ? 0.96 : 1))
          }
          // Now and then one changes lane, but never right in front of you.
          if (c.kind < 2 && c.speed > 0 && c.s - v.s > 130 && rand() < 0.06 * dt) c.lane = LANES.ours[c.lane === LANES.ours[0] ? 1 : 0]
        }
        c.s += (c.speed * dt) / (1 - k * c.d)
        if (c.speed > 0 && c.s > v.s + AHEAD) c.s = v.s + AHEAD
        if (c.s < v.s - 60 || (c.knocked > 5 && c.s < v.s)) cars.splice(i, 1)
      }
      // One new one at a time, far ahead and well clear of the last, so there is always a way through.
      for (const ours of [true, false]) {
        const mine = cars.filter((c) => c.speed > 0 === ours && !c.knocked)
        const last = Math.max(v.s + 120, ...mine.map((c) => c.s))
        const apart = (ours ? 70 : 100) + (1 - busy) * 170
        if (busy && last < v.s + AHEAD - apart * 0.6) {
          const s = mine.length < 3 ? last + apart * (0.6 + rand() * 0.8) : v.s + AHEAD
          if (road.lap || s < LENGTH - 20) cars.push(spawn(s, ours))
        }
      }
      meet(v, cars, dt)
    },
  }
}
export type Traffic = ReturnType<typeof newTraffic>

/** Send one flying. */
function knock(c: Other, by: number, side: number, rand = Math.random) {
  const heavy = c.kind > 1 ? 0.65 : 1
  c.knocked = 0.001
  // On ahead and off to the side: what you hit must never fill your view.
  c.speed = by * 1.1 + 6
  c.vd = side * (9 + rand() * 5)
  c.vy = Math.min(4 + by * 0.06, 9) * heavy
  c.spin = [(rand() - 0.3) * 6 * heavy, side * (2 + rand() * 5) * heavy, side * (1.5 + rand() * 5) * heavy]
}

/** Near misses, slipstream and collisions between a vehicle and the traffic. */
export function meet(v: Vehicle, cars: Other[], dt: number) {
  let sheltered = 0
  for (const c of cars) {
    const k = KINDS[c.kind]
    const before = c.gap
    c.gap = c.s - v.s
    if (c.knocked || Math.abs(c.gap) > 60) continue
    // One more left behind, for whoever is counting.
    if (before > 0 && c.gap <= 0 && c.speed > 0 && !v.wreck) v.news.push({ what: 'pass', much: 1 })
    const aside = c.d - v.d
    const wide = k.wide + v.ride.halfWidth
    const long = k.long + v.ride.halfLength
    const closing = v.speed - c.speed
    if (c.speed > 0 && c.gap > 5 && c.gap < 42 && Math.abs(aside) < 1.5 && v.speed > 30) sheltered = 1
    // Level with it and past: how close was that?
    const space = Math.abs(aside) - wide
    if (before > 0 && before < 30 && c.gap <= 0 && !v.wreck && v.speed > 33 && closing > 14 && space > 0 && space < 1.35 && v.y < k.high) {
      const twice = c.speed < 0 ? 2 : 1
      if (!v.boost) v.nitro = Math.min(v.nitro + (v.ride.id === 'bike' ? 0.1 : 0.08) * twice, 1)
      v.news.push({ what: 'near', much: twice })
    }
    if (Math.abs(c.gap) > long || space > 0 || v.y > k.high * 0.8) continue
    const side = sign(aside)
    if (v.wreck || v.safe) {
      if (v.wreck) knock(c, v.speed, side)
      continue
    }
    const car = v.ride.id === 'car'
    if (car && v.boost && closing > 8) {
      // Nitro goes through anything.
      knock(c, v.speed, side)
      v.speed *= c.kind === 3 ? 0.8 : 0.93
      v.nitro = Math.min(v.nitro + 0.1, 1)
      v.news.push({ what: 'knock', much: 1 })
    } else if (-space < (car ? 0.95 : 0.4) || closing < 9) {
      // A swipe along the side: both are thrown apart. Drawing up slowly behind one only takes your speed.
      const { h } = at(v.s)
      const push = c.gap > long * 0.8 && closing < 9 ? 0 : -space + 0.06
      v.x -= Math.cos(h) * side * push
      v.z -= Math.sin(h) * side * push
      v.h -= side * Math.min(0.02 + closing * 0.0006, 0.06)
      v.speed -= push ? Math.max(closing, 0) * 0.09 : Math.max(closing, 0)
      v.hit = Math.max(v.hit, 2 + Math.abs(closing) * 0.08)
      v.roll -= side * 1.6
      if (closing > 26) knock(c, v.speed * 0.5, side)
      else c.d += side * 0.12
    } else {
      crash(v, side)
      knock(c, v.speed, side)
    }
  }
  v.draft += (sheltered - v.draft) * toward(sheltered ? 2.5 : 5, dt)
}

/** The lane with the most road ahead of it, changing only for a good reason. */
export function clearLane(v: Vehicle, cars: Other[], now: number, lanes = LANES.ours) {
  let best = now
  let most = -1
  for (const lane of new Set([now, ...lanes])) {
    let free = lane === now ? 330 : 300
    for (const c of cars) {
      const gap = c.s - v.s
      const closing = v.speed - c.speed
      if (gap < -9 || closing <= 0 || (!c.knocked && Math.abs(c.lane - lane) > 2.6 && Math.abs(c.d - lane) > 2.6) || (c.knocked && Math.abs(c.d - lane) > 2.6)) continue
      free = Math.min(free, (Math.max(gap, 0) * Math.max(v.speed, 10)) / closing)
    }
    if (free > most) {
      most = free
      best = lane
    }
  }
  return best
}

// ---- Rivals -------------------------------------------------------------------------------

export interface Rival {
  v: Vehicle
  name: string
  /** Its paint, the second colour that tells it from anyone else, and what marks it on the map and over its roof. */
  paint: [body: number, second: number]
  mark: string
  /** How much of the grip they use, and how fast they are willing to go, m/s. */
  pace: number
  nerve: number
  lane: number
  /** Where it means to be, metres ahead of the player: at the start of the race and by the end. */
  hold: [number, number]
  /**
   * How readily it waits for a player who is behind: its clock slows by 1% for every so many metres (times 0.01) it is further ahead than it means to be.
   * The back of the grid waits soonest, so a careful driver gets past somebody in the first third of a race and not only at the end.
   */
  wait: number
  /** Sideways speed while it is being thrown off the road, m/s. */
  flung: number
}

const DRIVERS = [
  { name: 'Vega', paint: [0xc00a1c, 0xf4f4f4], mark: '#ff6474', pace: 0.95, nerve: 94, hold: [52, -14], wait: 260 },
  { name: 'Mistral', paint: [0x0b38e0, 0xffc400], mark: '#6d9bff', pace: 0.92, nerve: 90, hold: [34, -24], wait: 170 },
  { name: 'Koda', paint: [0xf5a800, 0x101216], mark: '#ffc933', pace: 0.89, nerve: 87, hold: [17, -36], wait: 70 },
  { name: 'Juno', paint: [0x079a52, 0xff7a14], mark: '#3fdd90', pace: 0.86, nerve: 84, hold: [2, -48], wait: 40 },
] satisfies Omit<Rival, 'v' | 'lane' | 'flung'>[]

/** How hard they make it: how much of their pace they use, and how many metres further ahead (or behind) they mean to be. */
export const LEVELS = { easy: { pace: 0.95, ahead: -34 }, normal: { pace: 1, ahead: 0 }, hard: { pace: 1.03, ahead: 24 } }
export type Level = keyof typeof LEVELS

/**
 * The grid: the best start furthest ahead, two abreast. The player lines up last. A duel is against the best of them alone,
 * who then stays with you to the line.
 */
export function newRivals(ride: RideId, from: number, count = DRIVERS.length, level: Level = 'normal', duel = false): Rival[] {
  const { pace, ahead } = LEVELS[level]
  const field = DRIVERS.slice(-count).slice(0, duel ? 1 : count)
  return field.map((r, i, all) => ({
    ...r,
    pace: r.pace * pace,
    hold: duel ? [30, -6] : [r.hold[0] + ahead, r.hold[1] + ahead],
    flung: 0,
    lane: LANES.ours[i % 2 ? 0 : 1],
    v: newVehicle(from + (all.length - i) * 11, LANES.ours[i % 2 ? 0 : 1], RIDES[ride]),
  }))
}

export function stepRivals(rivals: Rival[], me: Vehicle, traffic: Other[], dt: number) {
  for (const r of rivals) {
    const { v } = r
    const ahead = v.s - me.s
    r.lane = clearLane(v, traffic, r.lane)
    // Beside the player it stays on its own side of them, with a gap between the doors. From behind it comes past where the road is widest.
    const room = me.ride.halfWidth + v.ride.halfWidth + 0.7
    const side = ahead > -6 || Math.abs(v.d - me.d) > room ? sign(v.d - me.d) : -sign(me.d)
    const beside = ahead > -25 && ahead < 8 && !me.wreck
    const lane = beside ? side * Math.min(Math.max(side * r.lane, side * me.d + room), 7.7) : r.lane
    // A race is only a race with someone near. Whoever falls behind lives a little faster, whoever runs away a little
    // slower, so all four stay in sight of the player; by the end they have less left, and a good drive beats them.
    const done = Math.min(Math.max((me.s - road.start) / (road.finish - road.start), 0), 1)
    const want = r.hold[0] + (r.hold[1] - r.hold[0]) * done
    const rush = Math.min(Math.max(1 + (want - ahead) / (ahead > want ? r.wait : 260), 0.67 + 0.19 * (r.wait / 260)), 1.24)
    const input = autopilot(v, r.pace, r.nerve, lane, true)
    if (beside && ahead > -5 && (lane - me.d) * side < room - 0.5) Object.assign(input, { throttle: 0, brake: 0.3, drift: false }) // no room there: it drops back
    input.nitro = !v.boost && v.nitro > (done < 0.03 ? 0.3 : 0.55) && ahead < want + 30 && Math.abs(at(v.s + 90).k) < 0.003
    if (v.s > LENGTH - 120) Object.assign(input, { throttle: 0, brake: 1 })
    const steps = Math.max(Math.ceil(dt * 100), 1)
    for (let i = 0; i < steps; i++) stepVehicle(v, input, (dt * rush) / steps)
    if (v.wreck) {
      const { h } = at(v.s)
      v.x += Math.cos(h) * r.flung * dt
      v.z += Math.sin(h) * r.flung * dt
      r.flung *= Math.exp(-1.2 * dt)
    }
    // They meet the same traffic, though their near misses are nobody's business.
    for (const c of traffic) {
      const k = KINDS[c.kind]
      if (c.knocked || v.wreck || Math.abs(c.s - v.s) > k.long + 2 || Math.abs(c.d - v.d) > k.wide + v.ride.halfWidth) continue
      if (v.ride.id === 'car' && v.boost) knock(c, v.speed, sign(c.d - v.d))
      else if (!v.safe) {
        knock(c, v.speed, sign(c.d - v.d))
        crash(v, sign(c.d - v.d))
      }
    }
    if (v.wreck && v.wreck <= 0.001) recover(v, r.lane)
    v.news.length = 0
    touch(me, r, dt)
  }
}

/** Two racers side by side lean on each other. With nitro lit, a car puts the other one out for a moment. */
function touch(me: Vehicle, r: Rival, dt: number) {
  const { v } = r
  const gap = v.s - me.s
  const aside = v.d - me.d
  const over = me.ride.halfWidth + v.ride.halfWidth + 0.05 - Math.abs(aside)
  if (over <= 0 || Math.abs(gap) > me.ride.halfLength + v.ride.halfLength || me.wreck || v.wreck || me.safe || v.safe || Math.abs(me.y - v.y) > 1.3) return
  const side = sign(aside)
  const closing = me.speed - v.speed
  if (me.boost && gap > 0 && closing > 5) {
    crash(v, -side)
    v.speed = me.speed * 1.12 + 6
    v.vy = 6.5
    r.flung = side * 12
    me.nitro = Math.min(me.nitro + 0.25, 1)
    me.news.push({ what: 'knock', much: 2 })
    return
  }
  const { h } = at(me.s)
  // The rival gives way as far as the rail lets it. The player feels the bump, and keeps their own line.
  const give = Math.min(over * 0.8, Math.max(7.9 - side * v.d, 0))
  for (const [who, by, turn] of [[me, give - over, -0.1], [v, give, 0.7]] as const) {
    who.x += Math.cos(h) * side * by
    who.z += Math.sin(h) * side * by
    who.h += side * turn * dt
  }
  me.hit = Math.max(me.hit, 1.8)
  // Running into the back of one passes the speed on.
  if (over > 0.5 && Math.abs(gap) > 2 && closing * gap > 0) {
    me.speed -= closing * 0.6
    v.speed += closing * 0.5
  }
}

/** 1 for the leader. */
export const placeOf = (me: Vehicle, rivals: Rival[]) => 1 + rivals.filter((r) => r.v.s > me.s).length

// ---- Nitro cells --------------------------------------------------------------------------

/** Cells to pick up, in threes, laid down along the road where they lead somewhere useful. */
export function layCells() {
  const cells: { s: number; d: number }[] = []
  const lanes = [2.1, 6.2, 2.1, -2.1, 6.2]
  for (let i = 0, s = 620; s < LENGTH - 400; i++, s += 540 + ((i * 97) % 5) * 60) for (let k = 0; k < 3; k++) cells.push({ s: s + k * 16, d: lanes[i % lanes.length] })
  return cells
}
export type Cell = ReturnType<typeof layCells>[number]

/** Which cell the vehicle has just driven through, or -1. taken holds the ones that are gone, and when. */
export function pickUp(v: Vehicle, cells: Cell[], taken: Map<number, number>, now: number) {
  const s = road.lap ? ((v.s % LENGTH) + LENGTH) % LENGTH : v.s
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    if (Math.abs(c.s - s) > 2.6 || Math.abs(c.d - v.d) > v.ride.halfWidth + 0.75 || v.y > 2 || now - (taken.get(i) ?? -99) < 60) continue
    taken.set(i, now)
    v.nitro = Math.min(v.nitro + 0.11, 1)
    return i
  }
  return -1
}

/** World height of the road surface under a traffic car. */
export const ground = (s: number, d: number) => at(s).y + lift(at(s), d)
export { height }
