import * as THREE from 'three'
import './style.css'
import './landing.css'
import bikeUrl from './assets/bike.glb?url'
import carUrl from './assets/car.glb?url'
import helmetUrl from './assets/helmet.glb?url'
import sedanUrl from './assets/sedan.glb?url'
import suvUrl from './assets/suv.glb?url'
import truckUrl from './assets/truck.glb?url'
import vanUrl from './assets/van.glb?url'
import { autopilot, paceAt, paceNotes } from './game/autopilot'
import { CAREER, daily, dayOf, driveOf, hashOf, KINDS, same, scoreOf, scoreText, type Drive, type Event, type Kind, type Result } from './game/event'
import { cameBy, haunt, newGhost, newRecorder, pack, record, unpack, type Ghost } from './game/ghost'
import { clockText, newRace, newTrip, tickRace } from './game/race'
import { PAINTS, type Coat } from './game/paints'
import { RIDES, type RideId } from './game/rides'
import { tuned, type Style } from './game/styles'
import { baseOf, courseOf, COURSES, CRUISES, RACES, wayOf, type CourseId, type CruiseId } from './game/route'
import { backwards, countStars, GOALS, newFeats, note, starsFor, toGo } from './game/score'
import { at, LENGTH, place, road } from './game/track'
import { clearLane, CROWDS, layCells, LEVELS, newRivals, newTraffic, pickUp, placeOf, stepRivals, type Crowd, type Level, type Rival } from './game/traffic'
import { newVehicle, recover, stepVehicle, type Input } from './game/vehicle'
import { shower, sunHeight } from './game/weather'
import { buildBike } from './scene/bike-model'
import { buildCamera, VIEWS } from './scene/camera'
import { buildCar } from './scene/car-model'
import { buildCity } from './scene/city'
import { buildDaylight } from './scene/daylight'
import { buildBolt, buildFireworks, buildHeadlights, buildMotes, buildParticles, buildRain, buildSkids, buildTrails, buildUnderglow } from './scene/effects'
import { buildFilm, type Reel } from './scene/film'
import { buildSpirit } from './scene/ghost'
import { buildLife } from './scene/life'
import { buildOcean } from './scene/ocean'
import { loadPieces } from './scene/load'
import { buildOthers } from './scene/others'
import { reflections, type RideModel } from './scene/parts'
import { castSun, covered, initShared, U } from './scene/shared'
import { paintShops } from './scene/shops'
import { aimSky, buildSky, PX } from './scene/sky'
import { buildWorlds } from './scene/world'
import { buildAudio } from './ui/audio'
import { buildBinds } from './ui/binds'
import { $, buildHud, ordinal, press, type State } from './ui/hud'
import { buildPicture } from './scene/picture'
import { buildQuality, every, LADDERS, refreshOf } from './scene/quality'
import { buildStudio } from './scene/studio'
import { boundTo, buildInput, keyOf, rumble } from './ui/input'
import { buildTilt } from './ui/tilt'
import { addStars, allStars, buildLanding, getBest, getGhost, getPaint, getPlate, getStars, getStyle, keepLongest, setBest, setGhost, took, type Card } from './ui/landing'
import { careerAfter, droveToday, getCareer, getScore, getStreak, kept, logged, newStickers, setScore, store } from './ui/progress'
import { buildTags } from './ui/tags'
import { STATIONS, type Station } from './ui/tracks'
import { isNew, keyFor, learnt, ROOKIE } from './ui/tips'

const phone = matchMedia('(pointer: coarse)').matches
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
if (phone) document.body.classList.add('touch')

// First, so the page can be read and scrolled while the 3D world is still being built.
/**
 * Nothing in 3D is made before there is a reason to: a ride has been chosen, or painted in the garage, or the computer is fast
 * enough for the film behind the landing page. Making it takes an ordinary laptop some seconds, and done as the page opened, for
 * everybody, it froze under the hands of whoever was only looking round.
 */
let want = () => {}
const wanted = new Promise<void>((go) => (want = go))
/** Lets the page answer between two pieces of work. */
const breathe = () => new Promise<void>((go) => setTimeout(go))
/** How far the 3D has come, 0 to 1, for the bar under "Bringing your ride round". It only ever moves forward, until 0 begins another wait. */
let came = 0
const come = (share: number) => $('#wait').style.setProperty('--come', (came = share && Math.max(came, share)).toFixed(3))
let painted: (id: RideId, coat: Coat) => void = () => want() // until there is something to paint
let styled: (id: RideId, style: Style) => void = () => want()
const landing = buildLanding((id, coat) => painted(id, coat), () => sign(), (id, style) => styled(id, style))
buildBinds()

// ---- What can be set on the landing page ------------------------------------------------
// Kept and shown here, because the page is there long before any 3D is. What each does to the road stands further down, and starts from what was kept.

const LEVEL = kept('cruising.rivals', Object.keys(LEVELS) as Level[], 'normal')
/** The light a race is driven in, if not its own: the hours of the day (weather.ts) at its start and at its finish, null for night. */
const LIGHTS: Record<string, [number, number] | null | undefined> = { built: undefined, sunrise: [205, 262], day: [330, 392], sunset: [458, 516], night: null }
const LIGHT = kept('cruising.light', Object.keys(LIGHTS), 'built')
/** A relaxed clock still counts, but never ends the race: for whoever would rather finish than be hurried. */
const CLOCK = kept('cruising.clock', ['racing', 'relaxed'], 'racing')
/** The hours an endless drive can set out at, as seconds into its day (weather.ts). */
const HOURS = { night: 0, sunrise: 212, day: 340, sunset: 468 }
const HOUR = kept('cruising.hour', Object.keys(HOURS) as (keyof typeof HOURS)[], 'night')
const SKY = kept('cruising.weather', ['auto', 'dry', 'rain'], 'auto')
const CROWD = kept('cruising.traffic', Object.keys(CROWDS) as Crowd[], 'off')
/** Has every button marked data-<what> do its thing with the value it carries. */
function onPress(what: string, act: (value: string) => void) {
  for (const b of document.querySelectorAll<HTMLElement>(`[data-${what}]`)) b.addEventListener('click', () => act(b.dataset[what]!))
}
for (const [what, { get, set }] of Object.entries({ level: LEVEL, light: LIGHT, clock: CLOCK, hour: HOUR, sky: SKY, crowd: CROWD })) {
  press(what, get())
  onPress(what, (to) => {
    set(to as never)
    press(what, to)
  })
}

// ---- Tilting to steer, on phones only ---------------------------------------------------------

const TILT = 'cruising.tilt'
const tilt = buildTilt($('#tilt'), (on) => {
  document.body.classList.toggle('tilt', on)
  press('steer', on ? 'tilt' : 'buttons')
})
let tilting = phone
try {
  tilting &&= localStorage.getItem(TILT) !== 'off'
} catch {} // private windows may refuse
$('#steering').hidden = !phone
press('steer', 'buttons')
onPress('steer', async (how) => {
  tilting = how === 'tilt'
  tilt.listen(false)
  if (tilting && (!tilt.asks() || (await tilt.ask()))) tilt.listen(true)
  try {
    localStorage.setItem(TILT, tilting ? 'on' : 'off')
  } catch {}
  // A phone without the sensor, or one that was told no, says nothing at all.
  if (tilting) setTimeout(() => tilting && !document.body.classList.contains('tilt') && ($('#steering span').textContent = 'This phone won’t share its tilt'), 1000)
})
// An iPhone shares its tilt only after asking, and so does Chrome by now. It may be asked only from a tap: the one that starts a drive, so this has to listen before any 3D is there.
addEventListener('click', (e) => {
  if (!tilting || !tilt.asks()) return
  const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#car"], a[href^="#bike"]')
  if (!link && !(e.target as Element).closest('.again, #resume')) return
  if (link) e.preventDefault() // the drive waits for the answer
  void tilt.ask().then((yes) => {
    if (link) location.hash = link.hash
    else if (yes) tilt.listen(true)
  })
}, true)

// A ride chosen before everything has arrived starts as soon as it has; until then, say so.
const wait = () => {
  const chosen = driveOf(location.hash)
  for (const c of ['waiting', 'dark']) document.body.classList.toggle(c, !!chosen)
  if (!chosen) return
  brief(chosen)
  want()
}
/** What shows while a ride is on its way: a photograph of the road, what counts there, and how to drive (the keys are drawn in ui/binds.ts). */
function brief({ ride, event, cruise }: Drive) {
  document.body.dataset.ride = ride
  document.body.classList.remove('ready')
  document.body.classList.toggle('first', isNew('brief'))
  $('#wait-name').textContent = event ? COURSES[event.course].name : CRUISES[cruise].name
  $('#wait-says').textContent = event ? KINDS[event.kind].brief : `${CRUISES[cruise].says} No clock, no finish line.`
  // The page has the pictures already. A road's shows one of the two rides; for the other there is the ride's own.
  const road = event?.course.split('-')[0]
  const theirs = road && (road === 'storm' || road === 'express') === (ride === 'bike')
  const { src, srcset } = $<HTMLImageElement>(`#landing img[src*="${theirs ? `race-${road}` : `ride-${ride}`}"]`)
  Object.assign($('#wait img'), { srcset, src })
}
/** The first time, that page stays until they say so: on a fast computer it was gone before anybody could read it. The key for the gas will do as well. */
const read = () => new Promise<void>((go) => {
  const over = new AbortController()
  const { signal } = over
  const done = () => {
    over.abort()
    go()
  }
  const drive = () => {
    learnt('brief')
    done()
  }
  document.body.classList.add('ready')
  $('#drive').focus({ preventScroll: true })
  $('#drive').addEventListener('click', drive, { signal })
  addEventListener('hashchange', done, { signal }) // they went back
  addEventListener('keydown', (e) => {
    const gas = boundTo(e.code)?.control === 'gas'
    if (gas || e.repeat) e.preventDefault() // the key that chose the ride may still be down
    if (gas && !e.repeat) drive()
  }, { signal })
})
wait()
addEventListener('hashchange', wait)

