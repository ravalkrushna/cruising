import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { at, LENGTH, nearest, road, STEP } from '../game/track'
import { castSun, covered, glowTexture, litByLamps, nightly, rng, room, simple, stand, sweep, town, U, type Stretches } from './shared'

// Cheap smooth noise for shaping geometry; the shaders use the texture instead.
const wave = (s: number, t: number) =>
  Math.sin(s * 0.071 + t * 1.7) * 0.5 + Math.sin(s * 0.19 + t * 3.1 + 2) * 0.3 + Math.sin(s * 0.47 + t * 5.3) * 0.2
const jag = (s: number, t: number) => {
  const v = Math.sin(s * 12.9898 + t * 78.233) * 43758.5453
  return v - Math.floor(v)
}

/** How much further out everything stands than beside the narrow road these numbers were first drawn for. */
const wider = () => road.rail - 5.95

/** Metres of rock to one repeat of its texture, chosen to fit the endless lap. */
const ROCK = 8280 / 753

function rock() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x7a6d60, roughness: 0.95, bumpMap: U.uRock.value!, bumpScale: 1.5 })
  return litByLamps(mat, {
    color: /* glsl */ `
      vec2 on_ = vec2(vS, vWorld.y + abs(vD) * 0.6); // up the slope, or the rock is drawn out in streaks where it leans back
      vec4 big = texture2D(uNoise, on_ / 60.0);
      vec4 fine = texture2D(uNoise, on_ / ${(8280 / 1538).toFixed(6)});
      vec4 cut = texture2D(uRock, on_ / ${ROCK.toFixed(6)});
      vec4 chip = texture2D(uRock, on_ / ${(ROCK / 5).toFixed(6)} + 0.37);
      float strata = 0.5 + 0.5 * sin(vWorld.y * 1.9 + big.r * 13.0);
      diffuseColor.rgb *= (0.16 + 0.75 * cut.r + 0.5 * (cut.g - 0.45)) * (0.55 + 0.9 * chip.r) * (0.75 + 0.45 * fine.r) * (0.78 + 0.34 * strata);
      // Moss and grass where it holds, thinning out over the edges.
      float moss = smoothstep(0.5, 0.66, big.g + 0.22 * (cut.r - 0.5) + 0.2 * (fine.g - 0.5)) * 0.8;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.064, 0.03) * (0.35 + 0.7 * fine.g + 0.5 * chip.r), moss);
      // In the city it is pavement, down to the edge of the quay: slabs, each its own grey, with joints between.
      float paved = smoothstep(0.4, 0.9, vTown) * smoothstep(-5.0, -1.0, vUp) * smoothstep(4.0, 1.5, vUp); // and no further up the rock than its foot
      vec2 slab = vec2(vS / 0.9, abs(vD) / 0.6 + 0.5 * step(1.0, mod(vS / 0.9, 2.0)));
      vec2 thin_ = max(fwidth(slab), 0.001);
      vec2 joint = smoothstep(0.012 + thin_, vec2(0.012), 0.5 - abs(fract(slab) - 0.5));
      float own = fract(sin(dot(floor(slab), vec2(41.3, 289.1))) * 43758.5453);
      float seen_ = 1.0 - smoothstep(0.25, 0.8, max(thin_.x, thin_.y));
      vec3 stone = vec3(0.115, 0.112, 0.125) * (0.7 + 0.35 * fine.r + 0.2 * chip.r + 0.35 * (own - 0.5) * seen_) * (1.0 - 0.6 * max(joint.x, joint.y) * seen_);
      stone = mix(stone, vec3(0.2, 0.2, 0.21) * (0.7 + 0.4 * fine.r), smoothstep(10.42, 10.38, abs(vD)) * step(9.9, abs(vD))); // the kerb
      diffuseColor.rgb = mix(diffuseColor.rgb, stone, paved);
    `,
    roughness: 'roughnessFactor = mix(roughnessFactor, 0.62, paved);',
    soak: 7,
    glare: 0.03,
    // The lit rail washes the foot of the rock, and the violet sky fills the rest.
    vertexPars: 'attribute float aD, aUp; varying float vD, vUp;', vertex: 'vD = aD; vUp = aUp;', pars: 'varying float vD, vUp;',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (railGlow(sign(vD)) * 0.8 * exp(-max(abs(vD) - 9.9, 0.0) / 0.9 - max(vUp, 0.0) / 1.1) + vec3(0.13, 0.15, 0.26) * 0.4 * uNight) * (1.0 - 0.8 * vTown * smoothstep(9.0, 3.0, vUp)) + diffuseColor.rgb * vec3(1.0, 0.8, 0.6) * 0.9 * paved * uNight * exp(-max(12.6 - abs(vD), 0.0) / 1.1);',
  })
}

