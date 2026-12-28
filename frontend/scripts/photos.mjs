// Takes the landing page's photographs inside the game and writes them to src/photos as WebP.
//   bun run dev, then: node scripts/photos.mjs [name…] [--draft]
// Each picture averages many exposures. Moving the world between them gives motion blur, moving the
// lens gives depth of field, as in a real tracking shot. Positions are [s, d, up] in track metres on the race road.
// CHROME=/path/to/chromium uses another browser: headless Chrome 159 closes itself after half a minute.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { SHOTS } from './shots.mjs'

const args = process.argv.slice(2)
const draft = args.includes('--draft')
const out = args.find((a) => a.startsWith('--out='))?.slice(6) ?? new URL('../src/photos/', import.meta.url).pathname
const names = args.filter((a) => !a.startsWith('--'))
const url = process.env.URL ?? 'http://localhost:5174/'

const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
page.on('console', (m) => m.type() === 'error' && console.log('[error]', m.text().slice(0, 400)))
await page.goto(url)
await page.waitForFunction(() => window.game && document.body.dataset.state === 'landing', null, { timeout: 60000 })

await page.evaluate(async () => {
  // The game's own, and not modules loaded here: after an edit Vite serves those afresh, with a road of their own.
  const { THREE, models, rig, scene, renderer, U, at, place, newVehicle, RIDES } = game
  game.paused = true
  const v3 = (p) => new THREE.Vector3(...place(...p))
  const extra = new THREE.Group()
  scene.add(extra)

  // Softboxes for the paint to reflect: a long strip overhead and a dim wall each side.
  const box = new THREE.Scene()
  const panel = (w, h, x, y, z, c, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    box.add(m)
  }
  box.background = new THREE.Color(0x020306)
  panel(1.6, 14, 0, 6, 0, 0xe8eeff, 7)
  panel(0.5, 14, -7, 3.2, 0, 0xcfdcff, 5)
  panel(0.5, 14, 7, 3.2, 0, 0xcfdcff, 5)
  panel(9, 0.7, 0, 1.6, -9, 0xdfe8ff, 4)
  panel(9, 0.7, 0, 1.6, 9, 0xffc9a0, 2)
  const pm = new THREE.PMREMGenerator(renderer)
  const studio = pm.fromScene(box, 0.012).texture
  const night = new Map()
  for (const m of Object.values(models)) m.group.traverse((o) => o.material?.envMap && night.set(o.material, [o.material.envMap, o.material.envMapIntensity]))

  const pose = (id, o, dt) => {
    if (o) o = { ...o, flat: studioShot }
    const m = models[id]
    m.group.visible = !!o
    if (!o) return
    m.park?.(!!o.park)
    const v = newVehicle(o.s, o.d, RIDES[id])
    Object.assign(v, { h: v.h + (o.turn ?? 0), speed: o.speed ?? 0, yaw: o.yaw ?? 0, angle: o.steer ? o.steer * 0.1 : 0, lean: o.lean ?? 0, accel: 0 })
    const c = o.flat ? { ...at(o.s), slope: 0 } : at(o.s)
    v.y = o.up ?? 0
    m.update(v, !!o.brake, dt, id === (o.lead ?? 'car'))
    // Sit flat on the slope whichever way it faces.
    const turn = (axis, a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis), a)
    m.group.quaternion.copy(turn([0, 1, 0], -c.h)).multiply(turn([1, 0, 0], Math.atan(c.slope))).multiply(turn([0, 1, 0], -(o.turn ?? 0)))
    if (o.flat) m.group.traverse((x) => x.isSprite && (x.material.opacity *= 0.25)) // no night air in a studio
  }
  const move = (o, tau) => o && { ...o, s: o.s + (o.speed ?? 0) * Math.cos(o.turn ?? 0) * tau }

  let studioShot = false
  const base = { exposure: renderer.toneMappingExposure, fog: scene.fog.density }
  window.setup = (q) => {
    studioShot = !!q.studio
    game.worlds.use(q.course ?? 'coast')
    game.daylight.set(q.hour ?? null, 9)
    U.uRain.value = q.rain ?? 0
    game.rain.visible = !!q.rain
    extra.clear()
    renderer.toneMappingExposure = base.exposure * (q.exposure ?? 1)
    if (q.hour === undefined) scene.fog.density = base.fog * (q.fog ?? 1)
    if (game.gates) game.gates.group.visible = q.gate !== undefined
    for (const o of scene.children) if (o.isPoints) o.visible = !q.studio // drifting dust
    for (const [m, [map, power]] of night) Object.assign(m, { envMap: q.softbox ? studio : map, envMapIntensity: power * (q.softbox ?? 1) })
    for (const l of q.lights ?? []) {
      const s = new THREE.SpotLight(l.color ?? 0xffffff, l.power ?? 300, l.far ?? 60, l.angle ?? 0.7, 1, 1.2)
      s.position.copy(v3(l.at))
      s.target.position.copy(v3(l.to))
      extra.add(s, s.target)
    }
    // Long-exposure light trails along the road.
    for (const t of q.trails ?? []) {
      const pts = []
      for (let s = t.from; s <= t.to; s += 4) pts.push(v3([s, t.d, t.up ?? 0.7]))
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, t.r ?? 0.12, 5)
      extra.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(t.color).multiplyScalar(t.power ?? 3), fog: false })))
    }
    for (const o of scene.children) if (o.isDirectionalLight) o.visible = !q.studio
    if (q.studio) {
      scene.fog.density = 0.055
      for (const o of scene.children) if (o !== extra && !o.isLight && !Object.values(models).some((m) => m.group === o)) (o.was = o.visible), (o.visible = false)
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: 0.3, metalness: 0.4, envMap: studio, envMapIntensity: 0.12, transparent: true, opacity: 0.9 }))
      const car = q.car ?? q.bike
      floor.position.copy(v3([car.s, 0, 0]))
      extra.add(floor)
      scene.background = new THREE.Color(q.studio)
      scene.fog.color.set(q.studio)
    }
    for (const id of ['car', 'bike']) for (let i = 0; i < 80; i++) pose(id, q[id] && { ...q[id], lead: q.lead }, 1 / 60)
    if (q.studio) reflect(q)
  }
  /** The floor is a dark mirror: an upside-down copy seen through it. */
  const reflect = (q) => {
    const g = models[q.car ? 'car' : 'bike'].group
    const copy = g.clone(true)
    copy.scale.y = -1
    copy.traverse((o) => (o.isSprite || o.material?.depthWrite === false) && (o.visible = false))
    extra.add(copy)
  }
  window.expose = (q, tau, lens) => {
    for (const id of ['car', 'bike']) pose(id, move(q[id] && { ...q[id], lead: q.lead }, tau), q.dt ?? 0)
    if (q.car || q.bike) game.aimHeadlights(models[q.lead ?? (q.car ? 'car' : 'bike')], q.haze ?? 0.3, q.beam ?? 1)
    if (q.gate !== undefined) game.gates.update(q.gate, 1 / 60)
    U.uTime.value = (q.time ?? 10) + tau
    const f = (q.follow ?? 0) * tau
    const cam = v3([q.cam[0] + f, q.cam[1], q.cam[2]])
    const look = v3([q.look[0] + f, q.look[1], q.look[2]])
    const dir = look.clone().sub(cam)
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize()
    const up = new THREE.Vector3().crossVectors(right, dir).normalize()
    // Shift the lens and aim it so the focus point stays put.
    const focus = cam.clone().addScaledVector(dir.clone().normalize(), q.focus ?? dir.length())
    cam.addScaledVector(right, lens[0]).addScaledVector(up, lens[1])
    const c = rig.camera
    const swing = focus.clone().sub(cam).normalize().sub(focus.clone().sub(cam.clone().addScaledVector(right, -lens[0]).addScaledVector(up, -lens[1])).normalize())
    c.position.copy(cam)
    c.up.set(0, 1, 0)
    c.lookAt(cam.clone().add(dir.normalize()).add(swing))
    if (q.tilt) c.rotateZ(q.tilt)
    c.fov = q.fov ?? 40
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    game.aimSky(c, game.sky)
    game.ocean.position.set(c.position.x, 0, c.position.z)
    game.worlds.follow(c.position, Infinity) // the game hides far scenery, and the last picture may have been taken elsewhere
    game.look.uSpeed.value = 0
    game.render()
  }
  /** Average n exposures in linear light, then return WebP data URLs at each width. */
  window.develop = (q, n, widths, quality) => {
    const src = renderer.domElement
    const w = src.width
    const h = src.height
    const c = new OffscreenCanvas(w, h)
    const g = c.getContext('2d', { willReadFrequently: true })
    const sum = new Float32Array(w * h * 3)
    const toLinear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2)
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt((i + 0.5) / n) * (q.aperture ?? 0)
      const a = i * 2.39996
      const tau = n > 1 ? (((i * 0.618034) % 1) - 0.5) * (q.shutter ?? 0) : 0
      expose(q, tau, [Math.cos(a) * r, Math.sin(a) * r])
      g.drawImage(src, 0, 0)
      const d = g.getImageData(0, 0, w, h).data
      for (let p = 0, k = 0; p < d.length; p += 4) (sum[k++] += toLinear[d[p]]), (sum[k++] += toLinear[d[p + 1]]), (sum[k++] += toLinear[d[p + 2]])
    }
    const img = g.createImageData(w, h)
    for (let p = 0, k = 0; p < img.data.length; p += 4, k += 3) {
      const grain = (Math.random() - 0.5) * 3 // hides banding in the dark skies
      for (let j = 0; j < 3; j++) img.data[p + j] = (sum[k + j] / n) ** (1 / 2.2) * 255 + grain
      img.data[p + 3] = 255
    }
    g.putImageData(img, 0, 0)
    return Promise.all(widths.map(async (wide) => {
      const o = new OffscreenCanvas(wide, Math.round((wide * h) / w))
      const og = o.getContext('2d')
      og.imageSmoothingQuality = 'high'
      og.drawImage(c, 0, 0, o.width, o.height)
      const blob = await o.convertToBlob({ type: 'image/webp', quality })
      return new Promise((done) => { const f = new FileReader(); f.onload = () => done(f.result); f.readAsDataURL(blob) })
    }))
  }
})

for (const [name, q] of Object.entries(SHOTS)) {
  if (names.length && !names.includes(name)) continue
  const t = Date.now()
  const [w, h] = q.size
  const k = draft ? 0.45 : 1.25
  await page.setViewportSize({ width: Math.round(w * k), height: Math.round(h * k) })
  await page.waitForTimeout(80)
  await page.evaluate((q) => setup(q), q)
  await page.evaluate((q) => expose(q, 0, [0, 0]), q)
  await page.waitForTimeout(120)
  const widths = draft ? [Math.round(w * 0.45)] : [w, Math.round(w / 2)]
  const files = await page.evaluate(([q, n, widths, quality]) => develop(q, n, widths, quality), [q, draft ? 10 : (q.samples ?? 48), widths, 0.9])
  files.forEach((data, i) => {
    const file = `${out}${name}${i ? '-small' : ''}.webp`
    const bytes = Buffer.from(data.split(',')[1], 'base64')
    writeFileSync(file, bytes)
    console.log(file.split('/').pop(), widths[i], `${Math.round(bytes.length / 1024)} KB`, `${((Date.now() - t) / 1000).toFixed(1)} s`)
  })
}
await browser.close()
