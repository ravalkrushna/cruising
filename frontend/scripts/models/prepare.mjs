// Turns the downloaded models into the small files the game loads. Run it only to change them, with '' for any to leave:
//   cd scripts/models && bun install && bun prepare.mjs <CarConcept.glb> <bike.glb> <helmet.glb> <sedan.glb> <suv.glb> <van.glb> <truck.glb>
// Where the originals come from is in cruising/CREDITS.md.
import { mkdirSync, statSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, getBounds, join, meshopt, prune, quantize, simplifyPrimitive, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const OUT = new URL('../../src/assets/', import.meta.url).pathname
const [carFile, bikeFile, helmetFile, ...trafficFiles] = process.argv.slice(2)
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready])
mkdirSync(OUT, { recursive: true })
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

const mul = (a, b) => {
  const o = new Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
  return o
}
const move = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
const turn = (m) => [...m.slice(0, 12), 0, 0, 0, 1]
/** Of a turn, a move and one even scale. */
const inverse = (m) => {
  const k = m[0] ** 2 + m[1] ** 2 + m[2] ** 2
  const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0].map((v) => v / k)
  return [...o, ...[0, 1, 2].map((r) => -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14])), 1]
}

/** Rebuilds the scene as a few named groups, each at its own pivot, so what doesn't move apart can be merged. */
function regroup(doc, groups, fit) {
  const root = doc.getRoot()
  const scene = root.getDefaultScene() ?? root.listScenes()[0]
  const made = new Map()
  const parts = root.listNodes().filter((n) => n.getMesh()).map((n) => ({ n, mesh: n.getMesh(), world: n.getWorldMatrix(), to: groups(n) }))
  for (const { n, mesh, world, to: [name, pivot, frame] } of parts) {
    if (!made.has(name)) made.set(name, doc.createNode(name).setTranslation(pivot))
    // A wheel is stood upright by undoing the pose its own node gives it.
    const m = frame ? mul(turn(fit), mul(inverse(frame.getWorldMatrix()), world)) : mul(move(-pivot[0], -pivot[1], -pivot[2]), mul(fit, world))
    made.get(name).addChild(doc.createNode('').setMesh(mesh).setMatrix(m))
    n.setMesh(null)
  }
  for (const n of scene.listChildren()) n.dispose()
  for (const g of made.values()) scene.addChild(g)
}

async function save(doc, name, { slim = () => [1, 0], texture = 1024, quality = 82 }) {
  await doc.transform(prune({ keepAttributes: false }), dedup(), weld(), join(), weld())
  for (const p of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    p.setAttribute('TANGENT', null).setAttribute('TEXCOORD_1', null)
    const [ratio, error] = slim(p.getMaterial().getName())
    if (ratio < 1) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio, error })
  }
  await doc.transform(
    prune({ keepAttributes: false }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [texture, texture], quality }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  await io.write(`${OUT}${name}.glb`, doc)
  const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
  console.log(name, prims.reduce((s, p) => s + p.getIndices().getCount() / 3, 0) | 0, 'triangles,', prims.length, 'draws,', (statSync(`${OUT}${name}.glb`).size / 1000) | 0, 'kB,', doc.getRoot().listMaterials().map((m) => m.getName()).join(' '))
}