// ---- Renderer and scene -----------------------------------------------------------------

const canvas = $<HTMLCanvasElement>('#view')
const renderer = (() => {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  } catch (e) {
    // The page still reads well without 3D, but the ride buttons can't work, so say so.
    document.body.dataset.state = 'landing'
    document.body.classList.add('no-3d')
    landing.open(location.hash)
    throw e
  }
})()
// Nobody is asked who they are any more, and nothing about them is kept or sent. A name from before goes too.
try {
  localStorage.removeItem('cruising.driver')
} catch {}
/** What stands on the number plates. */
let sign = () => {} // until there are plates
const chip = (() => {
  try {
    const gl = renderer.getContext()
    const named = gl.getExtension('WEBGL_debug_renderer_info')
    return named ? String(gl.getParameter(named.UNMASKED_RENDERER_WEBGL)) : 'chip not named'
  } catch {
    return 'chip not named'
  }
})()
/**
 * What kind of graphics this is, as far as its name tells: a phone's or a laptop's built-in chip is weak, a games card or an
 * Apple M chip strong, and a browser that hides the name is taken for something in between. The first people to try the game
 * on ordinary laptops found it lagging: it had set out with everything on, as on the computer it was made on.
 */
const weak = phone || /Intel|UHD|Iris|HD Graphics|Radeon\(TM\)|Vega|Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Basic Render/i.test(chip)
const strong = !weak && /Apple|NVIDIA|GeForce|RTX|GTX|Radeon RX|Radeon Pro|\bArc\b/i.test(chip)
// Some browsers draw 3D with the processor, because their hardware acceleration is off. No game can be made light enough for that, so say what helps.
document.body.classList.toggle('no-chip', /SwiftShader|llvmpipe|Basic Render/i.test(chip))

/**
 * ?stats in the address shows what this device makes of the game: frames a second, the worst frame of the last second, the
 * size the picture is drawn at and the graphics chip. For somebody with a slow phone to send a picture of.
 */
const stats = /[?&]stats\b/.test(location.search) ? document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'stats' })) : null
if (stats) stats.textContent = `no 3D yet: it is made when a ride is chosen\n${weak ? 'weak chip' : strong ? 'strong chip' : 'chip unknown'}\n${chip}`

/** Photographs in the landing page's windows in place of the film: for everyone but the fast. */
const STILLS = 'cruising.stills'
let stills = false
function standStill() {
  stills = true
  document.body.classList.add('still')
}
if (!strong || store.get(STILLS)) standStill()
if (!stills) addEventListener('load', () => (window.requestIdleCallback ?? setTimeout)(() => want())) // the page itself comes first
await wanted
const files = Promise.all([carUrl, bikeUrl, helmetUrl].map(loadPieces))
renderer.toneMapping = THREE.ACESFilmicToneMapping
const EXPOSURE = 1.12
renderer.toneMappingExposure = EXPOSURE
// A phone or a weak laptop goes without cast shadows: each light that casts them draws the whole scene once more, every frame.
renderer.shadowMap.enabled = !weak
renderer.shadowMap.type = THREE.PCFShadowMap

await initShared(weak, breathe)
come(0.1)
await breathe()
const scene = new THREE.Scene()
const sky = buildSky()
const ocean = buildOcean()
const studio = reflections(renderer)
const mirror = studio.map
const daylight = buildDaylight(scene, studio, 2048)
daylight.set(null, 0)
const [carPieces, bikePieces, helmetPieces] = await files.catch((e) => {
  document.body.dataset.state = 'landing'
  document.body.classList.add('no-rides')
  landing.open(location.hash)
  throw e
})
await document.fonts.load('700 20px "Saira Extra Condensed"').catch(() => {}) // or the signs are painted in Arial
come(0.2)
await breathe()
U.uShops.value = paintShops(weak)
await breathe()
const models: Record<RideId, RideModel> = { car: buildCar(mirror, carPieces, getPaint('car'), true), bike: buildBike(mirror, bikePieces, helmetPieces, getPaint('bike'), true) }
/** The body each ride wears: its parts, and what they do to the drive. */
const styles: Record<RideId, Style> = { car: getStyle('car'), bike: getStyle('bike') }
for (const id of ['car', 'bike'] as const) models[id].dress(styles[id].id)
sign = () => {
  for (const id of ['car', 'bike'] as const) {
    models[id].sign(getPlate() || 'Cruising')
    room?.sign(id, getPlate() || 'Cruising')
  }
  stale = true
}
come(0.3)
await breathe()
const city = buildCity(weak ? 6000 : 11000)
const worlds = buildWorlds(scene, city, !stills, breathe)
{
  // Where there is no film, the first road made is the one that is wanted.
  const first = driveOf(location.hash)
  await worlds.use(stills && first ? (first.event?.course ?? first.cruise) : 'coast')
}
come(0.45)
await breathe()
let others = buildOthers(mirror, []) // see bringTraffic()
const motes = buildMotes()
const rain = buildRain()
const bolt = buildBolt()
const fireworks = buildFireworks(PX)
const life = buildLife(weak)
scene.add(sky, ocean, city, models.car.group, models.bike.group, others.group, motes, rain, bolt, fireworks, life.group)
const aimHeadlights = buildHeadlights(!weak)
/** Cars and bikes are drawn before anything else: they stand in front of it all (see scene3d() in picture.ts). */
const inFront = (m: RideModel) => m.group.traverse((o) => o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent && !o.renderOrder && (o.renderOrder = -1))
for (const m of Object.values(models)) {
  m.group.traverse((o) => o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent && castSun(o))
  inFront(m)
  aimHeadlights.fit(m)
}

/** The other racers, on the same kind of ride in their own colours, with their names on the plates. Built for the first race with each. */
const FIELD = phone ? 3 : 4
const field: Partial<Record<RideId, RideModel[]>> = {}
function rivalModels(id: RideId) {
  return (field[id] ??= newRivals(id, 0, FIELD).map(({ name, paint: [color, second] }) => {
    const coat = { color, second }
    const model = id === 'car' ? buildCar(mirror, carPieces, coat) : buildBike(mirror, bikePieces, helmetPieces, coat)
    model.sign(name)
    inFront(model)
    aimHeadlights.fit(model)
    scene.add(model.group)
    return model
  }))
}

/** Your best run, driving beside you. Built for the first race that has one. */
const spirits: Partial<Record<RideId, { model: RideModel; seen: { value: number } }>> = {}
function spirit(id: RideId) {
  if (spirits[id]) return spirits[id]
  const model = id === 'car' ? buildCar(mirror, carPieces, { color: 0 }) : buildBike(mirror, bikePieces, helmetPieces, { color: 0 })
  scene.add(model.group)
  return (spirits[id] = { model, seen: buildSpirit(model) })
}

const trails = buildTrails(scene)
const skids = buildSkids(scene)
const underglow = buildUnderglow()
const particles = buildParticles(scene, PX)
const rig = buildCamera(calm)
const film = buildFilm(rig.camera, models, calm)

const picture = buildPicture(renderer, phone, weak)
const { view, look } = picture

function render(what: THREE.Scene = scene, camera = rig.camera) {
  picture.draw(what, camera)
}

/**
 * Builds every shader ahead of time, then draws once so shadows and textures are ready too. Three builds a different shader
 * for the screen than for a buffer, so it has to be told where the scene really goes, or all of this work is thrown away.
 */
async function warmUp() {
  renderer.setRenderTarget(view)
  const built = renderer.compileAsync(scene, rig.camera)
  renderer.setRenderTarget(null)
  // Most of the wait on a slow computer, so show how far it is.
  const all = renderer.info.programs! as unknown as { isReady(): boolean }[]
  const tell = setInterval(() => come(0.5 + (0.5 * all.filter((p) => p.isReady()).length) / all.length), 150)
  await built
  clearInterval(tell)
  render()
}

/** Sharp gives up the quick beat before the picture goes soft, smooth the other way round (scene/quality.ts). */
const PICTURE = kept('cruising.picture', ['sharp', 'smooth'], 'sharp')
/** On battery: no smoothing of edges. */
let saver = false
/** The best rung to begin at. Smoothing every pixel's edges more than doubles the cost: not on a dense screen, where it is not missed, nor on battery or a weak chip. */
const floor = () => +(saver || weak || devicePixelRatio >= 1.5)
const quality = buildQuality(LADDERS[PICTURE.get()], floor())
/** Something changed that a picture standing still has to show. */
let stale = true
function resize() {
  const w = innerWidth
  const h = innerHeight
  const { part, samples } = quality.rung
  const scale = Math.min(devicePixelRatio, 2, Math.sqrt((phone ? 1.3e6 : 6e6) / (w * h))) * part
  stale = true
  picture.spare(part <= 0.6)
  renderer.setPixelRatio(scale)
  renderer.setSize(w, h, false)
  picture.size(Math.floor(w * scale), Math.floor(h * scale), samples)
  rig.camera.aspect = w / h
  rig.camera.updateProjectionMatrix()
  PX.value = (h * scale) / 1000
}
addEventListener('resize', resize)
resize()

