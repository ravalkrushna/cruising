import * as THREE from 'three'
import type { Vehicle } from '../game/vehicle'
import type { RideModel } from './parts'
import { BEAM, COLOR, glowTexture, U } from './shared'

/** Low-beam pattern: two lobes with a sharp cut-off, brighter towards the kerb. */
function beamCookie() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 256, 256)
  g.globalCompositeOperation = 'lighter'
  const lobe = (x: number, y: number, rx: number, ry: number, a: number) => {
    g.save()
    g.translate(x, y)
    g.scale(rx, ry)
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    r.addColorStop(0, `rgba(255,255,255,${a})`)
    r.addColorStop(0.5, `rgba(235,242,255,${a * 0.42})`)
    r.addColorStop(1, 'rgba(210,225,255,0)')
    g.fillStyle = r
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  lobe(108, 128, 74, 40, 0.75)
  lobe(148, 128, 74, 40, 0.75)
  lobe(128, 150, 122, 66, 0.5)
  lobe(128, 126, 126, 96, 0.13)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** One real light that belongs to whichever ride is leading, and beams for every ride that is fitted with them. */
const HEAD = 1500

export function buildHeadlights(shadows: boolean) {
  const spot = new THREE.SpotLight(COLOR.head, HEAD, 230, 0.66, 0.5, 1.05)
  // Mounted higher than the real lamps: at bumper height the light only grazes the road.
  spot.position.set(0, 2.3, -1.6)
  spot.target.position.set(0, -0.2, -26)
  spot.map = beamCookie()
  spot.castShadow = true // three only projects a light's map when it also casts shadows
  spot.shadow.mapSize.setScalar(shadows ? 1024 : 256)
  spot.shadow.camera.layers.set(BEAM)
  spot.shadow.camera.near = 0.5
  spot.shadow.camera.far = 90
  spot.shadow.bias = -0.002

  // The beams themselves, seen in the damp air.
  const len = 21
  const geo = new THREE.CylinderGeometry(0.09, 2.7, len, 30, 1, true).translate(0, -len / 2, 0).rotateX(Math.PI / 2 - 0.012)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uColor: { value: COLOR.head }, uHaze: { value: 1 } },
    vertexShader: /* glsl */ `
      varying float vT, vRim; varying vec3 vW;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vRim = abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz)));
        vT = -position.z / ${len.toFixed(1)};
        vW = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vT, vRim; varying vec3 vW; uniform vec3 uColor; uniform sampler2D uNoise; uniform float uTime, uHaze;
      void main() {
        float mist = 0.55 + 0.9 * texture2D(uNoise, vW.xz * 0.045 + uTime * 0.02).r * texture2D(uNoise, vW.xy * 0.07 - uTime * 0.03).g * 2.0;
        gl_FragColor = vec4(uColor * pow(clamp(1.0 - vT, 0.0, 1.0), 2.0) * smoothstep(0.0, 0.12, vT) * pow(max(vRim, 0.0), 1.7) * mist * 0.045 * uHaze, 1.0);
      }`,
  })
  const fit = (ride: RideModel) => {
    for (const at of ride.lamps) {
      const cone = new THREE.Mesh(geo, mat)
      cone.position.set(...at)
      cone.rotation.y = -at[0] * 0.05
      cone.renderOrder = 8
      cone.name = 'beam'
      ride.group.add(cone)
    }
  }
  const pos = new THREE.Vector3()
  const aim = new THREE.Vector3()
  /** haze thins the beams for shots from the side, where they read as solid wedges; power dips the lamps for shots from the front. */
  const aimAt = (lead: RideModel, haze = 1, power = 1) => {
    mat.uniforms.uHaze.value = haze * U.uNight.value
    spot.intensity = HEAD * power * (0.06 + 0.94 * U.uNight.value)
    if (spot.parent !== lead.group) lead.group.add(spot, spot.target)
    lead.group.updateMatrixWorld(true)
    spot.getWorldPosition(pos)
    spot.target.getWorldPosition(aim)
    U.uHeadPos.value.copy(pos)
    U.uHeadDir.value.subVectors(aim, pos).normalize()
  }
  return Object.assign(aimAt, { fit })
}

const FLAME = new THREE.Color(0.35, 0.4, 2.6)

