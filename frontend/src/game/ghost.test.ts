import { beforeAll, expect, test } from 'bun:test'
import { autopilot } from './autopilot'
import { cameBy, haunt, newGhost, newRecorder, pack, record, unpack } from './ghost'
import { RIDES } from './rides'
import { road, ROADS, useRoad } from './track'
import { newVehicle, stepVehicle } from './vehicle'

beforeAll(() => useRoad(ROADS.coast))

for (const id of ['car', 'bike'] as const)
  test(`the ghost of the ${id} drives the run it was made from`, () => {
    const v = newVehicle(road.start, 2.1, RIDES[id])
    const tape = newRecorder()
    const seen: { t: number; s: number; x: number; z: number; h: number; lean: number; y: number }[] = []
    let t = 0
    // Uneven frames, as on a real computer.
    while (v.s < road.finish && t < 240) {
      const dt = [1 / 60, 1 / 60, 1 / 30, 1 / 120][Math.floor(t * 7) % 4]
      stepVehicle(v, autopilot(v, 1, 99), dt)
      record(tape, v, dt)
      t += dt
      seen.push({ t, s: v.s, x: v.x, z: v.z, h: v.h, lean: v.lean, y: v.y })
    }
    expect(v.s).toBeGreaterThan(road.finish)

    const text = pack(12.34, tape)
    expect(text.length).toBeLessThan(40_000) // browsers give a site 5 MB in all
    const g = unpack(text)!
    expect(g.left).toBe(12.34)
    const ghost = newGhost(RIDES[id])
    for (const was of seen.filter((w) => w.t < t - 0.1)) {
      haunt(g, ghost, was.t)
      expect(Math.hypot(ghost.x - was.x, ghost.z - was.z)).toBeLessThan(0.1)
      expect(Math.abs(ghost.lean - was.lean)).toBeLessThan(0.1)
    }
    // It says when it came by, and is over when the run was.
    const half = seen[seen.length >> 1]
    expect(Math.abs(cameBy(g, half.s) - half.t)).toBeLessThan(0.12)
    expect(haunt(g, ghost, t / 2)).toBe(true)
    expect(haunt(g, ghost, t + 1)).toBe(false)
    expect(ghost.s).toBeGreaterThan(road.finish - 10)
  })

test('a ghost that was kept badly is no ghost', () => {
  for (const bad of [null, '', 'x', '12.3', '12.3 !!!', '12.3 AAAA', '12.3 x AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==', '0 5 AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==', '12.3 5 AAAAAAAAAAAAAAAAAAA=']) expect(unpack(bad)).toBeNull()
})
