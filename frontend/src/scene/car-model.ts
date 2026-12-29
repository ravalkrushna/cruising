import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { carCockpit } from './cockpit'
import type { Coat } from '../game/paints'
import type { Pieces } from './load'
import { buildKit, chassis, plate, spring, thin, type RideModel } from './parts'
import { simple } from './shared'

// The shape comes from assets/car.glb (see scripts/models). Its nose points to -Z, the tyres touch y = 0, in metres.
const R = 0.384
const WING = { y: 0.968, z: 1.7 }

/** The file's own steering wheel is too rough to look at from the seat, and can't turn. Leave out the triangles inside this box. */
function withoutWheel(geo: THREE.BufferGeometry) {
  const at = geo.attributes.position
  const index = geo.index!
  const gone = (i: number) => Math.abs(at.getX(i)) < 0.17 && at.getY(i) > 0.48 && at.getY(i) < 0.8 && at.getZ(i) > -1.25 && at.getZ(i) < -0.86
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (!t.every(gone)) kept.push(...t)
  }
  const rest = geo.clone()
  rest.setIndex(kept)
  return rest
}

/** A car to be seen from afar, made once for all the rivals: no seats, no brakes, wheels that stand still. By finish; of the wheels there are the dark 'tyres' and the bright 'rims'. */
let afar: Map<string, THREE.BufferGeometry> | null = null
function fromAfar(pieces: Pieces) {
  if (afar) return afar
  afar = new Map()
  const round: Record<'tyres' | 'rims', THREE.BufferGeometry[]> = { tyres: [], rims: [] }
  for (const [name, { at, shapes }] of pieces)
    for (const [finish, { geo }] of shapes) {
      if (name === 'body') {
        if (['paint', 'accent', 'glass', 'trim', 'head', 'signal', 'tail'].includes(finish)) afar.set(finish, thin(geo, 0.05))
      } else if (/rubber|tread|spokes|rim/.test(finish)) {
        const part = thin(geo, finish === 'rim' ? 0.03 : 0.05).translate(at.x, at.y, at.z)
        for (const map of Object.keys(part.attributes)) if (map.startsWith('uv')) part.deleteAttribute(map)
        round[finish === 'rim' ? 'rims' : 'tyres'].push(part)
      }
    }
  for (const [name, parts] of Object.entries(round)) afar.set(name, mergeGeometries(parts)!)
  return afar
}