/** Two ribbons of light laid down by the tail lamps: red in a slide, violet under nitro. */
export function buildTrails(scene: THREE.Scene) {
  const N = 46
  const LIFE = 0.5
  const hue = { value: COLOR.tail.clone() }
  const trails = [0, 1].map(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('aFade', new THREE.BufferAttribute(new Float32Array(N * 4), 2).setUsage(THREE.DynamicDrawUsage))
    const idx: number[] = []
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    geo.setIndex(idx)
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uColor: hue },
      vertexShader: `attribute vec2 aFade; varying vec2 vF; varying float vZ; void main(){ vF = aFade; vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vF; varying float vZ; uniform vec3 uColor; void main(){ float e = max(1.0 - vF.y * vF.y, 0.0); gl_FragColor = vec4(uColor * vF.x * e * e * e * smoothstep(0.6, 3.2, vZ), 1.0); }`,
    }))
    mesh.frustumCulled = false
    mesh.renderOrder = 9
    scene.add(mesh)
    return { geo, pts: [] as { p: THREE.Vector3; t: number; power: number }[] }
  })
  const view = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const side = new THREE.Vector3()
  return {
    clear() {
      for (const t of trails) t.pts.length = 0
    },
    shift(by: THREE.Vector3) {
      for (const t of trails) for (const pt of t.pts) pt.p.sub(by)
    },
    /** hot: 0 for red lamps, 1 for nitro. */
    update(ride: RideModel, power: number, camera: THREE.Camera, now: number, hot = 0) {
      hue.value.copy(COLOR.tail).lerp(FLAME, hot)
      trails.forEach((t, k) => {
        const tail = ride.tails[k]
        // A bike has one tail lamp; its second ribbon stays dark.
        t.pts.unshift({ p: ride.body.localToWorld((tail ?? ride.tails[0]).clone()), t: now, power: tail ? power : 0 })
        while (t.pts.length > N || (t.pts.length && now - t.pts[t.pts.length - 1].t > LIFE)) t.pts.pop()
        const pos = t.geo.attributes.position as THREE.BufferAttribute
        const fade = t.geo.attributes.aFade as THREE.BufferAttribute
        for (let i = 0; i < N; i++) {
          const pt = t.pts[Math.min(i, t.pts.length - 1)]
          const a = t.pts[Math.max(Math.min(i, t.pts.length - 1) - 1, 0)].p
          const b = t.pts[Math.min(i + 1, t.pts.length - 1)].p
          dir.subVectors(b, a)
          view.subVectors(camera.position, pt.p)
          side.crossVectors(dir, view).normalize()
          const age = (now - pt.t) / LIFE
          const w = 0.1 + 0.16 * age
          pos.setXYZ(i * 2, pt.p.x + side.x * w, pt.p.y + side.y * w, pt.p.z + side.z * w)
          pos.setXYZ(i * 2 + 1, pt.p.x - side.x * w, pt.p.y - side.y * w, pt.p.z - side.z * w)
          const f = i >= t.pts.length ? 0 : pt.power * Math.max(1 - age, 0) ** 1.8 * 0.36
          fade.setXY(i * 2, f, 1)
          fade.setXY(i * 2 + 1, f, -1)
        }
        pos.needsUpdate = fade.needsUpdate = true
      })
    },
  }
}

/** Neon under the ride: it lifts the ride off the dark road, and turns to flame colours on nitro. */
export function buildUnderglow() {
  const mat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.03, 0), mat)
  mesh.renderOrder = 2
  const cool = new THREE.Color(0.1, 0.6, 1)
  const hot = new THREE.Color(0.45, 0.25, 1)
  return Object.assign(mesh, {
    lie(under: RideModel, car: Vehicle) {
      if (mesh.parent !== under.group) under.group.add(mesh)
      mesh.scale.set(car.ride.halfWidth * 5.2, 1, car.ride.halfLength * 3.5)
      mat.color.copy(cool).lerp(hot, car.burn).multiplyScalar(1.9 * car.burn * Math.max(1 - car.y, 0)) // nitro alone: always on, it was a pool of teal that followed the ride about
      mesh.visible = car.burn > 0.01
    },
  })
}

