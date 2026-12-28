import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Vehicle } from '../game/vehicle'
import { tube, type Kit } from './parts'
import { litByLamps } from './shared'

// What the driver sees from the seat: gloved hands on a wheel or a pair of bars, and a live screen behind them.

/** A road's worth of numbers on one dark panel: speed, gear, revs and nitro, drawn afresh a dozen times a second. */
function screen(wide: number, high: number) {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = Math.round((640 * high) / wide)
  const g = c.getContext('2d')!
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.95, 0.95, 0.95) }))
  const H = c.height
  let shown = ''
  return {
    mesh,
    draw(v: Vehicle) {
      const kmh = Math.round(Math.abs(v.speed) * 3.6)
      const gear = v.speed < -0.3 ? 'R' : Math.abs(v.speed) < 0.3 && v.gas < 0.05 ? 'N' : String(v.gear + 1)
      const lit = Math.round(Math.min(v.revs, 1) * 24)
      const tank = Math.round(v.nitro * 40)
      const now = `${kmh} ${gear} ${lit} ${tank}`
      if (now === shown) return
      shown = now
      g.fillStyle = '#05070b'
      g.fillRect(0, 0, 640, H)
      const bar = H * 0.17
      for (let i = 0; i < 24; i++) {
        g.fillStyle = i >= lit ? '#171b23' : i > 20 ? '#ff3b30' : i > 16 ? '#ffb340' : '#f4f5f7'
        g.fillRect(24 + i * 24.8, H * 0.09, 20, bar)
      }
      g.textBaseline = 'alphabetic'
      g.fillStyle = '#f4f5f7'
      g.textAlign = 'right'
      g.font = `700 ${H * 0.6}px "Saira Extra Condensed", sans-serif`
      g.fillText(String(kmh), 330, H * 0.8)
      g.textAlign = 'left'
      g.font = `400 ${H * 0.15}px Barlow, sans-serif`
      g.fillStyle = '#8b93a3'
      g.fillText('km/h', 344, H * 0.8)
      g.textAlign = 'center'
      g.font = `700 ${H * 0.6}px "Saira Extra Condensed", sans-serif`
      g.fillStyle = v.revs > 0.88 ? '#ff3b30' : '#f4f5f7'
      g.fillText(gear, 540, H * 0.8)
      g.fillStyle = '#171b23'
      g.fillRect(24, H * 0.88, 592, H * 0.05)
      g.fillStyle = '#2f9bff'
      g.fillRect(24, H * 0.88, 592 * v.nitro, H * 0.05)
      map.needsUpdate = true
    },
  }
}

/** Leather and cloth, with the glow of the clocks falling on whatever is near them. from is where they are, seen from the driver's eyes. */
function cloth(kit: Kit, color: number, roughness: number, from: [number, number, number], grain = 0) {
  return litByLamps(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 }), {
    s: kit.s,
    glare: 0.12,
    soak: 5,
    vertexPars: 'varying vec3 vIn, vSee;',
    vertex: 'vIn = transformed; vSee = mvPosition.xyz;',
    pars: 'varying vec3 vIn, vSee;',
    color: grain ? `diffuseColor.rgb *= (0.7 + 0.6 * texture2D(uNoise, (vIn.xz + vIn.y) * ${grain.toFixed(1)}).r) * (0.7 + 0.7 * texture2D(uStones, (vIn.xz + vIn.y) * 9.0).g);` : '', // the grain of leather, a millimetre across
    emissive: `{ vec3 to = vSee - vec3(${from.map((v) => v.toFixed(3)).join(', ')}); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.85, 0.92, 1.05) * (0.12 + 0.034 / (0.03 + dot(to, to))); }`,
  })
}

/**
 * A gloved right hand closed round a bar. The bar runs along X through the middle, the fingertips curl round its far side and
 * the wrist comes back along +Z. side -1 makes the left hand.
 */
