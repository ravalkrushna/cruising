import * as THREE from 'three'
import { at, LENGTH, lift, place, road } from '../game/track'

/** Every colour in the 3D scene, linear-light multipliers applied where used. */
export const COLOR = {
  haze: new THREE.Color(0x161c4c),
  zenith: new THREE.Color(0x03051a),
  /** Along the horizon. */
  dusk: new THREE.Color(0x35123a),
  moon: new THREE.Color(0xc9dcff),
  lamp: new THREE.Color(0xffa24d),
  gate: new THREE.Color(0x5affd9),
  finish: new THREE.Color(0xfff0cf),
  tail: new THREE.Color(0xff1a12),
  head: new THREE.Color(0xe9f1ff),
}

/** Called with U.uNight whenever it changes, for whatever glows and is not a shader that can ask for itself. */
export const onNight: ((night: number) => void)[] = []
/** A colour that fades to `day` of itself in daylight. */
export function nightly(color: THREE.Color, day = 0) {
  const full = color.clone()
  onNight.push((n) => color.copy(full).multiplyScalar(day + (1 - day) * n))
}
/** Layers of what throws a shadow in the sun, and in the headlights. */
export const SUN = 1
export const BEAM = 2
export function castSun(o: THREE.Object3D) {
  o.castShadow = true
  o.layers.enable(SUN)
}
export function castBoth(o: THREE.Object3D) {
  castSun(o)
  o.layers.enable(BEAM)
}

export const MOON_DIR = new THREE.Vector3(0.6, 0.3, -1).normalize()
/** Middle of the city, across the bay from the finish. */
export const CITY = new THREE.Vector3(1150, 0, -4550)

/** GLSL square. pow() of a negative number is undefined, and really is NaN on many phones. */
export const SQ = 'float sq(float x) { return x * x; }'

/** Uniforms shared by several materials; updated once per frame. */
export const U = {
  uTime: { value: 0 },
  /** How hard it rains, 0 to 1. */
  uRain: { value: 0 },
  /** Lightning, dying away from 1, and where in the sky it is. */
  uFlash: { value: 0 },
  uBolt: { value: new THREE.Vector3(1, 0.1, -1).normalize() },
  uHeadPos: { value: new THREE.Vector3() },
  uHeadDir: { value: new THREE.Vector3(0, 0, -1) },
  /** Tail lamps: world position and strength. */
  uTail: { value: new THREE.Vector4() },
  uPace: { value: new THREE.Vector4() },
  /** An endless road's next lap: how far away it lies [x, 0, z], and the length of a lap. All 0 on a road with two ends. */
  uLap: { value: new THREE.Vector4() },
  /** Arc length of the start and finish checks. */
  uChecks: { value: new THREE.Vector2() },
  /** How far the world has been moved back under the ride, so the sea keeps its waves. */
  uMoved: { value: new THREE.Vector2() },
  /** City streets, from and to, far away where there are fewer. */
  uTowns: { value: Array.from({ length: 8 }, () => new THREE.Vector2(1e6, 2e6)) },
  /** The harbour street, from and to, far away where there is none. */
  uDocks: { value: new THREE.Vector2(1e6, 2e6) },
  uLampColor: { value: new THREE.Color(1, 0.55, 0.3).multiplyScalar(130) },
  /** 1 at night, when everything that glows is lit, to 0 in full daylight. */
  uNight: { value: 1 },
  /** How high the building on each lot is, left and right, so the wet road mirrors only what stands there. */
  uLots: { value: null as THREE.DataTexture | null },
  uLampTex: { value: null as THREE.DataTexture | null },
  uLampCount: { value: 0 },
  uNoise: { value: null as THREE.DataTexture | null },
  /** The stones of the tarmac: height, shade, and the slope of each. */
  uStones: { value: null as THREE.DataTexture | null },
  /** Broken rock: height and shade. */
  uRock: { value: null as THREE.DataTexture | null },
  /** What is behind the city's windows (shops.ts). */
  uShops: { value: null as THREE.Texture | null },
}

