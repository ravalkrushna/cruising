import type { RideId } from './rides'

/** The colours a ride can be painted. One list for both, so that they can match. */
/** What a ride wears. */
export interface Coat {
  color: number
  /** The colour it turns to where you look along it. */
  flip?: number
  /** Stripes, or the rider's suit: what tells the rivals apart. */
  second?: number
  /** The wheels, if not as they came. */
  rim?: number
}
export interface Paint extends Coat {
  name: string
  /** How many stars it takes, over all races and both rides. */
  stars?: number
}
export const PAINTS: Paint[] = [
  { name: 'Silver', color: 0x8e9db4 },
  { name: 'Black', color: 0x0d0f14 },
  { name: 'Red', color: 0xb8121b },
  { name: 'Orange', color: 0xe8682a },
  { name: 'Yellow', color: 0xe6ac12 },
  { name: 'Green', color: 0x0f7a4a },
  { name: 'Blue', color: 0x1546c8 },
  { name: 'Violet', color: 0x6a34c4 },
  { name: 'Molten gold', color: 0xe09a1c, flip: 0xff4a1c, stars: 3 },
  { name: 'Chameleon', color: 0x0a9c7a, flip: 0x7a22ff, stars: 9 },
  { name: 'Aurora', color: 0xf0287c, flip: 0x18b4ff, stars: 18 },
]

/** What each comes in until another is chosen. */
export const FACTORY: Record<RideId, string> = { car: 'Silver', bike: 'Orange' }
export const paintOf = (name: string | null, id: RideId) => PAINTS.find((p) => p.name === name) ?? PAINTS.find((p) => p.name === FACTORY[id])!

/** Stripes for the car, leathers for the bike's rider: a second colour of your own. */
export const STRIPES: { name: string; color?: number }[] = [
  { name: 'None' },
  { name: 'White', color: 0xf4f4f4 },
  { name: 'Black', color: 0x101216 },
  { name: 'Red', color: 0xc00a1c },
  { name: 'Gold', color: 0xf5a800 },
  { name: 'Blue', color: 0x1546c8 },
]
/** Wheels. The last two are for those who have driven that far, all drives together (the logbook's kilometres). */
export const WHEELS: { name: string; color?: number; km?: number }[] = [
  { name: 'Silver' },
  { name: 'Black', color: 0x15171b },
  { name: 'Gold', color: 0xc9962a, km: 100 },
  { name: 'Red', color: 0xb8121b, km: 300 },
]
