import { CAREER, daily, dayOf, hashOf, KINDS, OPEN, scoreText, type Kind } from '../game/event'
import { PAINTS, paintOf, STRIPES, WHEELS, type Coat } from '../game/paints'
import { clockText, type Trip } from '../game/race'
import type { Ride, RideId } from '../game/rides'
import { STYLES, styleOf, tuned, type Style } from '../game/styles'
import { ALL, courseOf, COURSES, CRUISE_IDS, CRUISES, WAYS, type BaseId, type CourseId, type CruiseId, type Way } from '../game/route'
import { countStars, GOALS } from '../game/score'
import { ROADS, STEP } from '../game/track'
import type { Reel } from '../scene/film'
import { $ } from './hud'
import { getCareer, getLog, getScore, getStickers, getStreak, kept, STICKERS, store } from './progress'

/** The first race keeps the short names it had when it was the only one. */
const of = (course: CourseId) => (course === 'coast' ? '' : `.${course}`)
const bestKey = (id: RideId, course: CourseId) => (id === 'car' ? 'cruising.best' : `cruising.best.${id}`) + of(course)
const RIDE_KEY = 'cruising.ride'
const RACE_KEY = 'cruising.race'

/** Seconds left on the best finish of a race with this ride, or 0. */
export const getBest = (id: RideId, course: CourseId) => Number(store.get(bestKey(id, course))) || 0
export const setBest = (id: RideId, course: CourseId, seconds: number) => store.set(bestKey(id, course), String(seconds))

/** The stars earned in a race with this ride, as bits (game/score.ts). Different runs add up. */
const starsKey = (id: RideId, course: CourseId) => `cruising.stars.${id}${of(course)}`
export const getStars = (id: RideId, course: CourseId) => Number(store.get(starsKey(id, course))) || 0
export const addStars = (id: RideId, course: CourseId, bits: number) => store.set(starsKey(id, course), String(getStars(id, course) | bits))
const starsWith = (id: RideId) => ALL.reduce((n, course) => n + countStars(getStars(id, course)), 0)
export const allStars = () => starsWith('car') + starsWith('bike')

/** The ride and the race taken last are the ones offered next. */
export function took(id: RideId, course: CourseId) {
  store.set(RIDE_KEY, id)
  store.set(RACE_KEY, course)
}
export const lastRace = () => ALL.find((c) => c === store.get(RACE_KEY)) ?? 'coast'

/** The longest endless drive with this ride. Shown in the garage and nowhere on the road, where nothing should be a goal. */
const longestKey = (id: RideId) => `cruising.longest.${id}`
export const getLongest = (id: RideId): Trip => {
  const [metres, seconds] = (store.get(longestKey(id)) ?? '').split(' ').map(Number)
  return { metres: metres || 0, seconds: seconds || 0 }
}
export const keepLongest = (id: RideId, trip: Trip) => {
  if (trip.metres > getLongest(id).metres) store.set(longestKey(id), `${Math.round(trip.metres)} ${Math.round(trip.seconds)}`)
}

/** The colour this ride has been painted. */
const paintKey = (id: RideId) => `cruising.paint.${id}`
const stripeKey = (id: RideId) => `cruising.stripe.${id}`
const rimKey = (id: RideId) => `cruising.rim.${id}`
/** Everything this ride wears: its paint, its stripes (the bike: its rider's leathers) and its wheels. */
export const getPaint = (id: RideId): Coat => {
  const { color, flip } = paintOf(store.get(paintKey(id)), id)
  return { color, flip, second: STRIPES.find((x) => x.name === store.get(stripeKey(id)))?.color, rim: WHEELS.find((x) => x.name === store.get(rimKey(id)))?.color }
}
/** Which of its bodies this ride wears (game/styles.ts). */
const styleKey = (id: RideId) => `cruising.style.${id}`
export const getStyle = (id: RideId) => styleOf(id, store.get(styleKey(id)))

/** What stands on the number plates, if the player has put something there. */
const PLATE = 'cruising.plate'
export const getPlate = () => (store.get(PLATE) ?? '').trim()

/** The kind of drive and the way round that the races section offers. */
const KIND = kept<Kind>('cruising.kind', OPEN, 'race')
const WAY = kept<Way | ''>('cruising.way', ['', ...WAYS], '')
/** The road an endless drive is on. */
const CRUISE = kept<CruiseId>('cruising.cruise', CRUISE_IDS, 'endless')

