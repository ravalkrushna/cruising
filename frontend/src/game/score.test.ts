import { expect, test } from 'bun:test'
import { PAINTS } from './paints'
import { COURSES, RACES } from './route'
import { RIDES } from './rides'
import { backwards, countStars, GOALS, newFeats, note, starsFor } from './score'
import { at } from './track'
import { newVehicle } from './vehicle'

test('a race gives one star for the finish, one for winning and one for time to spare, and they add up over several runs', () => {
  const { gold } = COURSES.pass
  expect(countStars(starsFor('pass', 4, 2))).toBe(1)
  expect(countStars(starsFor('pass', 1, 2))).toBe(2)
  expect(countStars(starsFor('pass', 1, gold))).toBe(3)
  expect(countStars(starsFor('pass', 1, 2) | starsFor('pass', 3, gold))).toBe(3)
})

test('the roads as they were built give stars enough for the last of the special paints, mirrors and reverses left aside', () => {
  const all = RACES.length * Object.keys(RIDES).length * GOALS.length
  expect(Math.max(...PAINTS.map((p) => p.stars ?? 0))).toBeLessThanOrEqual(all)
})

test('the card keeps the best of each thing, not the last', () => {
  const f = newFeats()
  for (const much of [80, 210, 40]) note(f, { what: 'drift', much })
  note(f, { what: 'perfect', much: 1 })
  note(f, { what: 'perfect', much: 1 })
  note(f, { what: 'knock', much: 1 }) // traffic, not a rival
  note(f, { what: 'knock', much: 2 })
  expect(f).toMatchObject({ drift: 210, perfect: 2, downed: 1 })
})

test('it knows which way the ride faces, in a slide as well', () => {
  const v = newVehicle(600)
  const { h } = at(600)
  expect(backwards(v, h)).toBeLessThan(-0.99)
  v.h = h + 0.9 // a long slide
  expect(backwards(v, h)).toBeLessThan(0)
  v.h = h + Math.PI
  expect(backwards(v, h)).toBeGreaterThan(0.99)
})
