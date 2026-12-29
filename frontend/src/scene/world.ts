import * as THREE from 'three'
import { place, road, ROADS, useRoad, type RoadId } from '../game/track'
import { layCells } from '../game/traffic'
import { buildCells } from './others'
import { buildGates, buildRoad } from './road'
import { tellShaders } from './district'
import { CITY, layLamps, stretches, U } from './shared'
import { buildHarbour } from './harbour'
import { buildTerrain } from './terrain'

/** One road with everything that stands beside it. breathe lets the page answer in between; nothing may be drawn or driven until it is done. */
async function build(id: RoadId, breathe: () => Promise<void>) {
  useRoad(ROADS[id])
  const group = new THREE.Group()
  const to = stretches(road.lap ? 12 : 6)
  const { lamps, tex } = layLamps()
  const lots = buildRoad(to, lamps)
  await breathe()
  buildTerrain(to)
  await breathe()
  buildHarbour(to)
  const cells = buildCells(to, layCells())
  const gates = road.lap ? null : buildGates()
  group.add(...to.groups)
  if (gates) group.add(gates.group)
  return { group, gates, tex, lots, lamps: lamps.length, cells, ...to }
}

/**
 * The roads: the races, on the first of which the landing page's film is shot, and the endless ones. Each is built when it is
 * wanted, and only the film's own is kept, where there is a film: a phone has no room for them all.
 */
type World = Awaited<ReturnType<typeof build>>
export function buildWorlds(scene: THREE.Scene, city: THREE.Object3D, film: boolean, breathe: () => Promise<void>) {
  const built: Partial<Record<RoadId, World>> = {}
  let now: World
  const lap = new THREE.Vector3()
  const HOME = CITY.clone()
  const home = CITY.clone()
  return {
    /** Put a road in place. Everything in game/track.ts measures along it from here on. */
    async use(id: RoadId) {
      for (const other of Object.keys(built) as RoadId[]) {
        if (other === id || (film && other === 'coast')) continue
        const { group, tex, lots } = built[other]!
        group.traverse((o) => {
          if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return
          o.geometry.dispose()
          if (o instanceof THREE.InstancedMesh) o.dispose()
          const { map } = o.material as THREE.MeshBasicMaterial
          if (map instanceof THREE.CanvasTexture) map.dispose() // drawn again if it is ever shown again
        })
        group.removeFromParent()
        tex.dispose()
        lots.dispose()
        delete built[other]
      }
      if (!built[id]) scene.add((built[id] = await build(id, breathe)).group)
      useRoad(ROADS[id])
      now = built[id]!
      for (const w of Object.values(built)) w.group.visible = w === now
      const [x, z] = road.lap ?? [0, 0]
      lap.set(x, 0, z)
      U.uLampTex.value = now.tex
      U.uLots.value = now.lots
      tellShaders()
      U.uLampCount.value = now.lamps
      U.uLap.value.set(x, 0, z, road.lap ? road.length : 0)
      const race = !road.lap
      U.uChecks.value.set(race ? road.start + 3.4 : -99, race ? road.finish : -99)
      // The race ends across the bay from the city.
      const [fx, , fz] = race ? place(road.finish, 0) : [0, 0, 0]
      home.copy(HOME)
      if (race) home.set(fx + 922, 0, fz - 1611)
      city.position.copy(CITY.copy(home))
    },
    get cells() {
      return now.cells
    },
    get gates() {
      return now.gates
    },
    /**
     * Endless road: carry each stretch to the lap where it is nearest. It happens half a lap away, far beyond the haze.
     * The city keeps its distance, like the moon, so it always lies across the bay.
     */
    follow(eye: THREE.Vector3, sight = 1200) {
      if (road.lap) now.groups.forEach((g, i) => g.position.copy(lap).multiplyScalar(Math.round((eye.z - now.middles[i]) / lap.z)))
      // Further off only the hills can be seen, but a phone would still pay for every leaf and window: half of all triangles.
      const reach = sight + road.length / now.groups.length / 2
      now.groups.forEach((g, i) => {
        const near = Math.abs(eye.z - now.middles[i] - g.position.z) < reach
        for (const o of g.children) o.visible = near || o.name === 'hills'
      })
      if (!road.lap) return
      city.position.copy(CITY.copy(home).addScaledVector(lap, eye.dot(lap) / lap.lengthSq()))
    },
  }
}