/** Rock face climbing on the land side. */
function cliffWall() {
  const more = wider()
  const out = [6.9, 7.3, 7.9, 8.6, 9.6, 10.8, 12.2, 13.8, 15.6, 17.6, 20, 23, 26.5].map((d) => d + more)
  const up = [-0.3, 0.7, 3, 5.6, 8.6, 12, 15.6, 19.4, 23.5, 27.6, 32, 36, 39]
  // In the city the rock stands back and leaves level ground to build on.
  const flat = [9.95, 10.4, 12, 15, 19, 23, 27, 31, 35, 39, 43, 50, 58]
  const flatUp = [-0.3, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.5, 9, 24]
  const cache = new Map<number, number>()
  const towns = new Map<number, number>()
  return sweep(0, LENGTH, 2.5, out.length, (s, i) => {
    if (!cache.has(s)) cache.set(s, room(s, -1))
    if (!towns.has(s)) towns.set(s, town(s))
    const c = towns.get(s)!
    const roofed = covered(s, 3)
    const rough = Math.min(i / 3, 1)
    const tall = 1 + 0.22 * wave(s, 0.3)
    let d = out[i] + rough * (wave(s, up[i] * 0.09) * 1.5 + (jag(Math.round(s / 2.5), i) - 0.35) * 1.5)
    d = Math.max(d, 6.8 + more)
    if (roofed && i > 0) d = i < 4 ? 7.6 + more : d + 0.5
    const high = up[i] * tall + rough * (jag(i, Math.round(s / 2.5)) - 0.5) * 1.3
    return [-Math.min(d + (flat[i] - d) * c, cache.get(s)!), high + (flatUp[i] - high) * c]
  }, ROCK, false, true)
}

/** Rock falling away to the water on the sea side. */
function cliffDrop() {
  const more = wider()
  const out = [6.9, 7.8, 8.8, 10.2, 12, 14.5, 17.5, 21, 25, 30].map((d) => d + more)
  const t = [0, 0.012, 0.05, 0.12, 0.23, 0.37, 0.53, 0.7, 0.87, 1.06]
  const flat = [9.95, 10.6, 13, 16, 20, 24, 27, 29, 31, 38]
  const flatT = [0, 0, 0, 0, 0, 0, 0, 0.02, 0.4, 1.06]
  const cache = new Map<number, number>()
  const towns = new Map<number, number>()
  return sweep(0, LENGTH, 2.5, out.length, (s, i) => {
    if (!cache.has(s)) cache.set(s, room(s, 1))
    if (!towns.has(s)) towns.set(s, town(s))
    const c = towns.get(s)!
    const rough = Math.min(i / 2, 1)
    const d = out[i] + rough * (wave(s, t[i] * 9) * 1.6 + (jag(Math.round(s / 2.5), i + 20) - 0.4) * 2)
    const low = -0.1 - t[i] * at(s).y - rough * jag(i, Math.round(s / 2.5)) * 1.2
    const edge = Math.max(d, 6.8 + more)
    return [Math.min(edge + (flat[i] - edge) * c, cache.get(s)!), low + (0.1 - flatT[i] * at(s).y - low) * c]
  }, ROCK, true, true)
}

