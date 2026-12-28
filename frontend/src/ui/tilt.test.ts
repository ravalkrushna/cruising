import { expect, test } from 'bun:test'
import { FULL, leanOf, steerOf } from './tilt'

/** The angles a phone reports when the page is turned by `turned`, the screen leans back `back` from upright and its right edge hangs `lean` lower. */
function held(turned: number, back: number, lean: number): [number, number, number] {
  const r = Math.PI / 180
  // Straight up, as seen on the screen (right, up, out of it), then on the phone's own axes.
  const [x, y, z] = [-Math.sin(lean * r), Math.cos(lean * r) * Math.cos(back * r), Math.cos(lean * r) * Math.sin(back * r)]
  const [c, s] = [Math.cos(turned * r), Math.sin(turned * r)]
  const up = [x * c + y * s, -x * s + y * c, z]
  // The browser's way round: gamma stays within 90, beta takes the rest.
  const gamma = Math.atan2(-up[0] * Math.sign(up[2] || 1), Math.abs(up[2])) / r
  const beta = Math.atan2(up[1], Math.hypot(up[0], up[2]) * Math.sign(up[2] || 1)) / r
  return [beta, gamma, turned]
}

test('the lean is the same upright, sideways either way, sitting up or lying back', () => {
  for (const turned of [0, 90, -90, 270, 180])
    for (const back of [2, 30, 60, 88, 100, 130]) for (const lean of [-40, -12, 0, 5, 25]) expect(leanOf(...held(turned, back, lean))).toBeCloseTo(lean, 4)
})

test('a phone in real hands, by the numbers browsers document', () => {
  expect(leanOf(0, 0, 0)).toBeCloseTo(0) // flat on a table
  expect(leanOf(0, 20, 0)).toBeCloseTo(20) // its right edge pushed down
  expect(leanOf(20, -60, 90)).toBeCloseTo(20) // sideways, top to the left
  expect(leanOf(20, 60, -90)).toBeCloseTo(-20) // sideways, top to the right
})

test('a steady hand goes straight and full lock comes before the screen turns round', () => {
  expect(steerOf(1.9)).toBeCloseTo(0)
  expect(steerOf(-1.9)).toBeCloseTo(0)
  expect(steerOf(FULL)).toBe(1)
  expect(steerOf(-70)).toBe(-1)
  expect(steerOf(7)).toBeLessThan(0.25)
  expect(steerOf(12)).toBeGreaterThan(0.3) // enough to start a slide
  expect(FULL).toBeLessThan(35)
})
