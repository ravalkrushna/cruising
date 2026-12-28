import * as THREE from 'three'
import type { Coat } from '../game/paints'
import { RIDES, type RideId } from '../game/rides'
import { newVehicle } from '../game/vehicle'
import { litEnvironment, type RideModel } from './parts'

// The garage: a dark room with softboxes and a floor like a black mirror, where a ride stands on a slow turntable.

const DARK = 0x020204
/** Where the camera stands, how high it looks and how wide, for a picture 16 to 10. */
const LENS: Record<RideId, { back: number; up: number; look: number; fov: number }> = {
  car: { back: 7.6, up: 1.15, look: 0.52, fov: 32 },
  bike: { back: 4.5, up: 0.95, look: 0.6, fov: 31 },
}

/** build makes a ride that reflects the room it is given. */
export function buildStudio(renderer: THREE.WebGLRenderer, build: (id: RideId, room: THREE.Texture) => RideModel) {
  // Softboxes for the paint to reflect: a long strip overhead, a dim wall each side and a warm one behind.
  const box = new THREE.Scene()
  box.background = new THREE.Color(0x020306)
  const panel = (w: number, h: number, x: number, y: number, z: number, c: number, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    box.add(m)
  }
  panel(1.6, 14, 0, 6, 0, 0xe8eeff, 7)
  panel(0.5, 14, -7, 3.2, 0, 0xcfdcff, 5)
  panel(0.5, 14, 7, 3.2, 0, 0xcfdcff, 5)
  panel(9, 0.7, 0, 1.6, -9, 0xdfe8ff, 4)
  panel(9, 0.7, 0, 1.6, 9, 0xffc9a0, 2)
  const room = litEnvironment(renderer, box)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(DARK)
  scene.fog = new THREE.FogExp2(DARK, 0.055)
  const key = new THREE.SpotLight(0xeaf0ff, 60, 30, 0.8, 1, 1.2)
  key.position.set(3, 6, 5)
  const rim = new THREE.SpotLight(0xffc49a, 45, 30, 0.8, 1, 1.2)
  rim.position.set(-5, 4, -4)
  scene.add(key, rim)
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x0b0d12, transparent: true, opacity: 0.86 }), // matt, or the lamps burn holes in it
  )
  scene.add(floor)

  const camera = new THREE.PerspectiveCamera(32, 1.6, 0.3, 80)
  const stands = {} as Record<RideId, { model: RideModel; table: THREE.Group }>
  for (const id of ['car', 'bike'] as const) {
    const model = build(id, room)
    model.park?.(true)
    const v = newVehicle(1300, 0, RIDES[id])
    v.angle = id === 'car' ? 0.16 : 0.05
    for (let i = 0; i < 80; i++) model.update(v, false, 1 / 60, true)
    model.group.position.set(0, 0, 0)
    model.group.quaternion.identity()
    const finishes = new Set<THREE.MeshStandardMaterial>()
    model.group.traverse((o) => {
      if (o instanceof THREE.Sprite) o.material.opacity *= 0.25 // no night air in here
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (m?.envMap === room) finishes.add(m)
    })
    for (const m of finishes) m.envMapIntensity *= 0.6 // softboxes are brighter than any street
    // The floor is a dark mirror: an upside-down copy seen through it.
    const copy = model.group.clone(true)
    copy.scale.y = -1
    copy.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (o instanceof THREE.Sprite || (m && !m.depthWrite)) o.visible = false
    })
    const table = new THREE.Group()
    table.add(model.group, copy)
    table.visible = false
    scene.add(table)
    stands[id] = { model, table }
  }

  return {
    /** Builds the shaders for both rides, so that the first picture does not stop the page. */
    ready() {
      for (const { table } of Object.values(stands)) table.visible = true
      return renderer.compileAsync(scene, camera)
    },
    scene, camera,
    wear: (id: RideId, coat: Coat) => stands[id].model.wear(coat),
    sign: (id: RideId, name: string) => stands[id].model.sign(name),
    dress: (id: RideId, style: string) => stands[id].model.dress(style),
    /** Put one ride on the table, turned to this angle, for a picture of this shape. */
    stand(id: RideId, turn: number, aspect: number) {
      for (const [k, { table }] of Object.entries(stands)) table.visible = k === id
      stands[id].table.rotation.y = turn
      const { back, up, look, fov } = LENS[id]
      camera.position.set(0, up, back)
      camera.lookAt(0, look, 0)
      camera.aspect = aspect
      // The card shows the middle 16:10 of the picture, however tall or wide the screen it is drawn on.
      camera.fov = aspect < 1.6 ? (2 * Math.atan((Math.tan((fov * Math.PI) / 360) * 1.6) / aspect) * 180) / Math.PI : fov
      camera.updateProjectionMatrix()
    },
  }
}
