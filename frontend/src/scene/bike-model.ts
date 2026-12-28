import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bikeCockpit } from './cockpit'
import type { Coat } from '../game/paints'
import type { Pieces } from './load'
import { buildKit, chassis, plate, spring, tube, type RideModel } from './parts'

// The shape comes from assets/bike.glb (see scripts/models). Its front wheel points to -Z, the tyres touch y = 0, in metres.
const FRONT = { z: -0.8, r: 0.28 }
const REAR = { z: 0.774, r: 0.316 }
const HIP = { y: 1.02, z: 0.36 } // the rider bends here
const NECK = new THREE.Vector3(0, 0.98, -0.52) // the bars turn about a line through here,
const RAKE = 0.42 // leaning back this much

const both = <T>(make: (x: 1 | -1) => T) => [make(-1), make(1)]
const oval = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => new THREE.SphereGeometry(1, 28, 20).scale(rx, ry, rz).translate(x, y, z)

/** mine is the player's own, with hands on its bars to look down on. */
export function buildBike(env: THREE.Texture, pieces: Pieces, helmet: Pieces, coat: Coat, mine = false): RideModel {
  const kit = buildKit(env, coat, mine ? 0.45 : 0.15)
  const { paint, black, lacquer, lit } = kit
  const base = chassis(kit, [[0, 0.865, 1.0]], [1.0, 2.8], [1.25, 0.8], [[0.19, 0.5, 0.92]], 0.085)
  const { body } = base
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry | THREE.BufferGeometry[], mat: THREE.Material) => {
    const mesh = new THREE.Mesh(Array.isArray(geo) ? mergeGeometries(geo.map((g) => (g.deleteAttribute('uv'), g.deleteAttribute('aZU'), g)))! : geo, mat)
    to.add(mesh)
    return mesh
  }

  // ---- Machine: one baked finish. In its picture pure white is a headlamp and pure red a tail lamp ----
  const { look } = pieces.get('body')!.shapes.get('bike')!
  // The paint is orange in the picture too, and is changed for the colour chosen. Pure red stays: that is the lamp.
  const other = 'float hue = diffuseColor.r - diffuseColor.g - diffuseColor.b; diffuseColor.rgb = mix(diffuseColor.rgb, coat * diffuseColor.r * 1.25, smoothstep(0.1, 0.35, hue) * (1.0 - step(0.72, hue)));'
  const finish = lacquer(other, /* glsl */ `
    vec3 lamp = diffuseColor.rgb;
    totalEmissiveRadiance += vec3(2.7, 3.2, 3.9) * smoothstep(0.75, 0.95, min(lamp.g, lamp.b)) * step(vAt.z, -0.6);
    totalEmissiveRadiance += uTailLamp * 1.2 * smoothstep(0.7, 0.95, lamp.r - lamp.g - lamp.b);`, {
    color: 0xffffff, metalness: 1, roughness: 1, clearcoat: 0.6, envMapIntensity: 1.25, map: look.map, metalnessMap: look.metalnessMap, roughnessMap: look.roughnessMap, normalMap: look.normalMap,
  })
  const piece = (to: THREE.Object3D, name: string) => {
    const part = add(to, pieces.get(name)!.shapes.get('bike')!.geo, finish)
    part.position.copy(pieces.get(name)!.at)
    return part
  }
  piece(body, 'body')
  // Its silencer, which the model came without.
  add(body, tube([[0.13, 0.33, 0.16, 0.03], [0.17, 0.35, 0.34, 0.032], [0.185, 0.41, 0.5, 0.044, 0.056], [0.19, 0.5, 0.88, 0.047, 0.062]], 22, 30), kit.alloy)
  add(body, tube([[0.19, 0.5, 0.872, 0.034, 0.047], [0.19, 0.502, 0.9, 0.034, 0.047]], 20, 3), kit.rubber)
  const stand = piece(body, 'stand')
  const rearWheel = piece(body, 'rear')
  // Everything that turns with the bars turns about the steering head, which leans back.
  const front = new THREE.Group()
  front.position.copy(NECK)
  front.rotation.x = -RAKE
  const bars = new THREE.Group()
  const upright = new THREE.Group()
  upright.rotation.x = RAKE
  front.add(bars.add(upright))
  body.add(front)
  const straight = new THREE.Group()
  straight.position.copy(NECK).negate()
  upright.add(straight)
  piece(straight, 'fork')
  const frontWheel = piece(straight, 'front')

  // ---- Rider, tucked in behind the screen ----
  const rider = new THREE.Group()
  body.add(rider)
  const leather = { color: coat.second ?? 0x1a1d24, // a rival's suit is its second colour
    metalness: 0.1, roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.8 }
  const suit = lit(new THREE.MeshPhysicalMaterial({ ...leather, envMap: env }), 0.12)
  const torsoSuit = lacquer(/* glsl */ `
    // u runs round the body: 0.25 and 0.75 are belly and back. z runs from hips to neck.
    float back = abs(u - 0.75);
    dull = seam(back, 0.055) + seam(z, 0.3) * below(back, 0.2) + seam(z, 0.12) * below(back, 0.2);
    dull = min(dull, 1.0) * 0.7;`, /* glsl */ `
    float spine = abs(vZU.y - 0.75);
    float blade = above(vZU.x - spine * 1.1, 0.52) * below(vZU.x - spine * 1.1, 0.6) * below(spine, 0.2) * above(spine, 0.05);
    diffuseColor.rgb = mix(diffuseColor.rgb, uPaint * 0.75, blade);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.6, 0.68), above(vZU.x - spine * 1.1, 0.625) * below(vZU.x - spine * 1.1, 0.65) * below(spine, 0.2) * above(spine, 0.05));`, leather)
  const upper = new THREE.Group()
  rider.add(upper)
  add(upper, tube([[0, 1.02, 0.36, 0.148, 0.108], [0, 1.1, 0.22, 0.138, 0.106], [0, 1.19, 0.01, 0.158, 0.114], [0, 1.23, -0.17, 0.178, 0.098], [0, 1.24, -0.29, 0.1, 0.07]], 40, 40), torsoSuit)
  add(upper, oval(0, 1.31, -0.15, 0.072, 0.05, 0.15), suit)
  // Sleeves run from the shoulder, which moves with the body, to a hand that stays on the bars.
  const sleeves = both((x) => {
    const sleeve = add(rider, tube([[x * 0.155, 1.215, -0.17, 0.07], [x * 0.275, 1.1, -0.22, 0.054], [x * 0.335, 0.985, -0.3, 0.046], [x * 0.31, 0.915, -0.4, 0.034]]), suit)
    sleeve.frustumCulled = false
    const { position, aZU } = sleeve.geometry.attributes
    return { sleeve, position, rest: Float32Array.from(position.array), along: aZU }
  })
  add(upper, both((x) => oval(x * 0.2, 1.225, -0.18, 0.062, 0.043, 0.07)), paint)
  const fists = add(rider, both((x) => tube([[x * 0.315, 0.92, -0.39, 0.04, 0.036], [x * 0.3, 0.885, -0.455, 0.046, 0.034]])), black)

  const head = new THREE.Group()
  head.position.set(0, 1.255, -0.32)
  upper.add(head)
  const skull = new THREE.Group()
  skull.position.set(0, 0.13, -0.06)
  head.add(skull)
  add(skull, helmet.get('shell')!.shapes.get('helmet')!.geo, lacquer('dull = below(vAt.y, -0.06) * below(abs(vAt.x), 0.075) * below(vAt.z, -0.06) + seam(vAt.y, -0.075) * 0.8;'))
  add(skull, helmet.get('visor')!.shapes.get('helmet')!.geo, lit(new THREE.MeshPhysicalMaterial({ color: 0x030405, metalness: 0.4, roughness: 0.05, envMap: env, envMapIntensity: 2 }), 0.3))

  // Each leg swings about the line from hip to foot, so the knee can drop while both ends stay put.
  const legs = both((x) => {
    const hip = new THREE.Vector3(x * 0.1, 1.0, 0.32)
    const foot = new THREE.Vector3(x * 0.2, 0.42, 0.27)
    const leg = new THREE.Group()
    leg.position.copy(hip)
    const from = (p: number[]) => [p[0] - hip.x, p[1] - hip.y, p[2] - hip.z, ...p.slice(3)]
    add(leg, tube([[x * 0.09, 1.0, 0.32, 0.1], [x * 0.19, 0.935, 0.12, 0.083], [x * 0.25, 0.835, -0.05, 0.064], [x * 0.235, 0.67, 0.08, 0.058], [x * 0.2, 0.46, 0.25, 0.044]].map(from), 18, 34), suit)
    add(leg, oval(x * 0.285 - hip.x, 0.835 - hip.y, -0.065 - hip.z, 0.04, 0.052, 0.05), paint)
    add(leg, [
      tube([[x * 0.202, 0.53, 0.2, 0.055], [x * 0.2, 0.43, 0.285, 0.05]].map(from)),
      tube([[x * 0.2, 0.39, 0.33, 0.04, 0.036], [x * 0.21, 0.415, 0.17, 0.042, 0.028]].map(from)),
    ], black)
    rider.add(leg)
    return { leg, axis: foot.sub(hip).normalize(), x, hip }
  })

  // ---- The other bodies: parts bolted on, shown for the style that has them (game/styles.ts) ----
  const crate = (w: number, h: number, d: number, x: number, y: number, z: number, tip = 0, roll = 0) => new THREE.BoxGeometry(w, h, d).rotateX(tip).rotateZ(roll).translate(x, y, z)
  // Tourer: a top box behind the seat, a pannier each side of the wheel and a tall screen to sit behind.
  const tourer = new THREE.Group()
  tourer.add(new THREE.Mesh(mergeGeometries([crate(0.34, 0.22, 0.34, 0, 1.075, 0.99), crate(0.3, 0.025, 0.4, 0, 0.955, 0.97)])!, black))
  tourer.add(new THREE.Mesh(mergeGeometries([-1, 1].map((x) => oval(x * 0.27, 0.71, 0.74, 0.075, 0.13, 0.21)))!, paint))
  tourer.add(new THREE.Mesh(crate(0.4, 0.36, 0.012, 0, 1.24, -0.64, 0.55), lit(new THREE.MeshStandardMaterial({ color: 0x1c2733, metalness: 0.2, roughness: 0.08, envMap: env, envMapIntensity: 1.4, transparent: true, opacity: 0.45 }), 0.3)))
  // Racer: winglets on the fairing, a hump where the pillion would sit and a fin on it.
  const racer = new THREE.Group()
  racer.add(new THREE.Mesh(mergeGeometries([...[-1, 1].map((x) => crate(0.2, 0.014, 0.13, x * 0.31, 0.88, -0.62, 0.1, -x * 0.28)), crate(0.014, 0.1, 0.24, 0, 1.15, 0.88, -0.2)])!, black))
  racer.add(new THREE.Mesh(oval(0, 1.03, 0.84, 0.12, 0.085, 0.24), paint))
  body.add(tourer, racer)
  tourer.visible = racer.visible = false

  let lean = 0
  const Z = new THREE.Vector3(0, 0, 1)
  const turned = new THREE.Quaternion()
  const v3 = new THREE.Vector3()
  const w3 = new THREE.Vector3()
  const seat = mine ? bikeCockpit(kit, body, straight) : null
  seat?.show(false)
  let seated = false
  const pitch = spring(120, 10)
  const sit = spring(70, 14)
  let parked = false
  return {
    ...base,
    tyres: [[0, FRONT.z, 0.04], [0, REAR.z, 0.065]],
    lamps: [[-0.09, 0.8, -0.9], [0.09, 0.8, -0.9]],
    wear(coat) {
      kit.wear(coat)
      for (const m of [suit, torsoSuit]) m.color.set(coat.second ?? 0x1a1d24)
    },
    dress(style) {
      tourer.visible = style === 'tourer'
      racer.visible = style === 'racer'
    },
    sign: plate(kit, body, [0, 0.7, 1.03], -0.35, 0.2),
    aboard(on) {
      seated = on
      seat?.show(on)
      for (const o of [upper, fists, ...sleeves.map((s) => s.sleeve)]) o.visible = !on
    },
    park(on) {
      parked = on
      rider.visible = !on
      stand.visible = on
    },
    update(v, braking, dt, lead) {
      base.place(v, braking, dt, lead)
      if (seated) seat?.update(v, dt)
      const { clamp } = THREE.MathUtils
      // The machine leans as the physics says; the rider hangs off further still.
      lean = parked ? -0.16 : v.lean
      const lift = parked ? 0 : v.lift
      body.rotation.set(lift + pitch(clamp(v.accel * 0.0014, -0.03, 0.02) - Math.min(v.land * 0.006, 0.06), dt), 0, -lean)
      // Wheelies pivot on the rear tyre, stoppies on the front.
      body.position.y = Math.sin(lift) * (lift > 0 ? REAR.z : FRONT.z)
      bars.rotation.y = parked ? 0.32 : -v.angle
      // Tucked in behind the screen at speed, sat up into the wind to brake.
      const crouch = sit(parked ? 0 : v.pedal * 0.2 - (0.07 * v.gas + 0.06 * v.burn) * clamp(v.speed / 45, 0, 1) + (v.air > 0.1 || lift > 0.25 ? 0.1 : 0), dt)
      upper.rotation.x = crouch
      upper.position.y = HIP.y - HIP.y * Math.cos(crouch) + HIP.z * Math.sin(crouch)
      upper.position.z = HIP.z - HIP.y * Math.sin(crouch) - HIP.z * Math.cos(crouch)
      // Hanging off: hips slide across the seat, the shoulders lead the way down, the eyes stay level and look through the bend.
      const hang = clamp(lean, -1.05, 1.05) * (v.wreck ? 0.3 : 1)
      upper.position.x = hang * 0.21
      upper.rotation.z = -hang * 0.2
      upper.rotation.y = hang * 0.12
      head.rotation.set(0.12 - crouch * 0.7, -hang * 0.4, hang * 0.5)
      upper.updateMatrix()
      for (const { position, rest, along } of sleeves) {
        for (let i = 0; i < position.count; i++) {
          v3.fromArray(rest, i * 3)
          w3.copy(v3).applyMatrix4(upper.matrix).lerp(v3, THREE.MathUtils.smoothstep(along.getX(i), 0, 0.95))
          position.setXYZ(i, w3.x, w3.y, w3.z)
        }
        position.needsUpdate = true
      }
      for (const { leg, axis, x, hip } of legs) {
        leg.position.x = hip.x + hang * 0.13
        // The hip has moved, so tip the leg to keep its boot on the peg; then the inside knee goes out to the road.
        leg.quaternion.setFromAxisAngle(Z, -hang * 0.22).multiply(turned.setFromAxisAngle(axis, -x * Math.max(hang * x, 0) * 1.15))
      }
      frontWheel.rotation.x -= (v.speed / FRONT.r) * dt
      rearWheel.rotation.x -= (v.speed / REAR.r) * dt
    },
  }
}