const TAU = Math.PI * 2
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Tileable value-noise fBm. R and G: two heights, B and A: slope of R. */
function makeNoise(size = 512) {
  const layer = (seed: number) => {
    const out = new Float32Array(size * size)
    let amp = 0.5
    for (let cells = 8; cells <= 256; cells *= 2, amp *= 0.55) {
      const r = rng(seed + cells)
      const grid = Float32Array.from({ length: cells * cells }, r)
      for (let y = 0; y < size; y++) {
        const gy = (y / size) * cells
        const y0 = Math.floor(gy)
        const ty = (gy - y0) ** 2 * (3 - 2 * (gy - y0))
        const a = y0 * cells
        const b = ((y0 + 1) % cells) * cells
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * cells
          const x0 = Math.floor(gx)
          const x1 = (x0 + 1) % cells
          const tx = (gx - x0) ** 2 * (3 - 2 * (gx - x0))
          const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * tx
          const bot = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * tx
          out[y * size + x] += (top + (bot - top) * ty) * amp
        }
      }
    }
    return out
  }
  const A = layer(1)
  const B = layer(99)
  const data = new Uint8Array(size * size * 4)
  const byte = (v: number) => Math.min(Math.max(v * 255, 0), 255)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const dx = A[y * size + ((x + 1) % size)] - A[y * size + ((x + size - 1) % size)]
      const dy = A[((y + 1) % size) * size + x] - A[((y + size - 1) % size) * size + x]
      data[i * 4] = byte(A[i] * 1.05)
      data[i * 4 + 1] = byte(B[i] * 1.05)
      data[i * 4 + 2] = byte(0.5 + dx * 5)
      data[i * 4 + 3] = byte(0.5 + dy * 5)
    }
  return tile(data, size)
}

/** A texture that repeats, from its bytes. */
function tile(data: Uint8Array<ArrayBuffer>, size: number) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

/**
 * Tarmac seen from close by: stones of a centimetre pressed into bitumen, each with its own shade and tilt. One tile is
 * STONES metres. R: height, G: shade, B and A: slope along and across the road.
 */
export const STONES = 1.15
async function makeStones(size: number, breathe: () => Promise<void>) {
  const cells = 96
  const r = rng(77)
  const dots = Float32Array.from({ length: cells * cells * 3 }, r) // where in its cell, and what shade
  const height = new Float32Array(size * size)
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    if (y % 128 === 127) await breathe()
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * cells
      const gy = (y / size) * cells
      const cx = Math.floor(gx)
      const cy = Math.floor(gy)
      let first = 9
      let second = 9
      let mine = 0
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const n = (((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)) * 3
          const d = Math.hypot(cx + i + dots[n] - gx, cy + j + dots[n + 1] - gy)
          if (d < first) {
            second = first
            first = d
            mine = dots[n + 2]
          } else if (d < second) second = d
        }
      const k = y * size + x
      const gap = Math.min((second - first) * 2.6, 1) // 0 in the bitumen between two stones
      height[k] = gap * (0.45 + 0.55 * mine)
      data[k * 4 + 1] = 255 * (0.12 + gap * (0.22 + 0.66 * mine * mine))
    }
  }
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4
      data[k] = 255 * at(x, y)
      data[k + 2] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(x + 1, y) - at(x - 1, y)) * 1.2))
      data[k + 3] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(x, y + 1) - at(x, y - 1)) * 1.2))
    }
  return tile(data, size)
}

/**
 * Rock as it breaks: blocks, and blocks of blocks, each a flat face tilted its own way with a sharp edge to the next. Smooth
 * noise in its place looked like wet clay. R: height, G: shade.
 */
