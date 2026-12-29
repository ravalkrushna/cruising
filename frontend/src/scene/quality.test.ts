import { describe, expect, test } from 'bun:test'
import { buildQuality, every, LADDERS, type Rung, refreshOf } from './quality'

const HZ60 = 1000 / 60
const beat = (quick: boolean, refresh = HZ60) => every(quick, refresh) * refresh
/** A computer on which a full picture takes this long: some of it whatever the size, the rest by the pixel, and far more with smoothing. */
const computer = (full: number, ladder: Rung[], q: { level: number }) => () => {
  const { part, samples } = ladder[q.level]
  return full * (0.3 + 0.7 * part * part) * (samples ? 2.6 : 1)
}
const fitted = (full: number, ladder = LADDERS.sharp, floor = 0) => {
  const q = buildQuality(ladder, floor)
  q.fit(computer(full, ladder, q), beat)
  return q
}

describe('the beat', () => {
  test('is even on every screen: 50 to 75 pictures a second when quick, 25 to 40 when calm', () => {
    for (const hz of [60, 75, 90, 100, 120, 144, 165, 240]) {
      const quick = hz / every(true, 1000 / hz)
      const calm = hz / every(false, 1000 / hz)
      expect(quick).toBeGreaterThanOrEqual(45)
      expect(quick).toBeLessThanOrEqual(76)
      expect(calm).toBeGreaterThanOrEqual(25)
      expect(calm).toBeLessThanOrEqual(41)
    }
  })
  test('on an ordinary screen is 60 or 30, and nothing between', () => {
    expect(every(true, HZ60)).toBe(1)
    expect(every(false, HZ60)).toBe(2)
  })
  test('the refresh is found among calls that come late, and a ragged clock does not pass for a faster screen', () => {
    const calls = (of: (i: number) => number) => Array.from({ length: 60 }, (_, i) => of(i))
    expect(refreshOf(calls((i) => (i % 3 ? 16.7 : 33.4)), 10)).toBeCloseTo(16.7) // Chrome, a third of them late
    expect(refreshOf(calls(() => 8.3), 16.7)).toBeCloseTo(8.3)
    expect(refreshOf(calls((i) => (i % 3 ? 17 : 16)), 10)).toBeCloseTo(16.67, 1) // Safari at rest
    for (const most of [1, 2, 4, 8, 12, 16]) { // Safari, busy: every call late by anything up to this many ms
      const late = (i: number) => (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1) * most
      const found = refreshOf(calls((i) => 16.7 + late(i + 1) - late(i)), 16.7)
      expect(Math.abs(found / 16.7 - 1)).toBeLessThan(0.03)
    }
  })
  test('a browser that itself keeps to 30 is drawn on each of its calls', () => {
    expect(every(false, 1000 / 30)).toBe(1)
  })
})

describe('finding the rung before anybody is looking', () => {
  test('a fast computer gets everything', () => {
    expect(fitted(2).level).toBe(0)
  })
  test('a computer that would run at 35 to 45 gets an even 30 and a picture as sharp as the screen, not a soft one at an uneven rate', () => {
    for (const ms of [18, 20, 22]) {
      const { rung } = fitted(ms, LADDERS.sharp, 1)
      expect(rung.quick).toBe(false)
      expect(rung.part).toBe(1)
    }
  })
  test('a slower one keeps the calm beat with fewer pixels', () => {
    const { rung } = fitted(38, LADDERS.sharp, 1)
    expect(rung.quick).toBe(false)
    expect(rung.part).toBeLessThan(1)
    expect(rung.part).toBeGreaterThanOrEqual(0.6)
  })
  test('whoever asks for smooth keeps the quick beat for longer', () => {
    expect(fitted(17, LADDERS.smooth, 1).rung.quick).toBe(true)
    expect(fitted(17, LADDERS.sharp, 1).rung.quick).toBe(false)
  })
  test('it asks a slow computer only a few times', () => {
    const q = buildQuality(LADDERS.sharp, 1)
    let asked = 0
    const cost = computer(400, LADDERS.sharp, q)
    q.fit(() => (asked++, cost()), beat)
    expect(q.level).toBe(LADDERS.sharp.length - 1)
    expect(asked).toBeLessThanOrEqual(2)
  })
  test('it never begins above where it is told to', () => {
    expect(fitted(1, LADDERS.sharp, 1).level).toBe(1)
  })
})

