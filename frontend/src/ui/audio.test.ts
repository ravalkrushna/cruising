import { expect, test } from 'bun:test'
import { RIDES } from '../game/rides'
import { blend } from './audio'
import { LOOPS } from './engines'

test('the engine never falls silent or doubles up between two recordings', () => {
  for (const ride of ['car', 'bike'] as const)
    for (let f = 30; f < 500; f += 3) {
      const loud = blend(f, LOOPS[ride])
      expect(loud.reduce((sum, v) => sum + v * v, 0)).toBeCloseTo(1, 5)
      expect(loud.filter((v) => v > 1e-9).length).toBeLessThanOrEqual(2)
    }
})

test('no recording is bent far from the pitch it was made at', () => {
  const raise = { car: 1, bike: 1.5 }
  for (const ride of ['car', 'bike'] as const) {
    const [low, high] = RIDES[ride].note
    for (let f = low; f <= high; f += 2)
      blend(f, LOOPS[ride].map(([hz, at, length]) => [hz * raise[ride], at, length] as const)).forEach((loud, i) => {
        if (loud > 0.3) expect(Math.abs(Math.log2(f / (LOOPS[ride][i][0] * raise[ride])))).toBeLessThan(0.75)
      })
  }
})