/** One pool for short-lived points: guardrail sparks, tyre smoke and spray. */
export function buildParticles(scene: THREE.Scene, px: { value: number }) {
  const N = 520
  const pos = new Float32Array(N * 3)
  const vel = new Float32Array(N * 3)
  const col = new Float32Array(N * 4)
  const size = new Float32Array(N)
  const life = new Float32Array(N)
  const span = new Float32Array(N).fill(1)
  const smoke = new Uint8Array(N) // 1 smoke, 2 spray, 0 a spark
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('tint', new THREE.BufferAttribute(col, 4))
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1))
  // Each puff stands a little nearer than it is, or the road cuts it off in a straight line.
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uPx: px },
    vertexShader: `attribute vec4 tint; attribute float size; uniform float uPx; varying vec4 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = tint * smoothstep(1.5, 6.0, -mv.z); gl_Position = projectionMatrix * mv; vec4 nearer = projectionMatrix * vec4(mv.xy, mv.z + min(2.0, -mv.z * 0.35), 1.0); gl_Position.z = nearer.z / nearer.w * gl_Position.w; gl_PointSize = min(size * 900.0 / max(-mv.z, 0.5), 300.0) * uPx; }`,
    fragmentShader: `varying vec4 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - d, 0.0), 1.5); gl_FragColor = vC * a; }`,
  }))
  pts.frustumCulled = false
  pts.renderOrder = 10
  scene.add(pts)
  let next = 0
  const spawn = (p: THREE.Vector3, v: [number, number, number], isSmoke: boolean, sec: number, wet = false) => {
    const i = (next = (next + 1) % N)
    p.toArray(pos, i * 3)
    vel.set(v, i * 3)
    life[i] = span[i] = sec
    smoke[i] = wet ? 2 : isSmoke ? 1 : 0
  }
  const at = new THREE.Vector3()
  const rnd = (k: number) => (Math.random() - 0.5) * k
  return {
    shift(by: THREE.Vector3) {
      for (let i = 0; i < N; i++) {
        pos[i * 3] -= by.x
        pos[i * 3 + 2] -= by.z
      }
    },
    /** Hot metal from one spot, in the ride's own space: a knee slider, or a car's belly coming down. */
    scrape(car: Vehicle, model: THREE.Object3D, spot: [number, number, number], n: number) {
      for (let i = 0; i < n; i++) {
        at.set(spot[0] + rnd(0.1), spot[1], spot[2] + rnd(0.3))
        model.localToWorld(at)
        spawn(at, [car.vx * 0.72 + rnd(5), 0.8 + Math.random() * 3, car.vz * 0.72 + rnd(5)], false, 0.2 + Math.random() * 0.35)
      }
    },
    sparks(car: Vehicle, model: THREE.Object3D, n: number) {
      const side = Math.sign(car.d)
      for (let i = 0; i < n; i++) {
        at.set(side * car.ride.halfWidth, 0.45 + Math.random() * 0.3, rnd(car.ride.halfWidth * 3.2))
        model.localToWorld(at)
        spawn(at, [car.vx * 0.55 + rnd(9), 1 + Math.random() * 5, car.vz * 0.55 + rnd(9)], false, 0.25 + Math.random() * 0.4)
      }
    },
    smoke(car: Vehicle, model: THREE.Object3D) {
      const bike = car.ride.id === 'bike'
      for (const x of bike ? [0] : [-0.82, 0.82]) {
        at.set(x, 0.3, bike ? 0.8 : 1.6)
        model.localToWorld(at)
        spawn(at, [car.vx * 0.42 + rnd(2.5), 0.5 + Math.random() * 0.9, car.vz * 0.42 + rnd(2.5)], true, 0.7 + Math.random() * 0.6)
      }
    },
    /** Water thrown up behind the tyres. rain and speed say how much, 0 to 1. */
    spray(car: Vehicle, model: THREE.Object3D, much: number) {
      const bike = car.ride.id === 'bike'
      for (const x of bike ? [-0.04, 0.04] : [-0.8, 0.8]) {
        if (Math.random() > much) continue
        at.set(x + rnd(0.2), 0.12, bike ? 0.95 : 1.9)
        model.localToWorld(at)
        spawn(at, [car.vx * 0.6 + rnd(2), 0.9 + Math.random() * 1.5 * much, car.vz * 0.6 + rnd(2)], true, 0.35 + Math.random() * 0.35, true)
      }
    },
    update(dt: number) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) {
          size[i] = 0
          continue
        }
        life[i] -= dt
        const t = Math.max(life[i] / span[i], 0)
        for (let a = 0; a < 3; a++) pos[i * 3 + a] += vel[i * 3 + a] * dt
        if (smoke[i]) {
          for (let a = 0; a < 3; a++) vel[i * 3 + a] *= 1 - 1.6 * dt
          size[i] = 0.6 + (1 - t) * 3.2
          pos[i * 3 + 1] += (1.1 / span[i]) * dt // rise as it swells, or the road cuts it off in slices
          const k = t * t * (smoke[i] > 1 ? 0.2 : 0.24)
          if (smoke[i] > 1) col.set([k * 0.72, k * 0.86, k * 1.05, k], i * 4)
          else col.set([k * 0.3, k * 0.31, k * 0.36, k], i * 4)
        } else {
          vel[i * 3 + 1] -= 16 * dt
          size[i] = 0.014 + 0.016 * t
          col.set([9 * t, 4.2 * t * t, 1.1 * t * t, 0], i * 4)
        }
      }
      for (const a of Object.values(geo.attributes)) a.needsUpdate = true
    },
  }
}

