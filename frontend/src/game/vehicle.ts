import { RIDES, type Ride } from './rides'
import { at, lift, project, road } from './track'

// Every control does what it says and nothing else: left goes left, no key goes straight on, the brake stops. Under that,
// simple physics: tyres with only so much grip to share between turning and driving, drag and downforce that grow with
// the square of speed, a body with weight. See "Driving" in CLAUDE.md before changing it.

export interface Input {
  steer: number
  throttle: number
  /** Stops, and holds it there. */
  brake: number
  /** Slows to a stop, then backs up. */
  reverse: number
  /** Slide while steering. On the bike, without steering: a wheelie. */
  drift: boolean
  nitro: boolean
}

/** Things worth telling the player about, and how much of it: metres, or seconds in the air. */
export interface News {
  what: 'drift' | 'air' | 'land' | 'wheelie' | 'nitro' | 'perfect' | 'near' | 'knock' | 'wreck' | 'pass'
  much: number
}

export interface Vehicle {
  ride: Ride
  x: number
  z: number
  /** Where it points. It travels along h + slip. */
  h: number
  slip: number
  vx: number
  vz: number
  s: number
  d: number
  /** Metres above the road, and climbing speed, m/s. */
  y: number
  vy: number
  /** Seconds since the wheels left the ground; 0 on the road. */
  air: number
  /** How hard it came down, m/s, dying away as the springs settle. */
  land: number
  /** Speed along its path, m/s; negative in reverse. */
  speed: number
  /** Turn rate of its path, and of the body swinging about it, rad/s. */
  yaw: number
  wag: number
  /** What the driver asks for, eased as real hands and feet would: -1 to 1, then 0 to 1. */
  steer: number
  gas: number
  pedal: number
  /** Front wheel angle, radians. */
  angle: number
  /** Sliding to the left (-1), to the right (1) or not (0), for how many metres, and how long the driver has asked to stop. */
  drift: number
  slid: number
  away: number
  /** Nitro in the tank, 0 to 1. boost: 0 off, 1 burning, 2 perfect. burn is the flame, eased. */
  nitro: number
  boost: number
  burn: number
  /** Press again while the tank is between these and the burn turns perfect. */
  zone: [number, number]
  held: boolean
  /** Shelter behind another car, 0 to 1. */
  draft: number
  /** Metres on the back wheel. */
  reared: number
  /** Seconds of tumbling left after a crash, which way it spins, and seconds of not being hit again. */
  wreck: number
  spin: number
  safe: number
  /** Acceleration felt on board, m/s²: forwards and to the right. */
  accel: number
  side: number
  /** How hard the tyres are working; above 1 they slide and squeal. */
  work: number
  /** Bike only: lean to the right, its rate, and the nose lifting (wheelie) or dropping, radians. */
  lean: number
  roll: number
  lift: number
  /** Car only: rear wing standing up as an air brake, 0 to 1. */
  wing: number
  gear: number
  revs: number
  /** Seconds left in a gear change. */
  shift: number
  /** Speed into the guardrail on the last step, m/s. */
  hit: number
  news: News[]
}

export const G = 9.81
/** Falls faster than real, so a jump is a moment and not a wait. */
const FALL = 15
const REVERSE = 9
/**
 * What a press of a key asks for. A key is all or nothing, but hands are not: quick and slow are how fast they turn the
 * wheel, 1/s, at a crawl and flat out; `back` and `off` are how many times faster they cross over to the other key and let go.
 * In a bend they let go no quicker than `loose`, 1/s, so a short release opens the line a little instead of throwing it at the rail.
 * A held key crosses the road at `across` m/s, or `tuck` in a bend, where it also holds the bend itself; it takes up that
 * angle at `aim` 1/s, pulling no harder than `lane` m/s². Asking for all the grip at once threw the bike to 40 degrees for a tap.
 * Balance in a bend: with no key it runs up to `wide` m/s towards the outer rail, `settle` as hard; with the key held it stops `inside` m
 * short of the inner rail, more gently (`soft`). It sees the bend `ahead` seconds early. The bike's weight is a spring (`weight` 1/s,
 * `damp`) that rolls at most `flick` rad/s.
 */
