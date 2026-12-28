import { at, road as race } from '../game/track'
import { roadMap } from '../scene/road'

// Dots are lines of no length with round ends: unlike a circle, a line can keep its width on screen however far the map is
// scaled down, and seven kilometres of road scaled to a hand's height would leave a circle one pixel wide.
const DOT = 'M0 0h.01'

/** Draws the race's road into an SVG, with a dot of each rival's own colour, and returns a function that moves you to arc length s, and the rivals and your ghost to theirs. */
export function drawMap(svg: SVGSVGElement, marks: string[]) {
  const { start, finish, gates } = race
  const plan = roadMap()
  for (const old of svg.querySelectorAll('.gates path, .rivals path')) old.remove() // the last race's
  const edge = 30
  svg.setAttribute('viewBox', `${-edge} ${-edge} ${plan.width + edge * 2} ${plan.height + edge * 2}`)
  const road = svg.querySelector<SVGPathElement>('path.road')!
  const done = svg.querySelector<SVGPathElement>('path.done')!
  const me = svg.querySelector('.me')!
  for (const line of [road, svg.querySelector('path.casing')!]) line.setAttribute('d', plan.path)
  const points = plan.path.slice(1).split('L')
  const dot = (into: string) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    el.setAttribute('d', DOT)
    svg.querySelector(into)!.append(el)
    return el
  }
  const put = (el: Element, s: number) => {
    const c = at(Math.min(Math.max(s, start), finish))
    const [x, y] = plan.plot(c.x, c.z)
    el.setAttribute('transform', `translate(${x.toFixed(0)} ${y.toFixed(0)})`)
    return [x, y]
  }
  const dots = [...gates, finish].map((s, i) => {
    const el = dot('.gates')
    put(el, s)
    if (i === gates.length) el.classList.add('line')
    return { dot: el, s }
  })
  const others = marks.map((color) => {
    const el = dot('.rivals')
    el.style.stroke = color
    return el
  })
  const mine = dot('.rivals')
  mine.classList.add('ghost')
  return (s: number, rivals: number[], ghost: number | null) => {
    const [x, y] = put(me, s)
    mine.style.display = ghost === null ? 'none' : ''
    if (ghost !== null) put(mine, ghost)
    others.forEach((el, i) => {
      el.style.display = i < rivals.length ? '' : 'none'
      if (i < rivals.length) put(el, rivals[i])
    })
    const f = Math.min(Math.max((s - start) / (finish - start), 0), 1)
    done.setAttribute('d', `M${points.slice(0, Math.round(f * (points.length - 1)) + 1).join('L')}L${x.toFixed(0)} ${y.toFixed(0)}`)
    for (const d of dots) d.dot.classList.toggle('passed', s >= d.s)
  }
}
