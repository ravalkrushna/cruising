import * as THREE from 'three'
import { CITY, COLOR, MOON_DIR, rng, U } from './shared'

/** Sky colour in a direction, shared by the dome and the ocean's reflection. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uGlow, uHaze, uZenith, uMoonColor, uMoonDir, uCityDir, uSunDir, uSunColor;
uniform float uNight;
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHaze, uZenith, 1.0 - exp(-h * 5.5));
  c += uGlow * exp(-h * 7.0);
  float m = max(dot(d, uMoonDir), 0.0);
  c += vec3(0.4, 0.6, 1.0) * uNight * (0.036 * pow(m, 9.0) + 0.11 * pow(m, 80.0) + 0.3 * pow(m, 900.0));
  float az = max(dot(normalize(d.xz + 1e-5), normalize(uCityDir.xz)), 0.0);
  c += vec3(0.42, 0.2, 0.075) * uNight * pow(az, 26.0) * exp(-h * 13.0);
  // The sun, and before it is up the fire along the horizon where it is going to rise.
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunColor * (0.085 * pow(s, 5.0) + 0.22 * pow(s, 34.0) + 0.5 * pow(s, 420.0));
  float low = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0);
  c += uSunColor * 0.55 * pow(low, 5.0) * exp(-h * 9.0) * smoothstep(0.3, 0.0, abs(uSunDir.y));
  return c;
}
`

export const skyUniforms = {
  uHaze: { value: COLOR.haze },
  uZenith: { value: COLOR.zenith },
  uGlow: { value: COLOR.dusk },
  uMoonColor: { value: COLOR.moon },
  uMoonDir: { value: MOON_DIR },
  uSunDir: { value: new THREE.Vector3(0, -1, 0) },
  uSunColor: { value: new THREE.Color(0, 0, 0) },
  uCityDir: { value: new THREE.Vector3(1, 0, -4).normalize() },
}

export function buildSky() {
  const group = new THREE.Group()

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(8500, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...U, ...skyUniforms },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform sampler2D uNoise; uniform float uTime, uRain, uFlash; uniform vec3 uBolt;
        ${SKY_GLSL}
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyColor(d);
          // Milky way: a faint band tilted across the sky.
          float band = dot(d, normalize(vec3(0.75, 0.35, 0.55)));
          float dust = texture2D(uNoise, d.xy * 0.9 + d.zz * 0.4).r;
          c += vec3(0.05, 0.06, 0.1) * uNight * exp(-band * band * 26.0) * smoothstep(0.35, 0.8, dust) * smoothstep(0.05, 0.4, d.y);
          // Thin cloud, lit from behind near the moon.
          vec2 cp = d.xz / (d.y + 0.14);
          float cloud = texture2D(uNoise, cp * vec2(0.055, 0.12) + uTime * vec2(0.0006, 0.0002)).r;
          cloud *= texture2D(uNoise, cp * vec2(0.021, 0.04) - uTime * 0.0003).g * 1.7;
          // Torn edges and wisps, or from below it is all one smear.
          cloud += (texture2D(uNoise, cp * vec2(0.21, 0.4) + uTime * 0.0011).r - 0.54) * 0.3 + (texture2D(uNoise, cp * vec2(0.93, 1.6)).g - 0.54) * 0.13;
          // Rain closes the gaps between them.
          float day = (1.0 - uNight) * (1.0 - uRain);
          cloud = smoothstep(0.34 - 0.3 * uRain + 0.35 * day, 0.78 - 0.4 * uRain + 0.26 * day, cloud) * smoothstep(0.015, 0.16, d.y);
          float glow = pow(max(dot(d, uMoonDir), 0.0), 22.0) * uNight;
          // The sun's disc, half as big again as the real one. Clouds pass in front of it.
          float toSun = max(dot(d, uSunDir), 0.0);
          c += uSunColor * 14.0 * smoothstep(0.99935, 0.99955, toSun) * step(0.0, d.y);
          vec3 lit = vec3(0.010, 0.016, 0.034) * uNight + uGlow * (0.7 + 1.2 * exp(-d.y * 4.0)) + uMoonColor * uNight * (0.022 + 0.3 * glow);
          lit += (uHaze * 0.45 + uSunColor * (0.62 + 0.9 * pow(toSun, 16.0))) * (1.0 - uNight);
          lit *= 1.12 - 0.42 * smoothstep(0.35, 1.0, cloud) * (1.0 - uNight); // thick in the middle, so darker there
          c = mix(c, lit, cloud * (0.62 + 0.24 * uRain + 0.2 * day));
          // Thunderclouds are grey, let little of the moon through, and light up from inside.
          c = mix(c, dot(c, vec3(0.3, 0.59, 0.11)) * vec3(0.5, 0.52, 0.68), 0.62 * uRain * uNight);
          c += vec3(0.42, 0.46, 0.66) * uFlash * (0.12 + 0.88 * cloud) * (0.12 + 0.9 * pow(max(dot(d, uBolt), 0.0), 5.0));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  )
  dome.renderOrder = 50 // last of everything solid: its clouds are dear, and most of the sky is behind something
  dome.frustumCulled = false
  group.add(dome)

  // The moon's disc is offset in screen space, so a wide lens can't stretch it into an egg.
  const moon = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uNoise: U.uNoise, uNight: U.uNight, uRain: U.uRain, uMoonColor: skyUniforms.uMoonColor, uDir: { value: MOON_DIR } },
      vertexShader: /* glsl */ `
        uniform vec3 uDir; varying vec2 vP;
        void main() {
          vP = position.xy;
          vec4 c = projectionMatrix * modelViewMatrix * vec4(uDir * 8400.0, 1.0);
          c.xy += position.xy * 0.05 * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * c.w;
          gl_Position = c;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform sampler2D uNoise; uniform vec3 uMoonColor; uniform float uNight, uRain;
        void main() {
          float r = length(vP);
          float w = fwidth(r);
          float maria = texture2D(uNoise, vP * 0.12 + 0.31).r * 0.65 + texture2D(uNoise, vP * 0.36).g * 0.35;
          float limb = sqrt(max(1.0 - r * r, 0.0));
          gl_FragColor = vec4(uMoonColor * mix(0.75, 2.5, smoothstep(0.3, 0.68, maria)) * (0.55 + 0.45 * limb), (1.0 - smoothstep(1.0 - w * 1.5, 1.0, r)) * smoothstep(0.1, 0.8, uNight) * (1.0 - 0.96 * uRain));
        }`,
    }),
  )
  moon.renderOrder = -8
  moon.frustumCulled = false
  group.add(moon)

  // Stars are points so they stay one crisp pixel at any resolution.
  const r = rng(7)
  const N = 4200
  const pos = new Float32Array(N * 3)
  const look = new Float32Array(N * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < N; i++) {
    do v.set(r() * 2 - 1, r() * 0.98 + 0.02, r() * 2 - 1)
    while (v.lengthSq() > 1 || v.normalize().y < 0.03 || v.angleTo(MOON_DIR) < 0.07)
    v.multiplyScalar(8300).toArray(pos, i * 3)
    look.set([r() ** 7, r() * 6.28, r()], i * 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('look', new THREE.BufferAttribute(look, 3))
  const stars = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...U, uPx: PX },
      vertexShader: /* glsl */ `
        attribute vec3 look; uniform float uTime, uPx, uRain, uNight; varying vec3 vC;
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (1.3 + 2.6 * look.x) * uPx;
          float tw = 0.75 + 0.25 * sin(uTime * (1.0 + 2.5 * look.z) + look.y);
          float low = smoothstep(0.02, 0.3, position.y / 8300.0);
          vC = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.7), look.z * look.z) * (0.16 + 2.4 * look.x) * tw * low * (1.0 - uRain) * smoothstep(0.5, 1.0, uNight);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * smoothstep(0.5, 0.1, d), 1.0); }`,
    }),
  )
  stars.renderOrder = -9
  stars.frustumCulled = false
  group.add(stars)
  return group
}

/** Device pixels per 1/1000th of the drawing-buffer height; point sprites scale by it. */
export const PX = { value: 1 }

export function aimSky(camera: THREE.Camera, sky: THREE.Object3D) {
  sky.position.copy(camera.position)
  skyUniforms.uCityDir.value.subVectors(CITY, camera.position).setY(0).normalize()
}
