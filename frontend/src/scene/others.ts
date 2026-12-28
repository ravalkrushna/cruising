import * as THREE from 'three'
import { at } from '../game/track'
import { ground, KINDS, type Cell, type Other } from '../game/traffic'
import type { Pieces } from './load'
import { castBoth, COLOR, glowTexture, litByLamps, stand, U, type Stretches } from './shared'

const MOST = 9 // of one kind at once
const PAINTS = [0xd9dde2, 0x23262e, 0xb01c2c, 0x1f5fb8, 0xf0c23a, 0x7d858f, 0x1f8a6d, 0xe07a2c].map((c) => new THREE.Color(c))

/**
 * Right in front of the lens a car thins out, so it can't black out the picture. All of it goes when the camera passes through
 * it: from inside, the skin can't be seen, and what was left was wheels and lamps driving on alone.
 */
const near = ({ long, wide, high }: (typeof KINDS)[number]) => ({
  vertexPars: 'varying float vZ; varying float vOut;',
  vertex: `vZ = position.z;
vec3 lens = abs((cameraPosition - instanceMatrix[3].xyz) * mat3(instanceMatrix) - vec3(0.0, ${(high / 2).toFixed(2)}, 0.0)) - vec3(${wide.toFixed(2)}, ${(high / 2).toFixed(2)}, ${long.toFixed(2)});
vOut = length(max(lens, 0.0)); // metres from the camera to the car's box`,
  pars: 'varying float vZ; varying float vOut;',
  color: 'if (fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) > min(smoothstep(2.2, 5.5, length(vViewPosition)), smoothstep(0.3, 1.8, vOut))) discard;',
})

