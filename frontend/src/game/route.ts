/**
 * Roads as data: [length in metres, turn in degrees]. Positive turns right, towards the sea.
 * Right hairpins wrap a cove (sea on the inside), left hairpins wrap a headland (cliff inside),
 * so the ocean stays on the driver's right for the whole route.
 */

/** Where every race starts, metres along its road. */
export const START = 330
export const START_TIME = 45
export const GATE_BONUS = 10

/** The roads as they were built. */
export type BaseId = 'coast' | 'pass' | 'storm' | 'noon' | 'ridge' | 'express'
/** Each can also be driven with every bend turned the other way, or with its bends in the opposite order. */
export type Way = 'mirror' | 'reverse'
export type CourseId = BaseId | `${BaseId}-${Way}`
/** A race: its road, what stands beside it, and the light and weather it is driven in. */
export interface Course {
  name: string
  route: [length: number, turn: number][]
  /** Metres above the sea at the start and at the end, and how much higher than that it is halfway. */
  height: [from: number, to: number, hill: number]
  /** Arc length of each checkpoint gate, all where they show in time, then the finish line. */
  gates: number[]
  finish: number
  galleries: [number, number][]
  /** Where the road runs through the city, from and to. It starts and finishes there. */
  towns: [number, number][]
  /** Where the street is a harbour instead: sheds, containers, cranes, no neon. */
  docks?: [number, number]
  /** Crests sharp enough to leave the ground over, at speed: [where, metres high]. */
  jumps: [number, number][]
  /** The time of day (weather.ts) at the start and at the finish, or null for night. */
  hours: [number, number] | null
  wet: boolean
  /** Seconds left at the finish that earn the third star. */
  gold: number
}

/**
 * Four lanes, and bends made for speed: anything wider than about 250 m is flat out, 100 to 200 m is a drift, and the
 * hairpins (under 90 m) want a dab of brake first. A bend's tightest radius is 43 * length / degrees.
 */
