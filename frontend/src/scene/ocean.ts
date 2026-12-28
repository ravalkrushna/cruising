import * as THREE from 'three'
import { CITY, U } from './shared'
import { SKY_GLSL, skyUniforms } from './sky'

export function buildOcean() {
  const geo = new THREE.PlaneGeometry(17000, 17000, 1, 1).rotateX(-Math.PI / 2) // drawn after the land (renderOrder below): most of it lies behind the cliff
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, ...skyUniforms, uCity: { value: CITY } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      uniform sampler2D uNoise; uniform float uTime; uniform vec3 uCity; uniform vec2 uMoved;
      ${SKY_GLSL}
      vec2 slope(vec2 p, float s, vec2 v) { return texture2D(uNoise, p / s + v * uTime).ba - 0.5; }
      float glitterAt(vec2 p) {
        return texture2D(uNoise, p / vec2(210.0, 95.0) + uTime * vec2(0.008, 0.011)).r * 0.6
             + texture2D(uNoise, p / vec2(64.0, 29.0) - uTime * vec2(0.021, 0.013)).g * 0.4;
      }
      float fogAt(vec2 p) {
        float a = texture2D(uNoise, p / 1500.0 + uTime * vec2(0.0016, 0.0007)).r;
        float b = texture2D(uNoise, p / 520.0 - uTime * vec2(0.0011, -0.0019)).g;
        return smoothstep(0.42, 0.86, a * 0.72 + b * 0.42);
      }
      // The path of light under the moon or the sun: a broad sheen plus hard glints on facing wavelets.
      vec3 road(vec3 from, vec3 color, vec3 R, vec3 V, vec2 p) {
        float m = max(dot(R, from), 0.0);
        float glint = texture2D(uNoise, p / 23.0 + uTime * 0.02).r * texture2D(uNoise, p.yx / 31.0 - uTime * 0.017).g;
        vec3 c = color * (pow(m, 26.0) * 0.06 + pow(m, 240.0) * 1.2 * smoothstep(0.12, 0.42, glint));
        // Far off the wavelets are too small to resolve, so their mean reflection is drawn as a column.
        float off = acos(clamp(dot(normalize(V.xz), normalize(from.xz + 1e-5)), -1.0, 1.0));
        float drop = clamp(-V.y * 2.6, 0.0, 1.0);
        float reach = off / (0.05 + 0.15 * drop);
        float column = exp(-reach * reach) * (1.0 - 0.75 * drop);
        return c + color * column * (0.05 + 1.5 * smoothstep(0.5 - 0.1 * column, 0.74, glitterAt(p)));
      }
      void main() {
        vec3 toP = vW - cameraPosition;
        float dist = length(toP);
        vec3 V = toP / dist;
        vec2 p = vW.xz + uMoved; // where this water really is, however often the world was moved back
        vec2 eye = cameraPosition.xz + uMoved;
        // Swell, chop and ripple; the small ones fade out before they can shimmer.
        vec2 n = slope(p, 420.0, vec2(0.004, 0.006)) * 0.55
               + slope(p.yx, 130.0, vec2(-0.012, 0.009)) * 0.6 * smoothstep(3500.0, 300.0, dist)
               + slope(p, 37.0, vec2(0.03, -0.02)) * 0.55 * smoothstep(900.0, 60.0, dist)
               + slope(p.yx, 11.0, vec2(-0.05, 0.06)) * 0.4 * smoothstep(260.0, 20.0, dist);
        vec3 N = normalize(vec3(-n.x * 0.62, 1.0, -n.y * 0.62));
        float ndv = max(dot(N, -V), 0.0);
        float F = 0.02 + 0.98 * pow(clamp(1.0 - ndv, 0.0, 1.0), 5.0);
        vec3 R = reflect(V, N);
        R.y = abs(R.y);
        vec3 c = mix(mix(vec3(0.008, 0.075, 0.105), vec3(0.0016, 0.006, 0.013), uNight), skyColor(R), F * 0.85);
        c += road(uMoonDir, uMoonColor * uNight, R, V, p) + road(uSunDir, uSunColor * 1.6 * smoothstep(-0.02, 0.06, uSunDir.y), R, V, p);
        // City light smeared down the bay towards the viewer.
        vec2 toCity = uCity.xz - cameraPosition.xz;
        vec2 dirC = normalize(toCity);
        float side = dot(p - eye, vec2(-dirC.y, dirC.x)) / dot(p - eye, dirC);
        float along = dot(p - eye, dirC) / length(toCity);
        float cols = texture2D(uNoise, vec2(side * 1.7 + n.x * 0.05, 0.37)).r * texture2D(uNoise, vec2(side * 6.1 + n.x * 0.12, 0.71)).g;
        float spread = exp(-side * side * 11.0);
        c += vec3(1.0, 0.5, 0.18) * uNight * spread * smoothstep(0.18, 0.9, along) * smoothstep(0.08, 0.4, cols) * (0.3 + 1.6 * smoothstep(0.35, 0.7, glitterAt(p))) * 0.8;
        // Three sheets of low mist, found by parallax rather than by extra geometry.
        float veil = 0.0;
        for (float i = 1.0; i < 4.0; i++) {
          vec3 q = cameraPosition + V * ((cameraPosition.y - i * 5.0) / max(-V.y, 0.002));
          veil += (1.0 - veil) * fogAt(q.xz + uMoved + i * 377.0) * 0.27;
        }
        veil *= smoothstep(30.0, 500.0, dist);
        float toMoon = pow(max(dot(normalize(V.xz), normalize(uMoonDir.xz)), 0.0), 6.0);
        c = mix(c, uHaze * 0.85 + uMoonColor * uNight * (0.028 + 0.085 * toMoon), veil * (0.35 + 0.65 * uNight));
        c = mix(c, skyColor(normalize(vec3(V.x, 0.004, V.z))), 1.0 - exp(-pow(dist / 4300.0, 1.6)));
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.renderOrder = 40
  mesh.frustumCulled = false
  return mesh
}
