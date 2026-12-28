export type RideId = 'car' | 'bike'

/** An arcade ride, tuned by feel. Speeds are m/s and forces are per kilogram, in m/s²: 9.81 is one g. */
export interface Ride {
  id: RideId
  /** Where the air stops the engine, and where nitro stops pushing. */
  topSpeed: number
  boostSpeed: number
  /** Push off the line, and engine power in W/kg, which limits the push as speed grows. */
  launch: number
  power: number
  /** Extra push from nitro, before the air takes its share. */
  kick: number
  brake: number
  /** Speed at the red line in each gear, and how long a change takes, s. */
  gears: number[]
  shift: number
  /** Cornering force it holds at a crawl, how it grows with speed squared, and how many times more a slide can pull. */
  grip: number
  down: number
  slide: number
  /** How fast the ride answers the bars or the wheel, 1/s. */
  quick: number
  /** Furthest the body swings out in a slide, radians. */
  swing: number
  /** Most the front wheel turns, radians. */
  lock: number
  halfWidth: number
  halfLength: number
  /** Share of speed lost for each m/s of impact with a guardrail. */
  crash: number
  /** Chase camera: metres behind and above. */
  view: { back: number; up: number }
  /** Where the driver's eyes are, and a camera on the nose: right, up and back, metres. */
  eyes: [number, number, number]
  nose: [number, number, number]
  /** Engine note at idle and at the red line, Hz. */
  note: [number, number]
}

export const RIDES: Record<RideId, Ride> = {
  // Planted and heavy-hitting: long slides, and it can shoulder traffic out of the way.
  car: {
    id: 'car', topSpeed: 78, boostSpeed: 104, launch: 14, power: 720, kick: 19, brake: 27,
    gears: [19, 31, 44, 56, 68, 98], shift: 0.11, grip: 28, down: 0.0018, slide: 1.4, quick: 11, swing: 0.6,
    lock: 0.6, halfWidth: 1.03, halfLength: 2.2, crash: 0.012, view: { back: 5.5, up: 1.92 }, eyes: [0, 1.015, -0.37], nose: [0, 0.97, -1.52], note: [50, 205],
  },
  // Quicker off the line and thin enough to split traffic, but it falls into a bend before it turns, and it can't take a knock.
  bike: {
    id: 'bike', topSpeed: 80, boostSpeed: 107, launch: 16, power: 800, kick: 20, brake: 24,
    gears: [24, 37, 49, 61, 74, 101], shift: 0.07, grip: 28, down: 0.0015, slide: 1.3, quick: 16, swing: 0.3,
    lock: 0.5, halfWidth: 0.42, halfLength: 1.05, crash: 0.016, view: { back: 3.35, up: 1.66 }, eyes: [0, 1.45, 0.2], nose: [0, 1.02, -1.05], note: [108, 345],
  },
}