/** Your best run with this ride, for its ghost. See game/ghost.ts. */
const ghostKey = (id: RideId, course: CourseId, tag: string) => `cruising.ghost.${id}${of(course)}${tag}`
/** tag tells a run over part of the road (a sprint) from one over all of it. */
export const getGhost = (id: RideId, course: CourseId, tag = '') => store.get(ghostKey(id, course, tag))
export const setGhost = (id: RideId, course: CourseId, run: string, tag = '') => store.set(ghostKey(id, course, tag), run)

/** What the garage says about a ride: the game's own numbers (rides.ts), as a share of a round figure a little above the best. */
const SPECS: [name: string, share: (r: Ride) => number][] = [
  ['Top speed', (r) => r.topSpeed / 84],
  ['Acceleration', (r) => r.launch / 18],
  ['Agility', (r) => r.quick / 18],
  ['Drift', (r) => (r.slide - 1) / 0.45],
  ['Strength', (r) => 0.0108 / r.crash],
]

/** One picture in the garage: where to draw it, and how far the ride on it has been turned. */
export interface Card {
  id: RideId
  canvas: HTMLCanvasElement
  turn: number
  /** It turns by itself: the chosen one does, unless a hand has hold of it. */
  readonly spinning: boolean
  /** Has to be drawn again. */
  stale: boolean
}

/** A race's road from above, start at the bottom. */
function outline(course: CourseId, kind: Kind) {
  const { xs, zs, start, gates } = ROADS[course]
  const finish = KINDS[kind].endsAt === undefined ? ROADS[course].finish : gates[KINDS[kind].endsAt!]
  const points: [number, number][] = []
  for (let i = Math.round(start / STEP); i <= finish / STEP; i += 12) points.push([xs[i], zs[i]])
  const [left, top] = [0, 1].map((k) => Math.min(...points.map((p) => p[k])))
  const [right, bottom] = [0, 1].map((k) => Math.max(...points.map((p) => p[k])))
  const edge = 160
  return { box: `${(left - edge).toFixed()} ${(top - edge).toFixed()} ${(right - left + edge * 2).toFixed()} ${(bottom - top + edge * 2).toFixed()}`, path: `M${points.map((p) => p.map((x) => x.toFixed()).join(' ')).join('L')}` }
}