const BUILT: Record<BaseId, Course> = {
  /** Down from the hills to the sea by night. The landing page's film and photographs are shot here. */
  coast: {
    name: 'Neon Coast',
    route: [
      [200, 0], [160, 14], // run-up; the race starts at START
      [320, 0], [260, -34], [280, 42], [150, 0], [230, -62], [180, 0],
      [240, 84], [330, 0], [240, -92], [220, 34], [130, 0], [240, 122],
      [190, 0], [240, -128], [280, 30], [420, 0], // the tunnel
      [260, -44], [280, 56], [320, 0], [230, -74], [280, 58], [150, 0], [240, 96],
      [130, 0], [240, -104], [280, -26], [320, 40], [520, 0], // finish straight
      [260, 30], [300, -44], [300, 12], // run-out
    ],
    height: [168, 22, 0],
    gates: [1290, 2060, 2870, 3620, 4280, 4920, 5750, 6480],
    finish: 7360,
    galleries: [[3940, 4180]],
    towns: [[-200, 1240], [1640, 2420], [4380, 5320], [6480, 9000]],
    jumps: [[2190, 3], [5010, 3.2], [7140, 2.6]],
    hours: null,
    wet: false,
    gold: 24,
  },
  /** Over the mountain, bend after bend, while the sun goes down. The neon comes on as you reach the town. */
  pass: {
    name: 'Sunset Pass',
    route: [
      [200, 0], [160, 14],
      [280, 0], [240, -70], [160, 0], [260, 110], [130, 0], [250, -118], [200, 0], [280, 48], [260, -36],
      [240, 104], [120, 0], [240, -96], [300, 58], [380, 0], [230, -78], [150, 0], [250, 126],
      [140, 0], [250, -122], [260, 40], [260, 0], [280, -34], [240, 92], [160, 0], [240, -88], [300, 66], [560, 0],
      [260, 30], [300, -44], [300, 12],
    ],
    height: [58, 40, 120],
    gates: [1330, 1860, 2700, 3420, 4000, 4440, 5060, 5840],
    finish: 6860,
    galleries: [],
    towns: [[-200, 760], [6180, 9000]],
    jumps: [[1770, 2.6], [3580, 3.2], [5150, 3]],
    hours: [464, 516],
    wet: false,
    gold: 29,
  },
  /** Along the harbour in a thunderstorm: long, fast, and mostly city. */
  storm: {
    name: 'Storm Bay',
    route: [
      [200, 0], [160, 14],
      [420, 0], [300, -40], [320, 52], [260, 0], [260, -88], [200, 0], [300, 70], [280, -30], [420, 0], // tunnel
      [250, 118], [180, 0], [260, -124], [340, 38], [300, -52], [460, 0], [240, 90], [140, 0], [260, -84], [300, -22],
      [300, 64], [520, 0], // tunnel
      [240, -64], [260, 96], [200, 0], [280, -50], [560, 0],
      [260, 30], [300, -44], [300, 12],
    ],
    height: [10, 16, 30], // it starts at the water's edge
    gates: [1440, 2080, 2880, 3460, 4540, 5220, 6240, 7270],
    finish: 7900,
    galleries: [[2760, 3020], [5880, 6180]],
    towns: [[-200, 1560], [1980, 2660], [3900, 5300], [6260, 9600]],
    docks: [-200, 1560],
    jumps: [[1580, 2.6], [4740, 3.2], [7760, 2.8]],
    hours: null,
    wet: true,
    gold: 19,
  },
  /** A fast highway in the middle of the day: long straights, sweeping bends and two long tunnels. */
  noon: {
    name: 'High Noon',
    route: [
      [200, 0], [160, 14],
      [380, 0], [300, -70], [340, 78], [560, 0], // tunnel
      [280, -92], [200, 0], [300, 104], [320, -28], [260, 0], [260, 96], [160, 0], [270, -104], [360, 42], [640, 0], // tunnel
      [300, -58], [320, 50], [240, 0], [250, -86], [180, 0], [260, 92], [340, -36], [300, 30], [560, 0],
      [260, 30], [300, -44], [300, 12],
    ],
    height: [140, 30, 40],
    gates: [1300, 2140, 2960, 3640, 4560, 5380, 6200, 6990],
    finish: 7560,
    galleries: [[1480, 1880], [4420, 4920]],
    towns: [[-200, 900], [3000, 3900], [6900, 9200]],
    jumps: [[2310, 2.8], [5730, 3.2], [7330, 2.6]],
    hours: [330, 392],
    wet: false,
    gold: 28,
  },
  /** Up over the ridge and down again while the sun comes up out of the sea: hairpin after hairpin. */
  ridge: {
    name: 'Dawn Ridge',
    route: [
      [200, 0], [160, 14],
      [300, 0], [240, -96], [140, 0], [250, 112], [180, 0], [260, -60], [300, 74], [340, 0], // tunnel
      [240, -118], [130, 0], [240, 124], [220, 0], [280, -48], [260, 88], [150, 0], [250, -108], [320, 36], [420, 0],
      [240, 96], [140, 0], [250, -116], [300, 52], [260, -30], [540, 0],
      [260, 30], [300, -44], [300, 12],
    ],
    height: [150, 46, 110],
    gates: [1320, 1900, 2640, 3260, 3800, 4560, 5180, 5880],
    finish: 6460,
    galleries: [[2080, 2320]],
    towns: [[-200, 640], [4440, 4900], [5900, 9000]],
    jumps: [[1380, 2.6], [3090, 3], [6250, 2.6]],
    hours: [205, 262],
    wet: false,
    gold: 36,
  },
  /** The long way through the city at midnight: neon from end to end, two tunnels, and room to go flat out. */
  express: {
    name: 'Midnight Express',
    route: [
      [200, 0], [160, 14],
      [460, 0], [320, -44], [340, 58], [600, 0], // tunnel
      [260, -90], [220, 0], [280, 84], [360, -34], [520, 0], // tunnel
      [300, 96], [260, -100], [180, 0], [260, 104], [380, -74], [640, 0],
      [280, -72], [300, 80], [240, 0], [260, -94], [320, 58], [580, 0],
      [260, 30], [300, -44], [300, 12],
    ],
    height: [60, 18, 20],
    gates: [1420, 2260, 3120, 3900, 4640, 5500, 6240, 6980],
    finish: 7540,
    galleries: [[1560, 2000], [3260, 3660]],
    towns: [[-200, 1500], [2040, 3220], [3700, 5100], [5700, 9400]],
    jumps: [[2450, 2.6], [5300, 3.2], [7300, 2.6]],
    hours: null,
    wet: false,
    gold: 28,
  },
}
/** The order they are offered in. */
export const RACES = Object.keys(BUILT) as BaseId[]
export const WAYS: Way[] = ['mirror', 'reverse']

