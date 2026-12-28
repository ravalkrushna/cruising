import * as THREE from 'three'
import { G, newVehicle, type Vehicle } from '../game/vehicle'
import { RIDES, type RideId } from '../game/rides'
import { at, place } from '../game/track'
import type { RideModel } from './parts'

// The live footage behind the landing page: short tracking shots, cut together like a car advert.
// Everything runs on rails, so each frame stays composed; no driving physics is involved.

type Point = [s: number, d: number, up: number]
interface Actor {
  s: number
  d: number
  v: number // metres per second along the road; negative comes back up the hill
}
interface Shot {
  seconds: number
  car?: Actor
  bike?: Actor
  from: Point
  to: Point
  /** How fast the camera travels along the road. */
  dolly: number
  fov: number
  /** Where a phone held upright should look instead. */
  tall?: { from?: Point; to: Point; fov?: number }
  /** How thick the beams look in the air, and how bright the headlights are; 1 is as in the game. */
  haze: number
  beam?: number
}
export type Reel = 'hero' | 'banner' | 'finale'

const REELS: Record<Reel, Shot[]> = {
  // The headline fills the left half, so on a wide window everything worth seeing keeps to the right.
  hero: [
    // Down the straight that points at the moon, the bike leading.
    { seconds: 9, car: { s: 438, d: 1.9, v: 17 }, bike: { s: 450, d: 1.5, v: 17.3 }, from: [431, -1, 0.75], to: [450, 1.2, 2.2], dolly: 17, fov: 46, tall: { from: [429, -0.2, 1], to: [450, 1.5, -2.6] }, haze: 0.35, beam: 0.25 },
    // The bike alone, side on, with the bay behind it.
    { seconds: 6.5, bike: { s: 1262, d: 0.6, v: 17 }, from: [1263.3, -3.4, 0.8], to: [1263.4, 2, 1.35], dolly: 17, fov: 46, tall: { from: [1262.1, -4.2, 0.85], to: [1262.1, 2, -0.5], fov: 50 }, haze: 0.12 },
    // From the cliff top, the pair running for the city.
    { seconds: 7, car: { s: 1512, d: 1.8, v: 19 }, bike: { s: 1526, d: 1.6, v: 19 }, from: [1480, 5, 24], to: [1629, -36, -6], dolly: 7, fov: 44, tall: { to: [1629, 0, -44] }, haze: 0.6 },
  ],
  banner: [
    { seconds: 7, car: { s: 620, d: -1.9, v: -17 }, bike: { s: 639, d: -1.5, v: -17 }, from: [611.4, -0.1, 0.62], to: [621, -0.6, 1.5], dolly: -17, fov: 44, tall: { from: [610, -0.6, 0.8], to: [621, -1.6, 0.9] }, haze: 0.1, beam: 0.03 },
  ],
  finale: [
    // An empty road, but for one tail lamp going away.
    { seconds: 22, bike: { s: 7120, d: 1.7, v: 9 }, from: [7060, -0.2, 1.25], to: [7102, 0.6, 2.7], dolly: 5, fov: 46, haze: 0 },
  ],
}

const FADE = 0.45

export function buildFilm(camera: THREE.PerspectiveCamera, models: Record<RideId, RideModel>, still: boolean) {
  const cast: Record<RideId, Vehicle> = { car: newVehicle(0), bike: newVehicle(0, 0, RIDES.bike) }
  let reel: Reel | null = null
  let index = 0
  let t = 0
  const look = new THREE.Vector3()

  return {
    /** Start again from the first shot. */
    rewind: () => (reel = null),
    /**
     * Move the shot on by dt. light is how far it has faded up, 0 to 1. fresh marks a new shot.
     * With reduced motion the first shot is held as a photograph.
     */
    play(next: Reel, dt: number) {
      const shots = REELS[next]
      let fresh = false
      t += dt
      if (next !== reel || (!still && t > shots[index].seconds)) {
        index = next === reel ? (index + 1) % shots.length : 0
        reel = next
        t = 0
        fresh = true
      }
      const shot = shots[index]
      const run = still ? 1 : t
      const lead: RideId = shot.car ? 'car' : 'bike'
      for (const id of ['car', 'bike'] as const) {
        const actor = shot[id]
        models[id].group.visible = !!actor
        if (!actor) continue
        const s = actor.s + actor.v * run
        const c = at(s)
        const back = actor.v < 0
        Object.assign(cast[id], newVehicle(s, actor.d, RIDES[id]), {
          h: c.h + (back ? Math.PI : 0),
          speed: Math.abs(actor.v),
          yaw: c.k * actor.v * (back ? -1 : 1),
          side: c.k * actor.v ** 2 * (back ? -1 : 1),
          lean: Math.atan((c.k * actor.v ** 2) / G) * (back ? -1 : 1),
        })
        models[id].park?.(false)
        models[id].update(cast[id], false, still ? 0 : dt, id === lead)
      }
      const tall = camera.aspect < 0.9 ? shot.tall : undefined
      const [fs, fd, fu] = tall?.from ?? shot.from
      const [ls, ld, lu] = tall?.to ?? shot.to
      const along = shot.dolly * run
      camera.position.set(...place(fs + along, fd, fu))
      camera.up.set(0, 1, 0)
      camera.lookAt(look.set(...place(ls + along, ld, lu)))
      // Keep the sense of width when the window is narrow.
      const wide = Math.tan(((tall?.fov ?? shot.fov) * Math.PI) / 360)
      camera.fov = Math.min((Math.atan(Math.max(wide, 0.5 / camera.aspect)) * 360) / Math.PI, 78)
      camera.updateProjectionMatrix()
      const { smoothstep } = THREE.MathUtils
      const light = still ? 1 : smoothstep(t, 0, FADE) * (1 - smoothstep(t, shot.seconds - FADE, shot.seconds))
      return { lead, speed: cast[lead].speed, haze: shot.haze, beam: shot.beam ?? 1, light, fresh }
    },
  }
}
