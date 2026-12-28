import bikeUrl from '../assets/engine-bike.mp3?url'
import carUrl from '../assets/engine-car.mp3?url'
import type { RideId } from '../game/rides'
import type { Vehicle } from '../game/vehicle'
import { LOOPS } from './engines'
import { HITS, shuffle, TRACKS, type Song } from './tracks'

type Loop = readonly [hz: number, at: number, length: number]

/** How loud each loop plays at a pitch: the two nearest share it, at equal power. */
export function blend(f: number, loops: readonly Loop[]) {
  const last = loops.length - 1
  const i = f <= loops[0][0] ? 0 : f >= loops[last][0] ? last - 1 : loops.findIndex(([hz], k) => f < loops[k + 1]?.[0] && f >= hz)
  const t = Math.min(Math.max(Math.log(f / loops[i][0]) / Math.log(loops[i + 1][0] / loops[i][0]), 0), 1)
  return loops.map((_, k) => (k === i ? Math.cos((t * Math.PI) / 2) : k === i + 1 ? Math.sin((t * Math.PI) / 2) : 0))
}

/** A recorded engine: loops cut at rising revs, each bent to the pitch that is wanted. raise makes a smaller, faster engine of it. */
export function buildEngine(ctx: BaseAudioContext, out: AudioNode, recording: AudioBuffer, loops: readonly Loop[], raise = 1) {
  const bus = ctx.createGain()
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.Q.value = 0.6
  const body = ctx.createBiquadFilter()
  body.type = 'lowshelf'
  body.frequency.value = 140
  body.gain.value = 5
  bus.gain.value = 0
  tone.connect(body).connect(bus).connect(out)
  const tuned = loops.map(([hz, at, length]): Loop => [hz * raise, at, length])
  const voices = tuned.map(([, at, length]) => {
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(tone)
    // Two copies, half a loop apart and a hair out of tune, hide the repeat.
    const copies = [0, 0.5].map((from) => {
      const src = ctx.createBufferSource()
      src.buffer = recording
      src.loop = true
      src.loopStart = at
      src.loopEnd = at + length
      src.connect(gain)
      src.start(0, at + from * length)
      return src
    })
    return { gain, copies }
  })
  /** f is the note in Hz, load how hard it is pulling (0 to 1), level its loudness; quick for gear changes. */
  return (f: number, revs: number, load: number, level: number, t: number, quick = false) => {
    blend(f, tuned).forEach((loud, i) => {
      voices[i].gain.gain.setTargetAtTime(loud * 0.7, t, 0.03)
      voices[i].copies.forEach((src, k) => src.playbackRate.setTargetAtTime((f / tuned[i][0]) * (k ? 1.004 : 1), t, 0.03))
    })
    tone.frequency.setTargetAtTime(500 + revs * 1500 + load * (2500 + revs * 5000), t, 0.05)
    bus.gain.setTargetAtTime(level * (0.42 + 0.58 * load), t, quick ? 0.012 : 0.06)
  }
}

/** The air in a rock gallery: a second and a half of fading, darkening noise. */
function hall(ctx: BaseAudioContext) {
  const n = Math.floor(ctx.sampleRate * 1.5)
  const air = ctx.createBuffer(2, n, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = air.getChannelData(c)
    let last = 0
    for (let i = 0; i < n; i++) {
      const t = i / n
      last += (Math.random() * 2 - 1 - last) * (0.55 - 0.45 * t)
      data[i] = last * (1 - t) ** 3.2
    }
  }
  const node = ctx.createConvolver()
  node.buffer = air
  return node
}

const RAISE: Record<RideId, number> = { car: 1, bike: 1.5 }
const MUSIC = 'cruising.music' // 'off' once someone has turned it off
const remembered = () => {
  try {
    return localStorage.getItem(MUSIC)
  } catch {
    return null
  }
}

/** Until the player says otherwise: the song clearly over the engine. It used to be 0.3 against a road at 1, and was drowned. */
const MUSIC_LEVEL = 0.85
const ROAD_LEVEL = 0.36

