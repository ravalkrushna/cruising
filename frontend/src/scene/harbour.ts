import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { at, road } from '../game/track'
import { glowTexture, litByLamps, nightly, rng, stand, U, type Stretches } from './shared'

// Storm Bay's harbour: a container quay on the sea side, sheds against the hill, cranes whose arms reach over the road,
// a ship alongside and the lighthouse at the end of the straight.

type Item = { s: number; matrix: THREE.Matrix4 }
type P = [x: number, y: number, z: number]

/** Metres between the floodlight masts. */
export const MASTS = 60
const NAMES = ['MERIDIAN', 'NIGHTWAVE', 'LUMEN LINE', 'BLUE CAPE', 'NORTHSTAR', 'CORVO']
const PAINTS = [0x8f3829, 0x2a4d6c, 0x34604a, 0xa06d2c, 0x747c81, 0x553038, 0x24535a, 0xa39f92]

/** Names for the containers and numbers for the doors, white on nothing. Made up, like every name in the game. */
function lettering() {
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '700 118px "Saira Extra Condensed", sans-serif'
  g.letterSpacing = '10px'
  NAMES.forEach((name, i) => g.fillText(name, 512, i * 128 + 70, 1000))
  g.letterSpacing = '0px'
  for (let i = 0; i < 8; i++) g.fillText(String(i + 1), i * 128 + 64, 6 * 128 + 70)
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 8
  return t
}

// Drawn once and kept: a road that is left is thrown away, its textures only if they are a material's map.
let sheet: THREE.Texture | null = null
let glow: THREE.Texture | null = null

/** The masts' white light on whatever faces them: s is metres along the road, facing how squarely it is lit. */
const FLOOD = /* glsl */ `
vec3 flood(float s, float up, float facing) {
  float from = abs(fract(s / ${MASTS.toFixed(1)} + 0.5) - 0.5) * ${MASTS.toFixed(1)};
  return vec3(1.0, 0.84, 0.62) * facing * (0.05 + 0.5 * exp(-from * from / 200.0)) * smoothstep(30.0, 6.0, up) * uNight;
}`

/** A straight piece of steel from a to b. */
function bar(a: P, b: P, thick: number, deep = thick) {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const way = new THREE.Vector3().subVectors(to, from)
  const g = new THREE.BoxGeometry(thick, way.length(), deep)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()))
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
}
const paintAll = (g: THREE.BufferGeometry, hex: number) => {
  const c = new THREE.Color(hex)
  const n = g.attributes.position.count
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3))
  return g
}

/** Metres across the road: the legs stand on either side of the container rows, the arm hangs over road and ship. */
const LEGS = [13.4, 30] as const
const ARM = 31
const REACH = 82
const BACK = -13

