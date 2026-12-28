import * as THREE from 'three'
import { at, place } from '../game/track'
import { glowTexture, U } from './shared'

// Life beside the road: balloons over the hills at sunrise and by day, gulls along the cliff, boats out on the water with a lamp
// at the mast. None of it can be hit and none of it is a goal. It is there so that the world moves when the driver looks up.

const rnd = (from: number, to: number) => from + Math.random() * (to - from)
const BALLOONS = [0xe53935, 0xffb13d, 0x36c6ff, 0xb07bff, 0x4dffb0, 0xff6aa8]

function balloon(color: number) {
  const envelope = new THREE.SphereGeometry(9, 20, 14)
  const p = envelope.attributes.position
  const tint = new Float32Array(p.count * 3)
  const [main, white] = [new THREE.Color(color), new THREE.Color(0xf4f0e6)]
  for (let i = 0; i < p.count; i++) {
    // A drop: round on top, drawn in towards the basket. Eight gores, every other one white.
    const y = p.getY(i)
    const pull = y < 0 ? 1 + (y / 9) * 0.62 : 1
    p.setXYZ(i, p.getX(i) * pull, y < 0 ? y * 1.35 : y, p.getZ(i) * pull)
    const gore = Math.floor(((Math.atan2(p.getZ(i), p.getX(i)) / Math.PI + 1) * 4) % 8)
    ;(gore % 2 ? white : main).toArray(tint, i * 3)
  }
  envelope.setAttribute('color', new THREE.BufferAttribute(tint, 3))
  const skin = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true })
  const group = new THREE.Group()
  const basket = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.2), new THREE.MeshBasicMaterial({ color: 0x6b4a2b }))
  basket.position.y = -15.5
  group.add(new THREE.Mesh(envelope, skin), basket)
  return { group, lit: [skin, basket.material] }
}

function gull() {
  // Two wings hinged at the body; flapping turns each about the line it flies along.
  const wing = (side: number) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.09, side * 0.56, 0, -0.03, side * 0.3, 0, 0.11, 0, 0, 0.09], 3))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xd9dde4, side: THREE.DoubleSide }))
  }
  const group = new THREE.Group()
  const wings = [wing(-1), wing(1)]
  group.add(...wings)
  return { group, wings, beat: rnd(0, 6), lit: wings.map((w) => w.material) }
}

function boat(map: THREE.Texture) {
  const group = new THREE.Group()
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.6, 11), new THREE.MeshBasicMaterial({ color: 0xe8ecf2 }))
  hull.position.y = 0.6
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 3.6), new THREE.MeshBasicMaterial({ color: 0x2b6cb0 }))
  cabin.position.set(0, 2.2, 1.2)
  const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  lamp.position.set(0, 5, 1.2)
  lamp.scale.setScalar(9)
  group.add(hull, cabin, lamp)
  return { group, lamp, lit: [hull.material, cabin.material] }
}

export function buildLife(phone: boolean) {
  const group = new THREE.Group()
  const balloons = BALLOONS.slice(0, phone ? 3 : 6).map((c) => ({ ...balloon(c), drift: new THREE.Vector3(rnd(-0.6, 0.6), rnd(0.05, 0.3), rnd(-0.6, 0.6)) }))
  const gulls = Array.from({ length: phone ? 5 : 9 }, gull)
  const glow = glowTexture()
  const boats = Array.from({ length: phone ? 3 : 5 }, () => ({ ...boat(glow), way: rnd(0, Math.PI * 2) }))
  for (const thing of [...balloons, ...gulls, ...boats]) group.add(thing.group)
  /** Where each flock is, and each gull's own place in it. */
  const flock = new THREE.Vector3()
  const posts = gulls.map(() => new THREE.Vector3(rnd(-9, 9), rnd(-3, 3), rnd(-14, 14)))
  let flockAt = -1e9
  const dim = new THREE.Color()
  const eye = new THREE.Vector3()

  /** A point beside the road: metres on from s, metres to the right (the sea), metres above the road there. */
  const beside = (s: number, right: number, up: number, into: THREE.Vector3) => into.set(...place(s, right, up))

  const set = (s: number, all: boolean) => {
    for (const b of balloons) {
      if (!all && b.group.position.distanceToSquared(beside(s, 0, 0, eye)) < 1500 ** 2) continue
      // Over the hills on the land side mostly, some out over the water, well above the road.
      beside(s + rnd(all ? 150 : 900, 1400), Math.random() < 0.7 ? -rnd(120, 520) : rnd(200, 600), rnd(45, 190), b.group.position)
    }
    for (const b of boats) {
      if (!all && b.group.position.distanceToSquared(beside(s, 0, 0, eye)) < 1500 ** 2) continue
      beside(s + rnd(all ? 100 : 800, 1400), rnd(260, 640), 0, b.group.position)
      b.group.position.y = 0
    }
  }
  return {
    group,
    /** A new road, or a new drive: everything takes its place again. */
    reset(s: number) {
      set(s, true)
      flockAt = -1e9
    },
    /** The endless road has moved the world back a lap. */
    shift(by: THREE.Vector3) {
      for (const thing of [...balloons, ...boats]) {
        thing.group.position.x -= by.x
        thing.group.position.z -= by.z
      }
      flock.x -= by.x
      flock.z -= by.z
    },
    /** s: where the ride is. Whatever it has left far behind turns up again ahead. */
    update(dt: number, s: number, time: number) {
      const night = U.uNight.value
      const day = 1 - night
      set(s, false)
      // Unlit paint, so it has to be darkened by hand as the light goes.
      dim.setScalar(0.1 + 0.9 * day)
      for (const b of balloons) {
        b.group.position.addScaledVector(b.drift, dt)
        b.group.visible = day > 0.12
        b.lit[1].color.set(0x6b4a2b).multiply(dim)
        b.lit[0].color.copy(dim)
      }
      for (const b of boats) {
        b.way += 0.02 * dt
        b.group.position.x += Math.sin(b.way) * 1.6 * dt
        b.group.position.z -= Math.cos(b.way) * 1.6 * dt
        b.group.rotation.set(Math.sin(time * 0.7 + b.way) * 0.03, -b.way, Math.sin(time * 0.9 + b.way * 2) * 0.05)
        b.lit[0].color.set(0xe8ecf2).multiply(dim)
        b.lit[1].color.set(0x2b6cb0).multiply(dim)
        b.lamp.material.opacity = 0.25 + 0.75 * night
      }
      // One flock of gulls, by daylight, wheeling above the rail on the sea side. Once it is behind, it is waiting further on.
      const here = at(s)
      if (s > flockAt + 90 || s < flockAt - 700) {
        flockAt = s + rnd(260, 420)
        beside(flockAt, rnd(16, 34), rnd(10, 18), flock)
      }
      gulls.forEach((g, i) => {
        const round = time * 0.5 + i * 0.7
        g.group.visible = day > 0.25
        g.group.position.copy(flock).add(posts[i])
        g.group.position.x += Math.cos(round) * 6
        g.group.position.z += Math.sin(round) * 6
        g.group.position.y += Math.sin(time * 0.8 + i) * 1.2
        g.group.rotation.y = -here.h - round
        const flap = Math.sin(time * 7 + g.beat) * 0.55
        g.wings[0].rotation.z = -flap
        g.wings[1].rotation.z = flap
        for (const m of g.lit) m.color.set(0xd9dde4).multiply(dim)
      })
    },
  }
}