/** How long this computer takes over one picture as things stand, in ms: drawn for nothing, and waited for. quickly: while driving, when nobody may notice. */
function cost(quickly = false) {
  if (!quickly) resize()
  const gl = renderer.getContext()
  const one = new Uint8Array(4)
  const take = (n: number) => {
    const t = performance.now()
    for (let i = 0; i < n; i++) render()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one) // answers only when all of it is drawn
    return (performance.now() - t) / n
  }
  if (quickly) {
    take(0) // what is still being drawn
    return take(1)
  }
  take(1) // the first at this size also makes its buffers
  const once = take(1)
  return once > 30 ? once : take(4)
}
/** The screen's own refresh, ms (see listen()). */
let refresh = 1000 / 60
const beat = (quick: boolean) => every(quick, refresh) * refresh
/** Finds what this computer can keep up with, while nobody is looking. */
const fit = () => quality.fit(cost, beat)

// ---- Game -------------------------------------------------------------------------------

const hud = buildHud()
const tags = buildTags($('#tags'), $('#tail'))
const audio = buildAudio(hud.song)
hud.music(audio.musicOn())
const input = buildInput($('#touch'), () => state === 'race' || state === 'countdown', (button) => (button === 'pause' ? setPaused(!paused) : turnView()))
const COUNT = 0.62 // seconds per number
/** Their own songs, while they play. */
let own: { title: string; by: string; url: string }[] = []
/** The photo mode is open (see below). */
let photo = false

let state: State = 'loading'
let paused = false
let rideId: RideId = 'car'
let mode: 'timed' | 'endless' = 'timed'
let course: CourseId = 'coast' // which race
let kind: Kind = 'race' // and what it is driven for
let cruise: CruiseId = 'endless' // which road an endless drive is on
let slid = 0 // metres of drift in this run
let passed = 0 // cars left behind
let wrecks = 0
let turned = 0 // which ways the wheel has been turned on this drive: 1 left, 2 right
/** Driven since the logbook was last written. */
const ran = { metres: 0, seconds: 0 }
/** A sprint's best run is not the whole road's. */
const tagOf = (kind: Kind) => (kind === 'sprint' ? '.sprint' : '')
let car = newVehicle(road.start) // the one being driven
let race = newRace()
let trip = newTrip()
let traffic = newTraffic()
let rivals: Rival[] = []
let tape = newRecorder()
let ghost: { run: Ghost; v: typeof car; seconds: number; there: boolean } | null = null
let cells = layCells()
const taken = new Map<number, number>()
let chain = 0 // near misses, drifts and jumps one after another
let since = 99 // seconds since the last
let rubbed = -9 // when a rival last leant on us
let ring = 1 // the shock of nitro lighting, 0 to 1
let building = false
let clock = 0 // seconds in the current state
let counted = 0
let slow = 1
let lastSecond = 0
let feats = newFeats()
let burns = 0 // how often nitro was lit
let lost = 0 // seconds it has faced back along the road
let flash = 0 // lightning, dying away from 1
let again = false // most strikes flicker once more

function enter(next: State) {
  if (next === 'race') input.go()
  state = next
  clock = 0
  hud.state(next)
}

function reset() {
  const driving = state !== 'landing'
  car = newVehicle(road.start, 2.1, tuned(rideId, styles[rideId]), driving && mode === 'endless' ? 17 : 0) // a cruise has no start line: it is rolling already
  race = newRace(driving && mode === 'timed' ? KINDS[kind].endsAt : undefined)
  feats = newFeats()
  burns = lost = slid = passed = wrecks = turned = 0
  life.reset(car.s)
  trip = newTrip()
  traffic = newTraffic()
  cells = layCells()
  taken.clear()
  worlds.cells?.reset()
  const racing = driving && mode === 'timed'
  const who = KINDS[kind].rivals
  rivals = racing && who !== 'none' ? newRivals(rideId, road.start, FIELD, KINDS[kind].level ?? level, who === 'one') : []
  if (racing) hud.course(rivals.map((r) => r.mark))
  for (const [id, all] of Object.entries(field)) all.forEach((m, i) => (m.group.visible = racing && id === rideId && i < rivals.length))
  others.update([])
  tape = newRecorder()
  const run = racing && KINDS[kind].ghost ? unpack(getGhost(rideId, course, tagOf(kind))) : null
  ghost = run && { run, v: newGhost(RIDES[rideId]), seconds: 0, there: true }
  for (const s of Object.values(spirits)) s.model.group.visible = false
  if (ghost) spirit(rideId).model.group.visible = true
  chain = 0
  ring = 1
  worlds.gates?.reset()
  hud.live('')
  hud.tip('')
  hud.wrong(false)
  trails.clear()
  skids.clear()
  fireworks.clear()
  rig.snap(car)
  slow = 1
  counted = 0
}

// ---- Moving between the landing page and a race -------------------------------------------
// The address says where you are: #car and #bike are the first race, #car-pass and #car-storm the others, #car-endless just
// drives, and anything else is the landing page.

/** Fade out, change scene, fade in. The last request wins. */
let pending: (() => void | Promise<void>) | null = null
let lit = 0 // when the last fade is over: nothing moves in the dark
function cut(change: () => void | Promise<void>) {
  const waiting = pending
  pending = change
  document.body.classList.add('dark')
  if (waiting) return
  setTimeout(async () => {
    // Another request may arrive while a road is being built.
    let now
    while ((now = pending) !== null) {
      await now()
      if (pending === now) pending = null
    }
    document.body.classList.remove('dark')
    lit = performance.now() + 330
  }, 330)
}

/** Write what has been driven into the logbook. */
function bank() {
  if (ran.metres < 1) return
  logged({ ...ran, top: feats.top, drift: feats.drift, air: feats.air, wheelie: feats.wheelie })
  ran.metres = ran.seconds = 0
  stick()
}
/** A sticker newly earned is said out loud, one at a time. */
function stick() {
  newStickers().forEach((s, i) => setTimeout(() => {
    hud.sticker(s.name)
    audio.cheer(3)
  }, 600 + i * 2600))
}

/** A drive: a race of some kind, or with no event the endless road. */
function start(id: RideId, event: Event | null, on: CruiseId = cruise) {
  setPaused(false)
  // Held sideways, an Android browser's own bars take a third of the height. (An iPhone has no such thing to ask for.)
  if (/Android/.test(navigator.userAgent)) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {})
  brief({ ride: id, event, cruise: on })
  if (isNew('brief')) document.body.classList.add('waiting') // straight over to that page: on a fast computer half a second of black came before it
  cut(async () => {
    document.body.classList.add('waiting')
    keepLongest(rideId, trip)
    bank()
    rideId = id
    mode = event ? 'timed' : 'endless'
    if (event) ({ course, kind } = event)
    else {
      ahead = HOURS[HOUR.get()]
      cruise = on
    }
    took(id, course)
    state = 'loading'
    building = true // nothing is drawn while the road is half made
    come(0.15)
    await breathe()
    document.body.dataset.ride = id
    document.body.dataset.mode = mode
    document.body.dataset.kind = event ? kind : ''
    if (crowd !== 'off' || (event && KINDS[kind].traffic)) await bringTraffic()
    await worlds.use(event ? course : cruise)
    for (const m of ['car', 'bike'] as const) models[m].group.visible = m === id
    models.bike.park!(false)
    if (worlds.gates) worlds.gates.group.visible = true
    canvas.style.opacity = ''
    others.group.visible = true
    if (tilting && !tilt.asks()) tilt.listen(true)
    if (event && KINDS[kind].rivals !== 'none') rivalModels(id)
    reset()
    U.uRain.value = raining()
    daylight.set(hour(), 9) // long enough that the paint mirrors the new sky at once
    come(0.5)
    // Get every shader ready behind the fade, or the first bend would stutter.
    draw(0)
    others.parade(car.s)
    worlds.follow(rig.camera.position, Infinity)
    rain.visible = bolt.visible = true
    await warmUp()
    draw(0) // only what is really in sight, to judge by
    fit()
    come(1)
    if (isNew('brief')) await read()
    building = false
    come(0)
    document.body.classList.remove('waiting')
    document.body.classList.add('live')
    $('#hello').textContent = 'Enjoy the road'
    enter(mode === 'endless' ? 'race' : 'countdown')
    if (away) setPaused(true) // they left while it was made ready
  })
}

async function goToLanding() {
  setPaused(false)
  if (document.fullscreenElement) void document.exitFullscreen()
  keepLongest(rideId, trip)
  bank()
  state = 'landing'
  tilt.listen(false)
  stayAwake(false)
  if (!stills) {
    building = true
    await worlds.use('coast')
    building = false
  }
  reset()
  others.group.visible = false
  underglow.removeFromParent()
  if (worlds.gates) worlds.gates.group.visible = false
  U.uPace.value.w = 0
  U.uRain.value = 0 // it eases, and the film would open with a second of rain
  film.rewind()
  enter('landing')
  landing.open(location.hash)
}

function route() {
  const drive = driveOf(location.hash)
  if (drive) start(drive.ride, drive.event, drive.cruise)
  else if (state !== 'landing' || pending)
    cut(async () => {
      await goToLanding()
      document.body.classList.remove('waiting') // the drive that put it up may never have begun
    })
}
addEventListener('hashchange', route)

const VIEW = 'cruising.view'
function turnView() {
  hud.call(`View: ${rig.turn()}`, 0)
  document.body.dataset.view = rig.view
  try {
    localStorage.setItem(VIEW, rig.view)
  } catch {} // private windows may refuse
}
try {
  const kept = VIEWS.find((v) => v === localStorage.getItem(VIEW))
  if (kept) rig.view = kept
} catch {}
document.body.dataset.view = rig.view