async function makeRock(size: number, breathe: () => Promise<void>) {
  const height = new Float32Array(size * size)
  const shade = new Float32Array(size * size)
  // [blocks across, blocks up, how much they stand out]
  for (const [wide, tall, much] of [[5, 7, 0.5], [13, 19, 0.3], [34, 47, 0.16]] as const) {
    await breathe()
    const r = rng(wide * 31)
    const dots = Float32Array.from({ length: wide * tall * 5 }, r) // where in its cell, which way it tilts, and its shade
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = (x / size) * TAU
        const w = (y / size) * TAU
        const gx = (x / size) * wide + 0.35 * Math.sin(w * 3 + Math.sin(u * 2)) + 0.16 * Math.sin(w * 11 + u * 5)
        const gy = (y / size) * tall + 0.3 * Math.sin(u * 2 + 1.3 * Math.sin(w)) + 0.16 * Math.sin(u * 9 - w * 4)
        const cx = Math.floor(gx)
        const cy = Math.floor(gy)
        let first = 9
        let n = 0
        let dx = 0
        let dy = 0
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const k = ((((cy + j) % tall) + tall) % tall) * wide + ((((cx + i) % wide) + wide) % wide)
            const ex = gx - cx - i - dots[k * 5]
            const ey = gy - cy - j - dots[k * 5 + 1]
            const d = ex * ex + ey * ey
            if (d < first) [first, n, dx, dy] = [d, k * 5, ex, ey]
          }
        const at = y * size + x
        height[at] += much * (0.5 + 0.7 * (dots[n + 4] - 0.5) + dx * (dots[n + 2] - 0.5) * 1.1 + dy * (dots[n + 3] - 0.8) * 1.1)
        shade[at] += much * dots[n + 4]
      }
  }
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 255 * Math.min(Math.max(height[i], 0), 1)
    data[i * 4 + 1] = 255 * Math.min(shade[i], 1)
  }
  return tile(data, size)
}

// ---- Street lamps -------------------------------------------------------------------------

export const LAMP_GAP = 46
const LAMP_UP = 7.4

export interface Lamp {
  s: number
  side: 1 | -1
  head: [number, number, number]
}

/** Is s under a gallery's roof, or within margin of it? */
export const covered = (s: number, margin: number) => road.galleries.some(([a, b]) => s > a - margin && s < b + margin)
export const isDark = (lamp: Lamp) => covered(lamp.s, 6)

/** How much of a city street the road is at s, 0 to 1. The shaders have the same function, townAt(). */
export function town(s: number) {
  const { smoothstep } = THREE.MathUtils
  const here = road.lap ? s - Math.floor(s / LENGTH) * LENGTH : s
  return Math.max(0, ...road.towns.map(([a, b]) => smoothstep(here, a, a + 90) * (1 - smoothstep(here, b - 90, b))))
}

/** Tightest bend nearby towards one side, as a radius whatever stands there must stay inside. */
export function room(s: number, side: 1 | -1) {
  let k = 0
  for (let o = -24; o <= 24; o += 8) k = Math.max(k, at(s + o).k * side)
  return k > 1e-3 ? 1 / k - 2.5 : 999
}

/** Whether the street is a harbour there. */
export const docked = (s: number) => !!road.docks && s > road.docks[0] && s < road.docks[1]

/** The lamps of the road in use, and the texture that tells the shaders about them. */
export function layLamps() {
  const lamps: Lamp[] = []
  for (let i = 0; i * LAMP_GAP < LENGTH; i++) {
    const s = i * LAMP_GAP
    const side = i % 2 ? 1 : -1
    lamps.push({ s, side, head: place(s, side * (road.rail - 1.85), LAMP_UP) })
  }
  const data = new Float32Array(lamps.length * 4)
  lamps.forEach((l, i) => data.set([...l.head, isDark(l) ? 0 : 1], i * 4))
  const tex = new THREE.DataTexture(data, lamps.length, 1, THREE.RGBAFormat, THREE.FloatType)
  tex.needsUpdate = true
  return { lamps, tex }
}

/** A weak graphics chip: its surfaces are lit by simpler sums (SIMPLE). Known before any of them is made. */
export let simple = false

/** breathe lets the page answer in between: each of these takes a slow computer a good part of a second. */
export async function initShared(weak: boolean, breathe: () => Promise<void>) {
  simple = weak
  U.uNoise.value = makeNoise()
  await breathe()
  U.uStones.value = await makeStones(weak ? 512 : 1024, breathe)
  U.uRock.value = await makeRock(weak ? 256 : 512, breathe)
}

