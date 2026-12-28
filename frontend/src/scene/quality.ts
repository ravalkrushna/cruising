/**
 * Trades looks for smoothness on a slow computer. Hand it the frame rate once a second; true means `level` changed, 0 being
 * the best picture and `last` the cheapest. If drawing less doesn't help and the rate stays at 30, the browser is holding it down
 * (Chrome does so below 20% battery), so the looks come back and that rate becomes the goal. After a while of running smoothly it
 * tries the better picture again: one busy moment of the computer must not leave the whole drive blurred.
 *
 * Levels up to `keep` still look sharp, and are given up for smoothness. Past it the picture is visibly soft, which the user minds
 * far more than a few frames: from there on it only gets cheaper when the rate falls under half the goal. An M4 in macOS's Low
 * Power Mode draws the full picture at 37 frames a second; judged by smoothness alone it was shown at 60% of its width.
 */
export function buildQuality(last: number, keep = Infinity) {
  let level = 0
  let goal = 60
  let slow = 0
  let good = 0
  let wait = 15
  let climbed = false
  let before: { level: number; fps: number } | null = null
  let pinned = false
  return {
    /** For measuring by hand: hold this level whatever the frame rate; no argument lets go. */
    pin(to?: number) {
      pinned = to !== undefined
      if (to !== undefined) level = to
    },
    get level() {
      return level
    },
    /** Start again from the best: something else has changed what a frame costs. */
    reset() {
      level = slow = good = 0
      wait = 15
      climbed = false
      before = null
    },
    /** Not a fair second to judge, such as while a world is being built. */
    skip() {
      slow = 0
    },
    /** Change what is given up first: levels up to this one are kept for sharpness' sake, Infinity none. */
    prefer(sharpTo: number) {
      keep = sharpTo
    },
    judge(fps: number) {
      if (pinned) return false
      if (fps > goal * 1.2) goal = Math.min(fps, 60)
      const bad = fps < goal * (level >= keep ? 0.5 : 0.83)
      slow = bad ? slow + 1 : 0
      good = bad ? 0 : good + 1
      if (good === wait && level > 0) {
        level--
        good = 0
        climbed = true
        before = null
        return true
      }
      if (slow < 2) return false
      slow = 0
      if (before && fps < before.fps * 1.12 && Math.abs(fps - 30) < 3) {
        level = before.level
        goal = fps
        before = null
        return true
      }
      if (level >= last) return false
      if (climbed) wait *= 4 // it was too much after all
      climbed = false
      before = { level, fps }
      level++
      return true
    },
  }
}