// ---- Car: no plate, badge or lettering; one material per finish; four wheels that turn ----
if (carFile) {
  const doc = await io.read(carFile)
  for (const e of doc.getRoot().listExtensionsUsed()) if (!/webp|texture_transform/i.test(e.extensionName)) e.dispose()
  for (const n of doc.getRoot().listNodes()) if (/License|Emblem|^Axles$/.test(n.getName())) n.setMesh(null)
  const FINISH = [
    [/^Paint 1/, 'paint'], [/^Paint 2/, 'accent'], [/^Glass/, 'glass'], [/^Mirror/, 'mirror'], [/^Brakelight/, 'tail'], [/^Signallight/, 'signal'],
    [/^Headlight/, 'head'], [/^Dashboard/, 'dash'], [/^Interior 3/, 'hide'], [/^(Interior|Floormat)/, 'cabin'], [/^(Mechanical|Hardware)/, 'metal'], [/^Brake/, 'caliper'],
    [/^Disc/, 'disc'], [/^Tiretread/, 'tread'], [/^Tireside/, 'rubber'], [/^Rim2/, 'rim'], [/^Rim1/, 'spokes'], [/^/, 'trim'],
  ]
  const finishes = new Map()
  for (const m of doc.getRoot().listMaterials()) {
    const name = FINISH.find(([test]) => test.test(m.getName()))[1]
    m.setBaseColorTexture(null).setMetallicRoughnessTexture(null)
    if (name !== 'tread') m.setNormalTexture(null)
    if (name !== 'dash') m.setEmissiveTexture(null)
    if (/glass|tail|signal|head|dash/.test(name)) m.setOcclusionTexture(null)
    m.setName(name)
    if (!finishes.has(name)) finishes.set(name, m)
  }
  for (const p of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) p.setMaterial(finishes.get(p.getMaterial()?.getName() ?? 'trim') ?? finishes.get('trim'))
  // It faces +Z and is 2.2 m wide; the game wants -Z and a car that fits its lane.
  const fit = [-0.92, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]
  const wheelOf = (n) => {
    for (let p = n; p; p = p.getParentNode()) if (/^Wheel(Front|Rear)[LR]$/.test(p.getName())) return p
  }
  regroup(doc, (n) => {
    const w = wheelOf(n)
    if (!w) return ['body', [0, 0, 0]]
    const [x, y, z] = w.getWorldTranslation()
    const id = `${z > 0 ? 'front' : 'rear'}-${x > 0 ? 'left' : 'right'}`
    return [/Pad/.test(n.getName()) ? `caliper-${id}` : `wheel-${id}`, [-0.92 * x, y, -z], w]
  }, fit)
  await save(doc, 'car', {
    // Edges that meet glass or another panel show every lost point, so the outer skin keeps nearly all of its own.
    slim: (finish) => (/paint|accent|glass|head|tail|trim/.test(finish) ? [0.8, 0.00005] : /cabin|hide|metal/.test(finish) ? [0.3, 0.001] : [0.45, 0.002]),
  })
}

// ---- Bike: its file holds a million-triangle original and a light copy with everything baked. Take the copy ----
if (bikeFile) {
  const doc = await io.read(bikeFile)
  for (const n of doc.getRoot().listNodes()) if (n.getMesh() && !n.getMesh().listPrimitives().some((p) => p.getMaterial()?.getName() === 'SZH2I2')) n.setMesh(null)
  await doc.transform(prune())
  const K = 0.93
  const REAR = [0, 0.34, -3.474]
  const FRONT = [0, 0.292, -1.782]
  const place = (p) => [-K * p[0], K * p[1], -K * (p[2] - FRONT[2]) - 0.8]
  // Its rear wheel is one piece with the swingarm: split off the loose parts that are round about the axle.
  const rear = doc.getRoot().listNodes().find((n) => n.getMesh() && n.getParentNode()?.getName() === 'SZH2I2RearTyre')
  splitRound(doc, rear, REAR)
  regroup(doc, (n) => {
    const name = `${n.getName()} ${n.getParentNode()?.getName()}`
    if (/round/.test(name)) return ['rear', place(REAR)]
    if (/FrontTyre/.test(name)) return ['front', place(FRONT)]
    if (/Fork/.test(name)) return ['fork', [0, 0, 0]]
    if (/KickStand/.test(name)) return ['stand', [0, 0, 0]]
    return ['body', [0, 0, 0]]
  }, [-K, 0, 0, 0, 0, K, 0, 0, 0, 0, -K, 0, 0, 0, K * FRONT[2] - 0.8, 1])
  const m = doc.getRoot().listMaterials()[0].setName('bike')
  await repaint(m)
  m.setExtension('KHR_materials_clearcoat', null)
  await save(doc, 'bike', { texture: 2048, quality: 80 })
}