function glove(side: 1 | -1, bar: number) {
  const plain: THREE.BufferGeometry[] = []
  const hard: THREE.BufferGeometry[] = []
  const plate: THREE.BufferGeometry[] = []
  const add = (to: THREE.BufferGeometry[], g: THREE.BufferGeometry) => {
    g.deleteAttribute('aZU')
    g.deleteAttribute('uv')
    to.push(g)
  }
  const around = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, Math.cos((deg * Math.PI) / 180) * r] as const
  for (let k = 0; k < 4; k++) {
    const x = side * (k - 1.4) * 0.0215
    const thick = [0.0112, 0.0118, 0.0114, 0.0098][k]
    const reach = [0.95, 1, 0.98, 0.88][k]
    const points = [[52, 0.024], [84, 0.021], [118, 0.0165], [160, 0.013], [205, 0.0115], [250, 0.011]].map(([deg, out], i) => {
      const [y, z] = around(52 + (deg - 52) * reach, bar + out)
      return [x + side * i * 0.0006, y, z, thick * (1 - i * 0.05)]
    })
    add(plain, tube(points, 12, 18))
    // Armour over the knuckle and a ridge over the middle joint.
    const [ky, kz] = around(60, bar + 0.0315)
    add(hard, new THREE.SphereGeometry(1, 14, 10).scale(0.0098, 0.0058, 0.0125).rotateX(-0.55).translate(x, ky, kz))
    const [jy, jz] = around(116, bar + 0.0265)
    add(hard, new THREE.SphereGeometry(1, 12, 8).scale(0.0078, 0.0038, 0.0088).rotateX(-0.2 + 0.9).translate(x, jy, jz))
  }
  // The back of the hand, the heel of it, the thumb and the cuff.
  add(plain, tube([[side * -0.002, bar * 0.5 + 0.024, 0.02, 0.041, 0.014], [side * -0.002, bar * 0.4 + 0.024, 0.052, 0.042, 0.019], [0, 0.018, 0.088, 0.034, 0.021], [0, 0.015, 0.115, 0.029, 0.023]], 22, 20))
  add(plain, tube([[side * -0.022, 0.01, 0.07, 0.016, 0.014], [side * -0.041, 0.002, 0.042, 0.0128], [side * -0.045, -0.009, 0.014, 0.0116], [side * -0.036, -bar - 0.011, -0.012, 0.0102]], 14, 18))
  add(plate, tube([[0, 0.034, 0.05, 0.02, 0.004], [0, 0.036, 0.07, 0.024, 0.005], [0, 0.034, 0.092, 0.018, 0.004]], 14, 10))
  add(plain, tube([[0, 0.015, 0.108, 0.031, 0.025], [0, 0.015, 0.122, 0.0335, 0.0275], [0, 0.015, 0.16, 0.036, 0.031]], 22, 10))
  return { plain: mergeGeometries(plain)!, hard: mergeGeometries(hard)!, plate: mergeGeometries(plate)! }
}

/** A sleeve from an elbow that stays put to a wrist that goes where the hand goes. Built 1 long, towards -Z. */
function sleeve() {
  const g = tube([[0, 0, 0.06, 0.058, 0.056], [0, 0.002, -0.25, 0.053, 0.05], [0, 0.002, -0.6, 0.043, 0.04], [0, 0, -0.97, 0.034, 0.03]], 24, 30)
  return g
}

function arms(root: THREE.Object3D, mats: { leather: THREE.Material; hard: THREE.Material; accent: THREE.Material; sleeve: THREE.Material }, bar: number) {
  const wrist = new THREE.Vector3()
  return ([-1, 1] as const).map((side) => {
    const hand = new THREE.Group()
    const { plain, hard, plate } = glove(side, bar)
    hand.add(new THREE.Mesh(plain, mats.leather), new THREE.Mesh(hard, mats.hard), new THREE.Mesh(plate, mats.accent))
    const arm = new THREE.Mesh(sleeve(), mats.sleeve)
    root.add(arm)
    return {
      side, hand,
      /** elbow is in root's space. */
      reach(elbow: THREE.Vector3) {
        hand.updateWorldMatrix(true, false)
        root.worldToLocal(hand.localToWorld(wrist.set(0, 0.015, 0.15)))
        arm.position.copy(elbow)
        arm.scale.set(1, 1, elbow.distanceTo(wrist))
        arm.up.set(0, 1, 0)
        arm.lookAt(root.localToWorld(elbow.clone().multiplyScalar(2).sub(wrist))) // its -Z towards the wrist
      },
    }
  })
}