const LAMP_PARS = /* glsl */ `
uniform highp sampler2D uLampTex;
uniform float uLampCount;
uniform vec3 uLampColor;
uniform vec3 uHeadPos;
uniform vec3 uHeadDir;
uniform vec4 uTail, uPace, uLap;
uniform vec2 uChecks, uDocks;
uniform sampler2D uNoise, uLots, uStones, uRock, uShops;
uniform float uTime, uNight;
varying float vS;
varying vec3 vWorld;
varying vec3 vMoved;
varying float vTown;
${SQ}
/** The neon of the lot at s, on the left (-1) or the right (1), running from one into the next. */
vec3 neonOf(float k) {
  float h = fract(sin(k * 12.9898) * 43758.5453);
  return h < 0.32 ? vec3(1.0, 0.09, 0.45) : h < 0.64 ? vec3(0.05, 0.55, 1.0) : h < 0.8 ? vec3(0.45, 0.14, 1.0) : h < 0.93 ? vec3(1.0, 0.46, 0.1) : vec3(0.08, 1.0, 0.55);
}
/** Metres of building on lot i at that side, 0 where there is only sky. */
float lotAt(float i, float side) {
  int n = textureSize(uLots, 0).x;
  vec2 high = texelFetch(uLots, ivec2(int(mod(i, float(n)) + 0.5), 0), 0).rg;
  return side < 0.0 ? high.r : high.g;
}
/** Which shop is at street level on that lot: 0 to 5 as painted in shops.ts, 6 has closed for the night. */
float shopOn(float lot, float side) { return floor(fract(sin(lot * 7.31 + side * 3.7 + 1.0) * 43758.5453) * 6.6); }
/** A picture from the sheet of shops, p running 0 to 1 across and up it. It repeats sideways, so the caller gives the slopes. Premultiplied. */
vec4 shopAt(float cell, vec2 p, vec2 dx, vec2 dy) {
  const vec2 size = vec2(1365.0 / 4096.0, 448.0 / 2048.0);
  vec2 from = vec2(mod(cell, 3.0), 3.0 - floor(cell / 3.0)) * size + vec2(0.0, 0.125);
  return textureGrad(uShops, from + clamp(vec2(fract(p.x), p.y), 0.003, 0.997) * size, dx * size, dy * size) * step(0.0, p.y) * step(p.y, 1.0);
}
vec3 neonAt(float s, float side) {
  float x = s / 24.0 - 0.5;
  float i = floor(x);
  return mix(neonOf(i + side * 57.0), neonOf(i + 1.0 + side * 57.0), smoothstep(0.3, 0.7, x - i));
}
/** The strip of light in the guardrails: sea side, land side. */
vec3 railGlow(float side) { return (side > 0.0 ? vec3(0.03, 0.55, 1.0) : vec3(1.0, 0.07, 0.4)) * (0.1 + 0.9 * uNight); }
/** How strongly the headlights hit a world point; drives retroreflective paint. */
float headlight(vec3 p) {
  vec3 to = p - uHeadPos;
  float d = length(to);
  float c = dot(to / d, uHeadDir);
  return smoothstep(0.8, 0.985, c) * smoothstep(130.0, 10.0, d) * uNight;
}
`

/**
 * One lamp on one surface, as phone games work it out (Zioma, "Optimizing PBR for Mobile", SIGGRAPH 2015): the same shape of highlight for a
 * third of the sums. three's own is exact to a degree nobody sees on tarmac or rock, and is done for every lamp at every pixel. Paint
 * under lacquer keeps the exact one: it is what the picture is about, and a small part of it.
 */
const SIMPLE = /* glsl */ `
#ifndef USE_CLEARCOAT
void litSimply(const in IncidentLight from, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  vec3 got = saturate(dot(n, from.direction)) * from.color;
  vec3 h = normalize(from.direction + v);
  float nh = saturate(dot(n, h));
  float lh = saturate(dot(from.direction, h));
  float a = m.roughness * m.roughness;
  float d = nh * nh * (a * a - 1.0) + 1.0;
  r.directDiffuse += got * BRDF_Lambert(m.diffuseContribution);
  r.directSpecular += got * m.specularColorBlended * (a * a / (PI * d * d * max(lh * lh, 0.1) * (4.0 * a + 2.0)));
}
void filledSimply(const in vec3 got, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
  r.indirectDiffuse += got * BRDF_Lambert(m.diffuseContribution) * 0.96;
}
#undef RE_Direct
#define RE_Direct litSimply
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse filledSimply
#ifndef USE_ENVMAP
#undef RE_IndirectSpecular
#endif
#endif
`

/**
 * All hundred street lamps for the price of two: each fragment knows its arc length, so it only
 * evaluates the lamps on either side of it, using three's own BRDF. No light pool, no popping.
 * Geometry needs an `aS` attribute, or pass a uniform for a moving object.
 */
