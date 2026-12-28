/** Steering a phone by tilting it, like a wheel. */

// The two numbers to tune by hand on a real phone, in degrees: what a steady hand does by accident, and full lock. Full
// lock stays well under the 45 or so where the phone turns its whole screen round.
export const REST = 2
export const FULL = 22

const RAD = Math.PI / 180

/**
 * How far the right edge of the screen hangs below the left one, in degrees. Only the line between the two hands counts, so
 * sitting up or lying back makes no difference. beta and gamma are the browser's; turned is how the page is turned on the phone.
 */
export function leanOf(beta: number, gamma: number, turned: number) {
  const [b, g, t] = [beta * RAD, gamma * RAD, turned * RAD]
  return Math.asin(Math.min(Math.max(Math.cos(b) * Math.sin(g) * Math.cos(t) + Math.sin(b) * Math.sin(t), -1), 1)) / RAD
}

/** Lean to steering, -1 to 1: gentle near the middle, for a change of lane. */
export const steerOf = (lean: number) => Math.sign(lean) * Math.min(Math.max(Math.abs(lean) - REST, 0) / (FULL - REST), 1) ** 1.2

type Asks = { requestPermission?(): Promise<string> }

/** working() hears when the phone's sensor starts or stops answering: many never do, and then the buttons steer. */
export function buildTilt(gauge: HTMLElement, working: (on: boolean) => void) {
  const orientation = (globalThis.DeviceOrientationEvent ?? {}) as Asks
  let lean: number | null = null
  let allowed = !orientation.requestPermission // only an iPhone or iPad asks

  const hear = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return // no sensor
    const first = lean === null
    // The old name is the one every phone agrees on.
    lean = leanOf(e.beta, e.gamma, window.orientation ?? screen.orientation.angle)
    gauge.style.setProperty('--tilt', `${-lean.toFixed(1)}deg`)
    gauge.classList.toggle('full', Math.abs(lean) >= FULL)
    if (first) working(true)
  }
  return {
    steer: () => (lean === null ? 0 : steerOf(lean)),
    /** The sensor runs only while someone drives. */
    listen(on: boolean) {
      if (on) addEventListener('deviceorientation', hear)
      else {
        removeEventListener('deviceorientation', hear)
        lean = null
        working(false)
      }
    },
    /** Whether the phone has yet to give its leave, which it does only from a tap. */
    asks: () => !allowed,
    async ask() {
      allowed = (await orientation.requestPermission?.().catch(() => 'denied')) === 'granted'
      return allowed
    },
  }
}
