import * as THREE from 'three'
import { CITY, COLOR, onNight, rng, U } from './shared'
import { PX } from './sky'

/** Terrain height of the city's shore, in metres from the city centre (x along the coast, z inland < 0). */
function ground(x: number, z: number) {
  const back = Math.max(-z - 260, 0)
  const ridge = 0.46 + 0.2 * Math.sin(x / 410 + 1) + 0.13 * Math.sin(x / 173 + z / 260) + 0.08 * Math.sin(x / 61 + z / 90) + 0.05 * Math.sin(x / 27)
  return 3 + Math.max(-z, 0) * 0.04 + back * 0.3 * ridge
}

/** A bay-front city: thousands of out-of-focus lights over a dark hillside. */
export function buildCity(count: number) {
  const group = new THREE.Group()
  group.position.copy(CITY)
  // Face the road's midpoint so the grid of streets reads from the car.
  group.rotation.y = Math.atan2(-CITY.x, 2700)
  const r = rng(21)

  const land = new THREE.PlaneGeometry(5200, 1500, 220, 30).rotateX(-Math.PI / 2).translate(0, 0, -720)
  const p = land.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const edge = Math.min(1, (2600 - Math.abs(x)) / 700)
    p.setY(i, p.getZ(i) > 0 ? -8 : ground(x, p.getZ(i)) * edge)
  }
  const ground_ = new THREE.MeshBasicMaterial({ color: 0x0b1322, fog: false })
  const landMesh = new THREE.Mesh(land, ground_)
  group.add(landMesh)

  const pos: number[] = []
  const col: number[] = []
  const look: number[] = [] // size, phase, blink
  const c = new THREE.Color()
  const WARM = [0xff9a3d, 0xffae58, 0xffc27a, 0xffd9a3, 0xff8a2e]
  const light = (x: number, y: number, z: number, size: number, power: number, hex?: number, blink = 0) => {
    c.setHex(hex ?? (r() < 0.1 ? 0xcfe2ff : WARM[(r() * WARM.length) | 0])).multiplyScalar(power)
    pos.push(x, y, z)
    col.push(c.r, c.g, c.b)
    look.push(size, r() * 6.28, blink)
  }
  const gauss = () => (r() + r() + r() - 1.5) / 1.5

  // Towers downtown: a dark block with a grid of lit windows and a red beacon on the tall ones.
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const walls = new THREE.MeshBasicMaterial({ color: 0x0c1424, fog: false })
  const towers = new THREE.InstancedMesh(box, walls, 64)
  // Five kilometres off, by day they are little more than shapes in the haze.
  const dark = [ground_.color.clone(), walls.color.clone()]
  onNight.push((n) => {
    ground_.color.setRGB(0.1, 0.15, 0.19).lerp(COLOR.haze, 0.55).lerp(dark[0], n)
    walls.color.setRGB(0.42, 0.44, 0.46).lerp(COLOR.haze, 0.6).lerp(dark[1], n)
  })
  const m = new THREE.Matrix4()
  for (let i = 0; i < 64; i++) {
    const x = gauss() * 620 + (i % 3 ? -120 : 420)
    const z = -60 - r() * 330
    const tall = Math.exp(-(((x + 120) / 330) ** 2))
    const h = 38 + r() * 70 + tall * r() * 230
    const w = 20 + r() * 22
    const y = ground(x, z)
    towers.setMatrixAt(i, m.makeScale(w, h, w).setPosition(x, y, z))
    for (let fy = 6; fy < h - 3; fy += 7)
      for (let fx = -w / 2 + 3; fx < w / 2; fx += 6.5)
        if (r() < 0.5) light(x + fx, y + fy, z + w / 2 + 1, 0.75, 0.3 + r() * 0.5)
    if (h > 120) light(x, y + h + 5, z, 1.5, 1.5, 0xff2a1a, 1)
  }
  group.add(towers)

  // Avenues: evenly spaced lamps, along the shore and up the hill.
  for (let i = 0; i < 9; i++) {
    const z = -14 - i * i * 11
    for (let x = -1900; x < 1900; x += 17 + i * 2)
      if (r() < 0.93 - Math.abs(x) / 3300) light(x + r() * 3, ground(x, z) + 7, z + Math.sin(x / 180) * 12, 1, i ? 0.55 : 1.05)
  }
  for (let i = 0; i < 26; i++) {
    const x0 = -1500 + i * 120 + r() * 40
    const lean = gauss() * 0.7
    for (let z = -20; z > -820; z -= 19) {
      const x = x0 + z * lean + Math.sin(z / 90 + i) * 18
      if (r() < 0.9 + z / 1500) light(x, ground(x, z) + 7, z, 0.95, 0.6)
    }
  }
  // Homes fill the rest, thinning out up the hillside.
  while (pos.length / 3 < count) {
    const x = gauss() * 2100
    const z = -20 - Math.abs(gauss()) * 1150
    light(x, ground(x, z) + 4, z, 0.6 + r() * 0.5, 0.12 + r() ** 3 * 0.75)
  }
  // Boats at anchor in the bay.
  for (let i = 0; i < 26; i++) light(gauss() * 1700, 5, 60 + r() * 900, 1.1, 0.7, r() < 0.7 ? 0xffe2b8 : 0x9dffc8)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setAttribute('look', new THREE.Float32BufferAttribute(look, 3))
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uNight: U.uNight, uPx: PX },
      vertexShader: /* glsl */ `
        attribute vec3 color; attribute vec3 look; uniform float uTime, uPx, uNight; varying vec3 vC;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          // Mostly a fixed circle of confusion, as a lens focused on the road would give.
          float size = look.x * (3.6 + 6500.0 / -mv.z);
          gl_PointSize = size * uPx;
          float tw = look.z > 0.5 ? step(0.0, sin(uTime * 2.4 + look.y)) : 0.86 + 0.14 * sin(uTime * 1.7 + look.y * 9.0);
          vC = color * tw * 0.62 * uNight;
        }`,
      // Bokeh disc: flat, soft-edged, slightly brighter at the rim.
      fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (0.7 + 0.45 * d * d) * smoothstep(1.0, 0.7, d), 1.0); }`,
    }),
  )
  points.frustumCulled = false
  points.renderOrder = 2
  group.add(points)

  // Light pollution sitting over the rooftops.
  const haze = new THREE.Mesh(
    new THREE.PlaneGeometry(5600, 900).translate(0, 250, -300),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uNight: U.uNight },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform float uNight; void main(){ float x = (vUv.x - 0.48) * 3.4; float y = max(vUv.y - 0.2, 0.0) * 4.0; float a = exp(-x * x * 1.3) * exp(-y * 1.7) * smoothstep(0.1, 0.3, vUv.y); gl_FragColor = vec4(vec3(0.5, 0.235, 0.085) * a * 0.55 * uNight, 1.0); }`,
    }),
  )
  haze.renderOrder = 1
  group.add(haze)
  return group
}
