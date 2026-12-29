import * as THREE from 'three'
import type { Coat } from '../game/paints'
import { at, lift, road } from '../game/track'
import { height, type Vehicle } from '../game/vehicle'
import { COLOR, glowTexture, litByLamps, MOON_DIR, U } from './shared'

// Modelling tools and materials shared by the car and the bike.

/** Smooth curve through [z, value] keys, z ascending. */
export function curve(keys: [number, number][]) {
  return (z: number) => {
    if (z <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++)
      if (z <= keys[i][0]) {
        const [p0, p1, p2, p3] = [keys[Math.max(i - 2, 0)], keys[i - 1], keys[i], keys[Math.min(i + 1, keys.length - 1)]]
        const w = p2[0] - p1[0]
        const t = (z - p1[0]) / w
        const m1 = ((p2[1] - p0[1]) / Math.max(p2[0] - p0[0], 1e-3)) * w
        const m2 = ((p3[1] - p1[1]) / Math.max(p3[0] - p1[0], 1e-3)) * w
        const t2 = t * t
        const t3 = t2 * t
        return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[1] + (t3 - t2) * m2
      }
    return keys[keys.length - 1][1]
  }
}

export const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)

/** Skin a list of half-sections into one smooth mirrored surface. aZU says where on the car a point is. */
export function loft(zs: number[], half: (z: number) => [number, number][], warp = (_x: number, z: number) => z, flip = false) {
  const n = half(zs[0]).length
  const cols = n * 2 - 1
  const pos: number[] = []
  const zu: number[] = []
  const index: number[] = []
  zs.forEach((z, r) => {
    const h = half(z)
    for (let i = 0; i < cols; i++) {
      const k = i < n ? i : cols - 1 - i
      const x = i < n ? -h[k][0] : h[k][0]
      pos.push(x, h[k][1], warp(x, z))
      zu.push(z, k / (n - 1))
      if (r && i) {
        const v = r * cols + i
        if (flip) index.push(v - cols - 1, v - cols, v - 1, v - cols, v, v - 1)
        else index.push(v - cols - 1, v - 1, v - cols, v - cols, v - 1, v)
      }
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aZU', new THREE.Float32BufferAttribute(zu, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

/**
 * A tube through [x, y, z, rx, ry] points with an elliptical, varying section and rounded ends.
 * rx lies as near to the world X axis as the direction allows. Makes limbs, forks and pipes.
 */
export function tube(points: number[][], around = 14, along = 22) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal')
  const size = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[3], p[4] ?? p[3], 0)), false, 'centripetal')
  const pos: number[] = []
  const zu: number[] = []
  const index: number[] = []
  const X = new THREE.Vector3(1, 0, 0)
  const b = new THREE.Vector3()
  const n = new THREE.Vector3()
  const cap = 4
  const rows = along + cap * 2
  for (let r = 0; r <= rows; r++) {
    // The first and last few rings close the ends as half-ellipsoids.
    const end = r < cap ? -1 : r > rows - cap ? 1 : 0
    const t = THREE.MathUtils.clamp((r - cap) / along, 0, 1)
    const turn = end ? ((end < 0 ? cap - r : r - (rows - cap)) / cap) * (Math.PI / 2) : 0
    const c = path.getPoint(t)
    const dir = path.getTangent(t)
    const s = size.getPoint(t)
    if (Math.abs(dir.x) > 0.96) b.set(0, 0, 1)
    else b.copy(X)
    b.addScaledVector(dir, -b.dot(dir)).normalize()
    n.crossVectors(dir, b)
    c.addScaledVector(dir, end * Math.sin(turn) * Math.min(s.x, s.y))
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2
      const k = Math.max(Math.cos(turn), 0.001)
      pos.push(...c.clone().addScaledVector(b, Math.cos(a) * s.x * k).addScaledVector(n, Math.sin(a) * s.y * k).toArray())
      zu.push(t, i / around)
      if (r && i) {
        const v = r * (around + 1) + i
        index.push(v - around - 2, v - around - 1, v - 1, v - around - 1, v, v - 1)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('aZU', new THREE.Float32BufferAttribute(zu, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

/** What a room looks like in polished paint. */
export function litEnvironment(renderer: THREE.WebGLRenderer, room: THREE.Scene) {
  const pm = new THREE.PMREMGenerator(renderer)
  const { texture } = pm.fromScene(room, 0.012)
  pm.dispose()
  return texture
}

/** What shiny things mirror: a street at night under the moon, or an open sky by day. One texture, drawn again as the light changes. */
export function reflections(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene()
  const uniforms = { uMoon: { value: MOON_DIR }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 1 } }
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms,
    vertexShader: `varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 d; uniform vec3 uMoon, uSun; uniform float uNight;
      void main() {
        vec3 v = normalize(d);
        vec3 c = mix(vec3(0.05, 0.075, 0.13), vec3(0.012, 0.02, 0.045), smoothstep(0.0, 0.8, v.y));
        c += vec3(0.32, 0.17, 0.07) * exp(-(v.y - 0.02) * (v.y - 0.02) * 121.0) * smoothstep(-0.3, 0.9, v.x * 0.6 - v.z * 0.6);
        c += vec3(0.75, 0.87, 1.0) * 1.1 * smoothstep(0.972, 0.992, dot(v, uMoon));
        // Overhead strips give the bodywork crisp highlights to roll through.
        c += vec3(0.5, 0.64, 0.95) * 0.55 * smoothstep(0.34, 0.3, abs(v.x + 0.12)) * smoothstep(0.55, 0.7, v.y);
        c += vec3(0.4, 0.52, 0.8) * 0.4 * smoothstep(0.05, 0.03, abs(v.y - 0.3)) * smoothstep(0.2, 0.9, abs(v.x));
        // A street on both sides: dark fronts with thin lines of neon. Blocks of colour smeared into pastel patches on the bonnet.
        vec3 tube = mix(vec3(1.0, 0.1, 0.46), vec3(0.06, 0.55, 1.0), smoothstep(-0.2, 0.2, v.x));
        float lines = smoothstep(0.02, 0.006, abs(v.y - 0.09)) + 0.6 * smoothstep(0.016, 0.005, abs(v.y - 0.2));
        c += vec3(0.05, 0.055, 0.1) + mix(vec3(0.5), tube, 0.8) * lines * 1.5 * smoothstep(0.1, 0.5, abs(v.x));
        c += vec3(0.66, 0.72, 0.9) * 0.75 * smoothstep(0.3, 0.2, abs(v.x + 0.1)) * smoothstep(0.6, 0.72, v.y);
        c = mix(vec3(0.006, 0.007, 0.01), c, smoothstep(-0.12, 0.02, v.y));
        // By day: blue overhead, pale at the horizon, the sun's own spot, and the grey of the road and rock below.
        vec3 day = mix(vec3(0.78, 0.82, 0.86), vec3(0.16, 0.34, 0.68), smoothstep(0.0, 0.7, v.y));
        day = mix(day, vec3(1.0, 0.62, 0.4), exp(-abs(v.y) * 5.0) * smoothstep(0.35, 0.05, uSun.y) * 0.8);
        day += vec3(1.0, 0.9, 0.75) * 5.0 * smoothstep(0.985, 0.995, dot(v, uSun));
        day = mix(vec3(0.1, 0.095, 0.09), day, smoothstep(-0.05, 0.02, v.y + 0.12 * step(v.x, 0.0) * sin(v.z * 9.0) * 0.4));
        c = mix(day * 0.5, c, uNight);
        gl_FragColor = vec4(c, 1.0);
      }`,
  })))
  const room = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType })
  const eye = new THREE.CubeCamera(0.1, 100, room)
  const pm = new THREE.PMREMGenerator(renderer)
  eye.update(renderer, scene)
  const made = pm.fromCubemap(room.texture)
  return {
    map: made.texture,
    draw(night: number, sun: THREE.Vector3) {
      uniforms.uNight.value = night
      uniforms.uSun.value.copy(sun)
      eye.update(renderer, scene)
      pm.fromCubemap(room.texture, made)
    },
  }
}
export type Reflections = ReturnType<typeof reflections>

