import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LENGTH, road } from '../game/track'
import { castSun, covered, docked, litByLamps, nightly, rng, room, stand, town, U, type Stretches } from './shared'
import { skyUniforms } from './sky'

// The city streets the road runs through: buildings, neon signs, palms and arches of light.

/** Metres of street to each building. The shaders colour the neon by the same lots, so the wet road mirrors the right colour. */
export const LOT = 24
/** From the centre line to the first shop window. */
export const FRONT = 12.6

type Item = { s: number; matrix: THREE.Matrix4 }
type Block = Item & { side: number; seed: number; /** deep, high above the pavement, wide */ size: [number, number, number]; at: [s: number, d: number] }

const fract = (x: number) => x - Math.floor(x)
/** Windows side by side on a front, and whether they run on as one ribbon. As in facade(). */
const bays = (seed: number, wide: number) => Math.max(Math.floor(wide / (2.2 + 1.2 * fract(seed * 13))), 2)
const ribboned = (seed: number) => fract(seed * 7) >= 0.62

/** Everything that makes a box a house: a cornice, balconies, blinds over the shops, cooling units, and what stands on roofs. */
function dress(to: Stretches, blocks: Block[], r: () => number) {
  type Bit = Item & { color: number }
  const caps: Bit[] = []
  const decks: Bit[] = []
  const boxes: Bit[] = []
  const blinds: Bit[] = []
  const put = (list: Bit[], b: Block, along: number, out: number, up: number, scale: [number, number, number], color: number) => {
    const [s, d] = b.at
    list.push({ s: b.s, color, matrix: new THREE.Matrix4().multiplyMatrices(stand(s, d), new THREE.Matrix4().makeRotationY(b.side > 0 ? Math.PI : 0).multiply(new THREE.Matrix4().compose(new THREE.Vector3(b.size[0] / 2 + out, up, along), new THREE.Quaternion(), new THREE.Vector3(...scale)))) })
  }
  for (const b of blocks) {
    const [deep, high, wide] = b.size
    const near = Math.abs(b.at[1]) < FRONT + 12
    const n = bays(b.seed, wide)
    const step = wide / n
    const floors = Math.floor((high - 4.6 - 1.4) / 3.5)
    put(caps, b, 0, -deep / 2, high - 0.18, [deep + 0.7, 0.5, wide + 0.7], 0xd9d2c4)
    // On the roof: a stair house, a tank, a cooler or two.
    for (let i = 0; i < 3; i++) if (r() < 0.6) put(boxes, b, (r() - 0.5) * wide * 0.7, -deep * (0.25 + r() * 0.5), high + 0.2, [1.4 + r() * 2.6, 0.9 + r() * 2.2, 1.4 + r() * 2.6], [0x9a948a, 0xb9b2a4, 0x7f8588][i])
    if (!near) continue
    put(caps, b, 0, -deep / 2, 4.42, [deep + 0.34, 0.2, wide + 0.34], 0xd9d2c4)
    const style = r()
    const rail = [0xe9e4d8, 0x8fa8a6, 0xc98d6a, 0x51616b][Math.floor(r() * 4)]
    for (let f = 0; f < floors; f++) {
      const up = 4.6 + f * 3.5
      if (ribboned(b.seed)) {
        if (style < 0.55) put(decks, b, 0, 0, up + 0.12, [1, 1, wide * 0.96], rail) // one long balcony, as seaside hotels have
        continue
      }
      for (let i = 0; i < n; i++) {
        const along = -wide / 2 + step * (i + 0.5)
        if (style < 0.62 ? i % 2 === (style < 0.3 ? 0 : (f & 1)) : false) put(decks, b, along, 0, up + 0.12, [1, 1, step * 0.94], rail)
        else if (r() < 0.2) put(boxes, b, along + step * 0.2, 0.2, up - 0.02, [0.42, 0.6, 0.86], 0xc9ccca)
      }
    }
    // The bays of the shops are counted from the middle, as in facade().
    if (r() < 0.55) {
      const color = [0xb23a2e, 0x2f6f73, 0xc98a2b, 0x3d5a80, 0x7a3b52][Math.floor(r() * 5)]
      for (let k = -Math.floor(wide / 10.4); k < Math.floor(wide / 10.4); k++) put(blinds, b, (k + 0.5) * 5.2, 0, 3.62, [1, 1, 1], color)
    }
  }
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  // A floor to stand on and a wall to lean on, 1.15 m out from the front.
  const deck = mergeGeometries([
    new THREE.BoxGeometry(1.15, 0.14, 1).translate(0.575, 0, 0),
    new THREE.BoxGeometry(0.06, 0.86, 1).translate(1.12, 0.53, 0),
    new THREE.BoxGeometry(1.1, 0.86, 0.03).translate(0.55, 0.53, 0.485),
    new THREE.BoxGeometry(1.1, 0.86, 0.03).translate(0.55, 0.53, -0.485),
  ])!
  const blind = new THREE.PlaneGeometry(4.9, 1.5, 1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).rotateZ(-0.5).translate(0.66, -0.36, 0)
  const flap = new THREE.PlaneGeometry(4.9, 0.3).rotateY(Math.PI / 2).translate(1.318, -0.87, 0)
  const trim = litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }), {
    color: 'diffuseColor.rgb *= (0.8 + 0.35 * texture2D(uNoise, vec2(vS, vWorld.y) / 11.5).r) * mix(0.9, 0.24, uNight);',
  })
  const cloth = litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }), {
    vertexPars: 'varying float vWide;', vertex: 'vWide = position.z;', pars: 'varying float vWide;',
    // Broad stripes, and at night the light of the shop shines through.
    color: `float stripe = fract(vWide / 0.7);
      float fine = max(fwidth(vWide / 0.7), 0.001);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.74, 0.66), smoothstep(0.5 - fine, 0.5 + fine, stripe) * smoothstep(1.0, 1.0 - fine, stripe)) * mix(0.95, 0.4, uNight);`,
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.75, 0.5) * 0.35 * uNight;',
  })
  const tint = new THREE.Color()
  for (const [geo, mat, bits] of [[box, trim, caps], [deck, trim, decks], [box, trim, boxes], [mergeGeometries([blind, flap])!, cloth, blinds]] as const) {
    const meshes = to.scatter(geo, mat, bits)
    meshes.forEach(castSun)
    deal(to, meshes, bits, (m, n, i) => m.setColorAt(n, tint.set(bits[i].color)))
  }
}