describe('on the road', () => {
  const seconds = (q: ReturnType<typeof buildQuality>, n: number, kept: (level: number) => number) => {
    const seen: number[] = []
    for (let i = 0; i < n; i++) {
      q.judge(kept(q.level))
      seen.push(q.level)
    }
    return seen
  }
  test('nothing changes while the beat is kept', () => {
    const q = fitted(20, LADDERS.sharp, 1)
    const { level } = q
    expect(new Set(seconds(q, 600, () => 1))).toEqual(new Set([level]))
  })
  test('one picture in ten coming late is not good enough', () => {
    const q = buildQuality()
    for (let i = 0; i < 2; i++) q.judge(0.9)
    expect(q.level).toBe(1)
  })
  test('one bad second is forgiven, two are not', () => {
    const q = fitted(2)
    q.judge(0.5)
    q.judge(1)
    expect(q.level).toBe(0)
    q.judge(0.5)
    q.judge(0.5)
    expect(q.level).toBe(1)
  })
  test('sharpness given away for nothing is taken back, and what helps is kept', () => {
    const calm = LADDERS.sharp.findIndex((r) => !r.quick)
    const drive = (kept: (level: number) => number) => {
      const q = buildQuality(LADDERS.sharp, calm)
      const seen = Array.from({ length: 40 }, () => (q.judge(kept(q.level)), q.level))
      return { end: q.level, low: Math.max(...seen) }
    }
    expect(drive(() => 0.8)).toEqual({ end: calm, low: calm + 2 }) // another program is in the way
    expect(drive((level) => [0.5, 0.65, 0.8, 1, 1][level - calm]).low).toBe(calm + 3) // the chip is
    expect(drive((level) => 0.4 + 0.1 * (level - calm)).end).toBe(LADDERS.sharp.length - 1) // so slow that nothing is enough, but every bit helps
  })
  test('after a busy moment it goes back to where it was, and no further', () => {
    const q = fitted(2, LADDERS.sharp, 1)
    seconds(q, 4, () => 0.5)
    expect(q.level).toBe(3)
    expect(seconds(q, 60, () => 1).at(-1)).toBe(1)
    expect(seconds(q, 200, () => 1).at(-1)).toBe(1)
  })
  test('measured in a busy moment, it finds its way up again, and asks before it tries', () => {
    let asked = 0
    const sums = (busy: () => number) => {
      const q = buildQuality()
      q.fit((quickly) => (asked += +!!quickly, 20 * busy() * LADDERS.sharp[q.level].part ** 2 * (q.level ? 1 : 2.2)), (quick) => 1000 / (quick ? 60 : 30))
      return q
    }
    let busy = 4
    const q = sums(() => busy)
    expect(q.rung).toEqual({ quick: false, part: 0.5, samples: 0 })
    busy = 1 // 20 ms for a full picture: a sharp one at 30 a second
    const best = LADDERS.sharp.findIndex((r) => !r.quick)
    expect(seconds(q, 120, () => 1).at(-1)).toBe(best)
    asked = 0
    expect(Math.min(...seconds(q, 1200, () => 1))).toBe(best) // there is no room for more, and nobody has to see it tried
    expect(asked).toBeLessThan(8)
  })
  test('a rung that proves too much is not tried over and over', () => {
    const q = fitted(2)
    const seen = seconds(q, 900, (level) => (level < 2 ? 0.6 : 1))
    expect(seen.filter((l) => l < 2).length).toBeLessThan(20)
  })
})