function save(on: boolean) {
  saver = on
  press('saver', on ? 'on' : 'off')
  regrade()
}
/** What the picture may cost has been changed by hand, or by pulling the plug. */
function regrade() {
  quality.use(LADDERS[PICTURE.get()], floor())
  if (paused) fit()
  else resize()
}
const SAVER = 'cruising.saver'
function chooseSaver(on: boolean) {
  save(on)
  try {
    localStorage.setItem(SAVER, saver ? 'on' : 'off')
  } catch {} // private windows may refuse; it still counts for this visit
  chosen = true
}
let chosen = false
try {
  const kept = localStorage.getItem(SAVER)
  chosen = !!kept
  save(kept ? kept === 'on' : phone)
} catch {
  save(phone)
}
// Until someone chooses, it follows the plug. Only Chrome and its relatives tell.
interface Battery extends EventTarget { charging: boolean }
void (navigator as Navigator & { getBattery?(): Promise<Battery> }).getBattery?.().then((battery) => {
  const follow = () => !chosen && save(!battery.charging)
  follow()
  battery.addEventListener('chargingchange', follow)
}, () => {})

// ---- How strongly it answers the steering ---------------------------------------------------------

const FEEL = { calm: 0.7, normal: 1, sharp: 1.4 }
const HANDLING = 'cruising.handling'
let feel: keyof typeof FEEL
function handle(how: keyof typeof FEEL) {
  feel = how
  press('feel', how)
}
handle('normal')
try {
  const kept = localStorage.getItem(HANDLING)
  if (kept && kept in FEEL) handle(kept as typeof feel)
} catch {} // private windows may refuse
onPress('feel', (how) => {
  handle(how as typeof feel)
  try {
    localStorage.setItem(HANDLING, how)
  } catch {}
})

// ---- How hard the rivals make it, and what an endless drive starts with ---------------------------------------

let level = LEVEL.get()
onPress('level', (to) => (level = to as Level))

let light = LIGHT.get()
onPress('light', (to) => {
  light = to
  if (mode === 'timed' && state !== 'landing') daylight.set(hour(), 9)
  stale = true
})
let relaxed = CLOCK.get() === 'relaxed'
document.body.classList.toggle('relaxed', relaxed)
onPress('clock', (to) => {
  relaxed = to === 'relaxed'
  document.body.classList.toggle('relaxed', relaxed)
})

/** How far the endless drive's clock is ahead of the time driven, and what the weather may do. */
let ahead = 0
let weather = SKY.get()
onPress('hour', (to) => {
  // On the road it becomes that hour at once.
  if (mode === 'endless' && state !== 'landing') {
    ahead = HOURS[to as keyof typeof HOURS] - trip.seconds
    daylight.set(hour(), 9)
  }
  stale = true
})
onPress('sky', (to) => {
  weather = to as typeof weather
  stale = true
})

// ---- The radio -----------------------------------------------------------------------------------------------

const RADIO = kept('cruising.radio', ['all', ...(Object.keys(STATIONS) as Station[])], 'all')
const songsOn = (station: 'all' | Station) => (station === 'all' ? undefined : STATIONS[station].songs)
press('radio', RADIO.get())
audio.from(songsOn(RADIO.get()))
onPress('radio', (to) => {
  const station = to as 'all' | Station
  RADIO.set(station)
  press('radio', station)
  own = []
  $('#own').textContent = 'Choose files'
  audio.play(songsOn(station))
  hud.music(true)
  hud.call(station === 'all' ? 'Radio: every station' : `Radio: ${STATIONS[station].name}`, 0)
})

// ---- Everyday traffic, for whoever wants it --------------------------------------------------------

let crowd = CROWD.get()
let coming: Promise<void> | null = null
let here = false // its cars have arrived
/** Fetched the first time it is wanted. Without a connection the road simply stays open. */
const bringTraffic = () =>
  (coming ??= Promise.all([sedanUrl, suvUrl, vanUrl, truckUrl].map(loadPieces)).then((pieces) => {
    scene.remove(others.group)
    others = buildOthers(mirror, pieces)
    scene.add(others.group)
    here = true
  }, () => {
    coming = null
  }))
onPress('crowd', (how) => {
  crowd = how as Crowd
  if (crowd === 'off') traffic.cars.length = 0
  else if (!here)
    void bringTraffic().then(() => {
      if (state !== 'race') return // on its way before a ride is chosen; the drive makes it ready
      // Get its shaders ready while the picture stands still.
      others.parade(car.s)
      renderer.setRenderTarget(view)
      void renderer.compileAsync(scene, rig.camera)
      renderer.setRenderTarget(null)
      others.update(traffic.cars)
    })
  others.update(traffic.cars)
  stale = true
})

// Steered by tilt, a phone may go untouched for minutes, and would put itself to sleep in the middle of a bend.
let lock: Promise<WakeLockSentinel | void> = Promise.resolve()
function stayAwake(on: boolean) {
  void lock.then((held) => held?.release())
  lock = (on && phone && navigator.wakeLock?.request('screen').catch(() => {})) || Promise.resolve()
}

function setPaused(on: boolean) {
  if (on && state !== 'race') return
  if (!on && photo) closePhoto()
  paused = on
  stayAwake(!on)
  stale = true
  if (on) {
    keepLongest(rideId, trip) // closing the page comes through here too
    bank()
  }
  document.body.classList.toggle('is-paused', on)
  $('#sofar').textContent = mode === 'endless' ? `${clockText(trip.seconds)} on the road, ${(trip.metres / 1000).toFixed(1)} km driven.` : ''
  if (on) $('#resume').focus({ preventScroll: true })
  else if (document.activeElement?.closest('.paused')) (document.activeElement as HTMLElement).blur()
}

// ---- Photo mode: the drive stands still, and the camera is theirs -------------------------------------------

/** Where the camera is, round the ride: which way from it, how high, how far, and the hour it is lit by. */
const shot = { turn: 0, rise: 0.2, far: 7, hour: 0 }
const aim = new THREE.Vector3()
function pose() {
  aim.copy(models[rideId].group.position)
  aim.y += 0.7
  const flat = Math.cos(shot.rise) * shot.far
  rig.camera.position.set(aim.x + Math.sin(shot.turn) * flat, aim.y + Math.sin(shot.rise) * shot.far, aim.z + Math.cos(shot.turn) * flat)
  rig.camera.up.set(0, 1, 0)
  rig.camera.lookAt(aim)
  rig.camera.updateMatrixWorld()
  worlds.follow(rig.camera.position)
  daylight.set(shot.hour, 9)
  daylight.follow(car.x, models[rideId].group.position.y, car.z, car.h)
  aimSky(rig.camera, sky)
  ocean.position.set(rig.camera.position.x, 0, rig.camera.position.z)
  stale = true
}
function openPhoto() {
  if (!paused || photo) return
  shot.hour = (hour() ?? 0) % 780 // as it is now, asked before the photo's own hour takes over
  photo = true
  const from = rig.camera.position.clone().sub(models[rideId].group.position)
  shot.turn = Math.atan2(from.x, from.z)
  shot.far = THREE.MathUtils.clamp(from.length(), 3.5, 12)
  shot.rise = 0.2
  $<HTMLInputElement>('#photo-hour').value = String(shot.hour)
  models[rideId].aboard!(false)
  document.body.classList.add('photo')
  $('#photo').hidden = false
  pose()
}
function closePhoto() {
  photo = false
  document.body.classList.remove('photo')
  $('#photo').hidden = true
  daylight.set(hour(), 9)
  rig.snap(car)
  stale = true
}
$('#shoot').addEventListener('click', openPhoto)
$('#photo-done').addEventListener('click', () => {
  closePhoto()
  $('#resume').focus({ preventScroll: true })
})
$('#photo-hour').addEventListener('input', (e) => {
  shot.hour = Number((e.target as HTMLInputElement).value)
  pose()
})
// Inside a claude.ai artifact a page may not hand over a file by itself: it asks the page around it, which asks the visitor, and
// a visitor who is not signed in cannot be given one at all. Then the button goes, and a screenshot has to do.
interface Downloads { save(file: { filename: string; data: Blob }): Promise<unknown> }
const host = (window as { claude?: { use(name: string): Promise<Downloads | null> } }).claude
const downloads = host ? host.use('downloads').catch(() => null) : null
const noSaving = () => {
  $('#photo-save').hidden = true
  $('#photo p').textContent = 'Drag to look round, scroll or pinch to move in. Take a screenshot to keep it.'
}
void downloads?.then((can) => can || noSaving())
$('#photo-save').addEventListener('click', () => {
  // The picture has to be read in the same breath as it is drawn, or the browser has already cleared it.
  render()
  canvas.toBlob(async (blob) => {
    if (!blob) return
    const filename = `cruising-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`
    if (downloads) {
      const can = await downloads
      if (can) await can.save({ filename, data: blob }).catch((e: { code?: string }) => e.code === 'declined' || e.code === 'rate_limited' || noSaving())
      return
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }, 'image/png')
})
// One finger or the mouse looks round; the wheel, or two fingers, moves in and out.
const held = new Map<number, { x: number; y: number }>()
canvas.addEventListener('pointerdown', (e) => {
  if (!photo) return
  held.set(e.pointerId, { x: e.clientX, y: e.clientY })
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', (e) => {
  const was = held.get(e.pointerId)
  if (!photo || !was) return
  const others = [...held].filter(([id]) => id !== e.pointerId).map(([, p]) => p)
  if (others.length) {
    const apart = (p: { x: number; y: number }) => Math.hypot(p.x - others[0].x, p.y - others[0].y)
    shot.far = THREE.MathUtils.clamp((shot.far * apart(was)) / Math.max(apart({ x: e.clientX, y: e.clientY }), 1), 2.6, 40)
  } else {
    shot.turn -= (e.clientX - was.x) * 0.006
    shot.rise = THREE.MathUtils.clamp(shot.rise + (e.clientY - was.y) * 0.005, 0.02, 1.35)
  }
  held.set(e.pointerId, { x: e.clientX, y: e.clientY })
  pose()
})
for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, (e) => held.delete(e.pointerId))
canvas.addEventListener('wheel', (e) => {
  if (!photo) return
  e.preventDefault()
  shot.far = THREE.MathUtils.clamp(shot.far * Math.exp(e.deltaY * 0.0015), 2.6, 40)
  pose()
}, { passive: false })