/**
 * The same shape from far fewer triangles, for seeing from afar. Corners less than `cell` metres apart become one, which stands in the
 * middle of them, so nothing comes apart; each side of a thin sheet or a sharp edge keeps its own way of facing.
 */
export function thin(geo: THREE.BufferGeometry, cell: number) {
  const { position, normal } = geo.attributes
  const maps = Object.keys(geo.attributes).filter((name) => name.startsWith('uv'))
  const spots = new Map<number, number[]>() // where the corners of a cell meet: their sum, and how many
  const corners = new Map<number, number>()
  const [at, facing, first]: [number[][], number[], number[]] = [[], [], []]
  const to = new Uint32Array(position.count)
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const n = [normal.getX(i), normal.getY(i), normal.getZ(i)]
    const spot = ((Math.floor(x / cell) + 500) * 1000 + Math.floor(y / cell) + 500) * 1000 + Math.floor(z / cell) + 500
    let sum = spots.get(spot)
    if (!sum) spots.set(spot, (sum = [0, 0, 0, 0]))
    ;[x, y, z, 1].forEach((v, k) => (sum[k] += v))
    const most = n.reduce((m, v, k) => (Math.abs(v) > Math.abs(n[m]) ? k : m), 0)
    const key = spot * 6 + most * 2 + +(n[most] < 0)
    let j = corners.get(key)
    if (j === undefined) {
      corners.set(key, (j = at.length))
      at.push(sum)
      facing.push(0, 0, 0)
      first.push(i)
    }
    n.forEach((v, k) => (facing[j * 3 + k] += v))
    to[i] = j
  }
  const index: number[] = []
  const from = geo.index!
  for (let i = 0; i < from.count; i += 3) {
    const [a, b, c] = [to[from.getX(i)], to[from.getX(i + 1)], to[from.getX(i + 2)]]
    if (at[a] !== at[b] && at[b] !== at[c] && at[a] !== at[c]) index.push(a, b, c)
  }
  const out = new THREE.BufferGeometry().setIndex(index)
  out.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([x, y, z, n]) => [x / n, y / n, z / n]), 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(facing, 3))
  out.normalizeNormals()
  for (const name of maps) out.setAttribute(name, new THREE.Float32BufferAttribute(first.flatMap((i) => [geo.attributes[name].getX(i), geo.attributes[name].getY(i)]), 2))
  return out
}