export function buildLanding(painted: (id: RideId, coat: Coat) => void, signed: () => void, styled: (id: RideId, style: Style) => void) {
  const page = $('#landing')
  const all = <T extends HTMLElement>(q: string) => [...page.querySelectorAll<T>(q)]
  document.documentElement.classList.add('js')

  // Headings and pictures arrive as they scroll in, once each.
  const arrivals = new IntersectionObserver((seen) => {
    for (const e of seen)
      if (e.isIntersecting) {
        e.target.classList.add('in')
        arrivals.unobserve(e.target)
      }
  }, { rootMargin: '0px 0px -12%' })
  for (const el of all('[data-in]')) arrivals.observe(el)

  // Sections marked data-reel are windows onto the live 3D film.
  let reel: Reel | null = null
  const windows = all('[data-reel]')
  const watchWindows = () => {
    const open = windows.find((w) => {
      const r = w.getBoundingClientRect()
      return r.height > 0 && r.bottom > 0 && r.top < innerHeight
    })
    reel = (open?.dataset.reel as Reel) ?? null
  }

  // The bar steps aside while you read down the page and returns when you scroll up.
  const nav = $('#nav')
  const links = all<HTMLAnchorElement>('#nav nav a')
  const stops = links.map((a) => $(a.hash))
  let last = 0
  const onScroll = () => {
    const y = scrollY
    nav.classList.toggle('solid', y > innerHeight * 0.6)
    if (Math.abs(y - last) > 6) {
      nav.classList.toggle('away', y > last && y > innerHeight * 0.6)
      last = y
    }
    const here = stops.findLastIndex((s) => s.getBoundingClientRect().top < innerHeight * 0.5)
    links.forEach((a, i) => (i === here ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')))
    watchWindows()
  }
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', watchWindows)
  nav.addEventListener('focusin', () => nav.classList.remove('away'))
  const menu = $('#menu')
  menu.addEventListener('click', (e) => (e.target as Element).closest('a') && menu.hidePopover())

  // The two halves lean a little towards the pointer.
  const split = $('#ride')
  split.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return
    split.style.setProperty('--px', String(e.clientX / innerWidth - 0.5))
    split.style.setProperty('--py', String(e.clientY / innerHeight - 0.5))
  })

  const press = (what: string, value: string) => {
    for (const b of all(`[data-${what}]`)) b.setAttribute('aria-pressed', String(b.dataset[what] === value))
  }

  // The garage remembers a ride, and every button that names none starts with it.
  const picks = all<HTMLInputElement>('input[name=ride]')
  const choose = (id: string) => {
    for (const p of picks) p.checked = p.value === id
    // Every way into a drive: with its own ride and race, or else the chosen one and the last one.
    const kind = KIND.get()
    const way = WAY.get()
    press('kind', kind)
    press('way', way)
    $('#brief').textContent = KINDS[kind].brief
    press('cruise', CRUISE.get())
    $('#cruise-says').textContent = CRUISES[CRUISE.get()].says
    for (const a of all<HTMLAnchorElement>('[data-go]')) {
      const ride = (a.dataset.with ?? id) as RideId
      // A road's own card starts what is set up above it; a plain "Race" is the race they took last.
      const base = a.dataset.race as BaseId | undefined
      a.hash = a.dataset.go === 'cruise' ? hashOf(ride, null, CRUISE.get()) : hashOf(ride, base ? { course: courseOf(base, way), kind } : { course: lastRace(), kind: 'race' })
      if (base) a.textContent = KINDS[kind].name
    }
    for (const el of all('.with span:not(.crowd)')) el.textContent = id
    for (const el of all<HTMLElement>('[data-road]')) {
      const { box, path } = outline(courseOf(el.dataset.road as BaseId, way), kind)
      el.innerHTML = `<svg viewBox="${box}" preserveAspectRatio="xMaxYMin meet" aria-hidden="true"><path d="${path}" /></svg>`
    }
    for (const el of all('[data-stars]')) {
      const course = courseOf(el.dataset.stars as BaseId, way)
      const shared = kind === 'race' || kind === 'solo'
      const have = kind === 'race' ? getStars(id as RideId, course) : 0
      const best = shared ? getBest(id as RideId, course) : getScore(kind, id as RideId, course)
      el.querySelectorAll('svg').forEach((svg, i) => {
        svg.classList.toggle('won', !!(have & (1 << i)))
        svg.style.display = kind === 'race' ? '' : 'none'
      })
      el.querySelector('small')!.textContent = best ? `Best: ${scoreText(shared ? 'race' : kind, best)}` : 'Not finished yet'
      el.ariaLabel = kind === 'race' ? `${countStars(have)} of ${GOALS.length} stars with the ${id}` : ''
      el.closest('article')!.querySelector('h3')!.textContent = COURSES[course].name
    }
  }
  const chosen = () => (picks.find((p) => p.checked)?.value ?? 'car') as RideId
  for (const b of all('[data-kind]')) b.addEventListener('click', () => (KIND.set(b.dataset.kind as Kind), choose(chosen())))
  for (const b of all('[data-cruise]')) b.addEventListener('click', () => (CRUISE.set(b.dataset.cruise as CruiseId), choose(chosen())))
  for (const b of all('[data-way]')) b.addEventListener('click', () => (WAY.set(b.dataset.way as Way | ''), choose(chosen())))

  // The number plate: CRUISING, unless they would rather have something else on it. It stays in this browser.
  const plate = $<HTMLInputElement>('#plate')
  plate.value = getPlate()
  plate.addEventListener('input', () => {
    store.set(PLATE, plate.value)
    signed()
  })
  const pick = (id: string) => {
    choose(id)
    store.set(RIDE_KEY, id)
  }
  const refresh: (() => void)[] = [] // what stars change
  const cards = picks.map((p): Card => {
    p.addEventListener('change', () => pick(p.value))
    const id = p.value as RideId
    const ride = p.closest<HTMLElement>('.ride')!
    const canvas = ride.querySelector('canvas')!
    let from: number | null = null // where a hand has hold of it
    const card: Card = { id, canvas, turn: id === 'car' ? 2.5 : 3.8, stale: true, get spinning() { return p.checked && from === null } }

    /** What there is to say about a choice, all in one place beside the bodies: what the one worn is like, or what a locked colour asks for. */
    const says = document.createElement('output')
    const say = (words = getStyle(id).says) => void (says.textContent = words)

    // Paint. Painting a ride picks it too: nobody paints the one they are not taking.
    const pots = ride.querySelector<HTMLElement>('.paints')!
    pots.ariaLabel = `Paint for the ${id}`
    const name = document.createElement('output')
    const show = () => {
      const now = paintOf(store.get(paintKey(id)), id)
      const have = allStars()
      for (const b of pots.querySelectorAll<HTMLElement>('[data-needs]')) b.toggleAttribute('data-shut', have < Number(b.dataset.needs))
      name.textContent = now.name
      say()
      for (const b of pots.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.title === now.name))
      card.stale = true
    }
    for (const { name: title, stars = 0, ...coat } of PAINTS) {
      const b = document.createElement('button')
      b.type = 'button'
      b.title = b.ariaLabel = title
      const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`
      b.style.setProperty('--paint', css(coat.color))
      if (coat.flip) b.style.setProperty('--flip', css(coat.flip))
      if (stars) {
        b.dataset.needs = String(stars)
        b.append(String(stars))
      }
      b.addEventListener('click', () => {
        const have = allStars()
        if (have < stars) {
          return say(`${title} opens with ${stars} race stars. You have ${have}.`)
        }
        store.set(paintKey(id), title)
        pick(id)
        show()
        painted(id, getPaint(id))
      })
      pots.append(b)
    }
    pots.append(name)
    show()
    refresh.push(show)

    // Stripes (on the bike, the rider's leathers) and wheels: the same pots, a row each.
    const extras = ride.querySelector<HTMLElement>('.extras')!
    const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`
    const row = (label: string, key: string, list: { name: string; color?: number; km?: number }[], bare: string) => {
      const pots = document.createElement('div')
      pots.className = 'paints'
      pots.role = 'group'
      pots.ariaLabel = `${label} for the ${id}`
      const what = document.createElement('span')
      what.textContent = label
      const mark = () => {
        const now = list.find((x) => x.name === store.get(key)) ?? list[0]
        const km = getLog().metres / 1000
        for (const b of pots.querySelectorAll('button')) {
          b.setAttribute('aria-pressed', String(b.title === now.name))
          b.toggleAttribute('data-shut', km < Number(b.dataset.km ?? 0))
        }
        say()
        card.stale = true
      }
      pots.append(what)
      for (const { name: title, color, km = 0 } of list) {
        const b = document.createElement('button')
        b.type = 'button'
        b.title = b.ariaLabel = title
        b.style.setProperty('--paint', color === undefined ? bare : css(color))
        if (color === undefined) b.classList.add('bare')
        if (km) {
          b.dataset.km = String(km)
          b.style.setProperty('--flip', css(color!))
          b.dataset.needs = String(km)
          b.append(String(km))
        }
        b.addEventListener('click', () => {
          const driven = getLog().metres / 1000
          if (driven < km) {
            return say(`${title} ${label.toLowerCase()} open after ${km} km on the road. You have ${driven.toFixed(0)}.`)
          }
          store.set(key, title)
          pick(id)
          mark()
          painted(id, getPaint(id))
        })
        pots.append(b)
      }
      extras.append(pots)
      mark()
      refresh.push(mark)
    }
    row(id === 'car' ? 'Stripes' : 'Leathers', stripeKey(id), STRIPES, id === 'car' ? 'transparent' : '#1a1d24')
    if (id === 'car') row('Wheels', rimKey(id), WHEELS, '#c4cad2')

    // What it is like to drive, as bars: they move with the body chosen.
    const specs = ride.querySelector('.specs')!
    const bars = () => specs.replaceChildren(...SPECS.map(([what, share]) => {
      const row = document.createElement('div')
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = what
      const much = Math.min(Math.round(share(tuned(id, getStyle(id))) * 100), 100)
      dd.style.setProperty('--much', `${much}%`)
      dd.ariaLabel = `${much} of 100`
      row.append(dt, dd)
      return row
    }))
    bars()

    // Its bodies: the same machine, dressed and set up three ways.
    const bodies = document.createElement('div')
    bodies.className = 'choice bodies'
    bodies.role = 'group'
    bodies.ariaLabel = `Body of the ${id}`
    const label = document.createElement('span')
    label.textContent = 'Body'
    const wearing = () => {
      const now = getStyle(id)
      for (const b of bodies.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.body === now.id))
      say()
    }
    bodies.append(label)
    for (const style of STYLES[id]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.body = style.id
      b.textContent = style.name
      b.addEventListener('click', () => {
        store.set(styleKey(id), style.id)
        pick(id)
        wearing()
        bars()
        card.stale = true
        styled(id, style)
      })
      bodies.append(b)
    }
    bodies.append(says)
    extras.prepend(bodies)
    wearing()

    // Take hold of it and turn it round.
    let far = 0
    canvas.addEventListener('pointerdown', (e) => {
      from = e.clientX
      far = 0
    })
    addEventListener('pointermove', (e) => {
      if (from === null) return
      card.turn += ((e.clientX - from) / canvas.clientWidth) * 5
      far += Math.abs(e.clientX - from)
      from = e.clientX
      card.stale = true
    })
    for (const end of ['pointerup', 'pointercancel']) addEventListener(end, () => (from = null))
    canvas.addEventListener('click', (e) => far > 6 && e.preventDefault()) // it was turned, not chosen
    canvas.addEventListener('dragstart', (e) => e.preventDefault())
    addEventListener('resize', () => (card.stale = true)) // a turned phone gives it another shape
    return card
  })

  /** Today's drive, the career's twelve nights and the logbook, as they stand now. */
  function season(ride: RideId) {
    const today = daily(dayOf(new Date()))
    const { run, done } = getStreak()
    $('#daily-name').textContent = `${COURSES[today.course].name}, ${KINDS[today.kind].name.toLowerCase()}`
    $('#daily-brief').textContent = KINDS[today.kind].brief
    $('#streak').textContent = done ? `Done for today. ${run} ${run === 1 ? 'day' : 'days'} in a row: come back tomorrow.` : run ? `${run} ${run === 1 ? 'day' : 'days'} in a row. Drive today’s to keep it going.` : 'Finish it to start a run of days.'
    $<HTMLAnchorElement>('#daily-go').hash = hashOf(ride, today)
    $('#daily-go').textContent = done ? 'Drive it again' : 'Drive it'

    const at = getCareer()
    $('#nights').replaceChildren(...CAREER.map((night, i) => {
      const li = document.createElement('li')
      li.className = i < at ? 'is-done' : i === at ? 'is-next' : 'is-shut'
      const words = document.createElement('span')
      const name = document.createElement('b')
      name.textContent = `${COURSES[night.course].name}, ${KINDS[night.kind].name.toLowerCase()}`
      const goal = document.createElement('small')
      goal.textContent = i < at ? 'Done' : night.goal
      words.append(name, goal)
      li.append(words)
      if (i <= at) {
        const go = document.createElement('a')
        go.className = i === at ? 'main' : 'main ghost'
        go.hash = hashOf(ride, night)
        go.textContent = i === at ? 'Drive' : 'Again'
        go.ariaLabel = `${go.textContent}: night ${i + 1}, ${name.textContent}`
        li.append(go)
      }
      return li
    }))

    const log = getLog()
    const facts: [string, string][] = [
      ['Driven', `${(log.metres / 1000).toFixed(log.metres < 100_000 ? 1 : 0)} km`],
      ['At the wheel', clockText(log.seconds)],
      ['Races finished', `${log.finishes} of ${log.starts}`],
      ['Wins', String(log.wins)],
      ['Finished without a wreck', String(log.clean)],
      ['Career', `${at} of ${CAREER.length} nights`],
      ['Top speed', `${Math.round(log.top * 3.6)} km/h`],
      ['Longest drift', `${Math.round(log.drift)} m`],
      ['Longest jump', `${log.air.toFixed(1)} s`],
      ['Longest wheelie', `${Math.round(log.wheelie)} m`],
      ['Perfect nitros', String(log.perfect)],
      ['Cars passed', String(log.passed)],
    ]
    const stuck = getStickers()
    $('#stickers').replaceChildren(...STICKERS.map((s) => {
      const li = document.createElement('li')
      li.className = stuck.has(s.id) ? 'is-done' : ''
      li.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#star" /></svg>'
      const name = document.createElement('b')
      name.textContent = s.name
      const how = document.createElement('small')
      how.textContent = stuck.has(s.id) ? 'Earned' : s.how
      li.append(name, how)
      return li
    }))
    $('#log').replaceChildren(...facts.map(([what, much]) => {
      const div = document.createElement('div')
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = what
      dd.textContent = much
      div.append(dt, dd)
      return div
    }))
  }

  return {
    /** Which film the visible part of the page shows, if any. */
    reel: () => reel,
    /** The garage's pictures that can be seen. */
    cards: () => cards.filter(({ canvas }) => {
      const r = canvas.getBoundingClientRect()
      return r.bottom > 0 && r.top < innerHeight
    }),
    /** Show the page at #id, or at the top. */
    open(hash: string) {
      choose(store.get(RIDE_KEY) === 'bike' ? 'bike' : 'car')
      for (const p of picks) {
        const stars = starsWith(p.value as RideId)
        const { metres, seconds } = getLongest(p.value as RideId)
        const lines = [stars && `${stars} race ${stars === 1 ? 'star' : 'stars'}`, metres >= 100 && `Longest drive: ${(metres / 1000).toFixed(1)} km in ${clockText(seconds)}`]
        p.closest('.ride')!.querySelector('.best')!.textContent = lines.filter(Boolean).join('\n') || 'Not driven yet'
      }
      for (const again of refresh) again()
      season(chosen())
      const target = /^#[a-z]+$/.test(hash) ? page.querySelector(hash) : null
      if (target) target.scrollIntoView({ behavior: 'instant' })
      onScroll()
    },
  }
}