/** mine is the player's own, with a cockpit to sit in. */
export function buildCar(env: THREE.Texture, pieces: Pieces, coat: Coat, mine = false): RideModel {
  const kit = buildKit(env, coat, mine ? 0.45 : 0.1) // rivals are seen by our own headlights, so they shine less
  const { black, rubber, lacquer, lit, tailRed } = kit
  const base = chassis(kit, [[-0.7, 0.8, 1.98], [0.7, 0.8, 1.98]], [2.9, 5.6], [1.9, 1.15], [-0.5, -0.37, 0.37, 0.5].map((x) => [x, 0.315, 1.93]), 0.075)
  const { group, body } = base

  // The light bar, diffuser and intake are drawn on the bodywork itself, so they follow every curve of it.
  const bar = (half: string) => `above(vAt.z, 1.2) * below(abs(vAt.y - 0.8 + vAt.x * vAt.x * 0.035), ${half})`
  const drawn = [/* glsl */ `
    float x = abs(vAt.x), y = vAt.y;
    gloss = ${bar('0.052')};
    dull = above(vAt.z, 1.2) * below(y, 0.41 + 0.1 * smoothstep(0.55, 0.95, x));
    dull *= 1.0 - 0.6 * below(abs(fract(vAt.x * 5.0) - 0.5), 0.07) * below(y, 0.34) * below(x, 0.62);
    dull = max(dull, below(vAt.z, -1.9) * above(y, 0.235) * below(y, 0.4 - x * x * 0.05) * below(x, 0.4 + y * 0.8));`,
    `totalEmissiveRadiance += uTailLamp * ${bar('0.0105')};`] as const
  const metal = (color: number, roughness: number, metalness = 1) => lit(new THREE.MeshStandardMaterial({ color, roughness, metalness, envMap: env, envMapIntensity: 1.2 }))
  const matt = (color: number, roughness: number) => metal(color, roughness, 0.1)
  const glow = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) })
  const shell = pieces.get('body')!.shapes
  const FINISH: Record<string, THREE.Material> = {
    // A rival has two stripes from nose to tail.
    paint: lacquer(`float stripes = below(abs(abs(vAt.x) - 0.21), 0.115) * above(vAt.y, 0.52); diffuseColor.rgb = mix(diffuseColor.rgb, uSecond, stripes * uStriped);${drawn[0]}`, drawn[1]),
    accent: lacquer(...drawn, { color: 0x07080a, metalness: 0.2, roughness: 0.16 }),
    glass: lit(new THREE.MeshPhysicalMaterial({ color: 0x020304, roughness: 0.03, metalness: 0, envMap: env, envMapIntensity: 1.5, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.8 }), 0.3),
    trim: matt(0x060708, 0.55),
    metal: metal(0x16181b, 0.5),
    cabin: matt(0x07080a, 0.6),
    hide: matt(0x3a1110, 0.5),
    mirror: metal(0xffffff, 0.03),
    head: glow(5.2, 6.2, 7.4),
    signal: tailRed,
    tail: tailRed,
    dash: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.42, 0.12), map: shell.get('dash')!.look.emissiveMap }),
    rim: coat.rim === undefined && coat.second ? metal(coat.second, 0.35, 0.5) : metal(coat.rim ?? 0xc4cad2, 0.2), // a rival's wheels match its stripes
    spokes: metal(0x1b1d21, 0.32),
    disc: metal(0x8b9097, 0.38),
    caliper: metal(0xc22a22, 0.35, 0.4),
    rubber,
    tread: lit(rubber.clone(), 0.1),
  }
  // The file's baked shade: without it the cabin and the arches glow as if lit from inside.
  const shade = shell.get('trim')!.look.aoMap
  for (const name of ['paint', 'accent', 'trim', 'metal', 'cabin', 'hide']) (FINISH[name] as THREE.MeshStandardMaterial).aoMap = shade
  ;(FINISH.tread as THREE.MeshStandardMaterial).normalMap = pieces.get('wheel-front-left')!.shapes.get('tread')!.look.normalMap

  const wheels: { hub: THREE.Group; spin: THREE.Group; front: boolean }[] = []
  let shellPart = new THREE.Group()
  for (const [name, { at, shapes }] of pieces) {
    const part = new THREE.Group()
    for (const [finish, { geo }] of shapes) {
      if (mine && finish === 'dash') continue // the cockpit has a live one
      const inside = mine && ['trim', 'cabin', 'hide', 'metal'].includes(finish) && name === 'body'
      part.add(new THREE.Mesh(inside ? withoutWheel(geo) : geo, FINISH[finish]))
    }
    if (name === 'body') {
      body.add((shellPart = part))
      continue
    }
    // Wheels stay on the road while the body leans. A caliper steers with its wheel but doesn't turn.
    const [kind, end] = name.split('-')
    const hub = new THREE.Group()
    hub.position.copy(at)
    hub.add(part)
    group.add(hub)
    wheels.push({ hub, spin: kind === 'wheel' ? part : new THREE.Group(), front: end === 'front' })
  }

  // The rear wing lies flush on the deck and stands up as an air brake.
  const wing = new THREE.Group()
  body.add(wing)
  wing.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.24, 24, 1).rotateZ(Math.PI / 2).scale(1, 0.1, 1), matt(0x0b0c0f, 0.8)))
  wing.add(new THREE.Mesh(mergeGeometries([-0.42, 0.42].map((x) => new THREE.BoxGeometry(0.03, 0.22, 0.06).translate(x, -0.12, 0)))!, black))

  // ---- The other bodies: parts bolted on, shown for the style that has them (game/styles.ts) ----
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, tip = 0, roll = 0) => new THREE.BoxGeometry(w, h, d).rotateX(tip).rotateZ(roll).translate(x, y, z)
  const both = (make: (side: number) => THREE.BufferGeometry) => [make(-1), make(1)]
  // GT: a fixed wing high over the tail on two uprights, a splitter under the nose and skirts along the sills.
  const gt = new THREE.Group()
  gt.add(new THREE.Mesh(mergeGeometries([
    box(1.66, 0.03, 0.36, 0, 1.33, 1.84, 0.13),
    ...both((x) => box(0.03, 0.17, 0.44, x * 0.83, 1.3, 1.85)),
    ...both((x) => box(0.045, 0.34, 0.16, x * 0.44, 1.15, 1.8, -0.18)),
    box(1.86, 0.025, 0.36, 0, 0.115, -2.14),
    ...both((x) => box(0.08, 0.05, 2.34, x * 1.0, 0.11, 0.06)),
  ])!, black))
  // Track: an air scoop on the roof, canards at the corners of the nose, a lip on the tail, fins under it and a tow hook.
  const track = new THREE.Group()
  track.add(new THREE.Mesh(mergeGeometries([
    ...both((x) => box(0.24, 0.02, 0.2, x * 0.97, 0.44, -1.98, 0.22, -x * 0.3)),
    ...both((x) => box(0.2, 0.02, 0.18, x * 0.98, 0.58, -1.9, 0.22, -x * 0.3)),
    box(1.5, 0.05, 0.12, 0, 1.035, 2.04, -0.5),
    ...[-0.42, -0.21, 0, 0.21, 0.42].map((x) => box(0.02, 0.1, 0.17, x, 0.2, 2.0)),
    // The scoop: a low hump on the roof, open at the front.
    new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.19, 0.085, 0.36).translate(0, 1.135, 0.22).toNonIndexed(),
  ].map((g) => (g.index ? g.toNonIndexed() : g)))!, black))
  track.add(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 10, 24).translate(0.46, 0.3, -2.33), metal(0xd4231c, 0.4, 0.4)))
  body.add(gt, track)
  gt.visible = track.visible = false

  // Twin exhausts each side.
  const pipes = [-0.5, -0.37, 0.37, 0.5].map((x) => [x, 1.885 - x * x * 0.2])
  body.add(new THREE.Mesh(mergeGeometries(pipes.map(([x, z]) => new THREE.CylinderGeometry(0.048, 0.048, 0.12, 24, 1, true).rotateX(Math.PI / 2).translate(x, 0.315, z)))!, metal(0xb9bec6, 0.18)))
  ;(body.children.at(-1) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.side = THREE.DoubleSide
  body.add(new THREE.Mesh(mergeGeometries(pipes.map(([x, z]) => new THREE.CircleGeometry(0.046, 24).translate(x, 0.315, z + 0.03)))!, new THREE.MeshBasicMaterial({ color: 0x020202 })))

  const sign = plate(kit, body, [0, 0.585, 2.12], 0, 0.5)
  const seat = mine ? carCockpit(kit, body) : null
  seat?.show(false)
  let seated = false

  // A rival's lighter body, and what it stands in for.
  const near: THREE.Object3D[] = []
  const light: THREE.Object3D[] = []
  if (!mine && simple) {
    near.push(shellPart, ...wheels.map((w) => w.hub)) // what is bolted on is few triangles, and gives the car its outline: it stays
    for (const [finish, geo] of fromAfar(pieces)) {
      const wheel = finish === 'tyres' ? rubber : finish === 'rims' ? FINISH.rim : null
      const mesh = new THREE.Mesh(geo, wheel ?? FINISH[finish])
      mesh.visible = false
      ;(wheel ? group : body).add(mesh) // wheels stay on the road while the body leans
      light.push(mesh)
    }
  }

  const roll = spring(110, 8)
  const pitch = spring(95, 7)
  const heave = spring(160, 11)
  return {
    ...base,
    tyres: wheels.filter((w) => w.spin.children.length).map(({ hub }): [number, number, number] => [hub.position.x, hub.position.z, 0.12]),
    lamps: [[-0.62, 0.66, -2.05], [0.62, 0.66, -2.05]],
    wear(coat) {
      kit.wear(coat)
      ;(FINISH.rim as THREE.MeshStandardMaterial).color.set(coat.rim ?? 0xc4cad2)
    },
    dress(style) {
      gt.visible = style === 'gt'
      track.visible = style === 'track'
      wing.visible = style !== 'gt' // the fixed one takes its place
    },
    sign,
    far(on) {
      if (!light.length || light[0].visible === on) return
      for (const o of light) o.visible = on
      for (const o of near) o.visible = !on
    },
    aboard(on) {
      seated = on
      seat?.show(on)
    },
    update(car, braking, dt, lead) {
      if (seated) seat?.update(car, dt)
      base.place(car, braking, dt, lead)
      // Weight you can see: out of the bend, down at the nose under braking, light over a crest.
      const { clamp } = THREE.MathUtils
      body.rotation.set(pitch(clamp(car.accel * 0.0026, -0.055, 0.04), dt), 0, roll(clamp(car.side * 0.0032, -0.1, 0.1), dt))
      body.position.y = heave(car.air > 0.1 ? 0.06 : -Math.min(car.land * 0.011, 0.09), dt) + Math.sin(car.s * 1.7) * 0.003 * Math.min(car.speed / 30, 1)
      if (car.wreck) {
        // Over it goes, once, and back on its wheels.
        const t = THREE.MathUtils.smoothstep(1.5 - car.wreck, 0, 1.15)
        const a = Math.sign(car.spin || 1) * t * Math.PI * 2
        group.rotateZ(a)
        group.translateX(-Math.sin(a) * 0.6)
        group.translateY(0.6 - Math.cos(a) * 0.6)
        group.position.y += Math.sin(t * Math.PI) * 1.3
      }
      wing.position.set(0, WING.y + car.wing * 0.17, WING.z)
      wing.rotation.x = 0.42 - car.wing * 1.2
      for (const w of wheels) {
        w.spin.rotation.x -= (car.speed / R) * dt
        if (w.front) w.hub.rotation.y = -car.angle
      }
    },
  }
}
