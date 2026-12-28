import * as THREE from 'three'
import type { RideModel } from './parts'

/** Makes a ride of glass and cold light: only its outline shows, and the road through it. Returns how clearly it is seen, 0 to 1. */
export function buildSpirit(ride: RideModel) {
  const seen = { value: 0 }
  // First its shape alone, unseen, so that the wheels and seats inside don't shine through the doors.
  const shape = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true })
  const light = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uSeen: seen },
    vertexShader: /* glsl */ `
      varying vec3 vN, vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vV; uniform float uSeen;
      void main() {
        float rim = 1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
        gl_FragColor = vec4(mix(vec3(0.2, 0.62, 1.1), vec3(1.2, 1.7, 2.0), rim * rim), (0.3 + 0.7 * rim * rim) * uSeen);
      }`,
  })
  const solid: THREE.Mesh[] = []
  ride.group.traverse((o) => {
    if (o instanceof THREE.Sprite) o.visible = false
    if (!(o instanceof THREE.Mesh)) return
    if ((o.material as THREE.Material).transparent) o.visible = false
    else solid.push(o)
  })
  for (const o of solid) {
    o.material = shape
    o.renderOrder = 5
    const glow = new THREE.Mesh(o.geometry, light)
    glow.renderOrder = 6
    o.add(glow)
  }
  return seen
}