export const HANDS = { quick: 11, slow: 8, back: 3, off: 2.5, loose: 3.5, lane: 12.5, across: 7.8, tuck: 3.5, inside: 1.3, wide: 10, settle: 0.5, soft: 0.9, ahead: 0.14, aim: 5, weight: 15, damp: 1.6, flick: 3.4 }
/** Sideways pull at which the bike leans 45 degrees, m/s². */
export const LEANS = 30
/**
 * Tyres, brakes and air, m/s²: rolling, engine braking, the same in reverse, what turning at the limit costs, and stability control's hardest.
 * A real engine brakes by 1.6, and with that it rolled on for 17 seconds after the gas was let go; players said that it would not stop.
 */
const DRAGS = { roll: 0.6, engine: 5, back: 9, scrub: 4, stability: 19 }
/** Nitro used per second, plain and perfect, and earned per second. */
const USE = [0, 0.26, 0.3]
const EARN = { idle: 0.012, drift: 0.24, air: 0.3, wheelie: 0.17, draft: 0.14 }

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const toward = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const smooth = (x: number, from: number, to: number) => {
  const t = clamp((x - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

export function newVehicle(s: number, d = 2.1, ride = RIDES.car, speed = 0): Vehicle {
  const c = at(s)
  return {
    ride, x: c.x + Math.cos(c.h) * d, z: c.z + Math.sin(c.h) * d, h: c.h, slip: 0, vx: Math.sin(c.h) * speed, vz: -Math.cos(c.h) * speed,
    s, d, y: 0, vy: 0, air: 0, land: 0, speed, yaw: 0, wag: 0, steer: 0, gas: 0, pedal: 0, angle: 0, drift: 0, slid: 0, away: 0,
    nitro: 0.35, boost: 0, burn: 0, zone: [0, 0], held: false, draft: 0, reared: 0, wreck: 0, spin: 0, safe: 0,
    accel: 0, side: 0, work: 0, lean: 0, roll: 0, lift: 0, wing: 0, gear: 0, revs: 0.16, shift: 0, hit: 0, news: [],
  }
}

/** Hardest it can corner at this speed, m/s². */
export const grip = (ride: Ride, speed: number, sliding = false) => (ride.grip + ride.down * speed * speed) * (sliding ? ride.slide : 1)
/** Air held back per (m/s)². The engine's power runs out against it at the top speed. */
export const drag = (ride: Ride) => (ride.power / ride.topSpeed - DRAGS.roll) / ride.topSpeed ** 2
/** Hardest it can turn at this speed, rad/s. Standing still it can't; at a walk the wheels turn only so far, a circle of about 7 m, or 11 backing up. */
export const tightest = (ride: Ride, u: number, sliding = false) => Math.min(grip(ride, u, sliding) / Math.max(Math.abs(u), 1), u < 0 ? u * -0.09 : u * 0.14)

/** How far to one side it can go before it meets the rail. A rider leaning that way gets there before the wheels do. */
const reach = (v: Vehicle, side: number) => road.rail - 0.05 - v.ride.halfWidth - Math.max(Math.sin(v.lean) * side, 0) * 0.8

/** 0 on a straight, or as good as, to 1 in a bend that has to be steered. */
const curved = (k: number) => smooth(Math.abs(k), 0.0008, 0.0035)
/**
 * The turn the hands ask for, rad/s. With no key in a bend that is none: it goes straight on. bend is the turn the road
 * itself makes at this speed, off the angle between the ride's path and the road.
 */
export function asked(v: Vehicle, steer: number, bend: number, off: number): number {
  const { ride, speed: u } = v
  const pace = Math.max(Math.abs(u), 1)
  const side = Math.sign(steer)
  const free = steer * Math.min(tightest(ride, u), 1.2) * Math.sign(u || 1)
  // Below 50 km/h or so there is time to turn it any way you like, right round included.
  const fast = smooth(u, 11, 17)
  if (!fast) return free
  // Turned right round, it drives back the way it came, where the road's left is its right.
  const way = Math.cos(off) < 0 ? -1 : 1
  if (way < 0) {
    off = wrap(off + Math.PI)
    bend = -bend
  }
  const tight = curved(bend / pace)
  const hold = Math.min(Math.abs(steer) * 1.5, 1)
  // The key points it across the road at an angle, less of one as the rail comes near. In a bend it settles in the inside lane.
  const space = Math.max(reach(v, side) - 0.3 - HANDS.inside * (steer * bend > 0 ? tight : 0) - v.d * side * way, 0)
  const over = side * Math.min(Math.abs(steer) * (HANDS.across + (HANDS.tuck * (v.drift ? 1.6 : 1) - HANDS.across) * tight), space * (1.6 - HANDS.soft * tight))
  // Unless it is steered in, its weight stays in the bend and the bend pushes it wide: the more of the grip it needs, the faster.
  const wide = -Math.sign(bend) * tight * (steer * bend > 0 ? 1 - hold : 1) * HANDS.wide * Math.min(Math.abs(bend) * pace / grip(ride, u), 1)
  const angle = (over + wide) / pace
  // A nudge for a change of lane, both hands when it is running off the road.
  const most = (HANDS.lane * (1 - HANDS.settle * tight * (1 - hold)) + Math.max(Math.abs(angle - off) * pace - HANDS.across, 0) * 1.6) / pace
  let turn = bend * tight + clamp((angle - off) * HANDS.aim * (1 - 0.35 * tight), -most, most)
  // Steering against a bend goes straight on first, and turns with the road only once it is crossing it as fast as was asked.
  if (steer * turn < 0) turn *= 1 - hold * (1 - smooth(off * side, Math.abs(angle) * 0.5, Math.abs(angle) + 1e-6))
  return free + (turn - free) * fast
}

/** Light the nitro. A perfect one burns harder. */
export function ignite(v: Vehicle, perfect = false) {
  v.boost = perfect ? 2 : 1
  // The band sits a little past halfway down whatever was in the tank.
  v.zone = perfect ? [0, 0] : [v.nitro * 0.36, v.nitro * 0.56]
  v.news.push({ what: perfect ? 'perfect' : 'nitro', much: 0 })
}

/** Hit something solid. side is where the blow came from. */
export function crash(v: Vehicle, side: number) {
  if (v.wreck) return
  v.wreck = 1.5
  v.spin = -side * (v.ride.id === 'car' ? 6.5 : 1.6)
  v.drift = v.boost = v.lift = 0
  v.vy = v.ride.id === 'car' ? 4.2 : 1.5
  v.news.push({ what: 'wreck', much: v.speed })
}

/** Back on the road after a crash, rolling, with a moment's grace. */
export function recover(v: Vehicle, d: number) {
  const { s, ride, nitro, news } = v
  Object.assign(v, newVehicle(s, d, ride, 26), { nitro, news, safe: 2.2, gas: 1, gear: 1 })
}

function engine(v: Vehicle, dt: number) {
  const { gears, shift } = v.ride
  const u = Math.abs(v.speed)
  v.shift = Math.max(v.shift - dt, 0)
  if (!v.shift) {
    if (v.gear < gears.length - 1 && u > gears[v.gear] * 0.98) {
      v.gear++
      v.shift = shift
    } else if (v.gear > 0 && u < gears[v.gear - 1] * (v.gas > 0.5 ? 0.84 : 0.72)) {
      v.gear--
      v.shift = shift * 0.6
    }
  }
  // The back wheels spin up in a slide, and nitro makes the engine scream.
  const revs = Math.min(u / gears[v.gear] + (v.drift ? 0.12 : 0) + 0.1 * v.burn + (v.air ? 0.15 : 0), 1)
  v.revs += (Math.max(revs, 0.16) - v.revs) * toward(20, dt)
}

/** Advance the vehicle by dt (keep it at or under 1/60 s). */
export function stepVehicle(v: Vehicle, input: Input, dt: number) {
  const { ride } = v
  const bike = ride.id === 'bike'
  const c = at(v.s)
  let u = v.speed
  let path = v.h + v.slip
  const off = wrap(path - c.h)
  v.hit = 0
  v.land *= Math.exp(-7 * dt)
  v.safe = Math.max(v.safe - dt, 0)

  // Hands and feet take a moment.
  const ease = (now: number, to: number, on: number, away: number) => now + (to - now) * toward(Math.abs(to) > Math.abs(now) && to * now >= 0 ? on : away, dt)
  const down = !v.wreck
  const backing = input.reverse > 0 && !input.brake
  v.gas = ease(v.gas, down && !input.brake && !backing ? input.throttle : 0, 12, 20)
  v.pedal = ease(v.pedal, down ? Math.max(input.brake, backing && u > 0.3 ? input.reverse : 0) : 0, 12, 24)
  const to = down ? input.steer : 0
  const hurry = (HANDS.slow + (HANDS.quick - HANDS.slow) * clamp(1 - Math.abs(u) / 60, 0, 1)) * (v.drift ? 2 : 1)
  v.steer = ease(v.steer, to, hurry, to ? hurry * HANDS.back : hurry * HANDS.off + (HANDS.loose - hurry * HANDS.off) * curved(c.k))
  engine(v, dt)

  // ---- Nitro ----
  const press = input.nitro && !v.held && down
  v.held = input.nitro
  if (press && !v.boost && v.nitro > 0.12) ignite(v)
  else if (press && v.boost === 1 && v.nitro > v.zone[0] && v.nitro < v.zone[1]) ignite(v, true)
  if (v.boost) {
    v.nitro = Math.max(v.nitro - USE[v.boost] * dt, 0)
    if (!v.nitro || input.brake || backing) v.boost = 0
  }
  v.burn += ((v.boost ? 0.7 + 0.3 * (v.boost - 1) : 0) - v.burn) * toward(v.boost ? 9 : 4, dt)

  // ---- Slides ----
  const flying = v.air > 0.1
  const stopping = input.brake > 0.5 || backing // brake means brake: a sliding tyre hardly does
  if (!v.drift && down && !flying && !stopping && input.drift && Math.abs(input.steer) > 0.3 && u > 18) {
    v.drift = Math.sign(input.steer)
    v.slid = v.away = 0
  }
  const inward = v.steer * v.drift
  if (v.drift) {
    v.slid += u * dt
    const against = input.steer * v.drift < -0.4
    v.away = against || (Math.abs(input.steer) < 0.3 && !input.drift) ? v.away + dt : 0
    if (v.away > (against ? 0.16 : 0.32) || u < 14 || flying || stopping) {
      if (v.slid > 30) v.news.push({ what: 'drift', much: v.slid })
      if (v.slid > 90 && !flying && !stopping) u += 2.5 // the tyres bite and fling it out of the bend
      v.drift = 0
    }
  }

  // ---- Turning ----
  const pace = Math.max(Math.abs(u), 1)
  const bend = (c.k * u) / Math.max(1 - c.k * v.d, 0.4)
  // Braking hard takes some of the tyres' grip, and a banked road adds some.
  const bank = Math.max(-Math.sign(bend) * c.tilt, 0) * G
  const most = (tightest(ride, u, !!v.drift) * Math.sqrt(1 - 0.3 * v.pedal * v.pedal) + (v.drift ? 0 : Math.min(bank / pace, Math.abs(u) * 0.05))) * (flying ? 0.1 : 1)
  let turn: number
  if (v.wreck) turn = bend - off * 3
  else turn = flying ? 0 : asked(v, v.steer, (at(v.s + u * HANDS.ahead * (bike ? 1 : 0.7)).k * u) / Math.max(1 - c.k * v.d, 0.4), off) * (v.lift > 0.2 ? 0.45 : 1)
  const over = Math.max(Math.abs(turn) / Math.max(most, 1e-3) - 1, 0) // asking for more than there is
  turn = clamp(turn, -most, most)
  // A bike falls into the bend and turns because it leans: it turns by as much as it has leant so far.
  const want = v.wreck ? Math.sign(v.spin) * 1.42 : clamp(Math.atan((turn * u) / LEANS), -1.06, 1.06) + v.drift * 0.1
  if (bike && down && !flying) turn = clamp(turn + ((Math.tan(v.lean) - Math.tan(want)) * LEANS) / pace, -most, most)
  v.yaw += (turn - v.yaw) * toward(ride.quick * (v.drift ? 0.75 : 1), dt)
  path += v.yaw * dt

  // The body swings on a loose spring about the way it travels, so it flicks in and wags once coming out.
  if (v.wreck && !bike) {
    v.slip = wrap(v.slip - v.spin * dt)
    v.spin *= Math.exp(-0.9 * dt)
  } else {
    const swing = v.drift ? v.drift * ride.swing * (0.62 + 0.38 * inward) : ((v.yaw * u) / grip(ride, u)) * (bike ? 0.09 : 0.08) // the nose leads into a bend
    v.wag += ((swing + v.slip) * 62 - v.wag * 9.6) * dt // slip is minus the swing
    v.slip -= v.wag * dt
  }

  // ---- Speed ----
  // The engine pushes with what grip the turning leaves over; the air pushes back with the square of the speed.
  const used = v.drift ? 0.6 : clamp(Math.abs(v.yaw * u) / grip(ride, u), 0, 1)
  const air = drag(ride) * u * u * (1 - 0.35 * v.draft) * (1 + 0.8 * v.wing * v.pedal)
  let push = v.gas * Math.min(ride.launch, ride.power / pace) * Math.sqrt(1 - 0.8 * used * used) * (v.shift ? 0.3 : 1) - Math.sign(u) * (air + DRAGS.roll + (1 - v.gas) * (u < 0 ? DRAGS.back : DRAGS.engine))
  if (v.boost) push += ride.kick * (v.boost > 1 ? 1.4 : 1) * Math.max(1 - (u / ride.boostSpeed) ** 3, 0)
  // Turning costs speed. Too fast for the bend, and stability control brakes until the tyres hold again, sliding or not.
  push -= v.drift ? 0.6 + 5 * Math.min(Math.abs(v.slip), 0.7) ** 2 : u > 12 ? DRAGS.scrub * used ** 3 : 0
  if (u > 12) push -= Math.min(over * 40, DRAGS.stability)
  if (flying) push *= 0.35
  push -= c.slope * G * 0.45
  if (backing && u <= 0.3) push = u > -REVERSE ? -8 * input.reverse : 0
  if (v.wreck) push = -u * 1.5
  u += push * dt
  // The brakes only ever slow it. Once it stands, it stands.
  const slowed = v.pedal * ride.brake * (v.drift || flying ? 0.2 : 1) * dt
  if (!v.wreck && slowed) {
    push -= (Math.sign(u) * Math.min(slowed, Math.abs(u))) / dt
    u -= Math.sign(u) * Math.min(slowed, Math.abs(u))
  }
  if (Math.abs(u) < 0.4 && (input.brake || (!input.throttle && !backing))) u = v.yaw = 0

  // ---- Leaving the ground ----
  const climb = c.slope * u
  if (!v.air) v.vy = v.wreck > 1.45 ? v.vy : Math.max(v.vy, climb)
  v.vy -= FALL * dt
  v.y += (v.vy - climb) * dt
  if (v.y <= 0) {
    if (v.air > 0.12) {
      v.land = climb - v.vy
      v.news.push({ what: 'land', much: v.land })
    }
    if (v.air > 0.45 && down) v.news.push({ what: 'air', much: v.air })
    v.y = v.air = 0
    v.vy = climb
  } else v.air += dt

  // ---- What it earns ----
  const rear = bike && down && input.drift && !v.drift && Math.abs(input.steer) < 0.3 && input.throttle > 0 && u > 8 && !flying
  if (!v.boost)
    v.nitro = Math.min(v.nitro + dt * (EARN.idle + (v.drift ? EARN.drift : 0) + (flying ? EARN.air : 0) + (v.lift > 0.2 ? EARN.wheelie : 0) + EARN.draft * v.draft), 1)

  // ---- How the body sits ----
  v.accel += (push - v.accel) * Math.min(dt * 12, 1)
  v.side += (v.yaw * u - v.side) * Math.min(dt * 24, 1)
  v.wing += ((v.pedal > 0.4 && u > 22 ? 1 : v.boost || v.drift ? 0.45 : 0) - v.wing) * toward(v.pedal > 0.4 ? 9 : 4, dt)
  // In a slide the front wheels point where it is going, not where its nose is.
  v.angle = clamp(v.drift ? v.slip * 0.9 + v.steer * 0.12 : (v.yaw * (bike ? 1.4 : 2.7)) / (Math.sign(u || 1) * Math.max(Math.abs(u), 4)) + v.steer * (0.05 + ride.lock * smooth(-Math.abs(u), -7, 0)), -ride.lock, ride.lock)
  v.work = flying ? 0 : v.wreck ? 1.8 : v.drift ? 1.3 + Math.abs(v.slip) : Math.max(Math.abs(v.yaw * u) / grip(ride, u), v.pedal * (u > 5 ? 0.98 : 0), v.gas > 0.9 && u < 9 ? 1.3 : 0)
  if (bike) {
    const fast = v.wreck ? 7 : HANDS.weight
    v.roll += (fast * fast * (want - v.lean) - HANDS.damp * fast * v.roll) * dt
    if (!v.wreck) v.roll = clamp(v.roll, -HANDS.flick, HANDS.flick)
    v.lean += v.roll * dt
    const nose = rear ? 0.44 : v.boost && u < 70 ? 0.17 : v.gas > 0.9 && u < 20 && u > 1 ? 0.13 : v.pedal > 0.7 && u > 14 && Math.abs(v.lean) < 0.3 ? -0.075 : 0
    v.lift += (nose - v.lift) * toward(nose > v.lift ? 4 : 6, dt)
    if (rear) v.reared += u * dt
    else {
      if (v.reared > 40) v.news.push({ what: 'wheelie', much: v.reared })
      v.reared = 0
    }
  }

  v.x += Math.sin(path) * u * dt
  v.z -= Math.cos(path) * u * dt

  // ---- Guardrails: a glancing blow slides along, a steep one bounces off ----
  const p = project(v.x, v.z, v.s)
  const limit = reach(v, Math.sign(p.d))
  if (Math.abs(p.d) > limit) {
    const side = Math.sign(p.d)
    const e = at(p.s)
    const over = Math.abs(p.d) - limit
    v.x -= Math.cos(e.h) * side * over
    v.z -= Math.sin(e.h) * side * over
    p.d = side * limit
    const angle = wrap(path - e.h)
    const into = u * Math.sin(angle) * side
    v.hit = Math.max(into, 0.01)
    if (into > 0) {
      u *= 1 - (into > 1.5 ? Math.min(into * ride.crash, 0.25) : 0)
      u -= Math.sign(u) * Math.min(15 * dt, Math.abs(u))
      // It turns the ride along itself, whichever way that was going. Slow and steep, that takes a moment.
      const back = Math.cos(angle) < 0 ? -1 : 1
      const along = wrap(e.h + (back < 0 ? Math.PI : 0) - (side * back * Math.sign(u) * Math.min(into * 0.22, 2.4)) / Math.max(pace, 8) - path)
      path += pace < 14 ? clamp(along, -4 * dt, 4 * dt) : along
      v.yaw = e.k * u * back // the rail leads it round; without this it stuck there, the key held and no turn building up
      if (into > 7) v.drift = 0
    }
  }
  v.h = path - v.slip
  v.s = p.s
  v.d = p.d
  v.speed = u
  v.vx = Math.sin(path) * u
  v.vz = -Math.cos(path) * u
  if (!road.lap && v.s < 3 && v.vx * Math.sin(c.h) < v.vz * Math.cos(c.h)) v.speed = 0 // nothing behind the start
  if (v.wreck) v.wreck = Math.max(v.wreck - dt, 0.001)
}

/** World height of the wheels. */
export const height = (v: Vehicle) => {
  const c = at(v.s)
  return c.y + lift(c, v.d) + v.y
}
