import * as THREE from 'three'
import { sunHeight, sunWay } from '../game/weather'
import type { Reflections } from './parts'
import { COLOR, MOON_DIR, onNight, SUN, U } from './shared'
import { skyUniforms } from './sky'

// Night, dawn, day and dusk. Everything that glows or is lit asks U.uNight; the sky, the fog and the lights are set here.

/** The sky at each height of the sun, in radians: at the horizon, overhead, the band of colour, the sun itself and the light from all round. */
const HOURS: [height: number, haze: number, zenith: number, glow: number, sun: number, strength: number, above: number, below: number, fill: number][] = [
  [-0.42, 0x161c4c, 0x03051a, 0x35123a, 0x000000, 0, 0x98a2c8, 0x2b2a34, 1.05],
  [-0.2, 0x34386e, 0x0b1438, 0x6c3650, 0xff7a4a, 0, 0x9aa0cc, 0x3a3038, 1.15],
  [-0.03, 0xa87684, 0x2b4a84, 0xb8583c, 0xff7a38, 0, 0xb4a8c8, 0x54443c, 1.5],
  [0.1, 0xbf9284, 0x3a6cb0, 0x8c4a2c, 0xffa556, 2.7, 0xb8c0dc, 0x6a5a4a, 1.8],
  [0.32, 0x74aee6, 0x1650b0, 0x08080c, 0xffe6c4, 4.2, 0xbcd2f0, 0x74695a, 2.1],
]
const { clamp, smoothstep, lerp } = THREE.MathUtils

export function buildDaylight(scene: THREE.Scene, mirror: Reflections, size: number) {
  const fog = new THREE.FogExp2(0, 0.001)
  scene.fog = fog
  const light = new THREE.DirectionalLight()
  const skylight = new THREE.HemisphereLight()
  // Shadows are drawn by day only, around the ride. At night the light is the moon's, and casts none.
  light.castShadow = true
  light.shadow.mapSize.setScalar(size)
  light.shadow.autoUpdate = false
  light.shadow.needsUpdate = true
  light.shadow.bias = -0.0006
  light.shadow.normalBias = 0.06
  light.shadow.radius = 1
  light.shadow.camera.layers.set(SUN)
  const wide = 62
  Object.assign(light.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: 420 })
  scene.add(light, light.target, skylight)

  const hours = HOURS.map(([height, ...c]) => ({ height, haze: new THREE.Color(c[0]), zenith: new THREE.Color(c[1]), glow: new THREE.Color(c[2]), sun: new THREE.Color(c[3]), strength: c[4], above: new THREE.Color(c[5]), below: new THREE.Color(c[6]), fill: c[7] }))
  const spin = new THREE.Matrix4()
  const zero = new THREE.Vector3()
  const wet = new THREE.Color()
  const up = new THREE.Vector3(0, 1, 0)
  const p = new THREE.Vector3()
  let night = -1
  let shown = -1 // the light the reflections were last made for
  let since = 0

  return {
    /** seconds into an endless drive, or null for the night the races and the landing page are set in. */
    set(seconds: number | null, dt: number) {
      const e = seconds === null ? -1 : sunHeight(seconds)
      const i = clamp(hours.findIndex((k) => k.height > e), 1, hours.length - 1) || hours.length - 1
      const [a, b] = e >= hours.at(-1)!.height ? [hours.at(-1)!, hours.at(-1)!] : [hours[i - 1], hours[i]]
      const t = a === b ? 0 : smoothstep(e, a.height, b.height)
      COLOR.haze.lerpColors(a.haze, b.haze, t)
      COLOR.zenith.lerpColors(a.zenith, b.zenith, t)
      COLOR.dusk.lerpColors(a.glow, b.glow, t)
      skylight.color.lerpColors(a.above, b.above, t)
      skylight.groundColor.lerpColors(a.below, b.below, t)
      skylight.intensity = lerp(a.fill, b.fill, t)
      fog.color.copy(COLOR.haze).add(COLOR.dusk)
      // Rain takes the violet out of the night, here as in the sky's own shader.
      const grey = 0.3 * fog.color.r + 0.59 * fog.color.g + 0.11 * fog.color.b
      fog.color.lerp(wet.setRGB(grey * 0.5, grey * 0.52, grey * 0.68), 0.62 * U.uRain.value * U.uNight.value)
      fog.density = lerp(0.001, 0.00048, smoothstep(e, -0.1, 0.3)) // thinner than it was: haze is depth, but too much of it is a grey day

      const way = seconds === null ? 0 : sunWay(seconds)
      skyUniforms.uSunDir.value.set(Math.sin(way) * Math.cos(e), Math.sin(e), -Math.cos(way) * Math.cos(e))
      skyUniforms.uSunColor.value.lerpColors(a.sun, b.sun, t).multiplyScalar(smoothstep(e, -0.3, 0.05))
      // One light for both: the moon has faded before the sun comes up.
      const day = e > -0.06
      if (day) light.color.lerpColors(a.sun, b.sun, t)
      else light.color.copy(COLOR.moon)
      light.intensity = day ? lerp(a.strength, b.strength, t) * (1 - 0.7 * U.uRain.value) : 0.62 * smoothstep(-e, 0.07, 0.3)
      light.position.copy(light.target.position).addScaledVector(day ? skyUniforms.uSunDir.value : MOON_DIR, 200)

      const now = 1 - smoothstep(e, -0.2, 0.08)
      if (Math.abs(now - night) > 0.002) {
        U.uNight.value = night = now
        for (const f of onNight) f(night)
        document.body.classList.toggle('day', night < 0.5)
      }
      since += dt
      if ((shown !== night && (night === 1 || night === 0) && since > 0.3) || (Math.abs(shown - night) > 0.06 && since > 0.8) || shown < 0) {
        mirror.draw((shown = night), skyUniforms.uSunDir.value)
        since = 0
      }
    },
    /** Keep the shadows round the ride. They move a whole pixel at a time, or their edges would crawl. */
    follow(x: number, y: number, z: number, ahead: number) {
      const sunny = light.intensity > 0.05 && night < 0.5
      light.shadow.autoUpdate = sunny
      light.shadow.intensity = sunny ? 1 : 0
      if (!sunny) return
      p.set(x + Math.sin(ahead) * 34, y, z - Math.cos(ahead) * 34)
      const pixel = (wide * 2) / size
      spin.lookAt(skyUniforms.uSunDir.value, zero, up)
      p.applyMatrix4(spin.clone().transpose())
      p.set(Math.round(p.x / pixel) * pixel, Math.round(p.y / pixel) * pixel, p.z).applyMatrix4(spin)
      light.target.position.copy(p)
      light.position.copy(p).addScaledVector(skyUniforms.uSunDir.value, 200)
    },
  }
}