function finish() {
  stayAwake(false)
  const won = race.result === 'finished'
  const rules = KINDS[kind]
  const event: Event = { course, kind }
  const place = placeOf(car, rivals)
  const raced = rules.rivals !== 'none'
  const result: Result = { finished: won, place, left: race.time, drift: slid, passed }
  audio.end(won, won && raced && place === 1)
  bank()
  logged({ starts: 1, finishes: +won, wins: +(won && raced && place === 1), clean: +(won && !wrecks), perfect: feats.perfect, downed: feats.downed, passed })
  // The career moves on, and today's drive counts, if this was either.
  const night = getCareer()
  const wasNext = !!CAREER[night] && same(CAREER[night], event)
  const moved = careerAfter(event, result)
  const todays = won && same(daily(dayOf(new Date())), event) && !getStreak().done
  if (todays) droveToday()
  stick()
  if (won) {
    const left = race.time.toFixed(1)
    const score = scoreOf(kind, result)
    // A race and a ghost run are after the same thing; the other kinds keep a best of their own.
    const shared = kind === 'race' || kind === 'solo'
    const best = shared ? getBest(rideId, course) : getScore(kind, rideId, course)
    if (score > best) shared ? setBest(rideId, course, score) : setScore(kind, rideId, course, score)
    // A best from before there were ghosts has none: then this run is the one to beat.
    if (rules.ghost && race.time > (unpack(getGhost(rideId, course, tagOf(kind)))?.left ?? 0)) setGhost(rideId, course, pack(race.time, tape), tagOf(kind))
    const classic = kind === 'race'
    const before = getStars(rideId, course)
    const now = classic ? starsFor(course, place, race.time) : 0
    const total = allStars()
    if (classic) addStars(rideId, course, now)
    const paint = PAINTS.find((p) => p.stars && p.stars > total && p.stars <= allStars())
    hud.card(
      classic ? GOALS.map(([words], i) => ({ words: words(course), now: !!(now & (1 << i)), before: !!(before & (1 << i)) })) : [],
      ([
        rules.score === 'drift' && ['Drift', `${Math.round(slid)} m`],
        rules.score === 'passed' && ['Cars passed', String(passed)],
        ['Time left', `${left} s`],
        rules.score === 'time' && best && ['Against your best', `${race.time >= best ? '+' : '−'}${Math.abs(race.time - best).toFixed(1)} s`],
        ['Top speed', `${Math.round(feats.top * 3.6)} km/h`],
        feats.drift && ['Longest drift', `${Math.round(feats.drift)} m`],
        feats.wheelie && ['Longest wheelie', `${Math.round(feats.wheelie)} m`],
        feats.air && ['Longest jump', `${feats.air.toFixed(1)} s`],
        feats.perfect && ['Perfect nitros', String(feats.perfect)],
        feats.downed && ['Takedowns', String(feats.downed)],
      ] satisfies ([string, string] | 0 | false)[]).filter((x) => !!x),
    )
    for (let i = 0; i < countStars(now); i++) setTimeout(() => state === 'finished' && audio.cheer(i + 1), 700 + i * 380)
    // A sky full for the winner, a few for everyone who made it.
    const first = (raced && place === 1) || moved
    if (!calm)
      for (let i = 0; i < (first ? 14 : 3); i++)
        setTimeout(() => {
          if (state !== 'finished' || paused) return
          fireworks.launch(rig.camera)
          audio.firework()
        }, 350 + i * 520 + Math.random() * 260)
    // Where to next: the career's next night if this was one, or else the same kind of drive on the next road.
    const after = moved && CAREER[night + 1]
    const next: Event = after || { course: courseOf(RACES[(RACES.indexOf(baseOf(course)) + 1) % RACES.length], wayOf(course)), kind: kind === 'duel' ? 'race' : kind }
    $<HTMLAnchorElement>('#next').hash = hashOf(rideId, next)
    $('#next').textContent = after ? `Night ${night + 2}: ${KINDS[after.kind].name}` : `Next: ${COURSES[next.course].name}`
    $('#placed').textContent = raced ? (place === 1 ? 'You won' : `${ordinal(place)} place`) : rules.score === 'drift' ? `${Math.round(slid)} m of drift` : rules.score === 'passed' ? `${passed} cars passed` : 'Finished'
    const record = !best ? `Your first finish.${rules.ghost ? ' Its ghost drives beside you next time.' : ''}` : score > best ? `New best: ${scoreText(kind, score)}.${rules.ghost ? ' Its ghost drives beside you next time.' : ''}` : `Your best is still ${scoreText(kind, best)}.`
    $('#best').textContent =
      moved ? (night + 1 === CAREER.length ? 'The last night is done. The season is yours.' : `Night ${night + 1} of ${CAREER.length} is done.`)
      : wasNext ? `Night ${night + 1} asks for more: ${CAREER[night].goal.toLowerCase()}.`
      : todays ? `Today’s drive is done: ${getStreak().run} ${getStreak().run === 1 ? 'day' : 'days'} in a row.`
      : paint ? `New paint in the garage: ${paint.name}.`
      : record
    hud.say(`Finished with ${left} seconds left`)
    slow = calm ? 1 : 0.3
  } else {
    // The one thing that would have helped most.
    const advice = burns < 2 ? `Nitro makes up time: press ${keyFor('nitro', false)} whenever the blue bar is full.` : !feats.drift ? `Slide through the bends and you keep your speed: hold ${keyFor('drift', rideId === 'bike')} while you steer.` : 'Press nitro a second time in the bright band and it burns twice as well.'
    $('#short').textContent = `Out of time, ${toGo(car.s, race.finish)} from the finish. ${advice} Or take the hurry out of it: set the clock to Relaxed in the pause menu.`
    hud.say('Out of time')
  }
  enter(won ? 'finished' : 'over')
}

// Whoever crosses the line on nitro is still holding Space, and it must not press the button that has just appeared.
let stray = false
for (const on of ['keydown', 'keyup'] as const)
  addEventListener(on, (e) => {
    if (e.code !== 'Space') return
    const ended = state === 'finished' || state === 'over'
    if (on === 'keydown' && !e.repeat) stray = !ended || clock < 0.5
    if (ended && stray) e.preventDefault()
  })

const redo = () => start(rideId, mode === 'endless' ? null : { course, kind })
for (const b of document.querySelectorAll('.again')) b.addEventListener('click', redo)
// Browsers allow sound only from a click or key press.
for (const on of ['click', 'keydown']) addEventListener(on, () => audio.start())
$('#resume').addEventListener('click', () => setPaused(false))
$('#pause').addEventListener('click', () => setPaused(true))
onPress('saver', (on) => chooseSaver(on === 'on'))
press('picture', PICTURE.get())
onPress('picture', (to) => {
  PICTURE.set(to as 'sharp' | 'smooth')
  press('picture', to)
  regrade()
})
$('#sound').addEventListener('click', () => {
  const off = audio.toggle()
  $('#sound').setAttribute('aria-pressed', String(off))
})
const nextSong = () => {
  audio.nextSong()
  hud.music(true)
}
$('#music').addEventListener('click', nextSong)
// How loud: the music against the engine and the road, each set by itself.
// As it comes, the song is well over the engine: the user asked for that, and for the rows in the pause menu to change it.
const LOUD = { quiet: 0.4, normal: 0.85, loud: 1.1 }
const ROAR = { quiet: 0.18, normal: 0.36, loud: 0.8 }
const MUSIC_AT = kept('cruising.vol.music', Object.keys(LOUD) as (keyof typeof LOUD)[], 'normal')
const ROAR_AT = kept('cruising.vol.road', Object.keys(ROAR) as (keyof typeof ROAR)[], 'normal')
const mix = () => audio.levels(LOUD[MUSIC_AT.get()], ROAR[ROAR_AT.get()])
mix()
press('roar', ROAR_AT.get())
hud.music(audio.musicOn(), MUSIC_AT.get())
onPress('music', (to) => {
  if (to !== 'off') MUSIC_AT.set(to as keyof typeof LOUD)
  mix()
  hud.music((to !== 'off') === audio.musicOn() ? audio.musicOn() : audio.toggleMusic(), MUSIC_AT.get())
})
onPress('roar', (to) => {
  ROAR_AT.set(to as keyof typeof ROAR)
  press('roar', to)
  mix()
})

// Their own songs: played from their files, sent nowhere, and forgotten when the page closes.
const pick = $<HTMLInputElement>('#pick')
function playOwn(files: File[]) {
  own.forEach((song) => URL.revokeObjectURL(song.url))
  own = files.map((f) => ({ title: f.name.replace(/\.[^.]+$/, ''), by: 'Your music', url: URL.createObjectURL(f) }))
  $('#own').textContent = own.length ? 'Stop my songs' : 'Choose files'
  audio.play(own.length ? own : undefined)
  hud.music(true)
}
$('#own').addEventListener('click', () => (own.length ? playOwn([]) : pick.click()))
pick.addEventListener('change', () => {
  if (pick.files!.length) playOwn([...pick.files!])
  pick.value = ''
})
$('#view-turn').addEventListener('click', turnView)
$('#turn').addEventListener('click', turnRound)
addEventListener('keydown', (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return
  if (e.code === 'KeyR' && state !== 'loading' && state !== 'landing' && !photo) redo()
  if (e.code === 'Backspace') turnRound()
  if (e.code === 'KeyP' || e.code === 'Escape') setPaused(!paused)
  const bound = boundTo(e.code)?.control
  if (bound === 'view' && (state === 'race' || state === 'countdown') && !paused) turnView()
  if (e.code === 'KeyM') $('#sound').click()
  if (bound === 'horn' && (state === 'race' || state === 'countdown') && !paused) audio.honk()
  if (e.code === 'KeyN' && state !== 'loading' && state !== 'landing') nextSong()
})
addEventListener('blur', () => setPaused(true))
document.addEventListener('visibilitychange', () => document.hidden && setPaused(true))

