import { expect, test } from 'bun:test'
import { DAY, EVENING, MORNING, shower, sunHeight, sunWay } from './weather'

const every = <T>(what: (s: number) => T, from = 0, to = DAY * 2) => Array.from({ length: to - from + 1 }, (_, i) => what(from + i))

test('an endless drive starts dry at night, and its showers come and go', () => {
  expect(Math.max(...every(shower, 0, 75))).toBe(0)
  expect(shower(130)).toBe(1)
  const wet = every(shower).filter((r) => r > 0).length / (DAY * 2)
  expect(wet).toBeGreaterThan(0.25)
  expect(wet).toBeLessThan(0.45)
})

test('it never rains on the sunrise, the day or the sunset', () => {
  for (let s = 0; s <= DAY * 2; s++) if (sunHeight(s) > -0.1) expect(shower(s)).toBe(0)
})

test('night turns to dawn, then day, then night again, for as long as you drive', () => {
  expect(sunHeight(0)).toBeLessThan(-0.9)
  expect(sunHeight(MORNING - 30)).toBeLessThan(0)
  expect(sunHeight((MORNING + EVENING) / 2)).toBeGreaterThan(0.5)
  expect(sunHeight(EVENING + 60)).toBeLessThan(-0.3)
  for (const s of [0, 100, 300, 600]) expect(sunHeight(s + DAY * 3)).toBeCloseTo(sunHeight(s), 6)
  // No jumps: the sun never moves more than the eye would forgive in a second.
  const all = every(sunHeight)
  for (let i = 1; i < all.length; i++) expect(Math.abs(all[i] - all[i - 1])).toBeLessThan(0.01)
})

test('while it is up, the sun stands over the sea and ahead', () => {
  for (const way of every(sunWay, MORNING, EVENING)) {
    expect(way).toBeGreaterThan(0.3)
    expect(way).toBeLessThan(1.1)
  }
})
