import { expect, test } from 'bun:test'
import { buildQuality } from './quality'

/** Run it for a while against a screen that draws at fps(level). */
function run(q: ReturnType<typeof buildQuality>, fps: (level: number) => number, seconds = 30) {
  const seen: number[] = []
  for (let i = 0; i < seconds; i++) {
    q.judge(fps(q.level))
    seen.push(q.level)
  }
  return seen
}
/** A computer that draws the best picture at this rate, and each cheaper one half as fast again. */
const slow = (best: number) => (level: number) => Math.min(60, best * 1.5 ** level)

test('a slow computer gets a cheaper picture until it runs smoothly', () => {
  expect(run(buildQuality(4), slow(30), 12).at(-1)).toBe(2)
  expect(run(buildQuality(4), slow(5), 60).at(-1)).toBe(4)
})

test('a browser that limits the rate itself keeps the best picture, and full speed is noticed when it comes back', () => {
  const q = buildQuality(4)
  expect(run(q, () => 30).at(-1)).toBe(0)
  expect(run(q, () => 60).at(-1)).toBe(0)
  expect(run(q, slow(30), 12).at(-1)).toBe(2)
})

test('the best picture comes back after the computer was busy for a moment', () => {
  const q = buildQuality(4)
  expect(run(q, slow(30), 12).at(-1)).toBeGreaterThan(0)
  expect(run(q, () => 60, 60).at(-1)).toBe(0)
})

test('a computer that really is slow is not tried over and over', () => {
  const seen = run(buildQuality(4), slow(30), 900)
  expect(seen.filter((l) => l < 2).length).toBeLessThan(20)
})

test('one step that does not help yet is not taken for a limit of the browser', () => {
  expect(run(buildQuality(4), (level) => (level < 2 ? 38 : 60), 12).at(-1)).toBe(2)
})

test('sharpness is kept while the game is playable, and given up only on a really slow computer', () => {
  // Low Power Mode on a good laptop: 37 at the full picture, a little more with each step.
  const seen = run(buildQuality(6, 2), (level) => 37 * 1.1 ** level, 600)
  expect(Math.max(...seen)).toBe(2)
  expect(run(buildQuality(6, 2), slow(8), 60).at(-1)).toBeGreaterThan(2)
})