/** Moves the pieces of a mesh that are centred on an axle into a node of their own. */
function splitRound(doc, node, axle) {
  const prim = node.getMesh().listPrimitives()[0]
  const pos = prim.getAttribute('POSITION')
  const idx = prim.getIndices().getArray()
  const m = node.getWorldMatrix()
  const at = (i) => {
    const v = pos.getElement(i, [])
    return [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r])
  }
  const up = new Map()
  const key = (i) => at(i).map((v) => v.toFixed(4)).join()
  const find = (k) => {
    while (up.get(k) !== k) k = up.get(k)
    return k
  }
  const keys = Array.from({ length: pos.getCount() }, (_, i) => key(i))
  for (const k of keys) up.set(k, k)
  for (let i = 0; i < idx.length; i += 3) for (const j of [1, 2]) up.set(find(keys[idx[i + j]]), find(keys[idx[i]]))
  const box = new Map()
  keys.forEach((k, i) => {
    const [, y, z] = at(i)
    const b = box.get(find(k)) ?? [9, -9, 9, -9]
    box.set(find(k), [Math.min(b[0], y), Math.max(b[1], y), Math.min(b[2], z), Math.max(b[3], z)])
  })
  const round = (b) => Math.hypot((b[0] + b[1]) / 2 - axle[1], (b[2] + b[3]) / 2 - axle[2]) < 0.012 && Math.abs(b[1] - b[0] - (b[3] - b[2])) < 0.02
  for (const b of box.values()) console.log('  rear piece', b.map((v) => v.toFixed(3)).join(' '), round(b) ? 'spins' : '')
  const [spin, still] = [[], []]
  for (let i = 0; i < idx.length; i += 3) (round(box.get(find(keys[idx[i]]))) ? spin : still).push(idx[i], idx[i + 1], idx[i + 2])
  const part = (list) => doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(list)).setBuffer(doc.getRoot().listBuffers()[0])
  node.getParentNode().addChild(doc.createNode('round').setMatrix(node.getMatrix()).setMesh(doc.createMesh().addPrimitive(prim.clone().setIndices(part(spin)))))
  prim.setIndices(part(still))
}

/** Black and steel blue become copper paint and gloss black. Lamps become pure white and pure red, which the game lights. */
async function repaint(m) {
  const read = async (t) => (await sharp(t.getImage()).removeAlpha().resize(2048, 2048, { kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true }))
  const { data: c, info } = await read(m.getBaseColorTexture())
  const { data: r } = await read(m.getMetallicRoughnessTexture())
  const inside = (u, v) =>
    (v < 0.625 && u < 0.73 && !(u < 0.13 && v > 0.1) && !(u > 0.62 && v > 0.12) && !(v < 0.035) && !(Math.abs(u - 0.363) < 0.055 && v < 0.21)) || // both flanks, tank and tail
    (u < 0.21 && v > 0.62 && v < 0.92) || // nose
    (u > 0.46 && u < 0.655 && v > 0.775 && v < 0.95) // mudguard
  for (let i = 0, p = 0; i < c.length; i += 3, p++) {
    const u = (p % info.width) / info.width
    const v = Math.floor(p / info.width) / info.height
    const [R, G, B] = [c[i], c[i + 1], c[i + 2]]
    const set = (rgb, rough, metal) => ([c[i], c[i + 1], c[i + 2], r[i + 1], r[i + 2]] = [...rgb, rough, metal])
    if (R > 90 && B > 80 && G < R * 0.6) set([255, 0, 0], 60, 0)
    else if (Math.min(R, G, B) > 150) set([255, 255, 255], 60, 0)
    else if (u > 0.23 && u < 0.29 && v > 0.55 && v < 0.625 && r[i + 2] > 128) set([9, 10, 12], 60, 60) // tail top, one flat pane
    else if (u > 0.5 && u < 0.56 && v > 0.55 && v < 0.625 && r[i + 2] > 128) set([9, 10, 12], 60, 60)
    else if (r[i + 2] > 128 && inside(u, v)) {
      const blue = B - R
      if (blue < 9 && (R < 45 || v < 0.33)) set([232, 104, 42], 70, 225)
      else set([9, 10, 12], 30, 60)
    }
  }
  const write = (buf) => sharp(buf, { raw: { width: info.width, height: info.height, channels: 3 } }).blur(1).png().toBuffer()
  m.getBaseColorTexture().setImage(await write(c)).setMimeType('image/png')
  m.getMetallicRoughnessTexture().setImage(await write(r)).setMimeType('image/png')
}

