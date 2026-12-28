const smooth = (t: number) => t * t * (3 - 2 * t)
const between = (t: number, from: number, to: number, ease: number) => smooth(Math.min(Math.max(Math.min(t - from, to - t) / ease, 0), 1))

/** Seconds from one midnight drive to the next: an endless drive runs through night, dawn, day and dusk, and round again. */
export const DAY = 780
/** When the sun comes up over the sea, and when it goes down. */
export const MORNING = 225
export const EVENING = 500

/** How high the sun stands, in radians. Below 0 it is under the horizon; the sky begins to colour at about -0.4. */
export function sunHeight(seconds: number) {
  const t = seconds % DAY
  if (t > MORNING && t < EVENING) return 0.6 * Math.sin((Math.PI * (t - MORNING)) / (EVENING - MORNING))
  return -1.1 * Math.sin((Math.PI * ((t - EVENING + DAY) % DAY)) / (DAY - EVENING + MORNING))
}
/** Which way it stands, in radians to the right of the way the coast runs: always over the water. */
export const sunWay = (seconds: number) => 0.42 + 0.5 * Math.min(Math.max(((seconds % DAY) - MORNING) / (EVENING - MORNING), 0), 1)

/**
 * How hard it rains, 0 to 1. Showers keep to the night, when the wet road has neon to mirror: one after the first minute or so,
 * which clears into the sunrise, and one after dark. It is only weather: the ride handles the same.
 */
export const shower = (seconds: number) => {
  const t = seconds % DAY
  return Math.max(between(t, 80, 190, 28), between(t, 585, 740, 28))
}