/** Walls drawn per pixel in metres: rooms with a light on, a bright shop at street level, and neon along the edges. */
function facade() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.1 })
  return litByLamps(mat, {
    uniforms: { uHaze: skyUniforms.uHaze, uZenith: skyUniforms.uZenith },
    vertexPars: 'attribute vec2 aSide; varying vec3 vSpot, vSize, vFace, vEye; varying float vLot, vSide, vSeed;',
    vertex: /* glsl */ `
      vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vSpot = position * vSize;
      vFace = normal;
      // The way the eye looks, in the building's own directions, to see into its rooms.
      vec3 ray = vWorld - cameraPosition;
      vEye = vec3(dot(ray, instanceMatrix[0].xyz) / vSize.x, dot(ray, instanceMatrix[1].xyz) / vSize.y, dot(ray, instanceMatrix[2].xyz) / vSize.z);
      vLot = aS;
      vSide = aSide.x;
      vSeed = aSide.y;`,
    pars: /* glsl */ `
      varying vec3 vSpot, vSize, vFace, vEye; varying float vLot, vSide, vSeed; uniform vec3 uHaze, uZenith;
      float h1(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }`,
    color: /* glsl */ `
      float seed = vSeed;
      bool front = abs(vFace.x) > 0.5;
      float wide = front ? vSize.z : vSize.x;
      float turn = front ? -sign(vFace.x) : sign(vFace.z); // so that x runs to the right for whoever looks at the wall
      float x = turn * (front ? vSpot.z : vSpot.x) + wide * 0.5;
      float y = vSpot.y - 2.0; // it stands two metres in the ground
      float bays = max(floor(wide / mix(2.2, 3.4, fract(seed * 13.0))), 2.0); // bays() counts the same
      vec2 size = vec2(wide / bays, 3.5);
      vec2 q = vec2(x, y - 4.6) / size;
      vec2 id = floor(q);
      vec2 f = fract(q);
      vec2 soft = max(fwidth(q), 0.001);
      float ribbon = step(0.62, fract(seed * 7.0));
      vec2 gap = mix(vec2(0.17, 0.2), vec2(0.03, 0.26), ribbon);
      vec2 pane = smoothstep(gap - soft, gap + soft, f) * smoothstep(gap - soft, gap + soft, 1.0 - f);
      float glass = pane.x * pane.y * step(0.0, q.y) * step(y, vSize.y - 3.4) * step(abs(vFace.y), 0.5);
      float small = smoothstep(0.35, 1.2, max(soft.x, soft.y)); // too far off to see windows: their average
      // Two sashes and a rail across, as thin as they really are.
      vec2 metre = f * size;
      vec2 thin = max(fwidth(metre), 0.001);
      float sash = smoothstep(0.045 + thin.x, 0.045, abs(metre.x - size.x * 0.5)) + smoothstep(0.035 + thin.y, 0.035, abs(f.y - 0.68) * size.y);
      glass *= 1.0 - min(sash, 1.0) * (1.0 - smoothstep(0.05, 0.2, thin.x));
      // Plaster, stone or tile by night; sun-bleached pastels by day.
      vec3 dusk = mix(vec3(0.05, 0.055, 0.075), vec3(0.17, 0.16, 0.165), seed) * (0.8 + 0.4 * h1(vec2(seed, 3.0)));
      float tone = h1(vec2(seed, 17.0));
      vec3 noon = tone < 0.2 ? vec3(0.56, 0.42, 0.26) : tone < 0.4 ? vec3(0.52, 0.27, 0.19) : tone < 0.55 ? vec3(0.34, 0.45, 0.46) : tone < 0.75 ? vec3(0.58, 0.5, 0.4) : tone < 0.88 ? vec3(0.55, 0.36, 0.33) : vec3(0.33, 0.42, 0.34);
      diffuseColor.rgb = mix(noon, dusk, uNight);
      vec4 stain = texture2D(uNoise, vec2(x + vLot, y * 0.4) / 9.0);
      float course = smoothstep(0.03 + fwidth(y), 0.03, abs(fract(y / 1.75) - 0.5) * 1.75);
      float ledge = smoothstep(0.0, 0.1, f.y) * smoothstep(0.17, 0.13, f.y) * step(0.0, q.y);
      diffuseColor.rgb *= (0.72 + 0.5 * stain.r) * (1.0 - 0.3 * course * (1.0 - small)) * (1.0 + 0.7 * ledge * (1.0 - ribbon) * (1.0 - small));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.035), glass);`,
    roughness: 'roughnessFactor = mix(roughnessFactor + 0.2, 0.12, glass);',
    emissive: /* glsl */ `
      if (abs(vFace.y) < 0.5) {
        vec3 eye = front ? vec3(turn * vEye.z, vEye.y, abs(vEye.x)) : vec3(turn * vEye.x, vEye.y, abs(vEye.z));
        vec3 neon = neonOf(floor(vLot / ${LOT.toFixed(1)}) + floor(vSide + 0.5) * 57.0);
        // Metres sideways and up for every metre the look goes in.
        vec2 slant = eye.xy / max(eye.z, 0.14 * length(eye));
        // A room 3 m deep: find what the eye meets, a wall, the ceiling, the floor, or the back with all that stands before it.
        vec2 lean = slant * 3.0 / size;
        vec2 far = abs((step(0.0, lean) - f) / (abs(lean) + 1e-4));
        float t = min(min(far.x, far.y), 1.0);
        vec2 hit = clamp(f + lean * t, 0.015, 0.985);
        float lit = h1(id + floor(vLot) * 1.7 + vSide * 13.0);
        float on = step(mix(0.58, 0.48, ribbon), lit) * (0.55 + 0.45 * h1(id + 31.0));
        vec3 lamp = mix(vec3(1.0, 0.62, 0.3), vec3(0.8, 0.88, 1.0), step(0.76, h1(id.yx + seed * 91.0)));
        lamp = mix(lamp, neon, step(0.95, h1(id + 5.0)));
        vec2 seen = q + lean;
        const vec2 cell_ = vec2(341.0 / 4096.0, 0.125);
        vec3 room = textureGrad(uShops, (vec2(floor(h1(id + 19.0 + seed) * 12.0), 0.0) + hit) * cell_, dFdx(seen) * cell_, dFdy(seen) * cell_).rgb;
        room *= mix(vec3(1.25), lamp * 1.5, 0.45) * mix(0.35, 1.0, t);
        // Curtains drawn part of the way on some, blinds on others.
        float how = h1(id + 77.0);
        float inset = 0.5 - abs(f.x - 0.5) - (0.12 + 0.3 * h1(id + 9.0));
        float down = 1.0 - f.y - (0.3 + 0.6 * h1(id + 3.0));
        float drawn = how < 0.36 ? smoothstep(soft.x, -soft.x, inset) : how < 0.5 ? smoothstep(soft.y, -soft.y, down) : 0.0;
        float folds = how < 0.36 ? 0.75 + 0.25 * sin(metre.x * 38.0) : 0.7 + 0.3 * smoothstep(0.2, 0.5, abs(fract(metre.y * 9.0) - 0.5) * 2.0);
        room = mix(room, lamp * 0.42 * mix(folds, 0.85, smoothstep(0.02, 0.07, thin.x)), drawn);
        totalEmissiveRadiance += mix(room * on * glass, vec3(0.5, 0.38, 0.28) * 0.2 * step(0.0, q.y), small) * (0.06 + 0.62 * uNight);
        // Shops, one along the whole front: look right into them, at the back wall and at what stands in the window before it.
        float mid = x - wide * 0.5; // counted from the middle of the lot, where the wet road counts from as well
        float bay = fract(mid / 5.2);
        float w2 = max(fwidth(x), 0.001);
        float shop = smoothstep(0.35 - w2, 0.35 + w2, y) * smoothstep(3.5 + w2, 3.5 - w2, y) * smoothstep(0.13 - w2, 0.13 + w2, bay * 5.2) * smoothstep(0.13 - w2, 0.13 + w2, (1.0 - bay) * 5.2);
        shop *= 1.0 - smoothstep(0.03 + w2, 0.03, abs(bay * 5.2 - 2.6)) * 0.85;
        shop *= 1.0 - smoothstep(0.025 + w2, 0.025, abs(y - 2.75)) * 0.85;
        vec2 spot = vec2(mid, y - 0.1);
        float trade = shopOn(floor(vLot), vSide);
        vec2 wall_ = (spot + slant * 2.6) / vec2(10.4, 3.4), pane_ = (spot + slant * 0.55) / vec2(10.4, 3.4);
        vec3 light = mix(vec3(1.0, 0.8, 0.58), vec3(0.9, 0.95, 1.0), step(0.6, h1(vec2(floor(vLot), 2.0 + vSide))));
        vec3 inside = shopAt(trade * 2.0, vec2(wall_.x, clamp(wall_.y, 0.004, 0.996)), dFdx(wall_), dFdy(wall_)).rgb;
        // Above the back wall the ceiling with its strips of light, below it the boards of the floor.
        float over = step(1.0, wall_.y), under = step(wall_.y, 0.0);
        float in_ = clamp(((slant.y > 0.0 ? 3.4 : 0.0) - spot.y) / (abs(slant.y) > 1e-3 ? slant.y : 1e-3), 0.0, 2.6);
        vec2 plan = vec2(mid + slant.x * in_, in_);
        float blur = max(fwidth(plan.x), 0.01);
        float strip = smoothstep(0.12 + blur, 0.12, abs(fract(plan.x / 2.6) - 0.5) * 2.6) * step(0.3, in_) * step(in_, 2.3);
        inside = mix(inside, light * (0.16 + 1.7 * strip), over);
        inside = mix(inside, light * 0.2 * (1.0 - 0.35 * smoothstep(0.02 + blur, 0.02, abs(fract(plan.x / 0.6) - 0.5) * 0.6)), under);
        vec4 front_ = shopAt(trade * 2.0 + 1.0, pane_, dFdx(pane_), dFdy(pane_));
        inside = inside * 0.8 * (1.0 - front_.a) + front_.rgb;
        inside *= (0.75 + 1.3 * dot(inside, vec3(0.3, 0.59, 0.11))) * mix(vec3(1.0), light, 0.35);
        // Closed for the night: a ribbed shutter, lit by the sign above it.
        inside = mix(inside, (vec3(0.11, 0.12, 0.14) + neon * 0.16 * y / 3.5) * (0.65 + 0.35 * mix(sin(y * 42.0), 0.0, smoothstep(0.03, 0.09, w2))), step(5.5, trade));
        totalEmissiveRadiance += inside * shop * (0.1 + 0.85 * uNight);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), shop);
        // By day, and in the dark windows by night, the glass holds the sky.
        vec3 sky_ = mix(uHaze, uZenith, clamp(eye.y * 1.6, 0.0, 1.0));
        sky_ = mix(sky_, vec3(dot(sky_, vec3(0.3, 0.55, 0.15))), 0.5 - 0.5 * uNight); // a pane by day is grey more than blue
        totalEmissiveRadiance += sky_ * max(glass * (1.0 - min(on, 1.0) * uNight), shop) * (1.0 - small) * (0.12 + 0.5 * pow(1.0 - clamp(eye.z / (length(eye) + 1e-4), 0.0, 1.0), 3.0));
        totalEmissiveRadiance += neon * 2.4 * uNight * smoothstep(0.16, 0.08, abs(y - 4.05));
        // Tubes of neon up the corners and round the roof, on some.
        float trim = step(0.45, h1(vec2(seed, 21.0)));
        float corner = min(x, wide - x);
        float w = max(fwidth(x), 0.06);
        totalEmissiveRadiance += neon * uNight * trim * 1.5 * smoothstep(w + 0.12, 0.08, abs(corner - 0.2)) * step(4.0, y);
        float roofline = abs(vSize.y - 2.0 - y - 0.5);
        totalEmissiveRadiance += neon * uNight * 1.8 * smoothstep(0.24, 0.1, roofline);
        // The strip over the shops lights the wall right above it.
        totalEmissiveRadiance += diffuseColor.rgb * neon * uNight * 0.6 * exp(-max(y - 4.05, 0.0) / 1.6);
      }`,
  })
}