/** Dark mountains behind the road. Near the road the mesh dives under it, leaving the detailed cliff visible. */
function hills(to: Stretches) {
  const cell = simple ? 30 : 21
  const near = 1360 // how far inland they go
  let x0 = Infinity
  let x1 = -Infinity
  let zMin = 0
  let zMax = 0
  for (let s = 0; s < LENGTH; s += STEP * 10) {
    const c = at(s)
    x0 = Math.min(x0, c.x - near)
    x1 = Math.max(x1, c.x + 292)
    zMin = Math.min(zMin, c.z)
    zMax = Math.max(zMax, c.z)
  }
  // Rows run from the far end back to the near one. On an endless road the last row is the first, one lap back.
  const [lx, lz] = road.lap ?? [0, -Math.ceil((zMax - zMin + 1000) / cell) * cell]
  const top = road.lap ? lz : zMin - 500
  const nx = Math.ceil((x1 - x0) / cell)
  const nz = Math.ceil(-lz / cell)
  const spare = road.lap ? 1 : 0
  const height = (x: number, z: number, n = nearest(x, z)) => {
    const y = at(n.s).y
    if (n.dist < 30 + wider()) return Math.min(y - 34, 40)
    if (n.d >= 0) return -60
    return y + 30 + (n.dist - 30) * (0.5 + 0.22 * wave(z * 0.13, x * 0.004)) + 20 * wave(x * 0.17, z * 0.011)
  }
  const pos: number[] = []
  const index: number[] = []
  const homes: number[][] = to.groups.map(() => [])
  const r = rng(5)
  const w = nx + 1
  for (let j = -spare; j <= nz + spare; j++) {
    // Counted from the start of the lap, 0 to 1, so that a row and its twin a lap away get the same shape.
    const along = road.lap ? (((nz - j) % nz) + nz) % nz / nz : 0
    const blend = road.lap ? THREE.MathUtils.smoothstep(along, 0.86, 1) : 0
    const twin = road.lap && j <= 0 ? 1 : 0
    for (let i = 0; i <= nx; i++) {
      const z = top - (lz * j) / nz
      const x = x0 + i * cell + (road.lap ? (lx * (nz - j)) / nz : 0)
      const back = twin ? 1 : j > nz ? -1 : 0
      const bx = x - back * lx
      const bz = z - back * lz
      const n = nearest(bx, bz)
      let h = height(bx, bz, n)
      if (blend) h += (height(bx - lx, bz - lz) - h) * blend
      pos.push(x, h, z)
      if (h > 40 && !back && n.dist > 60 && n.dist < 420 && r() < 0.035) homes[to.pick(n.s)].push(x, h + 5, z)
      if (j > -spare && i) {
        const v = pos.length / 3 - 1
        index.push(v - w - 1, v - 1, v - w, v - w, v - 1, v)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ color: 0x2b3130, roughness: 1 })
  // By day they are dry grass, scrub and bare rock where it is steep. Measured along the lap, so that the pattern meets where the laps do.
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNoise: U.uNoise, uNight: U.uNight })
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vOn; varying float vSteep;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOn = vec2(position.z / ${lz.toFixed(1)} * ${Math.round(-lz / 230).toFixed(1)}, (position.x - position.z * ${(lx / lz).toFixed(6)}) / 230.0); vSteep = 1.0 - normal.y;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vOn; varying float vSteep; uniform sampler2D uNoise; uniform float uNight;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 wide = texture2D(uNoise, vOn);
        vec4 near = texture2D(uNoise, vOn * 6.0);
        vec3 land = mix(vec3(0.17, 0.15, 0.065), vec3(0.075, 0.105, 0.035), smoothstep(0.38, 0.62, wide.g));
        land = mix(land, vec3(0.2, 0.165, 0.125), smoothstep(0.16, 0.42, vSteep + 0.4 * (wide.r - 0.5)));
        land = mix(land * (0.55 + 0.9 * near.r), vec3(0.028, 0.05, 0.018), smoothstep(0.55, 0.66, near.g) * 0.8);
        diffuseColor.rgb = mix(land, diffuseColor.rgb * (0.7 + 0.6 * near.r), uNight);`)
      // Close to the road the town lights its slopes a little, or they are flat black against the sky.
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += land * vec3(0.5, 0.55, 0.85) * 0.5 * uNight * exp(-length(vViewPosition) / 130.0);`)
  }
  mat.customProgramCacheKey = () => `hills ${lx} ${lz}`
  // A few houses with a light left on.
  const lit = new THREE.PointsMaterial({ color: new THREE.Color(1, 0.62, 0.28).multiplyScalar(1.6), size: 5, sizeAttenuation: false, map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  nightly(lit.color)
  const row = nx * 6
  const rows = to.groups.map(() => ({ from: Infinity, to: -Infinity }))
  // Give each row of cells to the stretch whose middle is nearest.
  for (let j = 0; j < nz; j++) {
    const z = top - (lz * (j + 0.5)) / nz
    const far = to.middles.map((m) => Math.abs(m - z))
    const g = rows[far.indexOf(Math.min(...far))]
    g.from = Math.min(g.from, j)
    g.to = Math.max(g.to, j + 1)
  }
  to.each((i) => {
    if (rows[i].to < 0) return null
    const part = new THREE.BufferGeometry()
    for (const [name, a] of Object.entries(geo.attributes)) part.setAttribute(name, a)
    part.setIndex(index.slice((rows[i].from + spare) * row, (rows[i].to + spare) * row))
    const p = new THREE.Vector3()
    const box = new THREE.Box3()
    for (let v = (rows[i].from + spare) * w; v < (rows[i].to + spare + 1) * w; v++) box.expandByPoint(p.fromBufferAttribute(geo.attributes.position, v))
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const mesh = new THREE.Mesh(part, mat)
    mesh.name = 'hills' // world.ts never hides these
    return mesh
  })
  to.each((i) => {
    if (!homes[i].length) return null
    const pts = new THREE.BufferGeometry()
    pts.setAttribute('position', new THREE.Float32BufferAttribute(homes[i], 3))
    return new THREE.Points(pts, lit)
  })
}

/** A clump of leaves, drawn once and cut out by alpha. */
function leafTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const r = rng(3)
  g.lineCap = 'round'
  for (let i = 0; i < 620; i++) {
    const a = r() * 6.283
    const far = Math.sqrt(r()) * 96
    const x = 128 + Math.cos(a) * far
    const y = 128 + Math.sin(a) * far
    const lean = a + (r() - 0.5) * 1.6
    const len = 9 + r() * 17
    const l = 30 + r() * 34 - far * 0.1
    g.strokeStyle = `hsl(${84 + r() * 34} ${24 + r() * 16}% ${l}%)`
    g.lineWidth = 2 + r() * 3
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(lean) * len, y + Math.sin(lean) * len)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Foliage as crossed cards spread through a volume, with normals pointing out of the crown. */
function foliage(n: number, size: number, centre: [number, number, number], spot: (r: () => number) => [number, number, number], seed: number) {
  const r = rng(seed)
  const mid = new THREE.Vector3(...centre)
  const v = new THREE.Vector3()
  const cards = Array.from({ length: n }, () => {
    const k = size * (0.75 + r() * 0.5)
    const g = new THREE.PlaneGeometry(k, k).rotateZ(r() * 6.28).rotateX((r() - 0.5) * 2.2).rotateY(r() * 6.28).translate(...spot(r))
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).sub(mid).normalize()
      v.y += 0.35
      g.attributes.normal.setXYZ(i, ...v.normalize().toArray())
    }
    return g
  })
  return mergeGeometries(cards)!
}