/** A quay crane, x across the road, its arm down over a ship or folded up. steel, white lamps and red ones. */
function crane(folded: boolean) {
  const red = 0x9c3220
  const steel: THREE.BufferGeometry[] = []
  const white: THREE.BufferGeometry[] = []
  const warn: THREE.BufferGeometry[] = []
  const hinge = LEGS[1] + 2
  // Everything seaward of the hinge folds up with the arm.
  const up = (p: P): P => {
    if (!folded || p[0] <= hinge) return p
    const a = 1.36
    const [x, y] = [p[0] - hinge, p[1] - ARM]
    return [hinge + x * Math.cos(a) - y * Math.sin(a), ARM + x * Math.sin(a) + y * Math.cos(a), p[2]]
  }
  const add = (a: P, b: P, thick: number, deep = thick, hex = red) => steel.push(paintAll(bar(up(a), up(b), thick, deep), hex))
  for (const z of [-8, 8]) {
    for (const x of LEGS) add([x, 0, z], [x, ARM, z], 1.1)
    add([LEGS[0], 13, z], [LEGS[1], 13, z], 1)
    add([LEGS[0], 13, z], [LEGS[1], ARM - 1, z], 0.55)
    add([LEGS[0], ARM, z], [LEGS[0] + 9, 50, z * 0.3], 0.7)
    add([LEGS[1], ARM, z], [LEGS[0] + 9, 50, z * 0.3], 0.7)
  }
  for (const x of LEGS) for (const y of [1.2, 13, ARM]) add([x, y, -8], [x, y, 8], y < 2 ? 1.5 : 0.9)
  for (const z of [-2.4, 2.4]) {
    add([BACK, ARM, z], [hinge, ARM, z], 0.8, 1.5)
    add([hinge + 0.01, ARM, z], [REACH, ARM, z], 0.8, 1.5)
    add([LEGS[0] + 9, 50, z], [BACK + 2, ARM, z], 0.22)
    if (!folded) for (const x of [56, 78]) add([LEGS[0] + 9, 50, z], [x, ARM, z], 0.22)
  }
  for (let x = BACK; x <= REACH; x += 5) add([x + 0.02, ARM, -2.4], [x + 0.02, ARM, 2.4], 0.35)
  steel.push(paintAll(new THREE.BoxGeometry(11, 4.4, 6.4).translate(6, ARM + 3.2, 0), 0xc9ccc8)) // the engine house
  steel.push(paintAll(new THREE.BoxGeometry(2.6, 2.6, 2.6).translate(24, ARM - 2.6, 0), 0xd8dad6)) // the driver's cab
  for (let x = BACK + 3; x < REACH; x += 9) for (const z of [-3.1, 3.1]) {
    const p = up([x, ARM - 0.95, z])
    white.push(new THREE.BoxGeometry(1.3, 0.22, 0.5).translate(...p))
  }
  for (const z of [-8, 8]) for (const x of LEGS) white.push(new THREE.BoxGeometry(0.5, 0.3, 0.9).translate(x + (x < 20 ? -0.7 : 0.7), 12.2, z))
  for (const p of [up([REACH, ARM + 1.2, 0]), [BACK, ARM + 1.2, 0], [LEGS[0] + 9, 51, 0]] as P[]) warn.push(new THREE.SphereGeometry(0.62, 8, 6).translate(...p))
  return { steel: mergeGeometries(steel)!, white: mergeGeometries(white)!, warn: mergeGeometries(warn)! }
}

/** The ship's hull, bow towards the start: a box whose front is drawn out to a point. */
function hull(long: number, wide: number, high: number) {
  const g = new THREE.BoxGeometry(wide, high + 4, long, 1, 3, 24).translate(0, high / 2 - 2, 0)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(p.getZ(i) / (long / 2) - 0.72, 0) / 0.28
    const up = (p.getY(i) + 4) / (high + 4)
    p.setX(i, p.getX(i) * (1 - t * t * (1.02 - 0.3 * up)))
    p.setZ(i, p.getZ(i) + t * up * 7)
    if (t > 0 && up > 0.6) p.setY(i, p.getY(i) + t * 2.2)
  }
  g.computeVertexNormals()
  return g
}