/** Every bend the other way. It is a road of its own: the sea stays on the right. */
const mirrored = (c: Course): Course => ({ ...c, name: `${c.name} Mirror`, route: c.route.map(([length, turn]) => [length, -turn]) })

/** The bends in the opposite order, between the same run-up and run-out, with everything along the road moved to match. */
function reversed(c: Course): Course {
  const head = c.route.slice(0, 2)
  const tail = c.route.slice(-3)
  const middle = c.route.slice(2, -3).reverse()
  const from = head.reduce((sum, [length]) => sum + length, 0)
  const to = from + middle.reduce((sum, [length]) => sum + length, 0)
  const flip = (s: number) => from + to - s
  const spans = (list: [number, number][]) => list.map(([a, b]): [number, number] => [flip(b), flip(a)]).reverse()
  const towns = spans(c.towns)
  towns[0][0] = -200
  towns[towns.length - 1][1] = 9600
  return {
    ...c,
    name: `${c.name} Reverse`,
    route: [...head, ...middle, ...tail],
    gates: c.gates.map(flip).reverse(),
    // The line is on the last straight, which was the first.
    finish: to - 110,
    galleries: spans(c.galleries),
    towns,
    docks: c.docks && [-200, Math.min(towns[0][1], 1560)],
    jumps: c.jumps.map(([s, high]): [number, number] => [flip(s), high]).reverse(),
  }
}

export const COURSES = Object.fromEntries(
  RACES.flatMap((id) => [[id, BUILT[id]], [`${id}-mirror`, mirrored(BUILT[id])], [`${id}-reverse`, reversed(BUILT[id])]]),
) as Record<CourseId, Course>
export const ALL = Object.keys(COURSES) as CourseId[]
export const baseOf = (id: CourseId) => id.split('-')[0] as BaseId
export const wayOf = (id: CourseId) => (id.split('-')[1] ?? '') as Way | ''
export const courseOf = (base: BaseId, way: Way | '') => (way ? `${base}-${way}` : base) as CourseId

/**
 * The road for endless cruising: one lap of 16.56 km that starts and ends straight, level with itself and facing the
 * same way, so the next lap carries on where this one stops. Turns must add up to 0. The length is not free either:
 * every pattern along the road (dashes, studs, lamps, reflectors, rock) has to fit into it a whole number of times.
 */
export const ENDLESS: [length: number, turn: number][] = [
  [420, 0], [320, 34], [360, -58], [180, 0], [300, 48], [260, -30], [420, 0], // first tunnel
  [260, 72], [160, 0], [280, -112], [240, 0], [320, 66], [280, -24], [360, 0],
  [340, -40], [240, 28], [250, 98], [170, 0], [250, -110], [150, 0], [330, 52],
  [380, 26], [400, -50], [420, 36], [620, 0], // the long straight
  [300, -64], [150, 0], [250, 104], [160, 0], [250, -112], [190, 0], [300, 60], [280, -26],
  [360, 0], [420, 46], [460, -86], // second tunnel, all the way round the headland
  [220, 0], [270, 74], [160, 0], [260, -64], [250, 58], [340, -42],
  [520, 0], [240, -46], [230, 90], [190, 0], [250, -102], [340, 62], [260, 0],
  [360, -34], [300, 44], [310, 0], [270, -44], [300, 66], [290, -20], [370, 0],
]
export const LAP = 16560
export const ENDLESS_START = 60
export const ENDLESS_GALLERIES: [number, number][] = [[1880, 2210], [11020, 11380]]
/** At most eight, and none across the join between laps. */
export const ENDLESS_TOWNS: [number, number][] = [[260, 1560], [3300, 4320], [5400, 6760], [8300, 9700], [12000, 13300], [14560, 15800]]
export const ENDLESS_JUMPS: [number, number][] = [[3960, 3], [7420, 3.2], [12560, 3], [15180, 2.8]]