const NEON = ['#ff3d9a', '#2fd0ff', '#a86bff', '#ffb03a', '#4dffb0', '#ff5148']
const TALL = ['HOTEL', 'KARAOKE', 'NOODLES', 'ARCADE', 'CINEMA', 'LUMEN', 'DINER', 'BLUE BAR']
const BROAD = ['NIGHT MARKET', 'HOTEL LUMEN', 'RADIO MIDNIGHT', 'VELVET CLUB', 'OPEN ALL NIGHT', 'ICE COLD', 'ROOFTOP', 'GOLDEN FISH']

/** Every sign on one sheet: eight tall ones above eight broad ones. Names are made up. */
function signs() {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 2048
  const g = c.getContext('2d')!
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  const tube = (draw: () => void, color: string) => {
    g.strokeStyle = g.shadowColor = color
    g.shadowBlur = 34
    g.lineWidth = 9
    draw()
    draw()
    g.shadowBlur = 0
    g.strokeStyle = 'rgb(255 255 255 / .82)'
    g.lineWidth = 3
    draw()
  }
  const frame = (x: number, y: number, w: number, h: number, i: number) => {
    g.fillStyle = '#07060d'
    g.fillRect(x, y, w, h)
    tube(() => g.strokeRect(x + 18, y + 18, w - 36, h - 36), NEON[(i + 2) % NEON.length])
  }
  TALL.forEach((word, i) => {
    frame(i * 256, 0, 256, 1024, i)
    const step = 900 / word.length
    g.font = `700 ${Math.min(step * 1.12, 190)}px "Saira Extra Condensed", sans-serif`
    ;[...word].forEach((letter, k) => tube(() => g.strokeText(letter, i * 256 + 128, 66 + step * (k + 0.5)), NEON[i % NEON.length]))
  })
  BROAD.forEach((word, i) => {
    const x = (i % 2) * 1024
    const y = 1024 + Math.floor(i / 2) * 256
    const color = NEON[(i + 1) % NEON.length]
    if (i % 3 === 2) {
      // A lit poster: colours running across, the name cut out of it in white.
      const wash = g.createLinearGradient(x, y, x + 1024, y + 256)
      wash.addColorStop(0, color)
      wash.addColorStop(1, NEON[(i + 3) % NEON.length])
      g.fillStyle = wash
      g.fillRect(x, y, 1024, 256)
      g.fillStyle = 'rgb(255 255 255 / .22)'
      for (let k = 0; k < 6; k++) g.fillRect(x + 60 + k * 170, y, 60, 256)
      g.font = '700 190px "Saira Extra Condensed", sans-serif'
      g.fillStyle = '#fff'
      g.fillText(word, x + 512, y + 136, 940)
    } else {
      frame(x, y, 1024, 256, i)
      g.font = '700 180px "Saira Extra Condensed", sans-serif'
      tube(() => g.strokeText(word, x + 512, y + 136, 900), color)
    }
  })
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

/** Give each copy in the scattered meshes its own values, in the order scatter() put them. */
function deal(to: Stretches, meshes: THREE.InstancedMesh[], items: Item[], each: (mesh: THREE.InstancedMesh, n: number, i: number) => void) {
  const at = new Map(meshes.map((m) => [m.parent as THREE.Object3D, { m, n: 0 }]))
  items.forEach((it, i) => {
    const home = at.get(to.groups[to.pick(it.s)])!
    each(home.m, home.n++, i)
  })
}

function palm() {
  const lean = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0.1, 4, 0), new THREE.Vector3(0.75, 7.4, 0))
  const trunk = new THREE.TubeGeometry(lean, 9, 0.17, 6)
  const r = rng(8)
  const leaves = Array.from({ length: 13 }, (_, i) => {
    const long = 3 + r() * 0.8
    const g = new THREE.PlaneGeometry(1.15, long, 2, 6).translate(0, long / 2, 0)
    const p = g.attributes.position
    const up = 0.75 - (i % 3) * 0.42
    for (let k = 0; k < p.count; k++) {
      const out = p.getY(k)
      const x = p.getX(k)
      p.setXYZ(k, x, out * up - out * out * 0.17 - Math.abs(x) * 0.5, out * 0.93)
    }
    g.rotateY((i / 13) * 6.283 + r() * 0.3).translate(0.75, 7.35, 0)
    for (let k = 0; k < p.count; k++) g.attributes.normal.setXYZ(k, 0, 1, 0)
    return g
  })
  return { trunk, leaves: mergeGeometries(leaves)! }
}

