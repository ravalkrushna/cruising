import * as THREE from 'three'
import type { Rival } from '../game/traffic'
import type { Vehicle } from '../game/vehicle'

/** Metres: how far ahead a name is still shown, and how close behind somebody has to be to be worth a warning. */
const AHEAD = 170
const BEHIND = 32

/** The rivals' names over their roofs, with how far ahead they are, and an arrow at the bottom for the one on your tail. */
export function buildTags(box: HTMLElement, tail: HTMLElement) {
  const p = new THREE.Vector3()
  const make = () => {
    const el = document.createElement('p')
    el.append(document.createElement('b'), document.createElement('span'))
    box.append(el)
    return el
  }
  const tags = [make(), make(), make(), make()]
  // Where the words under the clock end. No name climbs onto them.
  let top = 0
  const measure = () => (top = Math.max(...['#place', '#next-gate'].map((q) => document.querySelector(q)!.getBoundingClientRect().bottom)))
  addEventListener('resize', measure)
  let was = false
  const fill = (el: HTMLElement, r: Rival, metres: number) => {
    el.style.setProperty('--mark', r.mark)
    el.children[0].textContent = r.name
    el.children[1].textContent = `${Math.round(metres)} m`
  }
  /** at gives where a rival's model stands. */
  return (camera: THREE.Camera, on: boolean, me: Vehicle, rivals: Rival[], at: (i: number) => THREE.Vector3) => {
    if (on && !was) measure()
    was = on
    const taken: [number, number][] = []
    // Only the next one or two to catch: a whole pack far ahead is a heap of names.
    const next = rivals.filter((r) => r.v.s > me.s + 3).sort((a, b) => a.v.s - b.v.s).slice(0, document.body.classList.contains('touch') ? 1 : 2)
    // The nearest first: its name keeps its place over the roof, and those further off move up out of the way.
    const order = tags.map((_, i) => i).sort((a, b) => (rivals[a]?.v.s ?? 1e9) - (rivals[b]?.v.s ?? 1e9))
    for (const i of order) {
      const el = tags[i]
      const r = rivals[i]
      const gap = r ? r.v.s - me.s : 0
      const near = on && next.includes(r) && gap < AHEAD
      if (near) p.copy(at(i)).setY(at(i).y + (r.v.ride.id === 'car' ? 1.7 : 1.95)).project(camera)
      const shown = near && p.z < 1 && Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.9
      el.style.opacity = shown ? String(Math.min((AHEAD - gap) / 40, 1)) : '0'
      if (!shown) continue
      const x = ((p.x + 1) / 2) * innerWidth
      let y = Math.max(((1 - p.y) / 2) * innerHeight, top + 32)
      while (taken.some(([a, b]) => Math.abs(a - x) < 118 && Math.abs(b - y) < 31)) y -= 31 // one above the other, not on top
      if (y < top + 32) {
        el.style.opacity = '0' // no room above the first
        continue
      }
      taken.push([x, y])
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
      fill(el, r, gap)
    }
    const chaser = on ? rivals.filter((r) => r.v.s < me.s - 4 && r.v.s > me.s - BEHIND).sort((a, b) => b.v.s - a.v.s)[0] : undefined
    tail.classList.toggle('on', !!chaser)
    if (!chaser) return
    fill(tail, chaser, me.s - chaser.v.s)
    tail.style.setProperty('--x', `${Math.min(Math.max((chaser.v.d - me.d) * 2.4, -13), 13).toFixed(1)}vw`)
  }
}