/** Rubber left on the road. One pool of quads; the oldest marks are painted over first. */
export function buildSkids(scene: THREE.Scene) {
  const N = 900
  const pos = new THREE.BufferAttribute(new Float32Array(N * 12), 3).setUsage(THREE.DynamicDrawUsage)
  const ink = new THREE.BufferAttribute(new Float32Array(N * 4), 1).setUsage(THREE.DynamicDrawUsage)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', pos)
  geo.setAttribute('aInk', ink)
  geo.setIndex(Array.from({ length: N }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => i * 4 + k)).flat())
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `attribute float aInk; varying float vInk; void main(){ vInk = aInk; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float vInk; void main(){ gl_FragColor = vec4(vec3(0.004), vInk); }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  scene.add(mesh)
  let next = 0
  const last: ({ l: THREE.Vector3; r: THREE.Vector3; ink: number } | null)[] = [null, null, null, null]
  const at = new THREE.Vector3()
  return {
    clear() {
      last.fill(null)
      ink.array.fill(0)
      ink.needsUpdate = true
    },
    shift(by: THREE.Vector3) {
      for (const w of last) if (w) for (const p of [w.l, w.r]) p.sub(by)
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) - by.x, pos.getY(i), pos.getZ(i) - by.z)
      pos.needsUpdate = true
    },
    /** wheels: [x, z, half width] of each tyre on the ground. */
    update(v: Vehicle, model: THREE.Object3D, wheels: [number, number, number][]) {
      const strength = v.air ? 0 : THREE.MathUtils.smoothstep(v.work, 1.02, 1.7) * THREE.MathUtils.smoothstep(Math.abs(v.speed), 3, 9) * 0.62
      wheels.forEach(([x, z, w], k) => {
        const from = last[k]
        if (!strength && !from) return
        const l = model.localToWorld(at.set(x - w, 0.018, z)).clone()
        const r = model.localToWorld(at.set(x + w, 0.018, z)).clone()
        if (from && from.l.distanceToSquared(l) < 0.2) return
        if (from && from.l.distanceToSquared(l) < 30) {
          ;[from.l, from.r, l, r].forEach((p, i) => pos.setXYZ(next * 4 + i, p.x, p.y, p.z))
          ;[from.ink, from.ink, strength, strength].forEach((v, i) => ink.setX(next * 4 + i, v))
          next = (next + 1) % N
          pos.needsUpdate = ink.needsUpdate = true
        }
        last[k] = strength ? { l, r, ink: strength } : null
      })
    },
  }
}

/** Specks of sea mist that catch the headlights. The faster you go, the longer the lines they draw. */
export function buildMotes() {
  const N = 520
  const box = 40
  const geo = new THREE.BufferGeometry()
  const spots = Array.from({ length: N }, () => [0, 1, 2].map(() => Math.random() * box))
  geo.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap((p) => [...p, ...p]), 3))
  geo.setAttribute('aEnd', new THREE.Float32BufferAttribute(spots.flatMap(() => [0, 1]), 1))
  const wind = { value: new THREE.Vector3() }
  const mesh = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uWind: wind },
    vertexShader: /* glsl */ `
      attribute float aEnd; uniform float uTime, uNight; uniform vec3 uWind, uHeadPos, uHeadDir; varying float vA;
      void main() {
        vec3 drift = position + vec3(0.9, -0.25, 0.4) * uTime;
        vec3 w = mod(drift - cameraPosition, ${box.toFixed(1)}) - ${(box / 2).toFixed(1)} + cameraPosition;
        vec3 to = w - uHeadPos;
        float d = length(to);
        float beam = smoothstep(0.86, 0.99, dot(to / d, uHeadDir)) * smoothstep(26.0, 3.0, d);
        float fast = smoothstep(45.0, 100.0, length(uWind));
        w += (uWind * 0.02 + vec3(0.0, 0.02, 0.0)) * aEnd;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = (beam * 0.5 * uNight + fast * 0.22) * smoothstep(1.0, 4.0, -mv.z) * (1.0 - aEnd);
      }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * vA, 1.0); }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 9
  return Object.assign(mesh, { wind: wind.value })
}