const NONE: Input = { steer: 0, throttle: 0, brake: 0, reverse: 0, drift: false, nitro: false }

function controls(): Input {
  if (state === 'race') {
    const now = input.read(car.speed)
    now.steer = THREE.MathUtils.clamp(now.steer + tilt.steer(), -1, 1)
    // A slide always gets all of it, or the hairpins would be out of reach.
    if (!now.drift && !car.drift) now.steer *= FEEL[feel]
    return now
  }
  if (state === 'finished') return autopilot(car, 0.6, 26, clearLane(car, traffic.cars, 2.1))
  if (state === 'over') return { ...NONE, brake: car.speed > 1 ? 0.22 : 0 }
  return NONE
}

/** Facing back along the road for this long, somebody is lost. */
const LOST = 0.7
function turnRound() {
  if (state !== 'race' || paused || !lost) return
  recover(car, THREE.MathUtils.clamp(car.d, -6.2, 6.2))
  rig.snap(car)
  trails.clear()
  lost = 0
  hud.wrong(false)
}

// ---- A word of advice, once -------------------------------------------------------------------------

let quiet = 0 // seconds until the next one may come
let showing = 0 // seconds the one on screen has left
function advise(dt: number) {
  quiet -= dt
  const bike = rideId === 'bike'
  // The second press of a burn has to come in time, so this one shows every time until it has worked a few times.
  if (car.boost === 1 && car.nitro > car.zone[0] && isNew('perfect', 3)) {
    const now = car.nitro < car.zone[1]
    hud.tip(now ? 'Again, now!' : 'Wait for the bright band', now ? keyFor('nitro', bike) : '', now ? 'nitro' : '', now)
    showing = 0.01
    return
  }
  if (showing > 0) {
    showing -= dt
    if (showing <= 0) hud.tip('')
    return
  }
  if (state === 'race' && coach()) return
  if (state !== 'race' || clock < 8 || quiet > 0 || lost || car.wreck) return
  const over = car.speed - paceAt(paceNotes(car.ride, 1), car.s + 70) // as the studs along the road see it
  const straight = [40, 100, 160, 220].every((m) => Math.abs(at(car.s + m).k) < 0.002)
  const say = (what: string, text: string, doing: 'nitro' | 'drift' | 'brake') => {
    if (!isNew(what)) return false
    hud.tip(text, keyFor(doing, bike), doing)
    learnt(what)
    showing = 4.2
    quiet = 9
    return true
  }
  if (over > 18 && !car.drift && say('red', 'Red lights: brake', 'brake')) return
  if (over > 4 && over < 14 && !car.drift && say('amber', 'Amber lights: steer and hold', 'drift')) return
  if (car.nitro > 0.6 && !car.boost && straight && say('nitro', 'Nitro is ready', 'nitro')) return
  if (bike && straight && clock > 20 && car.speed > 25) say('wheelie', 'On a straight, lift the front wheel', 'drift')
}

const CHEERS = ['Nice!', 'Keep going!', 'Flying!', 'Smooth!', 'Great driving!', 'On fire!', 'What a run!', 'Almost there!']
/**
 * A first drive, by the hand: how to go, then how to steer, each shown until it has been done and then praised. Only for
 * somebody who has never been told anything here, and never again once done. True while it has the word.
 */
function coach() {
  if (!ROOKIE) return false
  const { classList } = document.body
  const touch = classList.contains('touch')
  if (!touch && isNew('go')) {
    if (car.speed > 24) {
      learnt('go')
      hud.tip('')
      hud.call('Nice!', 0)
    } else hud.tip('Hold to go', keyOf('gas'))
    return true
  }
  if (isNew('steer')) {
    if (turned === 3) {
      learnt('steer')
      hud.tip('')
      hud.call('You’ve got it!', 0)
      quiet = 6
      return true
    }
    if (clock < 3) return true
    hud.tip(touch && classList.contains('tilt') ? 'Tilt your phone to steer' : turned ? 'And the other way' : 'Now steer left and right', touch ? '' : `${keyOf('left')}  ${keyOf('right')}`)
    return true
  }
  return false
}

/** What the driver just did, as words, sound and a shake. */
function tell() {
  for (const n of car.news.splice(0)) {
    if (state === 'race') note(feats, n)
    if (n.what === 'pass') {
      if (state === 'race') passed++
      continue
    }
    if (state === 'race' && n.what === 'drift') slid += n.much
    if (state === 'race' && n.what === 'knock') passed++
    if (n.what === 'nitro' || n.what === 'perfect') {
      audio.boost(n.what === 'perfect')
      rumble(n.what === 'perfect' ? 1 : 0.6, 320)
      rig.kick(0.5)
      if (!calm) ring = 0
      learnt(n.what)
      if (n.what === 'perfect') hud.call('Perfect nitro', 0, true)
      else burns++
      continue
    }
    if (n.what === 'land') {
      audio.land(n.much)
      rig.kick(n.much / 13)
      rumble(n.much / 12, 160)
      if (n.much > 4) for (const x of [-0.6, 0, 0.6]) particles.scrape(car, models[rideId].group, [x * car.ride.halfWidth, 0.08, 0.9], 7)
      continue
    }
    if (n.what === 'wreck') {
      audio.crash()
      rumble(1, 600)
      rig.kick(1)
      particles.sparks(car, models[rideId].group, 60)
      chain = 0
      wrecks++
      hud.call('Ouch! Back in a second', 0)
      continue
    }
    if (state !== 'race') continue
    chain = since < 6 ? chain + 1 : 1
    since = 0
    if (n.what === 'near') {
      audio.pass(n.much > 1)
      if (n.much > 1) audio.honk() // coming the other way, and not amused
    } else if (n.what === 'knock') {
      audio.hit(9)
      rig.kick(0.7)
      rumble(0.9, 220)
      if (n.much > 1 && !calm) slow = 0.3 // a moment to enjoy it
    }
    audio.cheer(chain)
    const words = {
      near: n.much > 1 ? 'Head-on miss' : 'Near miss',
      knock: n.much > 1 ? 'Takedown' : 'Smash',
      drift: `Drift ${Math.round(n.much)} m`,
      air: `Air ${n.much.toFixed(1)} s`,
      wheelie: `Wheelie ${Math.round(n.much)} m`,
    }
    hud.call(words[n.what], chain, n.what === 'knock' || n.much === 2)
  }
}

function step(dt: number) {
  clock += dt
  since += dt
  const keys = controls()
  if (state === 'race') turned |= keys.steer < -0.3 ? 1 : keys.steer > 0.3 ? 2 : 0
  const steps = Math.ceil(dt * 120)
  const busy = !here || state === 'countdown' ? 0 : CROWDS[(mode === 'timed' && KINDS[kind].traffic) || crowd]
  let hit = 0
  for (let i = 0; i < steps; i++) {
    stepVehicle(car, keys, dt / steps)
    if (state === 'race' && mode === 'timed') record(tape, car, dt / steps)
    traffic.step(car, busy, dt / steps)
    hit = Math.max(hit, car.hit)
    const through = state === 'race' && mode === 'timed' && tickRace(race, car.s, dt / steps)
    if (relaxed && race.result === 'over') race.result = 'running'
    if (through) {
      worlds.gates!.burst(race.nextGate - 1)
      hud.bonus()
      if (!calm && race.result === 'running') fireworks.launch(rig.camera) // every checkpoint is worth a rocket
      if (!ghost) hud.call(CHEERS[race.nextGate % CHEERS.length], 0)
      if (ghost) {
        const lead = cameBy(ghost.run, road.gates[race.nextGate - 1]) - tape.seconds
        hud.call(`${Math.abs(lead).toFixed(1)} s ${lead < 0 ? 'behind' : 'ahead of'} your best`, 0)
      }
      audio.gate()
      hud.say(`Plus 10 seconds, ${ordinal(placeOf(car, rivals))} place`)
    }
  }
  if (state !== 'countdown') {
    const own = car.hit
    stepRivals(rivals, car, traffic.cars, dt)
    // Door to door: one knock as they meet, and sparks for as long as they rub.
    if (car.hit > own) {
      if (total - rubbed > 0.6) hit = Math.max(hit, 3)
      else hit = Math.max(hit, 0.1)
      rubbed = total
    }
  }
  if (car.wreck && car.wreck <= 0.001) {
    recover(car, clearLane(car, traffic.cars, car.d < 0 ? 2.1 : car.d))
    trails.clear()
  }
  const cell = pickUp(car, cells, taken, total)
  if (cell >= 0) {
    worlds.cells?.take(cell, total)
    audio.pick()
  }
  tell()
  if (state === 'race') {
    feats.top = Math.max(feats.top, car.speed)
    lost = !car.wreck && car.speed > -1 && backwards(car, at(car.s).h) > 0.3 ? lost + dt : 0
  }
  hud.wrong(state === 'race' && lost > LOST)
  const doing = state !== 'race' || car.wreck ? '' : car.drift && car.slid > 15 ? `Drift ${Math.round(car.slid)} m` : car.reared > 15 ? `Wheelie ${Math.round(car.reared)} m` : car.air > 0.3 ? `Air ${car.air.toFixed(1)} s` : ''
  hud.live(doing, since < 6 ? chain + 1 : 1)
  advise(dt)
  if (state === 'race') {
    ran.seconds += dt
    ran.metres += Math.abs(car.speed) * dt
  }
  if (state === 'race' && mode === 'endless') {
    trip.seconds += dt
    trip.metres += Math.abs(car.speed) * dt
  }
  if (state === 'race' && race.result !== 'running') {
    if (race.result === 'finished') worlds.gates!.burst(race.nextGate)
    finish()
  }

  if (state === 'countdown') {
    const n = Math.floor(clock / COUNT)
    if (n >= counted) {
      counted = n + 1
      if (n < 3) hud.count(String(3 - n))
      audio.count(n >= 3)
      if (n >= 3) {
        hud.count('Go')
        if (COURSES[course].wet && !calm) strike(-0.03) // the storm starts the race
        enter('race')
        if (away) setPaused(true) // they left during the count
      }
    }
  }
  if (state === 'race' && mode === 'timed' && !relaxed && race.time < 10 && Math.ceil(race.time) !== lastSecond) audio.tick()
  lastSecond = Math.ceil(race.time)

  if (hit > 1.5) {
    particles.sparks(car, models[rideId].group, Math.min(4 + hit * 3, 40))
    rig.kick(hit / 14)
    audio.hit(hit)
    rumble(hit / 12, 120)
  } else if (hit > 0 && car.speed > 12) particles.sparks(car, models[rideId].group, 2)
  if (car.work > 1.25 && Math.abs(car.speed) > 5 && !car.air) particles.smoke(car, models[rideId].group)
  if (U.uRain.value > 0.2 && car.speed > 14 && !car.air && !covered(car.s, 4)) particles.spray(car, models[rideId].group, Math.min(U.uRain.value * car.speed * 0.016, 1))
  // The knee is on the road.
  if (rideId === 'bike' && Math.abs(car.lean) > 0.84 && car.speed > 22 && !car.air) particles.scrape(car, models.bike.group, [Math.sign(car.lean) * (car.wreck ? 0.3 : 0.66), 0.04, 0.1], car.wreck ? 8 : 3)
  if (rideId === 'car' && car.wreck) particles.scrape(car, models.car.group, [0, 0.3, 0], 5)

  // The run-out ends before the road does.
  if (state === 'finished' && car.s > LENGTH - 60) car.speed = 0
  return keys
}