/** Everyday traffic: a few models drawn many times, each with its lamps on. */
export function buildOthers(env: THREE.Texture, models: Pieces[]) {
  const group = new THREE.Group()
  const shine = { envMap: env, envMapIntensity: 1.1 }
  const finish: Record<string, () => THREE.MeshStandardMaterial> = {
    paint: () => new THREE.MeshPhysicalMaterial({ ...shine, color: 0xffffff, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12 }),
    glass: () => new THREE.MeshStandardMaterial({ ...shine, color: 0x040608, metalness: 0.5, roughness: 0.08 }),
    dark: () => new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.75 }),
    metal: () => new THREE.MeshStandardMaterial({ ...shine, color: 0x868c94, metalness: 0.9, roughness: 0.35 }),
    trim: () => new THREE.MeshStandardMaterial({ ...shine, envMapIntensity: 0.4, roughness: 0.55, metalness: 0.2 }),
    lamp: () => new THREE.MeshStandardMaterial({ roughness: 0.3 }),
  }
  const kinds = models.map((pieces, i) => {
    const { shapes } = pieces.get(KINDS[i].name)!
    const arc = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(THREE.DynamicDrawUsage)
    const meshes = [...shapes].map(([name, { geo, look }]) => {
      const mat = finish[name]()
      mat.map = look.map
      litByLamps(mat, name === 'lamp'
        ? {
            glare: 0.2, ...near(KINDS[i]),
            emissive: 'totalEmissiveRadiance += (vZ < 0.0 ? vec3(3.4, 3.5, 3.6) : vec3(3.2, 0.09, 0.05)) * (0.12 + diffuseColor.rgb);',
          }
        : { glare: 0.3, ...near(KINDS[i]) })
      geo.setAttribute('aS', arc)
      const mesh = new THREE.InstancedMesh(geo, mat, MOST)
      mesh.frustumCulled = false
      if (name === 'paint') castBoth(mesh)
      mesh.count = 0
      if (name === 'paint') mesh.setColorAt(0, PAINTS[0])
      group.add(mesh)
      return mesh
    })
    return { arc, meshes, n: 0 }
  })

  // Under each one: its shadow, and the light it throws ahead of itself.
  const flat = (w: number, l: number, z: number) => new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(0, 0.03, z)
  const shadow = new THREE.InstancedMesh(flat(3.1, 6.4, 0), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 1, depthWrite: false }), MOST * 4)
  const pool = new THREE.InstancedMesh(flat(8, 22, -12), new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(0xffe9c8).multiplyScalar(0.32), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), MOST * 4)
  for (const m of [shadow, pool]) {
    m.frustumCulled = false
    m.renderOrder = 1
    group.add(m)
  }
  // The glow you see from far off: white coming, red going.
  const n = MOST * 8
  const glare = new THREE.BufferGeometry()
  const spot = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const tint = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
  glare.setAttribute('position', spot)
  glare.setAttribute('color', tint)
  const flare = new THREE.PointsMaterial({ map: glowTexture(), size: 2.5, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  // Close up they fade, or passing a headlight would blind the camera, and they sit a little nearer than the lamp so the road doesn't cut them off.
  flare.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', /* glsl */ `#include <fog_vertex>
      float away = max(-mvPosition.z, 0.1);
      vColor *= smoothstep(3.0, 22.0, away);
      gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(1.6 / away, 0.4)), 1.0);`)
  }
  flare.customProgramCacheKey = () => 'flare'
  const glows = new THREE.Points(glare, flare)
  glows.frustumCulled = false
  glows.renderOrder = 6
  group.add(glows)

  const m = new THREE.Matrix4()
  const turn = new THREE.Matrix4()
  const e = new THREE.Euler()
  const p = new THREE.Vector3()
  const white = new THREE.Color(0xfff0d8)
  return {
    group,
    /** One of each at s. A graphics card stumbles over whatever it draws for the first time, so this is for behind the fade. */
    parade(s: number) {
      if (kinds.length) this.update(KINDS.map((_, kind) => ({ kind, s, d: 0, speed: 1, lane: 0, paint: 0, knocked: 0, y: 0, vd: 0, vy: 0, tilt: [0, 0, 0], spin: [0, 0, 0], gap: 0 })))
    },
    update(cars: Other[]) {
      for (const k of kinds) k.n = 0
      let all = 0
      let lamps = 0
      for (const c of cars) {
        const k = kinds[c.kind]
        if (k.n >= MOST) continue
        const { long, wide } = KINDS[c.kind]
        const road = at(c.s)
        const back = c.speed < 0 && !c.knocked ? Math.PI : 0
        m.makeRotationFromEuler(e.set(Math.atan(road.slope), -road.h, Math.atan(road.tilt), 'YXZ'))
        m.setPosition(road.x + Math.cos(road.h) * c.d, ground(c.s, c.d) + c.y, road.z + Math.sin(road.h) * c.d)
        shadow.setMatrixAt(all, m)
        if (back || c.knocked) m.multiply(turn.makeRotationFromEuler(e.set(c.tilt[0], back + c.tilt[1], c.tilt[2], 'YXZ')))
        if (c.knocked) m.multiply(turn.makeTranslation(0, Math.abs(Math.sin(c.tilt[2] / 2)) * -1.4 * (c.y ? 0 : 1), 0))
        pool.setMatrixAt(all, c.knocked ? turn.makeScale(0, 0, 0) : m)
        for (const mesh of k.meshes) mesh.setMatrixAt(k.n, m)
        k.meshes.find((x) => x.instanceColor)!.setColorAt(k.n, PAINTS[Math.floor(c.paint * PAINTS.length)])
        k.arc.setX(k.n, c.s)
        for (const x of [-1, 1])
          for (const end of [-1, 1]) {
            if ((end < 0) !== (c.speed < 0)) continue // only the end that faces you
            p.set(x * wide * 0.72, c.kind > 1 ? 0.95 : 0.78, end * (long + 0.06)).applyMatrix4(m)
            spot.setXYZ(lamps, p.x, p.y, p.z)
            const t = end < 0 ? white : COLOR.tail
            tint.setXYZ(lamps++, t.r, t.g, t.b)
          }
        k.n++
        all++
      }
      for (const k of kinds) {
        k.arc.needsUpdate = true
        for (const mesh of k.meshes) {
          mesh.count = k.n
          mesh.instanceMatrix.needsUpdate = true
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        }
      }
      for (const mesh of [shadow, pool]) {
        mesh.count = all
        mesh.instanceMatrix.needsUpdate = true
      }
      glare.setDrawRange(0, lamps)
      spot.needsUpdate = tint.needsUpdate = true
    },
  }
}

/** Nitro cells: bolts of light that turn above the road. */
export function buildCells(to: Stretches, cells: Cell[]) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { ...U, uColor: { value: new THREE.Color(0x35b8ff) } },
    vertexShader: /* glsl */ `
      attribute float aTaken; uniform float uTime; varying vec3 vN, vP; varying float vGone, vNear;
      void main() {
        float a = uTime * 2.4;
        vec3 p = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a)) * position;
        vP = position;
        float gone = uTime - aTaken;
        vGone = gone < 60.0 ? clamp(gone * 5.0, 0.0, 1.0) : 0.0;
        p *= 1.0 + vGone * 2.5;
        p.y += 0.95 + 0.1 * sin(uTime * 3.0);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        vNear = smoothstep(2.5, 10.0, -mv.z);
        vN = normalMatrix * mat3(instanceMatrix) * normal;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vP; varying float vGone, vNear; uniform vec3 uColor; uniform float uTime;
      void main() {
        float rim = 1.0 - abs(normalize(vN).z);
        float band = step(0.5, fract(vP.y * 1.6 - uTime * 1.2));
        gl_FragColor = vec4(uColor * (1.5 + 2.2 * rim * rim + 0.8 * band) * (1.0 - vGone) * vNear, 1.0);
      }`,
  })
  const bolt = new THREE.Shape([[0.2, 0.62], [-0.3, -0.08], [-0.03, -0.08], [-0.2, -0.62], [0.3, 0.1], [0.04, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)))
  const geo = new THREE.ExtrudeGeometry(bolt, { depth: 0.13, bevelEnabled: false }).translate(0, 0, -0.065)
  const places = cells.map((c, i) => ({ s: c.s, matrix: stand(c.s, c.d), i }))
  // scatter() groups by stretch, so each mesh gets its own share of the "taken" times.
  const meshes = to.scatter(geo, mat, places)
  const where = new Map<number, [THREE.InstancedBufferAttribute, number]>()
  const count = new Map<THREE.Mesh, number>()
  for (const mesh of meshes) mesh.geometry.setAttribute('aTaken', new THREE.InstancedBufferAttribute(new Float32Array(mesh.count).fill(-99), 1).setUsage(THREE.DynamicDrawUsage))
  const byGroup = new Map(meshes.map((mesh) => [mesh.parent, mesh]))
  for (const { s, i } of places) {
    const mesh = byGroup.get(to.groups[to.pick(s)])!
    const n = count.get(mesh) ?? 0
    where.set(i, [mesh.geometry.attributes.aTaken as THREE.InstancedBufferAttribute, n])
    count.set(mesh, n + 1)
  }
  return {
    take(i: number, now: number) {
      const [attr, n] = where.get(i)!
      attr.setX(n, now)
      attr.needsUpdate = true
    },
    reset() {
      for (const mesh of meshes) {
        ;(mesh.geometry.attributes.aTaken.array as Float32Array).fill(-99)
        mesh.geometry.attributes.aTaken.needsUpdate = true
      }
    },
  }
}