/** Rain round the camera. It falls straight at a standstill and comes at you in long lines at speed. */
export function buildRain() {
  const N = 5200
  const box = [30, 14, 30] as const
  const geo = new THREE.BufferGeometry()
  const spots = Array.from({ length: N }, () => box.map((b) => Math.random() * b))
  geo.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap((p) => [...p, ...p]), 3))
  geo.setAttribute('aEnd', new THREE.Float32BufferAttribute(spots.flatMap(() => [0, 1]), 1))
  const wind = { value: new THREE.Vector3() }
  const mesh = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uWind: wind },
    vertexShader: /* glsl */ `
      attribute float aEnd; uniform float uTime, uRain; uniform vec3 uWind, uHeadPos, uHeadDir; varying float vA;
      void main() {
        const vec3 box = vec3(${box.map((b) => b.toFixed(1)).join(', ')});
        const vec3 fall = vec3(-1.6, -13.0, 0.8);
        vec3 w = mod(position + fall * uTime - cameraPosition, box) - box * 0.5 + cameraPosition;
        vec3 to = w - uHeadPos;
        float d = length(to);
        float beam = smoothstep(0.8, 0.98, dot(to / d, uHeadDir)) * smoothstep(30.0, 2.0, d);
        // A line is the way a drop has moved past the lens while the shutter was open. A line is one pixel wide however dense the screen,
        // so on a sharp picture it needs this length and brightness to be seen at all.
        w += (uWind - fall) * 0.019 * aEnd;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        // More drops as it rains harder, not brighter ones. None right on the lens, and none that pop at the edge of the box.
        float here = step(fract(position.x * 7.31 + position.z * 3.17), uRain);
        vA = here * (0.24 + 0.6 * beam) * smoothstep(1.0, 4.0, -mv.z) * smoothstep(15.0, 10.0, length(w.xz - cameraPosition.xz)) * (1.0 - 0.7 * aEnd);
      }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(vec3(0.72, 0.84, 1.0) * clamp(vA, 0.0, 1.0), 1.0); }`,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 9
  return Object.assign(mesh, { wind: wind.value })
}

/** Forked lightning far out at sea: drawn anew at every strike, and gone again in a quarter of a second. */
export function buildBolt() {
  const N = 220
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 12), 3).setUsage(THREE.DynamicDrawUsage))
  geo.setIndex(Array.from({ length: N }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => i * 4 + k)).flat())
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uFlash: U.uFlash },
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uFlash; void main() { gl_FragColor = vec4(vec3(0.78, 0.84, 1.0) * 7.0 * smoothstep(0.22, 0.75, uFlash), 1.0); }',
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = -7 // behind the rain and the lamps
  return Object.assign(mesh, {
    /** Down from the clouds that way (radians, 0 is -z), seen from eye. */
    strike(eye: THREE.Vector3, way: number, far: number) {
      const p = geo.attributes.position as THREE.BufferAttribute
      let n = 0
      const branch = (x: number, y: number, lean: number, thick: number) => {
        while (y > -8 && n < N && thick > 0.35) {
          const long = 9 + Math.random() * 16
          const x2 = x + (lean + (Math.random() - 0.5) * 2.1) * long * 0.62
          const y2 = y - long
          const w = thick * 1.7
          p.setXYZ(n * 4, x - w, y, 0)
          p.setXYZ(n * 4 + 1, x + w, y, 0)
          p.setXYZ(n * 4 + 2, x2 - w, y2, 0)
          p.setXYZ(n * 4 + 3, x2 + w, y2, 0)
          n++
          if (Math.random() < 0.13) branch(x2, y2, lean + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6), thick * 0.5)
          if (thick < 1) thick *= 0.9
          x = x2
          y = y2
        }
      }
      branch(0, 430 + Math.random() * 120, (Math.random() - 0.5) * 0.5, 1)
      geo.setDrawRange(0, n * 6)
      p.needsUpdate = true
      mesh.position.set(eye.x + Math.sin(way) * far, 0, eye.z - Math.cos(way) * far)
      mesh.rotation.y = -way
      U.uBolt.value.set(Math.sin(way), 0.22, -Math.cos(way)).normalize()
    },
  })
}

