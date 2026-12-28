import * as THREE from 'three'
import type { Vehicle } from '../game/vehicle'
import { at, lift, place, project, road } from '../game/track'

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const { lerp, clamp, smoothstep } = THREE.MathUtils

/** How much of the ride's sideways movement the camera copies, on a straight and in a bend. The rest is seen as it crossing the screen. */
const FOLLOW = 0.74
const BEND_FOLLOW = 0.96
/** Behind and above, close behind, low over the road, on the nose, and through the driver's eyes. */
export const VIEWS = ['chase', 'close', 'low', 'nose', 'driver'] as const
export type View = (typeof VIEWS)[number]

export function buildCamera(calm: boolean) {
  const camera = new THREE.PerspectiveCamera(58, 1, 0.16, 11000)
  let view: View = 'chase'
  let h = 0
  let track = 0 // the camera's own position across the road
  let hop = 0 // how much of a jump it has followed
  let roll = 0
  let pace = 0
  let shake = 0
  let clock = 0
  let surge = 0
  let aloft = 0 // off the ground, eased
  let sway = 0 // the driver's head, thrown about by bends, gas and brakes
  let nod = 0
  const pos = new THREE.Vector3()
  const look = new THREE.Vector3()
  const seen = new THREE.Vector3()
  const soft = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

  /** Keep the same sense of width on a phone held upright as on a wide monitor. */
  const setFov = (vertical: number) => {
    const wide = Math.tan((vertical * Math.PI) / 360)
    const need = Math.max(wide, 0.6 / camera.aspect)
    camera.fov = Math.min((Math.atan(need) * 360) / Math.PI, 92)
    camera.updateProjectionMatrix()
  }

  /** Turn just enough to keep the whole ride in the picture. A phone held upright is only a few metres wide. */
  const keepInView = (car: Vehicle, y: number) => {
    camera.updateMatrixWorld()
    // Its middle, which a leaning bike carries well to the inside of its wheels.
    const over = Math.sin(car.lean) * 0.7
    camera.worldToLocal(seen.set(car.x + Math.cos(car.h) * over, y + 0.7 * Math.cos(car.lean), car.z + Math.sin(car.h) * over))
    const wide = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect
    const x = seen.x / -seen.z
    // Seen from the side a ride takes up its length, over twice its width, and its tail is the end nearest the lens.
    const turn = Math.atan2(look.x - pos.x, pos.z - look.z) - car.h
    const half = car.ride.halfWidth * Math.max(1, Math.abs(Math.cos(turn)) + 2.8 * Math.abs(Math.sin(turn))) + 0.75 * Math.abs(Math.sin(car.lean - roll))
    const most = Math.max(wide * 0.92 + half / seen.z, wide * 0.1)
    const free = most * 0.55 // no help at all up to here, then gently more
    const extra = Math.abs(x) - free
    if (extra <= 0) return
    const kept = free + (most - free) * Math.tanh(extra / (most - free))
    camera.rotateY(-Math.sign(x) * (Math.atan(Math.abs(x)) - Math.atan(kept)))
  }

  /** The road's rumble, the nitro's kick and every knock, as small quick turns of the head. */
  const rattle = (car: Vehicle, dt: number) => {
    shake *= Math.exp(-5 * dt)
    if (calm) return
    const buzz = 0.0016 * smoothstep(pace, 0.6, 1.2) + 0.0032 * car.burn + shake * 0.022
    camera.rotateX((Math.sin(clock * 47) + 0.6 * Math.sin(clock * 83 + 2)) * buzz)
    camera.rotateY(Math.sin(clock * 53 + 4) * buzz * 0.6)
    camera.rotateZ(Math.sin(clock * 61 + 1) * buzz)
  }

  return {
    camera,
    get view() {
      return view
    },
    set view(to: View) {
      view = to
    },
    /** The next view round. */
    turn() {
      view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]
      return view
    },
    snap(car: Vehicle) {
      h = car.h
      track = car.d * FOLLOW
      roll = pace = shake = surge = hop = sway = nod = aloft = 0
    },
    kick(amount: number) {
      shake = Math.min(Math.max(shake, amount), 1)
    },

    /** With the ride. intro runs 1 to 0 while the camera swings round from the nose. body is where the driver sits. */
    chase(car: Vehicle, dt: number, intro = 0, body?: THREE.Object3D) {
      clock += dt
      const bike = car.ride.id === 'bike'
      const c = at(car.s)
      const ground = c.y + lift(c, car.d)
      const y = ground + car.y
      pace += (clamp(car.speed / car.ride.topSpeed, 0, 1.3) - pace) * soft(3, dt)
      const path = car.h + car.slip
      const wide = calm ? 0.4 : 1

      if ((view === 'nose' || view === 'driver') && body && !car.wreck) {
        const seated = view === 'driver'
        body.updateWorldMatrix(true, false)
        pos.set(...(seated ? car.ride.eyes : car.ride.nose))
        if (seated && !calm) {
          // A head is heavy: it leans out of the bend, goes forward under braking and back under power.
          sway += (clamp(-car.side * 0.0011, -0.035, 0.035) * (bike ? 0.4 : 1) - sway) * soft(6, dt)
          nod += (clamp(car.accel * 0.0014, -0.04, 0.022) - nod) * soft(5, dt)
          pos.x += sway
          pos.z += nod
        }
        camera.position.copy(body.localToWorld(pos))
        const nose = car.h + (bike ? wrap(at(car.s + car.speed * 0.35).h - car.h) * 0.45 : car.steer * 0.05) // the eyes go into the bend first
        h += wrap(nose - h) * soft(16, dt)
        camera.up.set(0, 1, 0)
        const ahead = at(car.s + 12)
        const fall = car.air ? clamp(car.vy / Math.max(car.speed, 25), -0.3, 0.3) : (ahead.y - c.y) / 12
        // Low enough to keep the wheel or the bars in sight, with the road still in the upper half.
        const down = seated ? (bike ? 5 : 2.3) : 0.7
        camera.lookAt(look.set(pos.x + Math.sin(h) * 20, pos.y + fall * 20 - down, pos.z - Math.cos(h) * 20))
        roll += ((bike ? car.lean * 0.52 : car.side * 0.0018) * (calm ? 0.4 : 1) - roll) * soft(14, dt)
        camera.rotateZ(-roll + Math.atan(c.tilt) * (bike ? 0.3 : 1))
        camera.rotateX(clamp(car.accel * 0.0012, -0.03, 0.02))
        setFov((seated ? 62 : 64) + ((seated ? 9 : 13) * Math.min(pace, 1.1) + 10 * car.burn) * wide)
        rattle(car, dt)
        return
      }

      // A phone held upright sees so little to either side that it has to stand further back.
      const low = view === 'low'
      const close = (view === 'close' ? 0.74 : low ? 0.86 : 1) * clamp(0.62 / camera.aspect, 1, 1.45)
      // Look along the road more than along the car. A camera locked to the car hides its steering: the car sits still
      // mid-screen and the key seems dead. It looks only a little into a bend and turns after the ride does, so the nose is
      // seen to lead the way in. Looking far ahead, it turned first, and the ride seemed to point out of every bend.
      const along = c.h + wrap(at(car.s + 7 + Math.max(car.speed, 0) * 0.2).h - c.h) * 0.25
      const off = wrap(path - along)
      const own = lerp(0.5, 1, smoothstep(Math.abs(off), 0.7, 1.6)) // turned round: follow the car
      h += wrap(along + off * own - (car.wreck ? 0 : car.slip * 0.2) - h) * soft(5, dt)
      // In a bend it stays behind the ride, or you would see it from the outside, its nose pointing out. A leaning bike's
      // weight hangs well to the inside of its wheels.
      const tight = smoothstep(Math.abs(c.k), 0.0008, 0.0045)
      track += (car.d * lerp(FOLLOW, BEND_FOLLOW, tight) + Math.sin(car.lean) * 0.75 * tight - track) * soft(4 + 4 * tight, dt)
      hop += (car.y - hop) * soft(5, dt)
      const shift = (track - car.d) * (1 - ease(intro))
      const x = car.x + Math.cos(c.h) * shift
      const z = car.z + Math.sin(c.h) * shift
      const swing = ease(intro) * 2.5 + (car.wreck ? (1.5 - car.wreck) * 0.35 : 0)
      // Nitro leaves the viewer behind; the brakes bring them back up to the ride.
      surge += (clamp(car.accel * 0.026, -0.75, 0.5) + car.burn * (bike ? 0.65 : 1.05) - surge) * soft(car.burn > 0.3 ? 7 : 4, dt)
      // A jump is seen from further off, or there is no telling that it left the ground.
      aloft += ((car.air > 0.12 && !car.wreck ? 1 : 0) - aloft) * soft(car.air ? 5 : 2.6, dt)
      const back = car.ride.view.back * close + pace * 0.55 + aloft * 1.5 * wide + surge * wide - swing * 0.25 + (car.wreck ? 1.6 : 0)
      const a = h + swing
      pos.set(x - Math.sin(a) * back, 0, z + Math.cos(a) * back)
      // Stay between the guardrails, at a height measured from the road below the camera.
      const p = project(pos.x, pos.z, car.s - back * Math.cos(swing))
      const edge = road.rail - 0.65
      const [px, py, pz] = place(p.s, clamp(p.d, -edge, edge))
      const up = low ? 0.62 : car.ride.view.up * (0.4 + 0.6 * close) - pace * 0.3 - swing * 0.34
      pos.set(px, lerp(py, ground, 0.35) + hop * (0.8 - 0.35 * aloft) + up, pz)
      camera.position.copy(pos)

      const ahead = lerp(10, 0, ease(intro))
      const level = lerp(ground, at(car.s + ahead + 4).y + c.tilt * car.d, intro ? 0 : 0.8)
      look.set(x + Math.sin(h) * ahead, level + hop * 0.6 + (low ? 1.12 : 1.0) - pace * 0.06, z - Math.cos(h) * ahead)
      camera.up.set(0, 1, 0)
      camera.lookAt(look)
      setFov((low ? 62 : 57) + (13 * Math.min(pace, 1.1) + 11 * car.burn) * wide)
      // A bike's viewer leans with it. A car's only feels the pull of the bend.
      const tip = car.wreck ? 0 : bike ? car.lean * 0.22 : clamp(car.side * 0.0036, -0.1, 0.1)
      roll += (tip * (calm ? 0.25 : 1) - roll) * soft(5, dt)
      camera.rotateZ(-roll + Math.atan(c.tilt) * 0.55)
      keepInView(car, y) // last, because rolling the camera swings the ride sideways
      rattle(car, dt)
    },

    /** Slow orbit once the race is over. */
    orbit(car: Vehicle, t: number) {
      const y = at(car.s).y + lift(at(car.s), car.d)
      // Sweeps round from behind to the front, low and close, then takes its time.
      const come = 1 - Math.exp(-0.5 * t)
      const a = car.h + 0.3 + 2.1 * come * (calm ? 0.1 : 1) + t * 0.12
      const r = 5.4 + 1.3 * come
      const x = car.x - Math.sin(a) * r
      const z = car.z + Math.cos(a) * r
      const p = project(x, z, car.s)
      const edge = road.rail - 0.75
      camera.position.set(...place(p.s, clamp(p.d, -edge, edge), 0.9 + 0.5 * come))
      camera.up.set(0, 1, 0)
      camera.lookAt(car.x, y + 1.05, car.z)
      // The card with the result takes the left on a wide screen and the lower half on a tall one: the ride stands clear of it.
      if (camera.aspect > 1.2) camera.rotateY(0.2)
      else camera.rotateX(-0.28)
      setFov(52)
    },
  }
}
