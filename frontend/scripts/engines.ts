// Cuts steady engine loops out of a recording of a car pulling through the revs. Run it only to change them; needs ffmpeg.
//   bun scripts/engines.ts <v8.opus> <four.opus>     (sources in cruising/CREDITS.md)
// For each ride it writes one mp3 of loops laid end to end, and src/ui/engines.ts says where each lies and its pitch.
import { $ } from 'bun'

const RATE = 32000
const SLOW = 8000 // enough to follow the pitch
const JOIN = Math.round(0.1 * RATE)
const [v8, four] = process.argv.slice(2)

/** Passages where the engine climbs cleanly: [from s, to s, lowest Hz, highest Hz, the pitches to cut loops at]. */
const RIDES: Record<string, { file: string; pulls: [number, number, number, number, number[]][] }> = {
  car: { file: v8, pulls: [[101.6, 107.2, 45, 230, [54, 85, 115, 153, 200]]] },
  bike: { file: four, pulls: [[14.5, 22, 55, 300, [75, 121]], [103, 105.7, 80, 300, [153, 172, 213]]] },
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j]] = [re[j], re[i]]
  }
  for (let l = 2; l <= n; l <<= 1)
    for (let k = 0; k < l / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / l)
      const s = Math.sin((-2 * Math.PI * k) / l)
      for (let i = k; i < n; i += l) {
        const v = i + l / 2
        const [tr, ti] = [re[v] * c - im[v] * s, re[v] * s + im[v] * c]
        re[v] = re[i] - tr
        im[v] = im[i] - ti
        re[i] += tr
        im[i] += ti
      }
    }
}