export function litByLamps<T extends THREE.MeshStandardMaterial>(
  mat: T,
  opts: { s?: { value: number }; uniforms?: Record<string, { value: unknown }>; pars?: string; vertexPars?: string; vertex?: string; color?: string; emissive?: string; roughness?: string; metal?: string; glare?: number; /** How hard bright headlight on it is held down. */ soak?: number; /** Leaves: how far they sway in the wind, metres for each metre of height squared. Only for what the depth pass leaves out (picture.ts). */ sway?: number } = {},
): T {
  // three keys compiled programs on the hook's source text, which is the same for every caller here.
  const { s, uniforms, ...code } = opts
  mat.customProgramCacheKey = () => JSON.stringify(code) + !!s
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U)
    if (opts.s) sh.uniforms.uS = opts.s
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
${opts.s ? 'uniform float uS;' : 'attribute float aS;'}
varying float vS;
varying vec3 vWorld;
varying vec3 vMoved; // how far this piece of road has been carried from where it was built
varying float vTown;
uniform vec2 uTowns[8];
${opts.sway ? 'uniform float uTime;' : ''}
${opts.vertexPars ?? ''}`)
      .replace('#include <begin_vertex>', opts.sway ? `#include <begin_vertex>
{
  // A light wind off the sea: the higher on the plant, the further it moves, and no two keep time.
  float phase = 0.0;
  #ifdef USE_INSTANCING
  phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
  #endif
  float reach = ${opts.sway.toFixed(4)} * max(transformed.y, 0.0) * max(transformed.y, 0.0);
  transformed.x += reach * (sin(uTime * 1.1 + phase) + 0.35 * sin(uTime * 2.7 + phase * 2.3));
  transformed.z += reach * 0.6 * sin(uTime * 0.8 + phase * 1.7);
}` : '#include <begin_vertex>')
      .replace('#include <project_vertex>', `#include <project_vertex>
vS = ${opts.s ? 'uS' : 'aS'};
vec4 lampWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
lampWorld = instanceMatrix * lampWorld;
#endif
vWorld = (modelMatrix * lampWorld).xyz;
vMoved = ${opts.s ? 'vec3(0.0)' : 'modelMatrix[3].xyz'};
vTown = 0.0;
for (int i = 0; i < 8; i++) vTown = max(vTown, smoothstep(uTowns[i].x, uTowns[i].x + 90.0, vS) * smoothstep(uTowns[i].y, uTowns[i].y - 90.0, vS));
${opts.vertex ?? ''}`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${LAMP_PARS}\n${opts.pars ?? ''}`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${simple ? SIMPLE : ''}`)
      // Bumps smaller than a pixel would light up at random, as sparkling dashes. Fade them out before that.
      .replace('#include <normal_fragment_maps>', `
