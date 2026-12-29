/**
 * How the game fits itself to the computer it is on.
 *
 * What looks smooth is an even beat, not a high number. Thirty pictures a second, evenly spaced, look calm; forty-five on a screen
 * that shows sixty come now after one refresh and now after two, and look like frames being skipped, which is what the first people to
 * play on ordinary laptops said. So there are two beats and nothing between them: quick, every refresh of an ordinary screen, and
 * calm, every other one. A computer that cannot keep the quick beat with a sharp picture gets the calm one, twice the time for each
 * picture, and so its sharp picture back.
 */
export interface Rung {
  quick: boolean
  /** Part of the screen's width that is drawn, and samples for each pixel to smooth the edges. */
  part: number
  samples: number
}
const rung = (quick: boolean, part: number, samples = 0): Rung => ({ quick, part, samples })
/** From the best down. Sharp gives up the quick beat before the picture goes soft; smooth holds on to it for longer. */
export const LADDERS = {
  sharp: [rung(true, 1, 4), rung(true, 1), rung(true, 0.92), rung(true, 0.85), rung(false, 1), rung(false, 0.85), rung(false, 0.72), rung(false, 0.6), rung(false, 0.5)],
  smooth: [rung(true, 1, 4), rung(true, 1), rung(true, 0.92), rung(true, 0.85), rung(true, 0.72), rung(true, 0.6), rung(false, 0.85), rung(false, 0.72), rung(false, 0.6), rung(false, 0.5)],
}

/** On every how manyeth refresh of the screen to draw: 50 to 75 pictures a second when quick, 25 to 40 when calm, whatever the screen. */
export const every = (quick: boolean, refresh: number) => Math.max(Math.ceil(1000 / refresh / (quick ? 75 : 40) - 0.1), 1)

/**
 * The screen's own refresh in ms, from the times between some sixty of its calls. On a busy computer calls come late, in Chrome by whole refreshes. Safari's clock
 * is looser: after a late call the next one seems early, which passed for a screen of 77 a second where there were 60, and no computer could draw enough for that.
 * So a measure counts only if nearly every call fits it, and otherwise what was known before stands.
 */
export function refreshOf(calls: number[], before: number) {
  const quick = [...calls].sort((a, b) => a - b)[8]
  const fitting = calls.filter((c) => Math.abs(c / quick - Math.round(c / quick)) < 0.15)
  if (fitting.length < calls.length * 0.85) return before
  const single = fitting.filter((c) => c < quick * 1.15) // Safari rounds to whole ms: 16, 17, 17
  return Math.min(Math.max(single.reduce((sum, c) => sum + c, 0) / single.length, 4), 36)
}

/** The share of a beat that drawing may take. The rest is for the game's own thinking, the page, and dearer places further down the road; of a calm beat that is less. */
const room = (quick: boolean) => (quick ? 0.68 : 0.78)
const pixels = ({ part, samples }: Rung) => part * part * (samples ? 2.2 : 1)

export function buildQuality(ladder = LADDERS.sharp, floor = 0) {
  let level = floor
  /** How many ms one picture takes at the rung in force, and how many there are for one: see fit(). */
  let cost: (quickly?: boolean) => number = () => 0
  let beat = (quick: boolean) => 1000 / (quick ? 60 : 30)
  const fits = (ms: number, { quick }: Rung) => ms <= beat(quick) * room(quick)
  let late = 0
  let good = 0
  let wait = 20
  let climbed = false
  /** Where a fall through the calm rungs began, and the share of beats kept there. */
  let fell: { from: number; kept: number } | null = null
  /** Seconds for which it has given up trying, and for how many it will the next time. */
  let rest = 0
  let patience = 60
  let pinned = false
  const last = () => ladder.length - 1
  return {
    get level() {
      return level
    },
    get rung() {
      return ladder[level]
    },
    /** For measuring by hand: hold this level whatever happens; no argument lets go. */
    pin(to?: number) {
      pinned = to !== undefined
      if (to !== undefined) level = Math.min(to, last())
    },
    /** Another ladder, or another best rung to begin at. */
    use(next: Rung[], from: number) {
      ladder = next
      floor = from
      if (!pinned) level = Math.min(Math.max(level, floor), last())
    },
    /**
     * Find the best rung this computer can keep, before anybody is looking. measure() draws at the rung in force and says how many
     * milliseconds one picture took, or, asked on the road, does it quickly; time() says how long there is for one.
     */
    fit(measure: typeof cost, time: typeof beat) {
      ;[cost, beat] = [measure, time]
      if (pinned) return
      level = floor
      for (;;) {
        const ms = cost()
        if (fits(ms, ladder[level]) || level === last()) break
        // Pass over the rungs that would not fit even if all of the cost went with the pixels.
        const each = ms / pixels(ladder[level])
        do level++
        while (level < last() && !fits(each * pixels(ladder[level]), ladder[level]))
      }
      late = good = rest = 0
      wait = 20
      patience = 60
      climbed = false
      fell = null
    },
    /** Not a fair second to judge, such as while a road is being built. */
    skip() {
      late = 0
    },
    /** Once a second: the share of beats that were kept, 0 to 1. True means the rung changed. */
    judge(kept: number) {
      if (pinned || rest-- > 0) return false
      const bad = kept < 0.92 // one picture in ten that comes late is seen as jerking
      late = bad ? late + 1 : 0
      good = bad ? 0 : good + 1
      if (good === 3) fell = null // it has found its feet
      if (late === 2) {
        late = 0
        // Two rungs of sharpness given away and nothing won: it is not the pixels, but another program perhaps. A soft picture is no help against that.
        if (fell && (level - fell.from >= 2 || level === last()) && kept < fell.kept + 0.1) {
          level = fell.from
          fell = null
          rest = patience
          patience *= 4
          return true
        }
        if (level === last()) return false
        if (!ladder[level].quick) fell ??= { from: level, kept }
        wait = climbed ? wait * 4 : 20 // it was too much after all
        climbed = false
        level++
        return true
      }
      // One busy moment of the computer, on the road or while it was being measured, must not leave the rest of the drive the poorer.
      // The chip is asked first whether there is room, for a try that fails is two seconds of jerking.
      if (good >= wait && level > floor) {
        good = 0
        const next = ladder[level - 1]
        climbed = fits((cost(true) / pixels(ladder[level])) * pixels(next), next)
        if (climbed) level--
        else wait *= 2
        return climbed
      }
      return false
    },
  }
}