export interface Cockpit {
  show(on: boolean): void
  update(v: Vehicle, dt: number): void
}

const WHEEL = { y: 0.645, z: -0.87, r: 0.168, tilt: 0.36 }

/** The car's: a cowl over the old dashboard, a screen, and a flat-bottomed wheel with both hands on it. */
export function carCockpit(kit: Kit, body: THREE.Object3D): Cockpit {
  const group = new THREE.Group()
  body.add(group)
  const light: [number, number, number] = [0, -0.2, -0.68]
  const hide = cloth(kit, 0x15161a, 0.82, light, 9)
  const leather = cloth(kit, 0x2a2d35, 0.5, light, 14)
  const suit = cloth(kit, 0x22252d, 0.7, light, 22)
  const dark = kit.black

  // The cowl: one clean curve from under the windscreen to the driver's knees, a little lower at the ends.
  const across = 40
  const line = [[-1.62, 0.775], [-1.5, 0.79], [-1.36, 0.794], [-1.24, 0.787], [-1.185, 0.77], [-1.165, 0.744], [-1.18, 0.712], [-1.235, 0.68], [-1.27, 0.62], [-1.27, 0.5]]
  const pos: number[] = []
  const index: number[] = []
  for (let i = 0; i <= across; i++) {
    const x = (i / across) * 2 - 1
    for (const [z, y] of line) pos.push(x * 0.79, y - 0.035 * x * x - 0.02 * x ** 6, z + 0.05 * x * x)
    if (i) for (let k = 1; k < line.length; k++) {
      const a = (i - 1) * line.length + k
      const b = i * line.length + k
      index.push(a - 1, a, b - 1, b - 1, a, b)
    }
  }
  const cowl = new THREE.BufferGeometry()
  cowl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  cowl.setIndex(index)
  cowl.computeVertexNormals()
  group.add(new THREE.Mesh(cowl, hide))
  // A hairline of light along its lip, and a stitched seam above.
  const lip = (z: number, y: number, r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 21 }, (_, i) => {
    const x = i / 10 - 1
    return new THREE.Vector3(x * 0.76, y - 0.035 * x * x - 0.02 * x ** 6, z + 0.05 * x * x)
  })), 60, r, 6)
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.09, 0.07) })
  group.add(new THREE.Mesh(lip(-1.168, 0.729, 0.0014), glow))
  group.add(new THREE.Mesh(lip(-1.2, 0.779, 0.0014), cloth(kit, 0x8a2a26, 0.7, light)))

  // The binnacle: a hood over a wide screen.
  const box = new THREE.Group()
  box.position.set(0, 0.8, -1.17)
  box.rotation.x = -0.2
  const plate = screen(0.31, 0.098)
  plate.mesh.position.z = 0.004
  box.add(plate.mesh)
  const frame = new THREE.Shape()
  frame.moveTo(-0.175, -0.06).lineTo(0.175, -0.06).lineTo(0.187, 0.034).quadraticCurveTo(0.185, 0.063, 0.15, 0.065).lineTo(-0.15, 0.065).quadraticCurveTo(-0.185, 0.063, -0.187, 0.034).closePath()
  const hole = new THREE.Path().moveTo(-0.157, -0.05).lineTo(0.157, -0.05).lineTo(0.157, 0.05).lineTo(-0.157, 0.05).closePath()
  frame.holes.push(hole)
  box.add(new THREE.Mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.035, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, -0.006), dark))
  box.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.05).translate(0, 0, -0.035), dark))
  group.add(box)

  // The wheel turns about its column, which points at the driver's chest.
  const column = new THREE.Group()
  column.position.set(0, WHEEL.y, WHEEL.z)
  column.rotation.x = -WHEEL.tilt
  group.add(column)
  const wheel = new THREE.Group()
  column.add(wheel)
  const flat = -0.128
  const rim = new THREE.CatmullRomCurve3(Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2
    // Squashed at the bottom, with soft corners.
    const y = Math.sin(a) * WHEEL.r
    return new THREE.Vector3(Math.cos(a) * WHEEL.r, y < flat ? flat + (y - flat) * 0.12 : y, 0)
  }), true)
  wheel.add(new THREE.Mesh(new THREE.TubeGeometry(rim, 144, 0.0155, 16, true).scale(1, 1, 1.12), leather))
  const mark = new THREE.TorusGeometry(WHEEL.r, 0.0159, 14, 10, 0.12).rotateZ(Math.PI / 2 - 0.06).scale(1, 1, 1.12)
  wheel.add(new THREE.Mesh(mark, cloth(kit, 0xc4211c, 0.6, light)))
  // Three spokes, a hub with buttons, and paddles behind.
  const spokes: THREE.BufferGeometry[] = []
  const slab = (pts: [number, number][], depth: number, z: number) => {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }).translate(0, 0, z)
    g.deleteAttribute('uv')
    return g
  }
  for (const x of [-1, 1]) {
    const p: [number, number][] = [[0.03 * x, 0.034], [0.09 * x, 0.022], [0.158 * x, 0.02], [0.158 * x, -0.012], [0.09 * x, -0.016], [0.03 * x, -0.032]]
    spokes.push(slab(x > 0 ? p : p.reverse(), 0.008, -0.012))
  }
  spokes.push(slab([[-0.02, -0.03], [0.02, -0.03], [0.024, -0.13], [-0.024, -0.13]], 0.008, -0.012))
  wheel.add(new THREE.Mesh(mergeGeometries(spokes)!, kit.alloy))
  // The name, engraved in the middle.
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#0a0b0e'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#c9ced8'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'italic 700 68px "Saira Extra Condensed", sans-serif'
  g.fillText('CRUISING', 128, 122)
  g.fillStyle = '#e53935'
  g.fillRect(52, 160, 152, 6)
  const name = new THREE.CanvasTexture(c)
  name.colorSpace = THREE.SRGBColorSpace
  name.anisotropy = 8
  wheel.add(new THREE.Mesh(new THREE.CircleGeometry(0.0455, 40).translate(0, 0, 0.0195), kit.lit(new THREE.MeshStandardMaterial({ map: name, roughness: 0.4, emissive: 0xffffff, emissiveMap: name, emissiveIntensity: 0.12 }), 0.1)))
  const hub = new THREE.Mesh(toCreasedNormals(new THREE.CylinderGeometry(0.047, 0.053, 0.03, 40).rotateX(Math.PI / 2).translate(0, 0, 0.004), 0.6), dark)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.0022, 8, 48).translate(0, 0, 0.019), kit.chrome)
  wheel.add(hub, ring)
  const buttons = (color: THREE.Color, at: [number, number][]) => wheel.add(new THREE.Mesh(mergeGeometries(at.map(([x, y]) => new THREE.CylinderGeometry(0.0072, 0.008, 0.007, 20).rotateX(Math.PI / 2).translate(x, y, 0.004)))!, new THREE.MeshBasicMaterial({ color })))
  buttons(new THREE.Color(0.9, 0.07, 0.05), [[-0.076, 0.004]])
  buttons(new THREE.Color(0.1, 0.42, 1), [[0.076, 0.004]])
  buttons(new THREE.Color(0.5, 0.5, 0.52), [[-0.1, 0.004], [0.1, 0.004]])
  for (const x of [-1, 1]) {
    const pad: [number, number][] = [[0.07 * x, 0.045], [0.142 * x, 0.052], [0.146 * x, -0.02], [0.075 * x, -0.012]]
    column.add(new THREE.Mesh(slab(x > 0 ? pad : pad.reverse(), 0.004, -0.05), dark))
  }
  column.add(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.05, 0.2, 24).rotateX(Math.PI / 2).translate(0, 0, -0.12), dark))

  const pair = arms(group, { leather, hard: dark, accent: kit.paint, sleeve: suit }, 0.0165)
  for (const { side, hand } of pair) {
    // At nine and three: the bar of the hand is the rim, upright there, and the wrist drops back towards the lap.
    const a = 0.12
    hand.position.set(side * Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r, 0)
    // X of the hand, thumb to little finger, runs down the rim, so that the thumbs are on top.
    hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(Math.sin(a), -side * Math.cos(a), 0),
      new THREE.Vector3(side * Math.cos(a), Math.sin(a), 0),
      new THREE.Vector3(0, 0, 1),
    ))
    hand.rotateX(0.5)
    wheel.add(hand)
  }

  let turn = 0
  const elbow = new THREE.Vector3()
  let wait = 0
  return {
    show: (on) => void (group.visible = on),
    update(v, dt) {
      const to = THREE.MathUtils.clamp(v.steer * 0.42 + v.angle * 1.5, -1.15, 1.15) // no further, or a hand hides the clocks
      turn += (to - turn) * (1 - Math.exp(-14 * dt))
      wheel.rotation.z = -turn
      for (const { side, reach } of pair) reach(elbow.set(side * (0.36 - 0.05 * Math.abs(turn)), 0.52 - side * turn * 0.03, -0.44))
      if ((wait -= dt) <= 0) {
        plate.draw(v)
        wait = 0.07
      }
    },
  }
}

