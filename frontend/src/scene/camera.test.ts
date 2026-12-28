import { expect, test } from 'bun:test'
import { Object3D, Vector3 } from 'three'
import { autopilot } from '../game/autopilot'
import { at, lift, project, road } from '../game/track'
import { RIDES } from '../game/rides'
import { height, newVehicle, stepVehicle, type Input } from '../game/vehicle'
import { buildCamera, VIEWS } from './camera'

/** Hold a key for a while and report where the car ends up on screen: -1 left edge, 1 right edge. */
function hold(steer: number, seconds: number, kmh: number) {
  const car = newVehicle(420, 0, RIDES.car, kmh / 3.6)
  const rig = buildCamera(false)
  rig.camera.aspect = 16 / 9
  rig.snap(car)
  const run = (input: Input, time: number) => {
    for (let t = 0; t < time; t += 1 / 60) {
      stepVehicle(car, input, 1 / 60)
      rig.chase(car, 1 / 60)
    }
  }
  run({ steer: 0, throttle: 0.5, brake: 0, reverse: 0, drift: false, nitro: false }, 0.3)
  run({ steer, throttle: 1, brake: 0, reverse: 0, drift: false, nitro: false }, seconds)
  rig.camera.updateMatrixWorld()
  return new Vector3(car.x, height(car) + 0.6, car.z).project(rig.camera).x
}

test('the car moves across the screen the way it is steered', () => {
  for (const kmh of [60, 150, 300]) {
    expect(hold(-1, 0.25, kmh)).toBeLessThan(-0.015)
    expect(hold(1, 0.25, kmh)).toBeGreaterThan(0.015)
    expect(hold(-1, 0.5, kmh)).toBeLessThan(-0.07)
    expect(hold(1, 0.5, kmh)).toBeGreaterThan(0.07)
  }
})

for (const ride of Object.values(RIDES))
  test(`a phone held upright shows the whole ${ride.id}, from the countdown to the last bend`, () => {
    const car = newVehicle(330, 2.2, ride)
    const rig = buildCamera(false)
    rig.camera.aspect = 360 / 800
    rig.snap(car)
    let worst = 0
    const film = (intro: number) => {
      rig.chase(car, 1 / 60, intro)
      rig.camera.updateMatrixWorld()
      for (const side of [-1, 1]) {
        // Wheels and roof, or the rider's helmet, which hangs far out in a bend.
        for (const up of [0.2, ride.id === 'bike' ? 1.35 : 1]) {
          const w = ride.halfWidth * side * Math.cos(car.lean) + up * Math.sin(car.lean)
          const p = new Vector3(car.x + Math.cos(car.h) * w, height(car) + up * Math.cos(car.lean) - ride.halfWidth * side * Math.sin(car.lean), car.z + Math.sin(car.h) * w)
          worst = Math.max(worst, Math.abs(p.project(rig.camera).x))
        }
      }
    }
    for (let i = 0; i < 150; i++) film(1 - i / 150)
    // An untidy driver, who swings from rail to rail.
    for (let t = 0; t < 150 && car.s < road.finish; t += 1 / 60) {
      const keys = autopilot(car, 0.85, 999, 2.1, true)
      stepVehicle(car, { ...keys, steer: Math.min(Math.max(keys.steer + Math.sin(t * 1.1) * 0.35, -1), 1) }, 1 / 60)
      film(0)
    }
    expect(worst).toBeLessThan(1)
  })

for (const ride of Object.values(RIDES))
  test(`every view of the ${ride.id} stays above the road, inside the rails, and looks where it is going`, () => {
    for (const view of VIEWS) {
      const car = newVehicle(330, 2.2, ride)
      const rig = buildCamera(false)
      rig.view = view
      rig.camera.aspect = 16 / 9
      rig.snap(car)
      const body = new Object3D()
      const eye = rig.camera.position
      const way = new Vector3()
      let low = 9
      let out = 0
      let astray = 1
      for (let t = 0; t < 150 && car.s < road.finish; t += 1 / 60) {
        const keys = autopilot(car, 0.85, 999, 2.1, true)
        stepVehicle(car, { ...keys, steer: Math.min(Math.max(keys.steer + Math.sin(t * 1.1) * 0.35, -1), 1) }, 1 / 60)
        body.position.set(car.x, height(car), car.z)
        body.rotation.set(0, -car.h, 0).set(0, -car.h, -car.lean, 'YXZ')
        rig.chase(car, 1 / 60, 0, body)
        if (t < 1) continue
        const { s, d } = project(eye.x, eye.z, car.s)
        const c = at(s)
        low = Math.min(low, eye.y - c.y - lift(c, d))
        out = Math.max(out, Math.abs(d))
        rig.camera.getWorldDirection(way)
        astray = Math.min(astray, way.x * Math.sin(c.h) - way.z * Math.cos(c.h))
      }
      expect(low, view).toBeGreaterThan(0.35)
      expect(out, view).toBeLessThan(road.rail + 0.4)
      expect(astray, view).toBeGreaterThan(0.6)
    }
  })
