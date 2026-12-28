import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** One named piece of a model file: where it turns, and its shapes by finish. The game brings its own materials. */
export interface Piece {
  at: THREE.Vector3
  shapes: Map<string, { geo: THREE.BufferGeometry; look: THREE.MeshStandardMaterial }>
}
export type Pieces = Map<string, Piece>

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

/** The files store small whole numbers and a matrix; shaders that draw on the bodywork need plain metres. */
function metres(mesh: THREE.Mesh, frame: THREE.Matrix4) {
  const geo = new THREE.BufferGeometry().setIndex(mesh.geometry.index)
  for (const name of ['position', 'normal', 'uv', 'uv1']) {
    const from = mesh.geometry.attributes[name]
    if (!from) continue
    const to = new Float32Array(from.count * from.itemSize)
    for (let i = 0; i < from.count; i++) for (let k = 0; k < from.itemSize; k++) to[i * from.itemSize + k] = from.getComponent(i, k)
    geo.setAttribute(name, new THREE.BufferAttribute(to, from.itemSize))
  }
  return geo.applyMatrix4(frame)
}

export async function loadPieces(url: string): Promise<Pieces> {
  const { scene } = await loader.loadAsync(url)
  scene.updateMatrixWorld(true)
  const pieces: Pieces = new Map()
  for (const group of scene.children) {
    const back = group.matrixWorld.clone().invert()
    const found = new Map<string, { geos: THREE.BufferGeometry[]; look: THREE.MeshStandardMaterial }>()
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const look = o.material as THREE.MeshStandardMaterial
      if (!found.has(look.name)) found.set(look.name, { geos: [], look })
      found.get(look.name)!.geos.push(metres(o, back.clone().multiply(o.matrixWorld)))
    })
    pieces.set(group.name, {
      at: group.position.clone(),
      shapes: new Map([...found].map(([name, { geos, look }]) => [name, { geo: geos.length > 1 ? mergeGeometries(geos)! : geos[0], look }])),
    })
  }
  return pieces
}