/** One ride's materials. They share an arc length, so the street lamps light each ride where it really is. */
/** The ride's own colour as the shaders see it: along the edges, where you look across the paint, a special one turns. */
const COAT = 'mix(uPaint, uFlip, smoothstep(0.92, 0.35, abs(dot(normalize(vNormal), normalize(vViewPosition)))))'

export function buildKit(env: THREE.Texture, { color, flip = color, second = 0 }: Coat, glare = 0.45) {
  const s = { value: 0 }
  const tail = { value: COLOR.tail.clone() }
  const lit = <T extends THREE.MeshStandardMaterial>(m: T, glare = 0.35) => litByLamps(m, { s, glare })
  const colour = { value: new THREE.Color(color) }
  const turned = { value: new THREE.Color(flip) }
  const coats: THREE.MeshStandardMaterial[] = [] // whatever wears the ride's own colour
  const stripe = { value: new THREE.Color(second) }
  const striped = { value: second ? 1 : 0 }
  const coat = { color, metalness: 0.88, roughness: 0.27, clearcoat: 1, clearcoatRoughness: 0.09, envMap: env, envMapIntensity: 1.7 }
  const lacquer = (parts: string, emissive = '', look: THREE.MeshPhysicalMaterialParameters = {}) => {
    const made = new THREE.MeshPhysicalMaterial({ ...coat, ...look })
    if (look.color === undefined) coats.push(made)
    return litByLamps(
      made,
      {
        s,
        glare,
        uniforms: { uTailLamp: tail, uPaint: colour, uFlip: turned, uSecond: stripe, uStriped: striped },
        vertexPars: 'attribute vec2 aZU; varying vec2 vZU; varying vec3 vAt;',
        vertex: 'vZU = aZU; vAt = position;',
        // Shut lines, glass and lamps are drawn per pixel, in (z, u) on lofts or by place (vAt) on loaded models, so
        // their edges stay clean.
        pars: /* glsl */ `
          varying vec2 vZU;
          varying vec3 vAt;
          uniform vec3 uTailLamp, uPaint, uFlip, uSecond;
          uniform float uStriped;
          float below(float x, float edge) { float w = fwidth(x) + 1e-5; return 1.0 - smoothstep(edge - w, edge + w, x); }
          float above(float x, float edge) { return 1.0 - below(x, edge); }
          float seam(float x, float at) { return 1.0 - smoothstep(0.0028, 0.0028 + 1.5 * fwidth(x), abs(x - at)); }
          float gloss, dull;`,
        color: `{ float z = vZU.x, u = vZU.y; gloss = 0.0; dull = 0.0; vec3 coat = ${COAT}; ${look.color === undefined ? 'diffuseColor.rgb = coat;' : ''} ${parts} diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004), max(gloss, dull)); }`,
        roughness: 'roughnessFactor = mix(mix(roughnessFactor, 0.06, gloss), 0.7, dull);',
        metal: 'metalnessFactor *= 1.0 - max(gloss, dull) * 0.9;',
        emissive,
      },
    )
  }
  const paint = lit(new THREE.MeshPhysicalMaterial(coat), glare)
  coats.push(paint)
  const black = lit(new THREE.MeshStandardMaterial({ color: 0x08090b, metalness: 0.35, roughness: 0.42, envMap: env, envMapIntensity: 0.7 }), 0.05)
  const chrome = lit(new THREE.MeshStandardMaterial({ color: 0x9da2a8, metalness: 1, roughness: 0.22, envMap: env, envMapIntensity: 1.3 }))
  const rubber = lit(new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.85 }))
  const alloy = lit(new THREE.MeshStandardMaterial({ color: 0x8a9099, metalness: 0.95, roughness: 0.28 }))
  const dark = lit(new THREE.MeshStandardMaterial({ color: 0x08090b, metalness: 0.4, roughness: 0.6 }))
  const tailRed = new THREE.MeshBasicMaterial()
  tailRed.color = tail.value // brakes brighten both
  const wear = ({ color, flip = color, second = 0 }: Coat) => {
    colour.value.set(color)
    turned.value.set(flip)
    stripe.value.set(second)
    striped.value = second ? 1 : 0
    for (const m of coats) m.color.set(color)
  }
  return { s, lit, lacquer, paint, black, chrome, rubber, alloy, dark, tailRed, wear }
}
export type Kit = ReturnType<typeof buildKit>

