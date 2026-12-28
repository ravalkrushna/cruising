import { RIDES, type Ride, type RideId } from './rides'

// Each ride comes in three bodies. They are the same machine underneath, dressed and set up differently: the parts are
// built in code (scene/car-model.ts, scene/bike-model.ts), and the numbers below are what the set-up does to the drive.

type Tunable = 'topSpeed' | 'boostSpeed' | 'launch' | 'power' | 'brake' | 'grip' | 'down' | 'quick' | 'crash'
export interface Style {
  id: string
  name: string
  /** What it is, in a line. */
  says: string
  /** What each of the ride's numbers is multiplied by. A higher `crash` is a ride that takes a knock worse. */
  tune: Partial<Record<Tunable, number>>
}

export const STYLES: Record<RideId, Style[]> = {
  car: [
    { id: 'stock', name: 'Coupé', says: 'As it left the factory: good at everything.', tune: {} },
    { id: 'gt', name: 'GT', says: 'A fixed wing, a splitter and long gears. Faster flat out, heavier in the bends.', tune: { topSpeed: 1.035, boostSpeed: 1.03, down: 1.3, quick: 0.92, launch: 0.97 } },
    { id: 'track', name: 'Track', says: 'Stripped and stiff, with canards and a roof scoop. Turns in at once, runs out of breath sooner.', tune: { topSpeed: 0.97, boostSpeed: 0.98, grip: 1.05, quick: 1.12, launch: 1.06, brake: 1.08, crash: 1.15 } },
  ],
  bike: [
    { id: 'stock', name: 'Superbike', says: 'As it left the factory: quick, light and sharp.', tune: {} },
    { id: 'tourer', name: 'Tourer', says: 'A tall screen, panniers and a top box. Calm and sturdy, a little slower to turn.', tune: { topSpeed: 0.975, quick: 0.88, grip: 1.03, crash: 0.8, launch: 0.96 } },
    { id: 'racer', name: 'Racer', says: 'Winglets and a single seat. Off the line like a shot, and it forgives nothing.', tune: { launch: 1.07, power: 1.04, quick: 1.08, brake: 1.06, crash: 1.2 } },
  ],
}
export const styleOf = (id: RideId, name: string | null) => STYLES[id].find((s) => s.id === name) ?? STYLES[id][0]

/** The ride as this body drives. */
export function tuned(id: RideId, style: Style): Ride {
  const ride = { ...RIDES[id] }
  for (const [what, by] of Object.entries(style.tune) as [Tunable, number][]) ride[what] *= by
  return ride
}