// ---- Frame loop -------------------------------------------------------------------------

let last = 0
let total = 0
/** When the player last did anything, and whether they have gone to another window. */
let touched = 0
let away = false
for (const what of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'focus', 'touchstart'])
  addEventListener(what, () => {
    touched = performance.now()
    away = false
  }, { passive: true })
addEventListener('blur', () => (away = true))
let frames = 0
let windowStart = 0
/** Until then the page or a road is still arriving, and slow seconds say nothing about the computer. Judged by them, every drive began blurred. */
let fair = 0

/** When the screen last called, and the times between its calls: they tell how often it refreshes. */
let called = 0
const calls: number[] = []
function listen(now: number) {
  calls.push(now - called)
  called = now
  if (calls.length < 60) return
  refresh = refreshOf(calls, refresh)
  calls.length = 0
}

let worst = 0

function frame(now: number) {
  requestAnimationFrame(frame)
  listen(now)
  // Draw on the beat and only on the beat: every picture stands for the same length of time, which is what looks smooth.
  const each = beat(quality.rung.quick)
  if (now - last < each - refresh / 2) return
  const driving = state === 'race' || state === 'countdown'
  if (last) worst = Math.max(worst, now - last)
  const real = Math.min((now - last) / 1000, 0.07) // slower than that, and the game itself slows down
  last = now
  input.poll()
  if (building) {
    windowStart = now
    fair = now + 2500
    frames = worst = 0 // what happens behind the curtain nobody sees
    quality.skip()
    return
  }
  audio.music(!paused && state !== 'landing' && state !== 'loading')

  // Nothing drains a battery like drawing the same picture again. Stand still while paused, and on the
  // film and end screens once nobody is watching.
  const still = paused || (!driving && (away || now - touched > 120_000))
  if (still && !stale) {
    if (paused) audio.update(car, 0, false, 0)
    windowStart = now
    frames = 0
    return
  }
  stale = false

  // Once a second: were the beats kept?
  frames++
  if (now - windowStart > 1000) {
    const kept = (frames * each) / (now - windowStart)
    if (stats) {
      const { quick, part } = quality.rung
      stats.textContent = `${((frames * 1000) / (now - windowStart)).toFixed(0)} fps of ${(1000 / each).toFixed(0)}, worst frame ${worst.toFixed(0)} ms\n${quick ? 'quick' : 'calm'} beat, ${Math.round(part * 100)}% sharp, rung ${quality.level}, screen ${(1000 / refresh).toFixed(0)} Hz\n${view.width}x${view.height} drawn for ${Math.round(innerWidth * devicePixelRatio)}x${Math.round(innerHeight * devicePixelRatio)}\n${[phone && 'phone', weak ? 'weak chip' : strong ? 'strong chip' : 'chip unknown', saver && 'saver', stills && 'photos', state].filter(Boolean).join(', ')}\n${chip}`
      worst = 0
    }
    if (now < fair || document.hidden) quality.skip()
    else if (quality.judge(kept)) {
      resize()
      if (state === 'landing' && !quality.rung.quick) noFilm()
    }
    frames = 0
    windowStart = now
  }
  if (state === 'landing') {
    show(real)
    // Most of the page covers the canvas. Draw only while a section shows it.
    const reel = stills ? null : landing.reel()
    if (!reel || paused) return
    roll(reel, real)
    stale = Number(canvas.style.opacity) < 0.95 // don't stop halfway through a fade
  } else if (!paused) now < lit ? draw(0, real) : advance(real)
  else audio.update(car, 0, false, 0)
  render()
}

/** Out at sea, ahead and to the right, where the driver is looking. */
function strike(way = 0.12 + Math.random() * 0.6) {
  flash = 1
  again = Math.random() < 0.7
  bolt.strike(rig.camera.position, at(car.s).h + way, 900 + Math.random() * 700)
  audio.thunder()
}

/** Rain belongs to the dark, when the wet road has neon to mirror: under a bright sky its puddles are pale blots. */
const dark = (seconds: number) => THREE.MathUtils.clamp(-sunHeight(seconds) * 5, 0, 1)
const raining = () => (state === 'landing' ? 0 : mode === 'endless' ? (weather === 'rain' ? dark(trip.seconds + ahead) : weather === 'dry' ? 0 : shower(trip.seconds + ahead)) : COURSES[course].wet ? (light === 'built' ? 1 : dark(hour() ?? 0)) : 0)
/** The time of day (weather.ts), or null for night. In a race it runs with the road, so everyone sees the same sky at the same bend. */
function hour() {
  if (state === 'landing') return null
  if (photo) return shot.hour
  if (mode === 'endless') return trip.seconds + ahead
  const hours = (light === 'built' ? COURSES[course].hours : LIGHTS[light]) ?? null
  return hours && THREE.MathUtils.lerp(...hours, THREE.MathUtils.clamp((car.s - road.start) / (road.finish - road.start), 0, 1))
}

/** Everything that follows from where the camera is. */
function settle(real: number) {
  rig.camera.updateMatrixWorld()
  // The weaker the computer, the nearer the scenery ends: every metre of it is triangles, drawn twice.
  worlds.follow(rig.camera.position, quality.rung.part <= 0.6 ? 600 : weak ? 850 : 1200)
  daylight.set(hour(), real)
  daylight.follow(car.x, models[rideId].group.position.y, car.z, car.h)
  aimSky(rig.camera, sky)
  ocean.position.set(rig.camera.position.x, 0, rig.camera.position.z)
  const racing = state === 'race' && !calm
  const rush = racing ? THREE.MathUtils.smoothstep(car.speed / car.ride.topSpeed, 0.35, 1) : 0
  look.uSpeed.value += (rush - look.uSpeed.value) * Math.min(real * 4, 1)
  look.uBurn.value = racing ? car.burn : 0
  look.uTint.value.fromArray(car.boost === 2 ? [0.55, 0.14, 1] : [0.1, 0.34, 1])
  ring = Math.min(ring + real * 1.9, 1)
  look.uRing.value = ring
  motes.wind.set(state === 'landing' ? 0 : car.vx, 0, state === 'landing' ? 0 : car.vz)
  rain.wind.copy(motes.wind)
  U.uRain.value += ((covered(car.s, 0) ? 0 : raining()) - U.uRain.value) * Math.min(real * 4, 1)
  rain.visible = U.uRain.value > 0.005
  // Lightning far out at sea, once in a long while, and never for someone who asked for less motion.
  if (U.uRain.value > 0.8 && !calm && Math.random() < real / (mode === 'timed' ? 13 : 24) && flash < 0.01) strike()
  flash *= Math.exp(-5 * real)
  if (again && flash < 0.5) {
    flash = 0.85
    again = false
  }
  U.uFlash.value = flash
  bolt.visible = flash > 0.1
  renderer.toneMappingExposure = EXPOSURE * (1 + 0.7 * flash)
  look.uTime.value = total % 10
}

// ---- The garage's live pictures ------------------------------------------------------------------

/** Built the first time the garage comes into sight, so it costs a visit without it nothing. */
let room: ReturnType<typeof buildStudio> | null = null
let ready = false
const coats: Record<RideId, Coat> = { car: getPaint('car'), bike: getPaint('bike') }
painted = (id, coat) => {
  models[id].wear(coat)
  coats[id] = coat
  stale = true
}
styled = (id, style) => {
  styles[id] = style
  models[id].dress(style.id)
  stale = true
}