// ---- More than one road to cruise on. Each is a lap of the same length, for the same reasons, and joins itself the same way. ----

export type CruiseId = 'endless' | 'endless-peaks' | 'endless-city'
export interface Cruise {
  name: string
  /** What it is like, in a line. */
  says: string
  route: [length: number, turn: number][]
  galleries: [number, number][]
  towns: [number, number][]
  jumps: [number, number][]
  /** Metres above the sea: a level, and waves on it that fit the lap a whole number of times, as [how many, how high, where it starts]. */
  rise: [number, [number, number, number][]]
}
export const CRUISES: Record<CruiseId, Cruise> = {
  endless: {
    name: 'Coast',
    says: 'The cliff road above the sea, in and out of small towns.',
    route: ENDLESS, galleries: ENDLESS_GALLERIES, towns: ENDLESS_TOWNS, jumps: ENDLESS_JUMPS,
    rise: [74, [[1, 34, 1], [3, 14, 0], [14, 5, 0], [33, 2, 1]]],
  },
  /** High up, hairpin after hairpin, with three tunnels and hardly a house. */
  'endless-peaks': {
    name: 'Peaks',
    says: 'High in the mountains: hairpins, long climbs, three tunnels and hardly a house.',
    route: [
      [380, 0], [260, -96], [150, 0], [260, 112], [200, 0], [280, -70], [240, 58], [460, 0], // tunnel
      [250, 118], [140, 0], [250, -124], [180, 0], [300, 64], [260, -88], [320, 0],
      [240, 104], [150, 0], [250, -110], [300, 40], [520, 0], // tunnel
      [260, -76], [240, 92], [170, 0], [250, -118], [150, 0], [260, 122], [340, -46], [300, 0],
      [280, 66], [250, -98], [160, 0], [260, 108], [220, 0], [300, -58], [600, 0],
      [250, -112], [150, 0], [250, 126], [180, 0], [280, -84], [260, 72], [400, 0], // tunnel
      [240, 96], [140, 0], [250, -104], [320, 44], [280, -60], [380, 0],
      [260, 88], [250, -116], [170, 0], [260, 102], [300, -52],
      [260, -80], [160, 0], [260, 80], [300, 0], [250, 90], [150, 0], [250, -90], [880, 0],
    ],
    galleries: [[1800, 2200], [4900, 5360], [10830, 11170]],
    towns: [[8850, 9420], [12440, 12800]],
    jumps: [[3770, 3], [12620, 2.8], [14880, 3.2]],
    rise: [150, [[1, 62, 1], [2, 26, 0], [7, 9, 2], [33, 2, 1]]],
  },
  /** Down by the water, street after street of neon, long straights and two tunnels. */
  'endless-city': {
    name: 'City',
    says: 'Down by the water: street after street of neon, long straights and two tunnels.',
    route: [
      [520, 0], [300, 40], [340, -52], [640, 0], [260, 90], [420, 0], [260, -88], [560, 0], [320, 46], [300, -38], [700, 0], // tunnel
      [280, -72], [360, 0], [280, 80], [480, 0], [300, -44], [320, 36], [620, 0], [260, 92], [300, 0], [260, -96], [540, 0],
      [340, 50], [320, -58], [760, 0], // tunnel
      [280, 84], [380, 0], [270, -90], [460, 0], [320, -40], [340, 54], [600, 0], [260, -86], [340, 0], [270, 94], [500, 0], [300, 38], [320, -40],
      [280, -60], [400, 0], [280, 60], [920, 0],
    ],
    galleries: [[3960, 4580], [9320, 10000]],
    towns: [[240, 1780], [2080, 3300], [4640, 7260], [8080, 9280], [10040, 12700], [13560, 16300]],
    jumps: [[1480, 2.6], [6950, 3], [12390, 3], [15160, 2.8]],
    rise: [24, [[1, 9, 1], [3, 5, 0], [14, 2, 0]]],
  },
}
export const CRUISE_IDS = Object.keys(CRUISES) as CruiseId[]