/** onSong hears of every song as it starts. */
export function buildAudio(onSong: (song: Song) => void) {
  let ctx: AudioContext | null = null
  let master: GainNode
  let out: GainNode // the mute, after everything
  let world: GainNode // the engine, the wind, the tyres, the rain: all that the road makes
  /** How loud the music and the road are, each as the player has set it. */
  const level = { music: MUSIC_LEVEL, road: ROAD_LEVEL }
  let muted = false
  let gear = 0
  const engines: Partial<Record<RideId, ReturnType<typeof buildEngine>>> = {}
  let ride: AudioNode // everything the ride makes, which also echoes in a gallery
  let echo: GainNode
  let pulling = 0
  let off = remembered() === 'off'
  let songs = TRACKS
  let queue = [...shuffle(HITS), ...shuffle(TRACKS.slice(HITS.length))]
  let now = queue.shift()!
  let failed = 0 // songs in a row that would not play
  let playing = false
  let player: HTMLAudioElement | null = null
  let volume: GainNode
  let lid: BiquadFilterNode // a roof takes the edge off the music
  let wind: { filter: BiquadFilterNode; gain: GainNode }
  let tyres: { filter: BiquadFilterNode; gain: GainNode }
  let flame: { filter: BiquadFilterNode; gain: GainNode }
  let sea: { filter: BiquadFilterNode; gain: GainNode }
  let rain: { filter: BiquadFilterNode; gain: GainNode }
  let drum: { filter: BiquadFilterNode; gain: GainNode }
  let crickets: GainNode
  let noise: AudioBuffer

  /** The next song of the shuffle; when all have been heard, they are shuffled again. */
  const turn = () => {
    if (!queue.length) queue = shuffle(songs, now)
    now = queue.shift()!
  }
  /** Loads a song only when it is wanted; each is 2 to 5 MB. */
  const tune = () => {
    if (!player || !ctx) return
    if (off) return player.pause()
    const song = now
    const { url } = song
    if (player.dataset.url !== url) {
      player.dataset.url = url
      player.src = url
    }
    // Also called on the very first click, while silent: iPhones only let a player start from a tap.
    player.play().then(() => (playing ? song === now && onSong(song) : player!.pause()), () => {})
  }

  const hiss = (type: BiquadFilterType, freq: number, q: number, to: AudioNode = master) => {
    const src = ctx!.createBufferSource()
    src.buffer = noise
    src.loop = true
    const filter = ctx!.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    filter.Q.value = q
    const gain = ctx!.createGain()
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(to)
    src.start()
    return { filter, gain }
  }

  const tone = (freq: number, at: number, length: number, volume: number, type: OscillatorType = 'sine') => {
    if (!ctx) return
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const t = ctx.currentTime + at
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(master)
    o.start(t)
    o.stop(t + length)
  }

  /** A short burst of noise: metal on the rail, or the exhaust between gears. */
  const crack = (volume: number, freq: number, length = 0.09, at = 0) => {
    if (!ctx) return
    const src = ctx.createBufferSource()
    src.buffer = noise
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = freq
    const g = ctx.createGain()
    const t = ctx.currentTime + at
    g.gain.setValueAtTime(volume, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + length)
    src.connect(f).connect(g).connect(ride)
    src.start(t, Math.random(), length + 0.02)
  }

  /** Air torn past the ears: another car, a pillar, a shock wave. from and to are pitches in Hz. */
  const whoosh = (volume: number, from: number, to: number, length: number) => {
    if (!ctx) return
    const src = ctx.createBufferSource()
    src.buffer = noise
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = 0.9
    const g = ctx.createGain()
    const t = ctx.currentTime
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(volume, t + length * 0.28)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    src.connect(f).connect(g).connect(ride)
    src.start(t, Math.random(), length + 0.02)
  }

  return {
    /** Browsers only allow sound after a click or key press. */
    start() {
      if (ctx) return void ctx.resume()
      try {
        ctx = new AudioContext()
      } catch {
        return
      }
      // The road's sounds are pressed together so that a crash cannot clip. The music goes round that, or a roaring engine would
      // press the song flat with everything else: at speed it could not be heard at all.
      master = ctx.createGain()
      out = ctx.createGain()
      out.gain.value = muted ? 0 : 0.7
      const squash = ctx.createDynamicsCompressor()
      master.connect(squash).connect(out).connect(ctx.destination)
      world = ctx.createGain()
      world.gain.value = level.road
      world.connect(master)
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

      ride = ctx.createGain()
      echo = ctx.createGain()
      echo.gain.value = 0
      ride.connect(world)
      ride.connect(hall(ctx)).connect(echo).connect(world)
      for (const [id, url] of [['car', carUrl], ['bike', bikeUrl]] as const)
        fetch(url)
          .then((r) => r.arrayBuffer())
          .then((data) => ctx!.decodeAudioData(data))
          .then((recording) => (engines[id] = buildEngine(ctx!, ride, recording, LOOPS[id], RAISE[id])))
          .catch((e) => console.warn(`No ${id} engine sound:`, e))
      player = new Audio()
      player.addEventListener('ended', () => {
        turn()
        tune()
      })
      player.addEventListener('playing', () => (failed = 0))
      // A song that does not arrive, or a file the browser cannot read, is passed over.
      player.addEventListener('error', () => {
        if (++failed >= songs.length) return
        turn()
        tune()
      })
      volume = ctx.createGain()
      volume.gain.value = playing ? level.music : 0
      lid = ctx.createBiquadFilter()
      lid.type = 'lowpass'
      lid.frequency.value = 20000
      ctx.createMediaElementSource(player).connect(volume).connect(lid).connect(out)
      tune()
      wind = hiss('bandpass', 700, 0.6, world)
      tyres = hiss('bandpass', 1500, 5, ride)
      flame = hiss('lowpass', 500, 0.8, ride)
      sea = hiss('lowpass', 380, 0.4, world)
      rain = hiss('bandpass', 3400, 0.35, world)
      drum = hiss('bandpass', 620, 0.5, ride)
      // Crickets: one high note, cut into a quick trill, in bursts with a rest between them.
      crickets = ctx.createGain()
      crickets.gain.value = 0
      const note = ctx.createOscillator()
      note.frequency.value = 4350
      const trill = ctx.createGain()
      const burst = ctx.createGain()
      for (const [rate, shape, into] of [[27, 'square', trill], [0.8, 'sine', burst]] as const) {
        const lfo = ctx.createOscillator()
        lfo.type = shape
        lfo.frequency.value = rate
        const half = ctx.createGain()
        half.gain.value = 0.5
        into.gain.value = 0.5
        lfo.connect(half).connect(into.gain)
        lfo.start()
      }
      note.connect(trill).connect(burst).connect(crickets).connect(world)
      note.start()
    },
    toggle() {
      muted = !muted
      if (ctx) out.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.05)
      return muted
    },
    /** Music plays on the road and rests on the landing page. */
    music(on: boolean) {
      if (on === playing) return
      playing = on
      if (!ctx) return
      if (on) tune()
      volume.gain.setTargetAtTime(on ? level.music : 0, ctx.currentTime, on ? 0.6 : 0.25)
      if (!on) setTimeout(() => playing || player?.pause(), 900)
    },
    /** Another song, which also turns the music back on. */
    nextSong() {
      turn()
      if (off) this.toggleMusic()
      else tune()
      if (!playing) onSong(now) // paused: it starts with the drive, but say which it will be
    },
    toggleMusic() {
      off = !off
      try {
        localStorage.setItem(MUSIC, off ? 'off' : 'on')
      } catch {}
      tune()
      return !off
    },
    musicOn: () => !off,
    /** How loud the music is, and how loud the road: 1 is as loud as either goes. */
    levels(music: number, road: number) {
      Object.assign(level, { music, road })
      if (!ctx) return
      if (playing) volume.gain.setTargetAtTime(music, ctx.currentTime, 0.1)
      world.gain.setTargetAtTime(road, ctx.currentTime, 0.1)
    },
    /** Shuffle these instead; nothing puts the game's own songs back. */
    play(own?: readonly Song[]) {
      this.from(own)
      this.nextSong()
    },
    /** The same, from the next song on: a station remembered from the last visit must not start the music by itself. */
    from(own?: readonly Song[]) {
      songs = own ?? TRACKS
      queue = []
      failed = 0
    },
    /** roof: 1 inside a gallery, where everything echoes. wet: how hard it rains, 0 to 1. */
    /** night: 1 in the dark, 0 by day. */
    update(car: Vehicle, throttle: number, active: boolean, roof: number, wet = 0, night = 1) {
      if (!ctx) return
      const t = ctx.currentTime
      const v = Math.abs(car.speed)
      const { revs } = car
      const [low, high] = car.ride.note
      const f = low + ((revs - 0.16) / 0.84) * (high - low)
      const pull = car.shift ? 0 : throttle
      // A change up cracks the exhaust, a change down blips it, and lifting off at high revs lets it spit and burble.
      if (active && car.gear !== gear) crack(0.2, 190 + revs * 160)
      if (active && car.gear < gear) crack(0.14, 150 + revs * 120, 0.07, 0.07)
      if (active && pulling > 0.7 && pull < 0.1 && !car.shift && revs > 0.55)
        for (let i = 0, at = 0.08; i < 5; i++, at += 0.05 + Math.random() * 0.12) crack(0.09 + Math.random() * 0.17, 150 + Math.random() * 260, 0.05, at)
      if (active && car.ride.id === 'car' && car.gear > gear && gear > 0) whoosh(0.1 + 0.1 * revs, 5200, 1500, 0.26)
      gear = car.gear
      pulling += (pull - pulling) * 0.3
      for (const id of ['car', 'bike'] as const) engines[id]?.(f, revs, pull, active && id === car.ride.id ? 0.62 : 0, t, !!car.shift)
      echo.gain.setTargetAtTime(roof * 1.05, t, 0.12)
      lid.frequency.setTargetAtTime(roof ? 1500 : 20000, t, roof ? 0.08 : 0.2)
      wind.filter.frequency.setTargetAtTime(400 + v * 22, t, 0.1)
      wind.gain.gain.setTargetAtTime(active ? Math.min(v / 80, 1.4) ** 2 * (0.24 + 0.12 * car.wing + 0.16 * car.draft) : 0, t, 0.1)
      // Tyres start to sing just before the limit and howl beyond it.
      const howl = active && v > 6 ? Math.min(Math.max(car.work - 0.93, 0) * 0.22, 0.2) : 0
      tyres.filter.frequency.setTargetAtTime(980 + v * 7 + Math.min(car.work, 2) * 130, t, 0.05)
      tyres.gain.gain.setTargetAtTime(howl, t, howl > 0.02 ? 0.05 : 0.12)
      flame.filter.frequency.setTargetAtTime(300 + 900 * car.burn + 700 * (car.boost === 2 ? 1 : 0), t, 0.08)
      flame.gain.gain.setTargetAtTime(active ? car.burn * 0.5 : 0, t, 0.05)
      // Slow down and the place itself is heard: the sea against the rocks, and at night the crickets in the verge.
      const quiet = active && !roof ? 1 - Math.min(v / 30, 1) : 0
      sea.gain.gain.setTargetAtTime((0.05 + 0.03 * Math.sin(t * 0.7)) * (1 + 2.4 * quiet), t, 0.5)
      crickets.gain.setTargetAtTime(0.014 * quiet * night * (1 - wet), t, 0.8)
      rain.gain.gain.setTargetAtTime(wet * 0.11, t, 0.4)
      drum.gain.gain.setTargetAtTime(wet * 0.1, t, 0.4)
    },
    gate() {
      ;[659, 988, 1319].forEach((f, i) => tone(f, i * 0.07, 0.7, 0.16))
    },
    /** Nitro lights: a crack, a rising rush, and for a perfect one a chord on top. */
    boost(perfect: boolean) {
      crack(0.5, 120, 0.3)
      whoosh(perfect ? 0.6 : 0.42, 260, perfect ? 3200 : 1900, perfect ? 0.8 : 0.6)
      if (perfect) [440, 659, 880].forEach((f, i) => tone(f, i * 0.045, 0.6, 0.12, 'triangle'))
    },
    /** A car goes by; twice is one coming the other way. */
    pass: (twice: boolean) => whoosh(twice ? 0.62 : 0.4, twice ? 1700 : 1100, twice ? 260 : 380, twice ? 0.38 : 0.5),
    /** Leaning on the horn, and dropping in pitch as they go by. */
    honk() {
      if (!ctx) return
      const t = ctx.currentTime
      const f = ctx.createBiquadFilter()
      const g = ctx.createGain()
      f.type = 'lowpass'
      f.frequency.value = 1900
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.1, t + 0.03)
      g.gain.setValueAtTime(0.1, t + 0.22)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85)
      f.connect(g).connect(ride)
      for (const hz of [415, 523]) {
        const o = ctx.createOscillator()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(hz * 1.12, t)
        o.frequency.setTargetAtTime(hz * 0.84, t + 0.12, 0.07)
        o.connect(f)
        o.start(t)
        o.stop(t + 0.9)
      }
    },
    /** Far off, so it comes a moment after the flash and rolls. */
    thunder() {
      // First it tears, then it rolls away. Small speakers have no 60 Hz, so there is some of it higher up as well.
      crack(0.34, 1500, 0.22, 0.55)
      crack(0.5, 420, 0.7, 0.6)
      for (const [at, loud, length] of [[0.65, 1, 1.8], [1.35, 0.7, 2.4], [2.3, 0.45, 3]]) {
        crack(loud, 60 + Math.random() * 40, length, at)
        crack(loud * 0.42, 150 + Math.random() * 60, length * 0.8, at)
      }
    },
    pick: () => [988, 1480].forEach((f, i) => tone(f, i * 0.05, 0.25, 0.1)),
    cheer: (run: number) => tone(520 * 1.12 ** Math.min(run, 8), 0, 0.3, 0.08, 'triangle'),
    land(force: number) {
      crack(Math.min(force * 0.07, 0.6), 90, 0.22)
      crack(Math.min(force * 0.03, 0.3), 1300, 0.12)
    },
    crash() {
      crack(0.95, 160, 0.7)
      crack(0.6, 900, 0.5, 0.03)
      for (let i = 0; i < 7; i++) crack(0.12 + Math.random() * 0.2, 1500 + Math.random() * 3500, 0.07, 0.15 + Math.random() * 0.8)
    },
    count(go: boolean) {
      tone(go ? 880 : 440, 0, go ? 0.7 : 0.22, 0.2, 'triangle')
    },
    tick() {
      tone(1250, 0, 0.07, 0.1, 'square')
    },
    hit: (force: number) => crack(Math.min(0.12 + force * 0.05, 0.7), 320 + force * 40, 0.28),
    /** A shell bursts across the bay: a thump, then its sparks. */
    firework() {
      crack(0.42, 85, 0.8, 0.12)
      crack(0.12, 420, 0.4, 0.12)
      for (let i = 0; i < 9; i++) crack(0.015 + Math.random() * 0.035, 2600 + Math.random() * 2600, 0.04, 0.85 + Math.random() * 0.9)
    },
    end(won: boolean, first = false) {
      // First home: the chord opens under the run of notes and rings on.
      if (first) for (const [f, loud] of [[131, 0.16], [196, 0.09], [262, 0.08], [330, 0.07], [392, 0.07], [523, 0.05]]) for (const off of [-1.4, 1.4]) tone(f + off, 0.42, 3.6, loud, 'triangle')
      if (first) [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.5 + i * 0.09, 1.6, 0.05, 'sine'))
      ;(won ? [523, 659, 784, 1047] : [392, 330, 262]).forEach((f, i) => tone(f, i * (won ? 0.11 : 0.22), 1.3, 0.15, 'triangle'))
    },
  }
}