/** Draws one ride of the garage and copies the picture onto its card. The film, if it shows too, is drawn over it. */
function show(real: number) {
  const seen = landing.cards()
  if (!seen.length || paused) return
  if (!room) {
    room = buildStudio(renderer, (id, light) => (id === 'car' ? buildCar(light, carPieces, getPaint(id)) : buildBike(light, bikePieces, helmetPieces, getPaint(id))))
    sign()
    renderer.setRenderTarget(view) // as in warmUp()
    void room.ready().then(() => (ready = true))
    renderer.setRenderTarget(null)
  }
  if (!ready) return
  // One a frame is enough: the chosen one turns, the other stands still.
  // On a phone the chosen ride stands still: turning it is a frame of 3D every frame, under a thumb that is trying to scroll.
  const card = seen.find((c) => c.stale) ?? seen.find((c) => c.spinning && !calm && !phone)
  if (card) develop(card, real)
}

function develop(card: Card, real: number) {
  const { canvas: to, id } = card
  if (card.spinning && !calm && !phone) card.turn += real * 0.32
  card.stale = false
  room!.wear(id, coats[id])
  room!.dress(id, styles[id].id)
  room!.stand(id, card.turn, innerWidth / innerHeight)
  look.uSpeed.value = look.uBurn.value = 0
  renderer.toneMappingExposure = EXPOSURE
  render(room!.scene, room!.camera)
  // The middle of the picture, in the shape of the card. A flat card comes closer, so that the ride fills it as well: the car, being low, closer than the bike.
  const { width: w, height: h } = canvas
  const shape = to.clientWidth / to.clientHeight
  const tall = Math.min(h, w / 1.6) * THREE.MathUtils.clamp(1.6 / shape, id === 'car' ? 0.54 : 0.74, 1)
  const height = Math.round(Math.min(to.clientHeight * Math.min(devicePixelRatio, 2), tall))
  const width = Math.round(height * shape)
  if (to.width !== width || to.height !== height) Object.assign(to, { width, height })
  to.getContext('2d', { alpha: false })!.drawImage(canvas, (w - tall * shape) / 2, (h - tall) / 2, tall * shape, tall, 0, 0, width, height)
  to.parentElement!.classList.add('live')
}

/** One frame of the landing page's film. */
function roll(reel: Reel, dt: number) {
  if (!calm) total += dt
  U.uTime.value = total
  const shot = film.play(reel, dt)
  if (shot.fresh) trails.clear()
  canvas.style.opacity = String(shot.light)
  particles.update(dt)
  settle(dt)
  aimHeadlights(models[shot.lead], shot.haze, shot.beam)
  trails.update(models[shot.lead], THREE.MathUtils.smoothstep(shot.speed, 14, 52), rig.camera, total)
  audio.update(car, 0, false, 0)
}

/**
 * After each lap of the endless road, move the ride and all it left behind back to where the lap began. The road looks
 * the same there, so nothing shows, and positions never grow so large that the graphics card rounds them off.
 */
const by = new THREE.Vector3()
function carryOn() {
  const laps = car.s > LENGTH + 100 ? 1 : car.s < -100 ? -1 : 0
  if (!road.lap || !laps) return
  by.set(road.lap[0] * laps, 0, road.lap[1] * laps)
  car.s -= LENGTH * laps
  for (const c of traffic.cars) c.s -= LENGTH * laps
  car.x -= by.x
  car.z -= by.z
  for (const left of [trails, skids, particles, life]) left.shift(by)
  U.uMoved.value.x += by.x
  U.uMoved.value.y += by.z
}

function advance(real: number) {
  // Time stretches as you cross the line, and in the moment of a crash.
  if (state === 'finished') slow += (1 - slow) * (1 - Math.exp(-0.9 * real))
  // A crash stops the clock for a breath; a long jump hangs in the air a little longer than it should.
  else slow += ((car.wreck > 0.95 && !calm ? 0.3 : car.air > 0.3 && state === 'race' && !calm ? 0.66 : 1) - slow) * (1 - Math.exp(-(car.wreck ? 14 : 5) * real))
  const dt = real * slow
  total += dt
  U.uTime.value = total
  const keys = step(dt)
  carryOn()
  draw(dt, real, keys)
}

/** Put everything where the game says it is. */
function draw(dt: number, real = dt, keys = NONE) {
  const braking = keys.brake > 0 || (keys.reverse > 0 && car.speed > 0.3) || state === 'countdown'
  const model = models[rideId]
  model.update(car, braking, dt, true)
  model.aboard!(rig.view === 'driver' && (state === 'race' || state === 'countdown') && !car.wreck)
  rivals.forEach((r, i) => {
    const one = field[rideId]![i]
    one.update(r.v, state === 'countdown', dt, false)
    const off = one.group.position.distanceTo(rig.camera.position)
    one.group.visible = off > 3.4 // never inside the lens
    one.far?.(off > 15)
  })
  others.update(traffic.cars)
  if (ghost) {
    const { model: shade, seen } = spirit(rideId)
    if (state !== 'countdown') ghost.seconds += dt // it drives on when you are home first
    ghost.there = haunt(ghost.run, ghost.v, ghost.seconds)
    shade.update(ghost.v, false, dt, false)
    // Faint where it would be in the way: on top of you, at the lens, and once it is home.
    const near = (p: THREE.Vector3, from: number, to: number) => THREE.MathUtils.smoothstep(shade.group.position.distanceTo(p), from, to)
    const clear = ghost.there ? Math.min(near(rig.camera.position, 2.5, 8), 0.12 + 0.88 * near(model.group.position, 1.2, 4)) : 0
    seen.value += (clear - seen.value) * (1 - Math.exp(-6 * dt))
    shade.group.visible = building || seen.value > 0.01
  }
  aimHeadlights(model, rig.view === 'nose' ? 0 : 1) // from inside a beam you see where it cuts the road, as a dark circle
  underglow.lie(model, car)
  skids.update(car, model.group, model.tyres)
  U.uPace.value.set(car.s, car.speed, rideId === 'bike' ? 1 : 0, state === 'race' ? 1 : 0)
  worlds.gates?.update(race.nextGate, dt)
  particles.update(dt)
  life.update(dt, car.s, total)

  // A race is counted in; a cruise is under way while the camera is still coming round.
  const opening = state === 'countdown' || state === 'loading' || (state === 'race' && mode === 'endless' && clock < 3)
  document.body.classList.toggle('hello', opening && mode === 'endless') // over a race's count neither could be read
  if (opening) rig.chase(car, dt, Math.max(1 - clock / (COUNT * 3), 0), model.body)
  else if (state === 'race') rig.chase(car, dt, 0, model.body)
  else rig.orbit(car, clock)

  settle(real)
  // Streaks of light belong to nitro and slides. All the time, they only smear the road.
  trails.update(model, Math.min(car.burn + (car.drift ? 0.45 : 0), 1), rig.camera, total, Math.min(car.burn * 1.6, 1))
  const counts = mode === 'timed' ? KINDS[kind].score : 'time'
  const tally: [string, string] | null = counts === 'drift' ? [String(Math.round(slid + (car.drift && car.slid > 30 ? car.slid : 0))), 'm of drift'] : counts === 'passed' ? [String(passed), 'cars passed'] : null
  hud.update(mode === 'endless' ? trip : race, car, placeOf(car, rivals), rivals.map((r) => r.v.s), ghost?.there ? ghost.v.s : null, tally)
  tags(rig.camera, state === 'race' && mode === 'timed', car, rivals, (i) => field[rideId]![i].group.position)
  hud.keys(state === 'countdown' || (state === 'race' && clock < (rig.view === 'driver' ? 4 : 7)))
  audio.update(car, keys.throttle, state === 'race' || state === 'countdown', covered(car.s, 4) ? 1 : 0, U.uRain.value, U.uNight.value)
}

sign()
/** This computer turned out too slow for the film after all: photographs, now and on its next visits. */
function noFilm() {
  standStill()
  store.set(STILLS, '1')
}
if (!stills) {
  // Compile shaders first, or the opening shot would stutter.
  roll('hero', 0)
  await warmUp()
  fit()
  if (!quality.rung.quick) noFilm()
}
await goToLanding()
if (driveOf(location.hash)) {
  if (!pending) route() // the wait goes on until the road is there: see start()
} else {
  document.body.classList.add('live')
  document.body.classList.remove('waiting', 'dark')
  come(0)
}
for (const img of document.querySelectorAll<HTMLImageElement>('img[loading=lazy]')) img.loading = 'eager' // the 3D came first
removeEventListener('hashchange', wait)
requestAnimationFrame((now) => {
  last = windowStart = now
  fair = now + 8000
  frame(now)
})

if (import.meta.env.DEV)
  Object.assign(window, {
    game: {
      get car() { return car },
      get race() { return race },
      get trip() { return trip },
      get mode() { return mode },
      get state() { return state },
      get fps() { return (frames * 1000) / (performance.now() - windowStart) },
      get scale() { return view.width / innerWidth },
      get model() { return models[rideId] },
      get saver() { return saver },
      get steer() { return tilt.steer() },
      particles, audio,
      get awake() { return lock },
      get drawn() { return renderer.info.render.frame },
      save,
      get rivals() { return rivals },
      get traffic() { return traffic },
      get ghost() { return ghost },
      field, rain, daylight,
      get course() { return course },
      get feats() { return feats },
      get gates() { return worlds.gates },
      get others() { return others },
      hour,
      get road() { return road },
      scene, renderer, view, picture, quality, rig, models, THREE, advance, render, aimHeadlights, trails, sky, ocean, aimSky, U, look, resize, place, worlds,
      auto: autopilot, at, newVehicle, RIDES,
      put(s: number, speed = 0) {
        Object.assign(car, newVehicle(s, 2.1, tuned(rideId, styles[rideId]), speed))
        traffic.cars.length = 0
        while (race.nextGate < road.gates.length && road.gates[race.nextGate] < s) race.nextGate++
        rig.snap(car)
      },
      set paused(v: boolean) { paused = v },
    },
  })