export interface RideModel {
  /** Sits on the road; body leans and pitches inside it. */
  group: THREE.Group
  body: THREE.Group
  /** Tail lamps and headlamps in body space, for the streaks and the beams. */
  tails: THREE.Vector3[]
  lamps: [number, number, number][]
  /** Seen from the driver's seat: hands and clocks appear, and the rest of the driver goes. Only the player's own ride has them. */
  aboard?(on: boolean): void
  /** Another colour of paint. */
  wear(coat: Coat): void
  /** Another body: one of the ride's styles (game/styles.ts), by its id. */
  dress(style: string): void
  /** Whose it is, on its number plate. */
  sign(name: string): void
  /** Where each tyre meets the road: [x, z, half width]. */
  tyres: [number, number, number][]
  /** lead marks the one ride whose tail lamps redden the road. */
  update(v: Vehicle, braking: boolean, dt: number, lead: boolean): void
  /** Seen from far enough away that its lighter body will do. Only a rival on a weak chip has one. */
  far?(on: boolean): void
  /** Stand it still without a rider, for the choosing screen. */
  park?(on: boolean): void
}

/** A number plate with the driver's name on it. at is its middle, tip how far it leans back, wide its width in metres. */
export function plate(kit: Kit, to: THREE.Object3D, at: [number, number, number], tip: number, wide: number) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 136
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const high = (wide * c.height) / c.width
  const face = new THREE.Mesh(new THREE.PlaneGeometry(wide, high).translate(0, 0, 0.007), kit.lit(new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3 }), 0.1))
  const back = new THREE.Mesh(new THREE.BoxGeometry(wide + 0.014, high + 0.014, 0.012), kit.black)
  const both = new THREE.Group()
  both.position.set(...at)
  both.rotation.x = tip
  to.add(both.add(back, face))
  return (name: string) => {
    const g = c.getContext('2d')!
    g.fillStyle = '#eceef2'
    g.fillRect(0, 0, 512, 136)
    g.fillStyle = '#e53935'
    g.fillRect(0, 0, 44, 136)
    g.fillStyle = '#0a0c12'
    g.font = '700 122px "Saira Extra Condensed", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(name.toUpperCase(), 278, 74, 440)
    map.needsUpdate = true
  }
}

