import cyberpunkMoonlightSonata from '../assets/music/cyberpunk-moonlight-sonata.mp3?url'
import dimension from '../assets/music/dimension.mp3?url'
import drivingInTheRain from '../assets/music/driving-in-the-rain.mp3?url'
import explorers from '../assets/music/explorers.mp3?url'
import intoTheNight from '../assets/music/into-the-night.mp3?url'
import laCourse from '../assets/music/la-course.mp3?url'
import midnightCruiser from '../assets/music/midnight-cruiser.mp3?url'
import moonlight from '../assets/music/moonlight.mp3?url'
import neonLaserHorizon from '../assets/music/neon-laser-horizon.mp3?url'
import neonOwl from '../assets/music/neon-owl.mp3?url'
import nightDrive from '../assets/music/night-drive.mp3?url'
import nightOwl from '../assets/music/night-owl.mp3?url'
import nightProwler from '../assets/music/night-prowler.mp3?url'
import ravingEnergy from '../assets/music/raving-energy.mp3?url'
import restingState8 from '../assets/music/resting-state-8.mp3?url'
import rhythmGarden from '../assets/music/rhythm-garden.mp3?url'
import rockThing from '../assets/music/rock-thing.mp3?url'
import runOnTheExpressway from '../assets/music/run-on-the-expressway.mp3?url'
import spark from '../assets/music/spark.mp3?url'
import sphere from '../assets/music/sphere.mp3?url'
import sunglasses from '../assets/music/sunglasses.mp3?url'
import sunrise from '../assets/music/sunrise.mp3?url'
import theCruise from '../assets/music/the-cruise.mp3?url'

export interface Song {
  title: string
  by: string
  url: string
}

/** The best-known songs, which open every visit. */
export const HITS: readonly Song[] = [
  { title: 'Dimension', by: 'Creo', url: dimension },
  { title: 'Sphere', by: 'Creo', url: sphere },
  { title: 'Rock Thing', by: 'Creo', url: rockThing },
  { title: 'Spark', by: 'Vexento', url: spark },
  { title: 'Explorers', by: 'Hinkik', url: explorers },
  { title: '8 (Resting State)', by: 'HOME', url: restingState8 },
  { title: 'Cyberpunk Moonlight Sonata', by: 'Joth', url: cyberpunkMoonlightSonata },
]

/** The game's songs. Each is free for a commercial game; CREDITS.md says under which licence. */
export const TRACKS: readonly Song[] = [
  ...HITS,
  { title: 'Into the Night', by: 'Bogart VGM', url: intoTheNight },
  { title: 'The Cruise', by: 'Bogart VGM', url: theCruise },
  { title: 'Moonlight', by: 'Bogart VGM', url: moonlight },
  { title: 'Sunrise', by: 'Bogart VGM', url: sunrise },
  { title: 'Night Owl', by: 'Broke For Free', url: nightOwl },
  { title: 'Night Drive', by: 'Shane Ivers', url: nightDrive },
  { title: 'Raving Energy', by: 'Kevin MacLeod', url: ravingEnergy },
  { title: 'Neon Laser Horizon', by: 'Kevin MacLeod', url: neonLaserHorizon },
  { title: 'La Course', by: 'Juanitos', url: laCourse },
  { title: 'Driving in the Rain', by: 'Timecrawler 82', url: drivingInTheRain },
  { title: 'Run on the Expressway', by: 'Komiku', url: runOnTheExpressway },
  { title: 'Sunglasses', by: 'Loyalty Freak Music', url: sunglasses },
  { title: 'Midnight Cruiser', by: 'Zane Little', url: midnightCruiser },
  { title: 'Night Prowler', by: 'Section 31', url: nightProwler },
  { title: 'Neon Owl', by: 'Zodik', url: neonOwl },
  { title: 'Rhythm Garden', by: 'Congusbongus', url: rhythmGarden },
]

/** The same songs as radio stations, by mood, for whoever wants one kind of night. Every song is on exactly one. */
const on = (...titles: string[]) => TRACKS.filter((song) => titles.includes(song.title))
export const STATIONS = {
  neon: { name: 'Neon FM', songs: on('Into the Night', 'The Cruise', 'Moonlight', 'Sunrise', 'Night Drive', 'Neon Laser Horizon', 'Midnight Cruiser', 'Night Prowler', 'Neon Owl', 'Driving in the Rain', '8 (Resting State)') },
  pulse: { name: 'Pulse', songs: on('Dimension', 'Sphere', 'Spark', 'Explorers', 'Raving Energy', 'Rhythm Garden', 'Cyberpunk Moonlight Sonata') },
  backroads: { name: 'Backroads', songs: on('Rock Thing', 'Night Owl', 'La Course', 'Run on the Expressway', 'Sunglasses') },
}
export type Station = keyof typeof STATIONS

/** Everything once, in a random order that does not open with what was heard last. */
export function shuffle<T>(all: readonly T[], last?: T, random = Math.random): T[] {
  const order = [...all]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  if (order.length > 1 && order[0] === last) order.push(order.shift()!)
  return order
}