function frond() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const g = c.getContext('2d')!
  g.lineCap = 'round'
  for (let i = 0; i < 44; i++) {
    const y = 250 - i * 5.6
    const w = 60 * Math.sin(Math.min(0.25 + i / 30, 1.57)) * (1 - (i / 46) ** 3)
    g.strokeStyle = `hsl(${120 + (i % 5) * 6} 38% ${34 + (i % 4) * 5}%)`
    g.lineWidth = 3.4
    for (const side of [-1, 1]) {
      g.beginPath()
      g.moveTo(64, y)
      g.lineTo(64 + side * w, y - 24)
      g.stroke()
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function buildDistricts(to: Stretches, clear: number[]) {
  const r = rng(17)
  const blocks: Block[] = []
  const tall: Item[] = []
  const broad: Item[] = []
  const palms: Item[] = []
  const arches: Item[] = []
  const extras = rng(41) // its own dice, or every town would be laid out anew
  const lots = new Float32Array(Math.ceil(LENGTH / LOT) * 2)
  for (let i = 0; (i + 1) * LOT <= LENGTH; i++) {
    const s = (i + 0.5) * LOT
    if (town(s) < 0.75 || covered(s, 16) || docked(s)) continue
    for (const side of [-1, 1] as const) {
      const bend = room(s, side)
      const sea = side > 0
      if (bend > 34 && r() < (sea ? 0.5 : 0.95)) {
        const deep = 11 + r() * 4
        const wide = 18.5 + r() * 5
        const high = 2 + (sea ? 7 + r() * 11 : 11 + r() ** 1.7 * 34)
        const d = side * (FRONT + deep / 2 + r() * 0.8)
        blocks.push({ s, side, seed: Math.fround(extras()), size: [deep, high - 2, wide], at: [s, d], matrix: stand(s, d, -2, [deep, high, wide]) })
        lots[i * 2 + (sea ? 1 : 0)] = high - 2
        if (r() < (sea ? 0.45 : 0.6)) tall.push({ s: s + wide * 0.42, matrix: stand(s + wide * 0.42, side * (FRONT - 1.05), 5.2 + r() * 1.5) })
        if (high < 24 && r() < 0.62) broad.push({ s, matrix: stand(s + 3, d - side * 1.5, high - 1.6, 0.9 + r() * 0.35, side * -0.42) })
      }
      // A second row, taller, up against the hill.
      if (!sea && bend > 60 && r() < 0.8) {
        const high = 26 + r() * r() * 78
        const d = -(FRONT + 27 + r() * 5)
        const [deep, wide] = [15 + r() * 5, 15 + r() * 6]
        blocks.push({ s, side, seed: Math.fround(extras()), size: [deep, high - 2, wide], at: [s + 6, d], matrix: stand(s + 6, d, -2, [deep, high, wide]) })
      }
      if (bend > 16) palms.push({ s: i * LOT, matrix: stand(i * LOT, side * (road.rail + 1.75), 0, 0.85 + r() * 0.35, side > 0 ? Math.PI : 0) })
    }
    if (i % 5 === 2 && ![...clear, ...road.gates].some((g) => Math.abs(g - s) < 46)) arches.push({ s, matrix: stand(s, 0) })
  }

  const wall = facade()
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const built = to.scatter(box, wall, blocks)
  built.forEach(castSun)
  for (const m of built) m.geometry.setAttribute('aSide', new THREE.InstancedBufferAttribute(new Float32Array(m.count * 2), 2))
  deal(to, built, blocks, (m, n, i) => (m.geometry.attributes.aSide as THREE.BufferAttribute).setXY(n, blocks[i].side, blocks[i].seed))
  dress(to, blocks, extras)

  const map = signs()
  const glow = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1, 1, 1).multiplyScalar(1.35), side: THREE.DoubleSide })
  nightly(glow.color, 0.4)
  glow.customProgramCacheKey = () => 'sign'
  glow.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCell; varying vec4 vCell; varying vec2 vOver;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aCell.xy + uv * aCell.zw; vCell = aCell; vOver = uv;')
    // From behind, a sign reads the right way round as well: it has a face on either side.
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vCell; varying vec2 vOver;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = diffuse * texture2D(map, vCell.xy + vec2(1.0 - vOver.x, vOver.y) * vCell.zw).rgb;')
  }
  const put = (geo: THREE.BufferGeometry, items: Item[], cell: (i: number) => [number, number, number, number]) => {
    const meshes = to.scatter(geo, glow, items)
    for (const m of meshes) m.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(m.count * 4), 4))
    deal(to, meshes, items, (m, n, i) => (m.geometry.attributes.aCell as THREE.BufferAttribute).setXYZW(n, ...cell(i)))
  }
  put(new THREE.PlaneGeometry(1.75, 7).translate(0, 3.5, 0), tall, (i) => [((i * 5) % 8) / 8, 0.5, 1 / 8, 0.5])
  put(new THREE.PlaneGeometry(14, 3.5).translate(0, 2.6, 0), broad, (i) => [((i * 3) % 2) / 2, (3 - (Math.floor((i * 3) / 2) % 4)) / 8, 0.5, 1 / 8])

  const tree = palm()
  const bark = litByLamps(new THREE.MeshStandardMaterial({ color: 0x5a4a44, roughness: 1 }), {
    vertexPars: 'varying float vUp, vTurn;', vertex: 'vUp = position.y; vTurn = uv.y;', pars: 'varying float vUp, vTurn;',
    // Strings of small lamps wound round the trunk, in some streets only.
    emissive: 'totalEmissiveRadiance += vec3(1.0, 0.55, 0.22) * 1.1 * uNight * smoothstep(0.14, 0.05, abs(fract(vUp * 1.5 + vTurn) - 0.5)) * step(vUp, 6.6) * step(0.62, fract(sin(floor(vS / 120.0) * 12.99 + 1.0) * 43758.5));',
  })
  const leaf = litByLamps(new THREE.MeshStandardMaterial({ map: frond(), alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9 }), { glare: 0.05, sway: 0.0032 })
  to.scatter(tree.trunk, bark, palms).forEach(castSun)
  to.scatter(tree.leaves, leaf, palms).forEach(castSun)

  // Arches of light to rush under.
  const w = road.rail + 0.7
  const high = 8.4
  const outline = (out: number, z: number, thick: number) => {
    const p = [[-w - out, -0.5], [-w - out, high - 2], [-w + 2 - out * 0.4, high + out], [w - 2 + out * 0.4, high + out], [w + out, high - 2], [w + out, -0.5]].map(([x, y]) => new THREE.Vector3(x, y, z))
    const path = new THREE.CurvePath<THREE.Vector3>()
    for (let i = 0; i < p.length - 1; i++) path.add(new THREE.LineCurve3(p[i], p[i + 1]))
    return new THREE.TubeGeometry(path, 60, thick, 5)
  }
  // By day it is a white frame with its lamps off, not a black one.
  const steel = litByLamps(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.3, roughness: 0.45 }), { color: 'diffuseColor.rgb = mix(vec3(0.62, 0.63, 0.62), vec3(0.011, 0.012, 0.019), uNight);' })
  to.scatter(outline(0.28, -0.1, 0.2), steel, arches).forEach(castSun)
  const tubes = new THREE.MeshBasicMaterial({ color: 0xffffff })
  nightly(tubes.color, 0.12)
  const hoops = to.scatter(outline(0, 0, 0.075), tubes, arches)
  const tint = new THREE.Color()
  deal(to, hoops, arches, (m, n, i) => m.setColorAt(n, tint.set(NEON[(i * 2 + 1) % 3]).multiplyScalar(3)))

  const tex = new THREE.DataTexture(lots, lots.length / 2, 1, THREE.RGFormat, THREE.FloatType)
  tex.needsUpdate = true
  return tex
}

/** Fill the shared list of streets for the shaders. */
export function tellShaders() {
  U.uTowns.value.forEach((v, i) => v.set(...(road.towns[i] ?? [1e6, 2e6])))
  U.uDocks.value.set(...(road.docks ?? [1e6, 2e6]))
}