/** Something on springs: follows its target with a little overshoot. */
export function spring(stiffness: number, damping: number) {
  let x = 0
  let v = 0
  return (to: number, dt: number) => {
    v += (stiffness * (to - x) - damping * v) * dt
    return (x += v * dt)
  }
}

/** Nitro burning at the exhausts: a hard blue core in a long ragged flame, violet when the burn is perfect. */
function flames(body: THREE.Object3D, pipes: [number, number, number][], size: number) {
  const uniforms = { ...U, uBurn: { value: 0 }, uTint: { value: new THREE.Color() } }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms,
    vertexShader: /* glsl */ `
      varying float vT, vRim; uniform float uBurn, uTime;
      void main() {
        vT = position.z;
        float flick = 0.82 + 0.18 * sin(uTime * 71.0 + position.x * 40.0) + 0.12 * sin(uTime * 113.0);
        vec3 p = vec3(position.xy * ${size.toFixed(2)} * (0.7 + 0.5 * uBurn), position.z * ${(size * 14).toFixed(2)} * uBurn * flick);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vRim = abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vT, vRim; uniform vec3 uTint; uniform float uBurn, uNight;
      void main() {
        // Clamped both ways: on the smoothed edge of a sliver these run far past 1, and one such pixel blooms over the whole screen.
        float core = clamp(vRim, 0.0, 1.0);
        core *= core;
        float along = clamp(1.0 - vT, 0.0, 1.0);
        gl_FragColor = vec4((uTint * along * 2.6 + vec3(1.2, 1.5, 2.2) * core * along * along * along * 2.4) * min(uBurn * 2.0, 1.0) * mix(clamp(uBurn * 1.4 - 0.5, 0.0, 0.7), 1.0, uNight), 1.0); // the sun outshines all but a full burn
      }`,
  })
  // A teardrop, 1 long: narrow at the pipe, full a little way out, drawn to a point.
  const drop = new THREE.LatheGeometry(Array.from({ length: 14 }, (_, i) => new THREE.Vector2(Math.sin(Math.min(i / 13 + 0.12, 1) * Math.PI) ** 0.8 * (1.1 - i / 13) * 1.2 + 0.001, i / 13)), 12).rotateX(Math.PI / 2)
  const all = pipes.map((at) => {
    const f = new THREE.Mesh(drop, mat)
    f.position.set(...at)
    f.frustumCulled = false
    f.renderOrder = 8
    body.add(f)
    return f
  })
  const blue = new THREE.Color(0x1f6bff)
  const violet = new THREE.Color(0xa52bff)
  const orange = new THREE.Color(0xff5a12)
  let pop = 0 // unburnt fuel going off in the pipes, with the crack audio.ts makes: on a change up, and on lifting off
  let gear = 0
  let gas = 0
  return (v: Vehicle, dt: number) => {
    if (v.gear > gear || (gas > 0.7 && v.gas <= 0.7 && v.revs > 0.55)) pop = 1
    gear = v.gear
    gas = v.gas
    pop *= Math.exp(-13 * dt)
    uniforms.uBurn.value = Math.max(v.burn, pop * 0.34)
    uniforms.uTint.value.lerpColors(blue, violet, v.boost === 2 ? 1 : 0).lerp(orange, v.burn < pop * 0.34 ? 1 : 0)
    for (const f of all) f.visible = uniforms.uBurn.value > 0.02
  }
}

