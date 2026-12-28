import { describe, expect, test } from 'bun:test'
import { autopilot } from './autopilot'
import { START } from './route'
import { RIDES, type RideId } from './rides'
import { at, road } from './track'
import { ignite, newVehicle, stepVehicle, type Input, type Vehicle } from './vehicle'

// Every control does what it says, and how it must feel in the hands: see "Driving" in CLAUDE.md.
const DT = 1 / 120
const FLAT = 520 // straight
const none: Input = { steer: 0, throttle: 0, brake: 0, reverse: 0, drift: false, nitro: false }
const rolling = (id: RideId, kmh: number) => newVehicle(FLAT, 0, RIDES[id], kmh / 3.6)
/** Hold the controls, kept on the same piece of straight road. Reports metres moved to the right and degrees turned. */
function hold(v: Vehicle, input: Partial<Input>, seconds: number) {
  const from = v.h + v.slip
  let right = 0
  for (let t = 0; t < seconds; t += DT) {
    const c = at(FLAT)
    Object.assign(v, { s: FLAT, d: 0, x: c.x, z: c.z, y: 0, vy: 0, air: 0 })
    stepVehicle(v, { ...none, throttle: 1, ...input }, DT)
    right += v.d
  }
  return { right, turned: (v.h + v.slip - from) * 57.3 }
}