/** Fireworks for whoever finishes: up to eight in the sky at once, each a ball of sparks that slows, sinks and crackles out. */
export function buildFireworks(px: { value: number }) {
  const [SHOTS, SPARKS, TAIL] = [8, 170, 4] // each spark draws a short tail of fainter ones
  const COLORS = [0xff3d7a, 0x36c6ff, 0xffb13d, 0xb07bff, 0xfff1d0, 0x4dffb0]
  const geo = new THREE.BufferGeometry()
  const way: number[] = []
  const which: number[] = []
  const v = new THREE.Vector3()
  for (let i = 0; i < SHOTS; i++)
    for (let k = 0; k < SPARKS; k++) {
      v.randomDirection().multiplyScalar(k % 4 ? 0.88 + Math.random() * 0.12 : 0.25 + Math.random() * 0.4) // a shell, and a loose heart
      const own = Math.random()
      for (let t = 0; t < TAIL; t++) {
        way.push(v.x, v.y, v.z)
        which.push(i, own, t)
      }
    }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(way, 3))
  geo.setAttribute('aShot', new THREE.Float32BufferAttribute(which, 3))
  const from = Array.from({ length: SHOTS }, () => new THREE.Vector4(0, 0, 0, -99)) // where, and when
  const color = COLORS.concat(COLORS).slice(0, SHOTS).map((c) => new THREE.Color(c))
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uPx: px, uFrom: { value: from }, uColor: { value: color } },
    vertexShader: /* glsl */ `
      attribute vec3 aShot; uniform float uTime, uPx; uniform vec4 uFrom[${SHOTS}]; uniform vec3 uColor[${SHOTS}]; varying vec3 vC;
      void main() {
        vec4 f = uFrom[int(aShot.x + 0.5)];
        float age = uTime - f.w - aShot.z * 0.055;
        float life = 1.5 + 0.9 * aShot.y;
        float left = clamp(1.0 - age / life, 0.0, 1.0);
        vec4 mv = viewMatrix * vec4(f.xyz + position * 34.0 * (1.0 - exp(-2.4 * age)) - vec3(0.0, 3.2 * age * age, 0.0), 1.0);
        gl_Position = left > 0.0 && age > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = uPx * clamp(1150.0 / -mv.z, 2.4, 8.0) * (0.45 + 0.75 * left) * (1.0 - 0.16 * aShot.z);
        float crackle = age > 1.0 ? step(0.45, fract(sin(floor(uTime * 22.0) + aShot.y * 91.0) * 437.5)) : 1.0;
        vC = mix(uColor[int(aShot.x + 0.5)], vec3(1.0), 0.75 * exp(-age * 7.0)) * left * sqrt(left) * 5.5 * smoothstep(-0.12, 0.35, age) * crackle * (1.0 - 0.24 * aShot.z);
      }`,
    fragmentShader: 'varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * smoothstep(1.0, 0.2, d), 1.0); }',
  }))
  points.frustumCulled = false
  points.renderOrder = 9
  let n = 0
  return Object.assign(points, {
    /** One more, in front of whoever is looking. */
    launch(camera: THREE.Camera) {
      camera.getWorldDirection(v).setY(0).normalize()
      const far = 170 + Math.random() * 110
      const aside = (Math.random() - 0.5) * far * 0.9
      from[n].set(camera.position.x + v.x * far - v.z * aside, camera.position.y + far * (0.15 + Math.random() * 0.12), camera.position.z + v.z * far + v.x * aside, U.uTime.value)
      color[n].set(COLORS[Math.floor(Math.random() * COLORS.length)])
      n = (n + 1) % SHOTS
    },
    clear: () => from.forEach((f) => (f.w = -99)),
  })
}