/** What every ride has: a place on the road, a contact shadow and glowing tail lamps. */
export function chassis(kit: Kit, tailAt: [number, number, number][], shade: [number, number], halo: [number, number], pipes: [number, number, number][], flame: number) {
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)

  const c = document.createElement('canvas')
  c.width = 64
  c.height = 128
  const g = c.getContext('2d')!
  // Only the soft shadow of a box beside the canvas: Safari ignores `filter` here and drew a hard slab.
  g.shadowColor = '#000'
  g.shadowBlur = 14
  g.shadowOffsetX = 64
  g.fillRect(13 - 64, 14, 38, 100)
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(...shade).rotateX(-Math.PI / 2).translate(0, 0.025, 0),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.9, color: 0x000000 }),
  )
  shadow.renderOrder = 1
  group.add(shadow)

  // Bloom does most of the work; these sprites add the wide, soft halo.
  const map = glowTexture()
  const tails = tailAt.map((t) => new THREE.Vector3(...t))
  const halos = tails.map((t) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: COLOR.tail, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    s.position.copy(t)
    body.add(s)
    return s
  })

  const burn = flames(body, pipes, flame)
  let brake = 0
  let nose = 0
  const yaw = new THREE.Quaternion()
  const Y = new THREE.Vector3(0, 1, 0)
  const right = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const behind = new THREE.Vector3()
  return {
    group,
    body,
    tails,
    place(v: Vehicle, braking: boolean, dt: number, lead: boolean) {
      kit.s.value = v.s
      const c = at(v.s)
      const y = height(v)
      // Swung round in a slide it is wider than it is in the physics, and its corner went through the rail: draw it that much further in.
      const swung = v.h - c.h
      const over = Math.max(Math.abs(v.d) + v.ride.halfWidth * Math.abs(Math.cos(swung)) + v.ride.halfLength * Math.abs(Math.sin(swung)) - road.rail, 0) * Math.sign(v.d)
      group.position.set(v.x - Math.cos(c.h) * over, y, v.z - Math.sin(c.h) * over)
      // On the road it lies along the slope; in the air its nose follows the way it flies.
      const climb = v.air > 0.05 ? THREE.MathUtils.clamp(v.vy / Math.max(v.speed, 25), -0.3, 0.3) : c.slope
      nose = dt ? nose + (climb - nose) * (1 - Math.exp(-(v.air > 0.05 ? 5 : 16) * dt)) : climb
      right.set(Math.cos(c.h), v.air ? 0 : c.tilt, Math.sin(c.h))
      ahead.set(Math.sin(c.h), nose, -Math.cos(c.h))
      yaw.setFromAxisAngle(Y, -v.h)
      group.quaternion.setFromUnitVectors(Y, right.cross(ahead).normalize()).multiply(yaw)
      shadow.position.y = c.y + lift(c, v.d) - y
      shadow.material.opacity = 0.9 / (1 + v.y)
      for (const o of group.children) if (o.name === 'beam') o.visible = !v.wreck // a tumbling car's beams read as solid wedges
      burn(v, dt)
      brake += ((braking ? 1 : 0) - brake) * (1 - Math.exp(-22 * dt))
      kit.tailRed.color.copy(COLOR.tail).multiplyScalar(1.5 + 3.5 * brake)
      if (lead) {
        group.updateMatrixWorld()
        group.localToWorld(behind.set(0, 0.5, tailAt[0][2] + 0.8))
        U.uTail.value.set(behind.x, behind.y, behind.z, (0.7 + 2 * brake) * (halo[0] / 1.9)) // narrow lamps throw less red
      }
      for (const h of halos) {
        h.scale.set(halo[0] * (0.7 + 0.5 * brake), halo[1] * (0.7 + 0.5 * brake), 1)
        // A lamp has a halo in the dark. In daylight it is a small bright lamp and no more: the halo was a red cloud round the tail.
        h.material.opacity = (0.26 + 0.5 * brake) * (0.12 + 0.88 * U.uNight.value ** 2)
      }
    },
  }
}