#ifdef USE_BUMPMAP
{
  vec2 across = max(abs(dFdx(vBumpMapUv)), abs(dFdy(vBumpMapUv))) * float(textureSize(bumpMap, 0).x);
  normal = perturbNormalArb(-vViewPosition, normal, dHdxy_fwd() * smoothstep(16.0, 4.0, max(across.x, across.y)), faceDirection);
}
#endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${opts.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${opts.roughness ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${opts.metal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${opts.emissive ?? ''}`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
{
  // The moon, the sun and the headlights are point sources to the BRDF; hold their mirror glare down. Softly: a plain limit leaves flat grey plates.
  vec3 mirrored = reflectedLight.directSpecular;
  reflectedLight.directSpecular /= 1.0 + max(mirrored.r, max(mirrored.g, mirrored.b)) / ${(opts.glare ?? 0.5).toFixed(2)};
  #ifdef USE_CLEARCOAT
  clearcoatSpecularDirect /= 1.0 + max(clearcoatSpecularDirect.r, max(clearcoatSpecularDirect.g, clearcoatSpecularDirect.b)) / ${(opts.glare ?? 0.5).toFixed(2)};
  #endif
  // Roll off the headlights close up, so a nearby wall reads as lit rock and not a white blot.
  float bright = max(reflectedLight.directDiffuse.r, reflectedLight.directDiffuse.b);
  reflectedLight.directDiffuse /= 1.0 + ${(opts.soak ?? 1.6).toFixed(1)} * bright * uNight;
  // By day the clouds drift over the land, and their shadows with them: light and shade moving on the hills and the road.
  if (${!simple} && uNight < 0.95) {
    vec2 ground = vWorld.xz - vMoved.xz;
    float cloud = texture2D(uNoise, ground / 1500.0 + uTime * vec2(0.0042, 0.0026)).r * 0.65 + texture2D(uNoise, ground / 560.0 - uTime * vec2(0.003, 0.0052)).g * 0.35;
    reflectedLight.directDiffuse *= mix(1.0, 0.58 + 0.42 * smoothstep(0.4, 0.62, cloud), (1.0 - uNight) * 0.75);
  }
  // Signs and shop windows light the whole street.
  if (vTown > 0.0) reflectedLight.indirectDiffuse += BRDF_Lambert(material.diffuseColor) * vTown * uNight * (vec3(0.5, 0.42, 0.4) + (vS > uDocks.x && vS < uDocks.y ? vec3(0.1) : neonAt(vS, -1.0) + neonAt(vS, 1.0))) * 0.13;
  IncidentLight lamp;
  lamp.visible = true;
  float base = floor(vS / ${LAMP_GAP.toFixed(1)});
  vec3 upView = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  // By day the lamps are out, and two more lights worked out for every pixel of the picture light nothing.
  if (uNight > 0.02) for (float i = 0.0; i < 2.0; i++) {
    float k = base + i;
    float lap = floor(k / uLampCount);
    if (uLap.w == 0.0 && lap != 0.0) continue;
    vec4 lp = texelFetch(uLampTex, ivec2(int(k - lap * uLampCount + 0.5), 0), 0);
    lp.xyz += vMoved + lap * uLap.xyz;
    vec3 toL = (viewMatrix * vec4(lp.xyz, 1.0)).xyz - geometryPosition;
    float r2 = dot(toL, toL);
    lamp.direction = toL / sqrt(r2);
    lamp.color = uLampColor * uNight * lp.w * smoothstep(0.24, 0.8, dot(lamp.direction, upView)) / (r2 + 4.0);
    RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
  reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(${opts.s ? '1.2' : '3.0'}));
  #ifdef USE_CLEARCOAT
  clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(1.2));
  #endif
}`)
  }
  return mat
}

// ---- Geometry along the road ----------------------------------------------------------------

/**
 * Sweep a cross-section along the road. profile(s, i) gives [d, up] for column i.
 * uv.x runs in metres along the road; uv.y in metres across the profile, or by height for rock.
 */
export function sweep(
  from: number,
  to: number,
  step: number,
  cols: number,
  profile: (s: number, col: number) => [number, number],
  uvScale = 1,
  flip = false,
  byHeight = false,
) {
  // A whole endless lap gets one spare row at each end, used only to work out normals that match across the join.
  const spare = road.lap && from === 0 && to === LENGTH ? 1 : 0
  const steps = Math.max(Math.round((to - from) / step), 1)
  const rows = steps + 1 + spare * 2
  const shape = spare ? repeating(profile) : profile
  const pos = new Float32Array(rows * cols * 3)
  const uv = new Float32Array(rows * cols * 2)
  const aS = new Float32Array(rows * cols)
  const aD = new Float32Array(rows * cols)
  const aUp = new Float32Array(rows * cols)
  const index: number[] = []
  for (let r = 0; r < rows; r++) {
    const s = from + ((to - from) * (r - spare)) / steps
    const c = at(s)
    const rx = Math.cos(c.h)
    const rz = Math.sin(c.h)
    let across = 0
    let pd = 0
    let pu = 0
    for (let i = 0; i < cols; i++) {
      const [d, up] = shape(s, i)
      if (i) across += Math.hypot(d - pd, up - pu)
      pd = d
      pu = up
      const v = r * cols + i
      pos[v * 3] = c.x + rx * d
      pos[v * 3 + 1] = c.y + lift(c, d) + up
      pos[v * 3 + 2] = c.z + rz * d
      uv[v * 2] = s / uvScale
      uv[v * 2 + 1] = (byHeight ? c.y + up + Math.abs(d) * 0.6 : across) / uvScale
      aS[v] = s
      aD[v] = d
      aUp[v] = up
      if (r && i) {
        const a = v - cols - 1
        const b = v - cols
        const e = v - 1
        if (flip) index.push(a, b, e, b, v, e)
        else index.push(a, e, b, b, e, v)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1))
  geo.setAttribute('aD', new THREE.BufferAttribute(aD, 1))
  if (byHeight) geo.setAttribute('aUp', new THREE.BufferAttribute(aUp, 1))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const strip = (cols - 1) * 6
  if (spare) geo.setIndex(index.slice(strip, -strip))
  return geo
}

/** Rock is shaped by noise that never repeats. Over the last 80 m of a lap, fade into the shape that came before its start. */
const repeating = (profile: (s: number, col: number) => [number, number]) => (s: number, col: number): [number, number] => {
  const here = s - Math.floor(s / LENGTH) * LENGTH
  const [d, up] = profile(here, col)
  const w = THREE.MathUtils.smoothstep(here, LENGTH - 80, LENGTH)
  if (!w) return [d, up]
  const [d2, up2] = profile(here - LENGTH, col)
  return [d + (d2 - d) * w, up + (up2 - up) * w]
}

/**
 * The scenery of a road, in groups that each hold one stretch of it. An endless road is never longer than one lap: the
 * stretches behind you are carried a lap ahead, out of sight, by moving their groups.
 */
export function stretches(count: number) {
  const groups = Array.from({ length: count }, () => new THREE.Group())
  const long = LENGTH / count
  const pick = (s: number) => Math.min(Math.max(Math.floor(s / long), 0), count - 1)
  const each = <T extends THREE.Object3D>(make: (i: number) => T | null) =>
    groups.flatMap((g, i) => {
      const o = make(i)
      if (o) g.add(o)
      return o ?? []
    })
  return {
    groups,
    /** z of each stretch's middle. */
    middles: groups.map((_, i) => at((i + 0.5) * long).z),
    each,
    /** Which stretch s is in. */
    pick,
    /** Something that stands at s and belongs to one stretch. */
    add: (s: number, o: THREE.Object3D) => groups[pick(s)].add(o),
    /** A sweep along the whole road, cut up without copying it. */
    strip(geo: THREE.BufferGeometry, mat: THREE.Material) {
      const index = geo.index!
      const aS = geo.attributes.aS
      const pos = geo.attributes.position
      const p = new THREE.Vector3()
      return each((i) => {
        const part = new THREE.BufferGeometry()
        for (const [name, a] of Object.entries(geo.attributes)) part.setAttribute(name, a)
        part.setIndex(index)
        const from = Math.round(index.count / count / 6) * 6 * i
        const n = i === count - 1 ? index.count - from : Math.round(index.count / count / 6) * 6
        part.setDrawRange(from, n)
        const box = new THREE.Box3()
        for (let v = 0; v < aS.count; v++) if (aS.getX(v) >= i * long - 6 && aS.getX(v) <= (i + 1) * long + 6) box.expandByPoint(p.fromBufferAttribute(pos, v))
        part.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
        return new THREE.Mesh(part, mat)
      })
    },
    /** Many copies of one thing, each at its own place along the road. */
    scatter: (geo: THREE.BufferGeometry, mat: THREE.Material, items: { s: number; matrix: THREE.Matrix4 }[]) =>
      each((i) => {
        const mine = items.filter((it) => pick(it.s) === i)
        return mine.length ? scatter(geo, mat, mine) : null
      }),
  }
}
export type Stretches = ReturnType<typeof stretches>

/** Instanced mesh whose instances sit along the road and carry their own arc length. */
export function scatter(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: { s: number; matrix: THREE.Matrix4 }[],
) {
  const g = geo.clone()
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(Float32Array.from(items, (i) => i.s), 1))
  const mesh = new THREE.InstancedMesh(g, mat, items.length)
  items.forEach((it, i) => mesh.setMatrixAt(i, it.matrix))
  mesh.computeBoundingSphere()
  return mesh
}

const E = new THREE.Euler()
const Q = new THREE.Quaternion()
/** Transform for something standing at (s, d), turned to face along the road. */
export function stand(s: number, d: number, up = 0, scale: number | [number, number, number] = 1, spin = 0) {
  const k = Array.isArray(scale) ? scale : ([scale, scale, scale] as const)
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...place(s, d, up)),
    Q.setFromEuler(E.set(0, -at(s).h + spin, 0)),
    new THREE.Vector3(...k),
  )
}

/** Soft round glow used by lamp heads and light sprites. */
export function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.12, 'rgba(255,255,255,.55)')
  r.addColorStop(0.4, 'rgba(255,255,255,.12)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