for (const id of ['car', 'bike'] as const)
  describe(id, () => {
    test('answers the keys at once', () => {
      const v = rolling(id, 200)
      // A blink after the key goes down it is on its way: the bike has begun to fall in, the car has turned.
      hold(v, { steer: 1 }, 0.1)
      if (id === 'bike') expect(v.lean).toBeGreaterThan(0.07)
      else expect(v.side).toBeGreaterThan(2)
      expect(hold(rolling(id, 200), { steer: 1 }, 0.8).right).toBeGreaterThan(1.6)
    })

    // People who tried it found it far too sensitive: a tap threw the bike to 40 degrees, a short press to 58.
    test('a short press is a nudge, a longer one a change of lane, and neither throws it over', () => {
      for (const kmh of [120, 200, 300]) {
        const press = (seconds: number) => {
          const v = rolling(id, kmh)
          let lean = 0
          let side = 0
          let right = 0
          for (let t = 0; t < seconds + 1.4; t += DT) {
            right += hold(v, { steer: t < seconds ? 1 : 0 }, DT).right
            lean = Math.max(lean, Math.abs(v.lean) * 57.3)
            side = Math.max(side, Math.abs(v.side))
          }
          // Straight again afterwards, with no weaving.
          expect(Math.abs(hold(v, {}, 0.5).right)).toBeLessThan(0.12)
          return { right, lean, side }
        }
        const [tap, short, long] = [press(0.1), press(0.25), press(0.6)]
        expect(tap.right).toBeGreaterThan(0.12)
        expect(tap.right).toBeLessThan(0.5)
        expect(tap.lean).toBeLessThan(22)
        expect(short.right).toBeGreaterThan(0.5)
        expect(short.right).toBeLessThan(1.3)
        expect(short.lean).toBeLessThan(32)
        expect(long.right).toBeGreaterThan(2)
        expect(long.right).toBeLessThan(5.8)
        expect(long.lean).toBeLessThan(36)
        expect(long.side).toBeLessThan(13)
      }
    })

    test('letting go in the middle of a bend lets it roll back, not whip over to the other side', () => {
      for (let s = 700; s < 6400; s += 60) {
        const tight = Math.abs(at(s + 60).k)
        if (tight < 0.0022 || tight > 0.007) continue
        const k = Math.sign(at(s + 60).k)
        const v = newVehicle(s, 0, RIDES[id], 55)
        for (let i = 0; i < 30; i++) stepVehicle(v, { ...none, throttle: 0.6 }, DT)
        for (let i = 0; i < 42; i++) stepVehicle(v, { ...none, throttle: 0.6, steer: k }, DT)
        for (let i = 0; i < 108; i++) {
          stepVehicle(v, { ...none, throttle: 0.6 }, DT)
          expect(id === 'bike' ? v.lean * k * 57.3 : v.side * k * 2.5).toBeGreaterThan(-30)
        }
      }
    })

    test('flicks from one side to the other without a pause', () => {
      const v = rolling(id, 160)
      hold(v, { steer: -1 }, 0.35)
      // The bike has to roll all the way from one side to the other first.
      hold(v, { steer: 1 }, id === 'bike' ? 0.4 : 0.3)
      expect(hold(v, { steer: 1 }, 0.4).right).toBeGreaterThan(id === 'bike' ? 0.2 : 0.35)
    })

    test('left and right are mirror images', () => {
      expect(hold(rolling(id, 180), { steer: 1 }, 0.6).right).toBeCloseTo(-hold(rolling(id, 180), { steer: -1 }, 0.6).right, 3)
    })

    test('a sweeping bend is flat out, and the driver still has to steer it', () => {
      const run = (steers: boolean, to = 1220) => {
        const v = newVehicle(700, 2.1, RIDES[id], 66) // into the first left and right
        let hits = 0
        while (v.s < to) {
          const c = at(v.s + v.speed * 0.15)
          const want = Math.abs(c.k) > 0.001 ? Math.sign(c.k) : Math.abs(v.d - 2) > 1.5 ? Math.sign(2 - v.d) : 0
          stepVehicle(v, { ...none, throttle: 1, steer: steers && want * (v.d - 2 - want * 2) < 0 ? want : 0 }, DT)
          if (v.hit > 1) hits++
        }
        return { v, hits }
      }
      expect(run(true).hits).toBe(0)
      expect(run(true).v.speed).toBeGreaterThan(66)
      // Hands off, the wide ones carry it out of its lane and the first tighter one puts it in the rail.
      expect(run(false, 1620).hits).toBeGreaterThan(0)
    })

    test('a slide keeps its speed through a hairpin where grip alone has to give it up', () => {
      const through = (drift: boolean) => {
        const v = newVehicle(2900, -1, RIDES[id], 58) // the right hairpin, 85 m at its tightest
        let hits = 0
        while (v.s < 3150) {
          const { steer, drift: slide } = autopilot(v, 1, 999, 2, drift)
          stepVehicle(v, { ...none, throttle: v.speed < 58 ? 1 : 0, steer, drift: slide }, DT)
          if (v.hit > 1) hits++
        }
        return { v, hits }
      }
      expect(through(true).hits).toBe(0)
      expect(through(true).v.speed).toBeGreaterThan(56)
      expect(through(false).v.speed).toBeLessThan(54)
    })

    test('a slide swings the tail and fills the nitro', () => {
      const v = rolling(id, 230)
      const tank = v.nitro
      hold(v, { steer: 1, drift: true }, 1)
      expect(v.drift).toBe(1)
      expect(v.speed * 3.6).toBeGreaterThan(190)
      expect(-v.slip).toBeGreaterThan(RIDES[id].swing * 0.7)
      expect(v.nitro).toBeGreaterThan(tank + 0.18)
      // Let go and it gathers itself up, pointing where it goes.
      hold(v, {}, 0.9)
      expect(v.drift).toBe(0)
      expect(Math.abs(v.slip)).toBeLessThan(0.08)
      expect(v.news.map((n) => n.what)).toContain('drift')
    })

    test('the brake brakes: straight or steering, on the gas or off it, it stops and stays there', () => {
      for (const keys of [{ throttle: 0 }, { throttle: 1 }, { throttle: 0, steer: -1 }, { throttle: 1, steer: 1 }]) {
        const v = rolling(id, 200)
        hold(v, { ...keys, brake: 1 }, 0.8)
        expect(v.drift).toBe(0)
        expect(v.speed * 3.6).toBeLessThan(145)
        hold(v, { ...keys, brake: 1 }, 2.5)
        expect(v.speed).toBe(0)
        const [s, h] = [v.s, v.h]
        hold(v, { ...keys, brake: 1 }, 3)
        expect(v.speed).toBe(0)
        expect(v.s).toBeCloseTo(s, 5)
        expect(v.h).toBeCloseTo(h, 3)
      }
    })

    test('it stays where it was stopped, on a slope as well, once the brake is let go', () => {
      const steep = Array.from({ length: 600 }, (_, i) => i * 10 + 100).reduce((a, b) => (Math.abs(at(b).slope) > Math.abs(at(a).slope) ? b : a))
      const v = newVehicle(steep, 2, RIDES[id], 12)
      for (let i = 0; i < 240; i++) stepVehicle(v, { ...none, brake: 1 }, DT)
      const s = v.s
      for (let i = 0; i < 600; i++) stepVehicle(v, none, DT)
      expect(v.s).toBe(s)
    })

    test('the back arrow slows it to a stop, then backs up in a straight line', () => {
      const v = newVehicle(FLAT, 2, RIDES[id], 30)
      let last = 30
      for (let t = 0; t < 5; t += DT) {
        stepVehicle(v, { ...none, reverse: 1 }, DT)
        expect(v.speed).toBeLessThan(last + 1e-6)
        last = v.speed
      }
      expect(v.speed).toBeLessThan(-6)
      expect(v.speed).toBeGreaterThan(-10)
      expect(v.d).toBeCloseTo(2, 1)
      const s = v.s
      for (let i = 0; i < 60; i++) stepVehicle(v, { ...none, reverse: 1 }, DT)
      expect(v.s).toBeLessThan(s - 2)
      // The brake stops it going backwards as well.
      for (let i = 0; i < 120; i++) stepVehicle(v, { ...none, brake: 1 }, DT)
      expect(v.speed).toBe(0)
    })

    test('backing up, left still swings it to the left', () => {
      const v = newVehicle(FLAT, 2, RIDES[id])
      for (let i = 0; i < 300; i++) stepVehicle(v, { ...none, reverse: 1, steer: -1 }, DT)
      expect(v.d).toBeLessThan(1.5)
    })

    test('it can turn round on the road, and then straight on means back the way it came', () => {
      const v = newVehicle(FLAT, -7, RIDES[id], 6)
      for (let t = 0; t < 12 && Math.cos(v.h - at(v.s).h) > -0.99; t += DT) stepVehicle(v, { ...none, steer: 1, throttle: v.speed < 7 ? 1 : 0, brake: v.speed > 8 ? 1 : 0 }, DT)
      expect(Math.cos(v.h - at(v.s).h)).toBeLessThan(-0.98)
      for (let i = 0; i < 240; i++) stepVehicle(v, { ...none, throttle: 1 }, DT)
      expect(v.s).toBeLessThan(FLAT)
      const d = v.d
      for (let i = 0; i < 120; i++) stepVehicle(v, { ...none, throttle: 1 }, DT)
      expect(Math.abs(v.d - d)).toBeLessThan(0.6)
      expect(Math.cos(v.h - at(v.s).h)).toBeLessThan(-0.98)
      for (let i = 0; i < 60; i++) stepVehicle(v, { ...none, throttle: 1, steer: 1 }, DT) // its right is the road's left
      expect(v.d).toBeLessThan(d - 0.3)
    })

    test('driving or backing straight into a rail at a crawl never spins it round at once', () => {
      for (const way of [1, -1]) {
        const v = newVehicle(FLAT, 5, RIDES[id], 0)
        v.h += 1.4
        for (let i = 0; i < 480; i++) {
          const h = v.h
          stepVehicle(v, { ...none, throttle: way > 0 ? 1 : 0, reverse: way > 0 ? 0 : 1 }, DT)
          expect(Math.abs(v.h - h) * 57.3).toBeLessThan(3)
        }
      }
    })

    test('left and right only steer: standing still, they turn the front wheels and nothing else', () => {
      const v = newVehicle(FLAT, 0, RIDES[id])
      const { s, d, h } = v
      for (let i = 0; i < 120; i++) stepVehicle(v, { ...none, steer: -1 }, DT)
      expect(v).toMatchObject({ s, d, h, speed: 0 })
      expect(v.angle).toBeLessThan(-0.2)
    })

    test('left takes it further left and right further right, in every bend', () => {
      for (let s = 700; s < 6400; s += 90) {
        const [left, none_, right] = [-1, 0, 1].map((steer) => {
          const v = newVehicle(s, 0, RIDES[id], 45)
          for (let i = 0; i < 80; i++) stepVehicle(v, { ...none, throttle: 1, steer }, DT)
          return v.d
        })
        expect(right).toBeGreaterThan(none_ + 0.1)
        expect(left).toBeLessThan(none_ - 0.1)
      }
    })

    // It used to shoot off the road the moment the key was let go in a bend, so people jabbed at the keys and the ride flopped about.
    test('with no key a bend pushes it wide, more so the faster it goes, but never throws it across the road', () => {
      const pushed = (kmh: number) => {
        const v = newVehicle(3005, 3, RIDES[id], kmh / 3.6) // in a right bend of 85 m
        for (let i = 0; i < 50; i++) stepVehicle(v, { ...none, throttle: 1, steer: 1 }, DT)
        const from = v.d
        for (let i = 0; i < 72; i++) stepVehicle(v, { ...none, throttle: 0.5 }, DT)
        return from - v.d
      }
      expect(pushed(120)).toBeGreaterThan(-2)
      expect(pushed(200)).toBeGreaterThan(pushed(120) + 0.3)
      expect(pushed(200)).toBeLessThan(5)
    })

    test('held through a bend it leans in once and stays there, and a moment without the key hardly shows', () => {
      const through = (gap: number) => {
        const v = newVehicle(1330, 2, RIDES[id], 52) // on the straight before a left bend
        const lean: number[] = []
        const d: number[] = []
        for (let since = 0; v.s < 1520; ) {
          const inside = at(v.s + 8).k < -0.0012
          if (inside) since += DT
          stepVehicle(v, { ...none, throttle: v.speed < 52 ? 1 : 0, steer: inside && !(since > 1.2 && since < 1.2 + gap) ? -1 : 0 }, DT)
          if (at(v.s).k < -0.005) lean.push(id === 'bike' ? v.lean * 57.3 : v.side), d.push(v.d)
        }
        return { lean, d }
      }
      const held = through(0)
      expect(held.lean.length).toBeGreaterThan(200)
      const rest = held.lean.slice(Math.round(held.lean.length * 0.35))
      expect(Math.max(...rest) - Math.min(...rest)).toBeLessThan(14)
      const gap = through(0.35)
      const n = Math.min(held.d.length, gap.d.length)
      expect(Math.max(...Array.from({ length: n }, (_, i) => Math.abs(held.d[i] - gap.d[i])))).toBeLessThan(2.2)
    })

    test('holding the key takes it round every bend, flat out, without touching a rail', () => {
      // A slow person: sees where the ride is a fifth of a second late, holds the key through the bend, lets go close to the inside.
      const v = newVehicle(START, 2.1, RIDES[id], 60)
      const seen: [number, number][] = []
      let hits = 0
      while (v.s < road.finish - 50) {
        const { k } = at(v.s + v.speed * 0.35)
        seen.push([Math.abs(k) > 0.0012 ? Math.sign(k) : 0, v.d])
        const [side, d] = seen[Math.max(seen.length - 24, 0)]
        const steer = side ? (d * side < 6.2 ? side : 0) : d > 5.5 ? -1 : d < -1.5 ? 1 : 0
        const before = v.hit
        stepVehicle(v, { ...none, throttle: 1, steer }, DT)
        if (v.hit > 3 && !before) hits++
      }
      expect(hits).toBeLessThan(5)
    })

    test('turning costs speed, and too fast for a bend it runs wide', () => {
      const wide = (kmh: number) => {
        const v = newVehicle(2920, 0, RIDES[id], kmh / 3.6) // the right hairpin, 85 m at its tightest
        for (let i = 0; i < 180; i++) stepVehicle(v, { ...none, throttle: 1, steer: 1 }, DT)
        return v
      }
      expect(wide(290).d).toBeLessThan(wide(170).d - 1)
      expect(wide(290).speed * 3.6).toBeLessThan(255)
    })

    test('nitro goes past the top speed until the tank is dry', () => {
      const v = rolling(id, 300)
      v.nitro = 1
      hold(v, { nitro: true }, 3)
      expect(v.boost).toBe(1)
      expect(v.speed).toBeGreaterThan(RIDES[id].topSpeed + 8)
      hold(v, { nitro: true }, 1.2)
      expect(v.boost).toBe(0)
    })

    test('a second press is perfect inside the bright band, and nothing outside it', () => {
      const press = (tank: number) => {
        const v = rolling(id, 200)
        v.nitro = 1
        ignite(v)
        v.nitro = tank
        hold(v, { nitro: true }, DT)
        return v.boost
      }
      expect(press(0.45)).toBe(2)
      expect(press(0.8)).toBe(1)
      expect(press(0.2)).toBe(1)
    })

    test('a crest taken flat out leaves the ground, and lands', () => {
      const v = newVehicle(road.jumps[0][0] - 130, 2.1, RIDES[id], 80)
      let air = 0
      for (let i = 0; i < 120 * 5; i++) {
        stepVehicle(v, { ...none, throttle: 1 }, DT)
        air = Math.max(air, v.air)
      }
      expect(air).toBeGreaterThan(0.6)
      expect(air).toBeLessThan(2)
      expect(v.air).toBe(0)
      expect(v.news.map((n) => n.what)).toContain('air')
    })

    test('brushing the guardrail costs little, and it slides along instead of sticking', () => {
      const v = newVehicle(FLAT, 5, RIDES[id], 70)
      for (let i = 0; i < 260; i++) stepVehicle(v, { ...none, throttle: 1, steer: 1 }, DT)
      expect(v.speed).toBeGreaterThan(60)
      const s = v.d
      for (let i = 0; i < 90; i++) stepVehicle(v, { ...none, throttle: 1, steer: -1 }, DT)
      expect(v.d).toBeLessThan(s - 1)
    })

    test('100 km/h comes in about two seconds, and it climbs through every gear', () => {
      const v = newVehicle(FLAT, 0, RIDES[id])
      let quick = 0
      for (let t = 0; t < 14; t += DT) {
        hold(v, {}, DT)
        if (!quick && v.speed > 100 / 3.6) quick = t
      }
      expect(quick).toBeGreaterThan(1.2)
      expect(quick).toBeLessThan(2.6)
      expect(v.gear).toBe(5)
    })

    test('the air sets the top speed', () => {
      const v = rolling(id, 100)
      hold(v, {}, 40)
      expect(v.speed).toBeGreaterThan(RIDES[id].topSpeed - 2)
      expect(v.speed).toBeLessThan(RIDES[id].topSpeed + 1)
    })
  })