/** The firing note through time: the smoothest path along which the harmonics stand out most. */
function follow(y: Float32Array, lo: number, hi: number) {
  const N = 2048
  const HOP = 100
  const F = 240
  const notes = Array.from({ length: F }, (_, i) => lo * (hi / lo) ** (i / (F - 1)))
  let best = new Float64Array(F)
  const steps: Int16Array[] = []
  for (let p = 0; p + N < y.length; p += HOP) {
    const re = new Float64Array(N * 2)
    const im = new Float64Array(N * 2)
    for (let i = 0; i < N; i++) re[i] = y[p + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
    fft(re, im)
    const at = (f: number) => {
      const x = (f * N * 2) / SLOW
      const i = Math.floor(x)
      const level = (k: number) => Math.log(1e-5 + Math.hypot(re[k], im[k]))
      return level(i) + (level(i + 1) - level(i)) * (x - i)
    }
    const next = new Float64Array(F).fill(-Infinity)
    const step = new Int16Array(F)
    notes.forEach((f, i) => {
      let clear = 0
      let n = 0
      for (let h = 1; h <= 14 && f * h < 3000; h++, n++) clear += at(f * h) - (at(f * (h - 0.5)) + at(f * (h + 0.5))) / 2
      for (let j = Math.max(0, i - 3); j <= Math.min(F - 1, i + 3); j++) {
        const score = best[j] - 0.02 * Math.abs(i - j) + clear / n
        if (score > next[i]) [next[i], step[i]] = [score, j]
      }
    })
    best = next
    steps.push(step)
  }
  let i = best.indexOf(Math.max(...best))
  const path = steps.map(() => 0)
  for (let t = steps.length - 1; t >= 0; i = steps[t--][i]) path[t] = notes[i]
  const smooth = path.map((_, k) => {
    const near = path.slice(Math.max(k - 12, 0), k + 13)
    return near.reduce((a, b) => a + b) / near.length
  })
  return (t: number) => {
    const k = Math.min(Math.max((t * SLOW - N / 2) / HOP, 0), smooth.length - 1.001)
    return smooth[Math.floor(k)] + (smooth[Math.floor(k) + 1] - smooth[Math.floor(k)]) * (k % 1)
  }
}

/** A seamless loop at about this pitch: the stretch whose end best matches its start, with the climb taken out. */
function cut(x: Float32Array, pitch: (t: number) => number, want: number) {
  const length = x.length / RATE
  let best = { score: -Infinity, join: 0, hz: 0, end: 0, sound: x }
  for (let mid = 0.4; mid < length - 0.4; mid += 0.03) {
    const hz = pitch(mid)
    const off = Math.abs(Math.log(hz / want))
    if (off > 0.09) continue
    // Walk through the recording by engine turns instead of by time, so every turn takes equally long.
    const turns: number[] = []
    const times: number[] = []
    let turn = 0
    for (let t = Math.max(mid - 0.36, 0.02); t < Math.min(mid + 0.36, length - 0.02); t += 1 / 2000) {
      turns.push(turn)
      times.push(t)
      turn += pitch(t) / 2000
    }
    const n = Math.round(((turn - 1) / hz) * RATE)
    const sound = new Float32Array(n)
    for (let i = 0, j = 0; i < n; i++) {
      const w = (i / RATE) * hz
      while (turns[j + 1] < w) j++
      const u = (times[j] + ((times[j + 1] - times[j]) * (w - turns[j])) / (turns[j + 1] - turns[j])) * RATE
      const k = Math.floor(u)
      sound[i] = x[k] + (x[k + 1] - x[k]) * (u - k)
    }
    const power = (part: Float32Array) => part.reduce((a, b) => a + b * b, 0)
    const rise = 0.5 * Math.log(power(sound.subarray(n / 2)) / power(sound.subarray(0, n / 2)))
    sound.forEach((v, i) => (sound[i] = v * Math.exp(-rise * 2 * (i / n - 0.5))))
    for (let d = 0; d < n * 0.35; d += 4) {
      const end = n - JOIN - d
      let [ab, aa, bb] = [0, 0, 1e-12]
      for (let i = 0; i < JOIN; i += 8) {
        ab += sound[i] * sound[end + i]
        aa += sound[i] ** 2
        bb += sound[end + i] ** 2
      }
      const join = ab / Math.sqrt(aa * bb)
      const score = join - off * 1.5 - Math.abs(rise) * 0.15
      if (score > best.score) best = { score, join, hz, end, sound }
    }
  }
  const { sound, end, join, hz } = best
  const loop = sound.slice(0, end)
  for (let i = 0; i < JOIN; i++) {
    const w = i / JOIN
    loop[i] = (sound[i] * w + sound[end + i] * (1 - w)) / Math.sqrt(w * w + (1 - w) ** 2 + 2 * w * (1 - w) * Math.max(join, 0))
  }
  const loud = Math.sqrt(loop.reduce((a, b) => a + b * b, 0) / end)
  loop.forEach((v, i) => (loop[i] = Math.tanh((v * 0.17) / loud)))
  return { loop, hz, join }
}

const table: Record<string, [number, number, number][]> = {}
for (const [ride, { file, pulls }] of Object.entries(RIDES)) {
  const sound: number[] = []
  table[ride] = []
  for (const [from, to, lo, hi, notes] of pulls) {
    const read = async (rate: number) => new Float32Array(await $`ffmpeg -v error -ss ${from} -to ${to} -i ${file} -ac 1 -ar ${rate} -af highpass=f=35 -f f32le -`.arrayBuffer())
    const pitch = follow(await read(SLOW), lo, hi)
    const x = await read(RATE)
    for (const want of notes) {
      const { loop, hz, join } = cut(x, pitch, want)
      // A little of the loop on either side, so a decoder that shifts the file by some milliseconds does no harm.
      sound.push(...loop.slice(-JOIN))
      table[ride].push([+hz.toFixed(1), +(sound.length / RATE).toFixed(5), +(loop.length / RATE).toFixed(5)])
      sound.push(...loop, ...loop.slice(0, JOIN), ...new Array(1600).fill(0))
      console.log(ride, hz.toFixed(1), 'Hz', (loop.length / RATE).toFixed(2), 's, join', join.toFixed(2))
    }
  }
  const out = new URL(`../src/assets/engine-${ride}.mp3`, import.meta.url).pathname
  await $`ffmpeg -v error -y -f f32le -ar ${RATE} -ac 1 -i - -b:a 112k ${out} < ${Buffer.from(new Float32Array(sound).buffer)}`
}
await Bun.write(new URL('../src/ui/engines.ts', import.meta.url), `// Written by scripts/engines.ts: every loop in the engine recordings as [pitch in Hz, start in s, length in s].
export const LOOPS = ${JSON.stringify(table, null, 2).replace(/\[\s+([\d.]+),\s+([\d.]+),\s+([\d.]+)\s+\]/g, '[$1, $2, $3]')} as const
`)