const GRIP = new THREE.Vector3(0.292, 0.886, -0.464)
const ALONG = new THREE.Vector3(0.125, -0.044, 0.012).normalize()

/** The bike's: hands on its own bars, brake and clutch levers under the fingers, and a screen where its painted clocks are. */
export function bikeCockpit(kit: Kit, body: THREE.Object3D, bars: THREE.Object3D): Cockpit {
  const group = new THREE.Group()
  body.add(group)
  const light: [number, number, number] = [0, -0.38, -0.7]
  const leather = cloth(kit, 0x2a2d35, 0.5, light, 14)
  const suit = cloth(kit, 0x20232b, 0.5, light, 18)
  const plate = screen(0.158, 0.082)
  const clocks = new THREE.Group()
  clocks.position.set(0, 1.078, -0.515)
  clocks.rotation.x = -0.62
  plate.mesh.position.z = 0.0085
  clocks.add(plate.mesh, new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.094, 0.016), kit.black))
  bars.add(clocks)

  const turned = new THREE.Group()
  bars.add(turned)
  const pair = arms(group, { leather, hard: kit.black, accent: kit.paint, sleeve: suit }, 0.018)
  const X = new THREE.Vector3()
  const Z = new THREE.Vector3()
  const levers: THREE.Object3D[] = []
  for (const { side, hand } of pair) {
    hand.position.set(side * GRIP.x, GRIP.y, GRIP.z)
    X.set(ALONG.x, ALONG.y * side, ALONG.z * side)
    // The wrist comes back and up a little, towards an elbow held out in the wind.
    Z.set(side * 0.16, 0.3, 1)
    Z.addScaledVector(X, -Z.dot(X)).normalize()
    hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, new THREE.Vector3().crossVectors(Z, X), Z))
    turned.add(hand)
    const lever = new THREE.Mesh(tube([[0, 0, 0, 0.0075, 0.005], [side * 0.05, -0.004, -0.012, 0.0068, 0.0045], [side * 0.11, -0.012, -0.004, 0.006, 0.0042], [side * 0.165, -0.016, 0.004, 0.0075, 0.0055]], 10, 20), kit.alloy)
    lever.position.set(side * 0.2, 0.918, -0.54)
    turned.add(lever)
    levers.push(lever)
  }
  const elbow = new THREE.Vector3()
  let wait = 0
  return {
    show: (on) => void (group.visible = turned.visible = on),
    update(v, dt) {
      const hang = THREE.MathUtils.clamp(v.lean, -1, 1)
      for (const { side, reach } of pair) reach(elbow.set(side * (0.43 + 0.05 * Math.max(-hang * side, 0)) + hang * 0.05, 0.99 + 0.05 * hang * side, -0.02))
      levers[1].rotation.y = 0.16 * v.pedal // two fingers on the brake
      levers[0].rotation.y = -0.2 * Math.max(1 - Math.abs(v.speed) / 3, 0) * (1 - v.gas)
      if ((wait -= dt) <= 0) {
        plate.draw(v)
        wait = 0.07
      }
    },
  }
}
