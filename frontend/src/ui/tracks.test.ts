import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { shuffle, STATIONS, TRACKS } from './tracks'

test('a shuffle plays every song once and never the same one twice running', () => {
  let last = TRACKS[0]
  const openers = new Set<string>()
  for (let round = 0; round < 300; round++) {
    const order = shuffle(TRACKS, last)
    expect(new Set(order).size).toBe(TRACKS.length)
    expect(order[0]).not.toBe(last)
    openers.add(order[0].title)
    last = order.at(-1)!
  }
  expect(openers.size).toBe(TRACKS.length)
  expect(shuffle([1], 1)).toEqual([1])
})

test('every song and its maker are credited, on the page and in the file', () => {
  for (const file of ['../../index.html', '../../../CREDITS.md']) {
    const credits = readFileSync(new URL(file, import.meta.url), 'utf8')
    for (const { title, by } of TRACKS) for (const name of [title, by]) expect(credits).toContain(name)
  }
})

test('every song is on exactly one radio station', () => {
  const played = Object.values(STATIONS).flatMap((station) => station.songs)
  expect(played.length).toBe(TRACKS.length)
  expect(new Set(played).size).toBe(TRACKS.length)
})