test('the bike falls into the bend before it turns, and leans as far as a racer', () => {
  const v = rolling('bike', 200)
  hold(v, { steer: 1 }, 0.12)
  const early = { lean: v.lean, side: v.side }
  hold(v, { steer: 1 }, 0.25)
  expect(early.lean / v.lean).toBeGreaterThan(early.side / v.side)
  expect(v.lean * 57.3).toBeGreaterThan(18)
  // The big lean is kept for a slide through a tight bend.
  const w = newVehicle(2900, -1, RIDES.bike, 58)
  let most = 0
  while (w.s < 3100) {
    const { steer, drift } = autopilot(w, 1, 999, 2, true)
    stepVehicle(w, { ...none, throttle: 1, steer, drift }, DT)
    most = Math.max(most, Math.abs(w.lean) * 57.3)
  }
  expect(most).toBeGreaterThan(50)
  expect(most).toBeLessThan(67)
})

test('the drift key alone lifts the front wheel, steering brings it down', () => {
  const v = rolling('bike', 120)
  hold(v, { drift: true }, 1.2)
  expect(v.lift).toBeGreaterThan(0.35)
  hold(v, {}, 1)
  expect(v.lift).toBeLessThan(0.1)
  expect(v.news.map((n) => n.what)).toContain('wheelie')
})