/** Umbrella pines, cypresses and scrub. */
function plants(to: Stretches) {
  const r = rng(11)
  const leaf = litByLamps(new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1 }), { glare: 0.02, sway: 0.006 })
  const bark = litByLamps(new THREE.MeshStandardMaterial({ color: 0x4d3a2b, roughness: 1 }))
  const ball = (x: number, y: number, z: number, rx: number, ry: number) => (q: () => number): [number, number, number] => {
    const a = q() * 6.283
    const k = Math.sqrt(q())
    return [x + Math.cos(a) * k * rx, y + (q() - 0.35) * ry * (1.15 - k), z + Math.sin(a) * k * rx]
  }
  const limb = (x: number, y: number, z: number) =>
    new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 3.6, 0), new THREE.Vector3(x * 0.3, y - 0.6, z * 0.3), new THREE.Vector3(x, y, z)), 5, 0.07, 5)
  const crown = [ball(0, 6.7, 0, 2.3, 1.1), ball(1.7, 6.1, 0.6, 1.3, 0.8), ball(-1.5, 6.3, -0.8, 1.4, 0.8)]
  const pine = {
    leaves: foliage(46, 1.75, [0, 5.4, 0], (q) => crown[Math.floor(q() * 3)](q), 1),
    wood: mergeGeometries([new THREE.CylinderGeometry(0.12, 0.25, 6.4, 6).translate(0, 3, 0), limb(1.6, 6, 0.6), limb(-1.4, 6.1, -0.7)])!,
  }
  const cypress = {
    leaves: foliage(40, 1.15, [0, 3, 0], (q) => {
      const y = q()
      const a = q() * 6.283
      const w = 0.62 * Math.sin(Math.min(y * 2.6 + 0.35, 1.57)) * (1 - y * 0.75)
      return [Math.cos(a) * w, 0.7 + y * 6.6, Math.sin(a) * w]
    }, 2),
    wood: new THREE.CylinderGeometry(0.08, 0.14, 2, 5).translate(0, 0.6, 0),
  }
  const scrub = { leaves: foliage(9, 1.15, [0, -0.3, 0], ball(0, 0.32, 0, 0.6, 0.5), 3), wood: null }

  const more = LENGTH / 4518 // as thick along any road as along the first
  const put = (plant: { leaves: THREE.BufferGeometry; wood: THREE.BufferGeometry | null }, n: number, make: () => { s: number; d: number; up: number; k: number }) => {
    const items = Array.from({ length: Math.round(n * more) }, () => {
      const { s, d, up, k } = make()
      return { s, matrix: stand(s, d + Math.sign(d) * wider(), up, [k, k * (0.85 + r() * 0.35), k], r() * 6.28) }
    })
    to.scatter(plant.leaves, leaf, items).forEach(castSun)
    if (plant.wood) to.scatter(plant.wood, bark, items).forEach(castSun)
  }
  const free = (side: 1 | -1, need: number) => {
    let s
    do s = r() * LENGTH
    while (room(s, side) < need || covered(s, 20) || town(s) > 0.15)
    return s
  }
  // Seaward pines grow from ledges below the road, so their crowns frame the view and don't hide it.
  put(pine, 62, () => ({ s: free(1, 16), d: 10.5 + r() * 3, up: -7.6 - r() * 2.6, k: 0.9 + r() * 0.35 }))
  put(pine, 170, () => ({ s: free(-1, 24), d: -17 - r() * 6, up: 26 + r() * 5, k: 0.9 + r() * 0.6 }))
  put(cypress, 170, () => ({ s: free(-1, 18), d: -10.8 - r() * 4, up: 9.5 + r() * 7, k: 0.75 + r() * 0.55 }))
  put(scrub, 900, () => ({ s: free(-1, 10), d: -6.8 - r() * 0.8, up: 0, k: 0.5 + r() * 0.75 }))
  put(scrub, 900, () => ({ s: free(1, 10), d: 6.9 + r() * 1.5, up: -0.1 - r() * 0.5, k: 0.5 + r() * 0.8 }))
}

export function buildTerrain(to: Stretches) {
  const mat = rock()
  for (const wall of to.strip(cliffWall(), mat)) wall.receiveShadow = true
  to.strip(cliffDrop(), mat)
  hills(to)
  plants(to)
}
