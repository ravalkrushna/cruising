import { clockText, type Race, type Trip } from '../game/race'
import { road } from '../game/track'
import type { Vehicle } from '../game/vehicle'
import { drawMap } from './map'

export type State = 'loading' | 'landing' | 'countdown' | 'race' | 'finished' | 'over'
export const $ = <T extends Element = HTMLElement>(q: string) => document.querySelector<T>(q)!

export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`

/** In a row of buttons marked data-<what>, the one with this value is the one in force. */
export function press(what: string, value: string) {
  for (const b of document.querySelectorAll<HTMLElement>(`[data-${what}]`)) b.setAttribute('aria-pressed', String(b.dataset[what] === value))
}

export function buildHud() {
  const time = $('#time')
  const kmh = $('#kmh')
  const gear = $('#gear')
  const revs = $('#revs')
  const bonus = $('#bonus')
  const count = $('#count')
  const say = $('#say')
  const driven = $('#driven')
  const far = $('#far')
  const track = $('#track')
  const place = $('#place')
  const nextGate = $('#next-gate')
  let stood = 0 // the place shown last
  const nitro = $('#nitro')
  const call = $('#call')
  const lean = $('#lean')
  const live = $('#live')
  const tip = $('#tip')
  let map: ReturnType<typeof drawMap> = () => {}
  let musicAt = 'normal'

  /** Restart a one-shot CSS animation. */
  const play = (el: HTMLElement) => {
    el.classList.remove('go')
    void el.offsetWidth
    el.classList.add('go')
  }
  const shown = new Map<Element, string>()
  const set = (el: Element, text: string) => {
    if (shown.get(el) === text) return
    shown.set(el, text)
    el.textContent = text
  }

  return {
    /** Another race: draw its road. marks are the rivals' colours. */
    course: (marks: string[]) => (map = drawMap($<SVGSVGElement>('#map'), marks)),
    state(s: State) {
      document.body.dataset.state = s
      // Move focus to the screen's own button so Enter works straight away.
      const button = { finished: '#restart', over: '#retry' }[s as string]
      if (button) $(button).focus({ preventScroll: true })
      // A sheet that is open (the keys) keeps the cursor.
      else if (!document.activeElement?.closest('dialog[open]')) (document.activeElement as HTMLElement | null)?.blur()
    },
    /** run: the race, with your place in it and how far along the road the rivals are, or the trip so far on an endless drive. */
    /** tally: what this kind of drive counts instead of a place, as a number and what it is of. */
    update(run: Race | Trip, v: Vehicle, position: number, rivals: number[], ghost: number | null, tally: [string, string] | null = null) {
      set(kmh, String(Math.round(Math.abs(v.speed) * 3.6)))
      set(gear, v.speed < -0.5 ? 'R' : String(v.gear + 1))
      revs.style.setProperty('--revs', v.revs.toFixed(3))
      revs.classList.toggle('red', v.revs > 0.9)
      nitro.style.setProperty('--tank', v.nitro.toFixed(3))
      nitro.style.setProperty('--from', v.zone[0].toFixed(3))
      nitro.style.setProperty('--to', v.zone[1].toFixed(3))
      nitro.className = v.boost === 2 ? 'perfect' : v.boost ? 'burning' : v.nitro > 0.98 ? 'full' : v.nitro > 0.12 ? 'ready' : ''
      if (v.ride.id === 'bike') {
        const deg = Math.round((v.lean * 180) / Math.PI)
        set(lean.querySelector('b')!, `${Math.abs(deg)}°`)
        lean.style.setProperty('--lean', `${deg}deg`)
      }
      const race = 'result' in run ? run : null
      document.body.classList.toggle('low', !!race && race.time < 10 && document.body.dataset.state === 'race')
      if (!race) {
        const trip = run as Trip
        set(driven, clockText(trip.seconds))
        set(far, `${(trip.metres / 1000).toFixed(1)} km`)
        return
      }
      // Alone on the road there is no place to be in.
      place.hidden = !tally && !rivals.length
      set(place.querySelector('b')!, tally ? tally[0] : ordinal(position))
      set(place.querySelector('span')!, tally ? tally[1] : `of ${rivals.length + 1}`)
      place.classList.toggle('first', !tally && position === 1)
      if (!tally && position < stood && document.body.dataset.state === 'race') play(place) // one more is behind you
      stood = position
      // What the clock is for. In tens of metres, or the last digit is a blur.
      const gate = race.nextGate < race.gates ? road.gates[race.nextGate] : undefined
      const metres = Math.max(Math.ceil(((gate ?? race.finish) - v.s) / 10) * 10, 0)
      set(nextGate, gate === undefined ? `Finish in ${metres} m` : `+10 s in ${metres} m`)
      // Round up, so 0.0 only ever shows when the time is really gone.
      set(time, (Math.ceil(race.time * 10 - 1e-6) / 10).toFixed(1))
      map(v.s, rivals, ghost)
    },
    keys: (on: boolean) => document.body.classList.toggle('show-keys', on),
    bonus: () => play(bonus),
    /** Something worth a cheer. run counts how many came one after another. */
    call(text: string, run: number, big = false) {
      call.querySelector('b')!.textContent = text
      call.querySelector('span')!.textContent = run > 1 ? `×${run}` : ''
      call.classList.toggle('big', big)
      play(call)
    },
    /** What is going on right now, counting up: a slide, a wheelie, a jump. Empty hides it. */
    live(text: string, run = 0) {
      live.classList.toggle('on', !!text)
      if (!text) return
      set(live.querySelector('b')!, text)
      set(live.querySelector('span')!, run > 1 ? `×${run}` : '')
    },
    /** A word of advice, with the key or button it is about. now makes it urgent. Empty hides it. */
    tip(text: string, key = '', control = '', now = false) {
      tip.classList.toggle('on', !!text)
      tip.classList.toggle('now', now)
      document.body.dataset.hint = text ? control : ''
      if (!text) return
      set(tip.querySelector('b')!, text)
      set(tip.querySelector('kbd')!, key)
    },
    wrong: (on: boolean) => document.body.classList.toggle('wrong', on),
    /** A sticker has been earned: its name, for a moment, wherever the player is. */
    sticker(name: string) {
      const el = $('#sticker')
      el.querySelector('b')!.textContent = name
      play(el)
    },
    /** The card at the end of a race. stars has true for each one earned in this run. */
    card(stars: { words: string; now: boolean; before: boolean }[], facts: [name: string, much: string][]) {
      $('#stars').replaceChildren(...stars.map(({ words, now, before }, i) => {
        const li = document.createElement('li')
        li.className = now ? 'won' : before ? 'had' : ''
        li.style.setProperty('--i', String(i))
        li.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#star" /></svg>'
        li.append(words)
        return li
      }))
      $('#card').replaceChildren(...facts.map(([name, much]) => {
        const div = document.createElement('div')
        const dt = document.createElement('dt')
        const dd = document.createElement('dd')
        dt.textContent = name
        dd.textContent = much
        div.append(dt, dd)
        return div
      }))
    },
    /** Names the song as it starts. */
    song(song: { title: string; by: string }) {
      track.querySelector('b')!.textContent = song.title
      track.querySelector('span')!.textContent = song.by
      play(track)
    },
    /** loud is the volume it is set to, for the row of plates in the pause menu. */
    music(on: boolean, loud = musicAt) {
      musicAt = loud
      $('#music').classList.toggle('is-off', !on)
      press('music', on ? loud : 'off')
    },
    count(text: string) {
      count.textContent = text
      play(count)
    },
    say(text: string) {
      say.textContent = text
    },
  }
}