// ---- Helmet: just the shape, in head-sized metres; the game paints it ----
if (helmetFile) {
  const doc = await io.read(helmetFile)
  const K = 0.29
  for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(null).setMetallicRoughnessTexture(null).setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setName('helmet')
  for (const n of doc.getRoot().listNodes()) if (/Pattern|Stripe|Light/.test(n.getName())) n.setMesh(null)
  regroup(doc, (n) => [/visor|glass/i.test(n.getName()) ? 'visor' : 'shell', [0, 0, 0]], [K, 0, 0, 0, 0, K, 0, 0, 0, 0, K, 0, 0, 0, 0, 1])
  await save(doc, 'helmet', { slim: () => [0.3, 0.001] })
}

// ---- Traffic: one piece each, no plates or badges, cabins painted shut; a handful of finishes shared by all ----
{
  const LONG = { sedan: 4.6, suv: 4.5, van: 4.9, truck: 6.8 }
  const FINISH = [
    [/plate|badge/i, null], [/void|interior|Material_31/i, null], [/rim$|_rim/i, 'dark'], [/glass$|glass_clean/i, 'glass'], [/light/i, 'lamp'], [/body/i, 'paint'],
    [/bottom/i, 'trim'], [/^material$|rimstock/i, 'metal'], [/^/, 'dark'],
  ]
  for (const [i, name] of Object.keys(LONG).entries()) {
    if (!trafficFiles[i]) continue
    const doc = await io.read(trafficFiles[i])
    const { min, max } = getBounds(doc.getRoot().listScenes()[0])
    const finishes = new Map()
    for (const n of doc.getRoot().listNodes()) {
      if (!n.getMesh()) continue
      for (const p of n.getMesh().listPrimitives()) {
        const m = p.getMaterial()
        const finish = /LIGHTS_GLASS/.test(m.getName()) ? null : FINISH.find(([test]) => test.test(m.getName()))[1]
        if (!finish) {
          n.setMesh(null)
          break
        }
        if (!finishes.has(finish)) finishes.set(finish, m.clone().setName(finish).setMetallicRoughnessTexture(null).setNormalTexture(null).setOcclusionTexture(null).setBaseColorTexture(/trim|lamp/.test(finish) ? m.getBaseColorTexture() : null).setAlphaMode('OPAQUE').setBaseColorFactor([1, 1, 1, 1]))
        p.setMaterial(finishes.get(finish))
        if (!/trim|lamp/.test(finish)) p.setAttribute('TEXCOORD_0', null)
      }
    }
    // They face -X; the game wants -Z, wheels on the ground, middle at the origin.
    const k = LONG[name] / (max[0] - min[0])
    const fit = [0, 0, k, 0, 0, k, 0, 0, -k, 0, 0, 0, (k * (min[2] + max[2])) / 2, -k * min[1], (-k * (min[0] + max[0])) / 2, 1]
    regroup(doc, () => [name, [0, 0, 0]], fit)
    await save(doc, name, { slim: (f) => (f === 'paint' || f === 'glass' ? [0.7, 0.002] : f === 'lamp' ? [1, 0] : [0.4, 0.006]), texture: 512, quality: 75 })
  }
}