function lighthouse(to: Stretches, s: number, d: number) {
  const foot = -at(s).y
  const big = 1.45
  const one = (up: number) => [{ s, matrix: stand(s, d, foot + up, big) }]
  const r = rng(77)
  const rocks: Item[] = Array.from({ length: 60 }, () => {
    const a = r() * 6.283
    const far = Math.sqrt(r()) * 15
    return { s, matrix: stand(s + Math.cos(a) * far, d + Math.sin(a) * far, foot + 2.2 - far * 0.17, [2 + r() * 3, 1.6 + r() * 2, 2 + r() * 3], r() * 6) }
  })
  // The mole it stands on runs back to the quay.
  for (let i = 0; i < 46; i++) rocks.push({ s, matrix: stand(s - 4 + (r() - 0.5) * 7, 36 + ((d - 44) * i) / 46 + r() * 2, foot + 0.9, [2 + r() * 3, 1.4 + r() * 1.6, 2 + r() * 3], r() * 6) })
  to.scatter(new THREE.IcosahedronGeometry(1, 0), litByLamps(new THREE.MeshStandardMaterial({ color: 0x31343a, roughness: 0.9, flatShading: true })), rocks)
  const tower = mergeGeometries([
    new THREE.CylinderGeometry(2.5, 3.9, 32, 28, 1).translate(0, 18, 0),
    new THREE.CylinderGeometry(3.7, 3.7, 0.5, 28).translate(0, 34.2, 0),
    new THREE.CylinderGeometry(2.3, 2.3, 0.4, 20).translate(0, 38, 0),
    new THREE.ConeGeometry(2.5, 2.2, 20).translate(0, 39.3, 0),
    ...Array.from({ length: 8 }, (_, i) => new THREE.CylinderGeometry(0.09, 0.09, 3.6, 5).translate(Math.cos(i * 0.785) * 2, 36.3, Math.sin(i * 0.785) * 2)),
  ])!
  to.scatter(tower, litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), {
    vertexPars: 'varying float vHigh;', vertex: 'vHigh = position.y;', pars: 'varying float vHigh;',
    color: 'diffuseColor.rgb = mix(vec3(0.75, 0.74, 0.7), vec3(0.56, 0.05, 0.035), step(0.5, fract(vHigh / 12.8 + 0.1)) + step(34.0, vHigh));',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (0.1 + 0.26 * smoothstep(20.0, 2.0, vHigh)) * uNight;', // lit from its own foot
  }), one(0))
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.9, 0.68).multiplyScalar(5) })
  nightly(lamp.color, 0.2)
  to.scatter(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 14).translate(0, 36.2, 0), lamp, one(0))

  // Two beams going round in the rain, and a flare as one of them passes over you.
  const long = 520
  const cone = (turn: number) => new THREE.CylinderGeometry(0.9, 15, long, 20, 1, true).translate(0, -long / 2, 0).rotateX(Math.PI / 2).rotateY(turn)
  const spin = /* glsl */ `float a = uTime * 0.62; mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));`
  const more = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const
  const beams = new THREE.Mesh(mergeGeometries([cone(0), cone(Math.PI)])!, new THREE.ShaderMaterial({
    ...more, uniforms: U,
    vertexShader: /* glsl */ `
      uniform float uTime; varying float vT, vRim;
      void main() {
        ${spin}
        vec3 p = position; vec3 n = normal; p.xz = turn * p.xz; n.xz = turn * n.xz;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vT = length(position.xz) / ${long.toFixed(1)};
        vRim = abs(dot(normalize(normalMatrix * n), normalize(mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'uniform float uNight; varying float vT, vRim; void main() { float t = clamp(vT, 0.0, 1.0); gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * uNight * 0.1 * (1.0 - t) * (1.0 - t) * pow(clamp(vRim, 0.0, 1.0), 1.6), 1.0); }',
  }))
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    ...more, depthTest: true, uniforms: { ...U, uGlow: { value: (glow ??= glowTexture()) } },
    vertexShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv; varying float vHit;
      void main() {
        ${spin}
        vec3 home = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec2 way = turn * vec2(0.0, 1.0);
        vec2 eye = normalize(cameraPosition.xz - home.xz);
        vHit = pow(abs(dot(way, eye)), 60.0);
        vUv = uv;
        vec4 mv = viewMatrix * vec4(home, 1.0);
        mv.xy += position.xy * (16.0 + 46.0 * vHit);
        mv.z += 3.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'uniform sampler2D uGlow; uniform float uNight; varying vec2 vUv; varying float vHit; void main() { gl_FragColor = vec4(vec3(1.0, 0.88, 0.66) * texture2D(uGlow, vUv).a * (0.5 + 1.5 * vHit) * uNight, 1.0); }',
  }))
  for (const o of [beams, flare]) {
    o.applyMatrix4(stand(s, d, foot + 36.2 * big))
    o.frustumCulled = false
    o.renderOrder = 8
    to.add(s, o)
  }
}

export function buildHarbour(to: Stretches) {
  if (!road.docks) return
  const [from, end] = road.docks
  const r = rng(63)
  const names = { uNames: { value: (sheet ??= lettering()) } }

  // ---- Containers, in four rows along the quay ----
  const boxes: (Item & { color: number })[] = []
  const cranes = [70, 250, 430, 610, 800, 1130, 1310, 1490]
  const open = (s: number) => (s > 520 && s < 700) || (s > 838 && s < 1050) // for the ship, and for the lighthouse
  // (the wet road in road.ts mirrors the same gaps)
  const pack = (s: number, d: number, up: number, turn = 0) => boxes.push({ s, color: PAINTS[Math.floor(r() * PAINTS.length)], matrix: stand(s, d, up, 1, turn) })
  for (let s = Math.max(from, 0) + 14; s < end - 30; s += 14) {
    if (open(s) || cranes.some((c) => Math.abs(c - s) < 12)) continue
    const tall = 1.2 + 3.6 * (0.5 + 0.5 * Math.sin(s / 47)) // whole blocks are high or low, not every stack for itself
    for (let row = 0; row < 4; row++) {
      const high = Math.max(Math.min(Math.round(tall + row * 0.5 + (r() - 0.5) * 2), 6), 0)
      for (let k = 0; k < high; k++) pack(s + (r() - 0.5) * 0.3, 16.4 + row * 3.1, 0.1 + k * 2.6)
    }
  }

  // ---- The ship, afloat: its height counts from the sea, not from the road ----
  const mid = 610
  const off = 53
  const water = -at(mid).y
  const [long, wide, high] = [190, 27, 12]
  to.scatter(hull(long, wide, high), litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), {
    pars: FLOOD,
    color: 'diffuseColor.rgb = vWorld.y < 1.7 ? vec3(0.3, 0.04, 0.03) : vWorld.y > 11.0 ? vec3(0.5, 0.5, 0.48) : vec3(0.03, 0.06, 0.1);',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * flood(vWorld.z, 8.0, 0.5);',
  }), [{ s: mid, matrix: stand(mid, off, water) }])
  for (let bay = 0; bay < 10; bay++)
    for (let row = 0; row < 9; row++) {
      const layers = 4 + ((bay * 5) % 3)
      for (let k = 0; k < layers; k++)
        if (row < 1 || k === layers - 1) pack(mid - 60 + bay * 13.4, off - 11.2 + row * 2.8, water + high + 0.4 + k * 2.6)
    }
  const cabin = litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), {
    vertexPars: 'varying vec3 vAt;', vertex: 'vAt = position;', pars: 'varying vec3 vAt;',
    color: /* glsl */ `
      // White paint with rust running down it, a dark line where every deck ends, the funnel in the line's colours.
      float deck = fract(vAt.y / 2.8);
      diffuseColor.rgb = vec3(0.46, 0.45, 0.42) * (0.55 + 0.7 * texture2D(uNoise, vec2((vAt.x + vAt.z) / 5.0, vAt.y / 30.0)).r) * (1.0 - 0.6 * step(0.93, deck));
      if (vAt.z < -6.0) diffuseColor.rgb = abs(vAt.y - 24.0) < 1.6 ? vec3(0.5) : vec3(0.32, 0.05, 0.035);`,
    emissive: /* glsl */ `
      vec2 q = vec2((vAt.x + vAt.z) / 2.3, vAt.y / 2.8);
      vec2 f = abs(fract(q) - vec2(0.5, 0.52));
      float dice = fract(sin(dot(floor(q), vec2(12.9, 78.2))) * 43758.5);
      float port = smoothstep(0.17, 0.12, length(f * vec2(1.0, 1.2))) * step(0.5, dice) * step(vAt.y, 19.6) * step(-6.0, vAt.z);
      // The lamps along each deck light the wall under them; on the bridge only the instruments glow.
      totalEmissiveRadiance += uNight * (diffuseColor.rgb * vec3(1.0, 0.84, 0.62) * (0.05 + 0.2 * deck * deck) + vec3(1.0, 0.72, 0.4) * 0.8 * port
        + vec3(0.18, 0.5, 0.46) * 0.55 * step(20.9, vAt.y) * step(vAt.y, 22.2) * step(-6.0, vAt.z) * step(0.06, fract((vAt.x + vAt.z) / 1.5)));`,
  })
  to.scatter(mergeGeometries([
    new THREE.BoxGeometry(wide * 0.86, 8.4, 11).translate(0, 4.2, 0),
    new THREE.BoxGeometry(wide * 0.62, 11.2, 9).translate(0, 14, 0.4),
    new THREE.BoxGeometry(wide * 1.02, 3, 5).translate(0, 21.2, 1.5),
    new THREE.BoxGeometry(6, 27, 5).translate(0, 13.5, -8.6),
    new THREE.CylinderGeometry(0.2, 0.35, 10, 6).translate(0, 27.6, 1),
    new THREE.BoxGeometry(5, 0.3, 0.3).translate(0, 29, 1),
  ])!, cabin, [{ s: mid, matrix: stand(mid + 84, off, water + high) }])

  const load = litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.15 }), {
    uniforms: names,
    vertexPars: 'varying vec3 vAt, vOut; varying float vOwn;',
    vertex: 'vAt = position; vOut = normal; vOwn = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9, 78.2, 37.7))) * 4375.85);',
    pars: `varying vec3 vAt, vOut; varying float vOwn; uniform sampler2D uNames; ${FLOOD}`,
    color: /* glsl */ `
      bool flank = abs(vOut.x) > 0.5;
      float u = flank ? vAt.z : vAt.x;
      // Ribbed steel, doors with their bars at the ends, a frame all round.
      float rib = 0.5 + 0.5 * cos(u * 22.44);
      diffuseColor.rgb *= 1.0 - 0.42 * rib * (abs(vOut.z) > 0.5 ? 0.0 : 1.0) * smoothstep(0.16, 0.05, fwidth(u));
      if (abs(vOut.z) > 0.5) diffuseColor.rgb *= 0.72 + 0.7 * step(abs(abs(abs(vAt.x) - 0.6) - 0.22), 0.035) - 0.4 * step(abs(vAt.x), 0.02);
      float frame = max(step(1.13, abs(vAt.x)) * step(abs(vOut.x), 0.5), max(step(5.98, abs(vAt.z)) * step(abs(vOut.z), 0.5), step(1.19, abs(vAt.y - 1.3)) * step(abs(vOut.y), 0.5)));
      diffuseColor.rgb *= 1.0 - 0.35 * frame;
      diffuseColor.rgb *= 0.6 + 0.7 * texture2D(uNoise, vec2(u, vAt.y) / 7.0 + vOwn).r;
      if (flank && vOwn > 0.45) {
        vec2 p = vec2(-sign(vOut.x) * vAt.z / 9.6 + 0.5, (vAt.y - 0.7) / 1.2);
        if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0)
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72), 0.85 * texture2D(uNames, vec2(p.x, 1.0 - (floor(fract(vOwn * 17.0) * 6.0) + 1.0 - p.y) / 8.0)).a);
      }`,
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * flood(vS - vAt.z, vAt.y, clamp(0.3 - vOut.x, 0.12, 1.0) + 0.5 * max(vOut.y, 0.0)) * 0.72;',
  })
  const stacks = to.scatter(new THREE.BoxGeometry(2.44, 2.56, 12.19).translate(0, 1.3, 0), load, boxes)
  const tint = new THREE.Color()
  const next = new Map(stacks.map((m) => [m.parent as THREE.Object3D, { m, n: 0 }]))
  for (const b of boxes) {
    const home = next.get(to.groups[to.pick(b.s)])!
    home.m.setColorAt(home.n++, tint.set(b.color))
  }

  // ---- Sheds against the hill, a door to every eight metres, some open with the light on ----
  const sheds: Item[] = []
  for (let s = Math.max(from, 0) + 30; s < end - 40; s += 52) sheds.push({ s, matrix: stand(s, -25.5, 0) })
  const shape = new THREE.Shape([[-11, 0], [11, 0], [11, 8], [0, 11.4], [-11, 8]].map(([x, y]) => new THREE.Vector2(x, y)))
  to.scatter(new THREE.ExtrudeGeometry(shape, { depth: 46, bevelEnabled: false }).translate(0, 0, -23), litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.2 }), {
    uniforms: names,
    vertexPars: 'varying vec3 vAt, vOut;', vertex: 'vAt = position; vOut = normal;', pars: `varying vec3 vAt, vOut; uniform sampler2D uNames; ${FLOOD}`,
    color: /* glsl */ `
      float own = fract(sin(vS * 12.9) * 4375.85);
      diffuseColor.rgb = own < 0.35 ? vec3(0.12, 0.2, 0.23) : own < 0.7 ? vec3(0.3, 0.11, 0.08) : vec3(0.27, 0.27, 0.25);
      diffuseColor.rgb *= 1.0 - 0.35 * (0.5 + 0.5 * cos(vAt.z * 15.7)) * smoothstep(0.22, 0.07, fwidth(vAt.z));
      diffuseColor.rgb *= 0.6 + 0.8 * texture2D(uNoise, vec2(vAt.z, vAt.y * 0.4) / 9.0 + own).r;
      float wall = step(0.5, vOut.x);
      float n = floor(vAt.z / 8.0 + 0.5);
      float x = -(vAt.z - n * 8.0); // to the right, for whoever stands before the door
      vec2 fine = vec2(max(fwidth(x), 0.01), max(fwidth(vAt.y), 0.01));
      float door = wall * smoothstep(2.5 + fine.x, 2.5 - fine.x, abs(x)) * smoothstep(5.2 + fine.y, 5.2 - fine.y, vAt.y) * step(abs(n), 2.5);
      float dice = fract(sin(n * 78.2 + vS) * 4375.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.43, 0.42) * (0.75 + 0.25 * cos(vAt.y * 25.0) * smoothstep(0.16, 0.05, fine.y)), door);
      vec2 p = vec2(x / 1.8 + 0.5, (vAt.y - 2.2) / 1.8);
      float digit = p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0 ? texture2D(uNames, vec2((mod(n + 2.0 + floor(own * 7.0), 8.0) + p.x) / 8.0, 1.0 - (7.0 - p.y) / 8.0)).a : 0.0;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04), door * digit);`,
    emissive: /* glsl */ `
      totalEmissiveRadiance += diffuseColor.rgb * flood(vS - vAt.z, vAt.y, wall) * 0.55;
      // A lamp over every door, and what it lights.
      vec2 lamp = vec2(x, vAt.y - 5.9);
      if (wall > 0.5 && abs(n) < 2.5) {
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.4) * uNight * (3.0 * smoothstep(0.3, 0.2, abs(lamp.x)) * smoothstep(0.16, 0.08, abs(lamp.y)) + diffuseColor.rgb * 1.5 * exp(-dot(lamp, lamp) / 5.0));
        // Standing open: warm light, crates against the back.
        float crates = step(vAt.y, 0.7 + 1.9 * fract(sin(floor(x / 1.1 + 9.0) * 41.3 + vS + n) * 437.58));
        if (dice > 0.62) totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.0, 0.56, 0.24) * (0.3 + 0.1 * vAt.y) * mix(1.0, 0.25, crates) * (1.0 - 0.6 * step(abs(fract(vAt.y / 1.7) - 0.5), 0.05)) * (0.7 + 0.5 * fract(sin(dot(floor(vec2(x / 0.8, vAt.y / 1.7)), vec2(12.9, 78.2)) + vS) * 437.58)) * (0.12 + 0.88 * uNight), door);
      }`,
  }), sheds)

  // ---- Tanks behind the sheds, up against the hill, with a light at every turn of the stair ----
  const tanks: Item[] = []
  for (let s = Math.max(from, 0) + 56; s < end - 40; s += 52) if (r() < 0.75) tanks.push({ s, matrix: stand(s, -42.5, 0, [1, 0.95 + r() * 0.45, 1]) })
  to.scatter(new THREE.CylinderGeometry(5.6, 5.6, 19, 32).translate(0, 9.5, 0), litByLamps(new THREE.MeshStandardMaterial({ color: 0x9aa0a0, roughness: 0.6, metalness: 0.2 }), {
    vertexPars: 'varying vec3 vAt;', vertex: 'vAt = position;', pars: 'varying vec3 vAt;',
    color: 'diffuseColor.rgb *= (0.7 + 0.5 * texture2D(uNoise, vec2(atan(vAt.z, vAt.x) * 3.0, vAt.y) / 12.0).r) * (1.0 - 0.3 * step(abs(fract(vAt.y / 3.2) - 0.5), 0.02));',
    emissive: /* glsl */ `
      float round = atan(vAt.z, vAt.x) / 6.2832 + 0.5;
      vec2 step_ = vec2((fract(round * 14.0) - 0.5) * 4.0, vAt.y - (floor(round * 14.0) + 0.5) / 14.0 * 17.0 - 1.4);
      float far = dot(step_, step_);
      totalEmissiveRadiance += uNight * (vec3(1.0, 0.7, 0.36) * (2.6 * smoothstep(0.09, 0.03, far) + 0.75 * diffuseColor.rgb * exp(-far / 2.2)) + diffuseColor.rgb * 0.035);`,
  }), tanks)

  // ---- Cranes ----
  const steel = litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.2 }), {
    pars: FLOOD, color: 'diffuseColor.rgb *= 0.45 + 0.9 * texture2D(uNoise, vec2(vWorld.x + vWorld.z, vWorld.y * 0.35) / 6.0).r;',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (flood(vWorld.z, vWorld.y * 0.5, 0.45) + vec3(0.16, 0.13, 0.1) * uNight);', // the masts from below, its own lamps above
  })
  const white = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.9, 0.72).multiplyScalar(4.2) })
  nightly(white.color, 0.25)
  const warn = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.05, 0.03).multiplyScalar(5) })
  nightly(warn.color, 0.3)
  warn.customProgramCacheKey = () => 'beacon'
  warn.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.08 + smoothstep(-0.1, 0.4, sin(uTime * 2.6));')
  }
  for (const folded of [false, true]) {
    // Down over the ship, folded elsewhere, with one down again further on.
    const mine = cranes.filter((s) => s < end && (Math.abs(s - mid) < 100 || s === 250 || s === 1310) !== folded).map((s) => ({ s, matrix: stand(s, 0) }))
    const { steel: iron, white: lamps, warn: red } = crane(folded)
    to.scatter(iron, steel, mine)
    to.scatter(lamps, white, mine)
    to.scatter(red, warn, mine)
  }

  // ---- Floodlight masts on both sides of the road ----
  const masts: Item[] = []
  for (let s = Math.ceil(Math.max(from, 0) / MASTS) * MASTS; s < end - 20; s += MASTS) {
    if (!cranes.some((c) => Math.abs(c - s) < 9)) masts.push({ s, matrix: stand(s, 12.2, 0, 1, Math.PI) })
    masts.push({ s, matrix: stand(s, -12.2) })
  }
  const lights = [-1.5, -0.5, 0.5, 1.5].map((z) => new THREE.BoxGeometry(0.34, 0.5, 0.72).rotateZ(-0.6).translate(0.3, 21.6, z))
  to.scatter(mergeGeometries([new THREE.CylinderGeometry(0.13, 0.24, 22, 8).translate(0, 11, 0), new THREE.BoxGeometry(0.2, 0.3, 4.4).translate(0, 21.6, 0)])!, litByLamps(new THREE.MeshStandardMaterial({ color: 0x3a3e45, metalness: 0.6, roughness: 0.5 })), masts)
  to.scatter(mergeGeometries(lights)!, white, masts)

  lighthouse(to, 1010, 74)
}
