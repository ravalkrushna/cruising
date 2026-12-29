import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js'

// What happens to a frame between the scene and the screen: glow, tone and sharpness, then smooth edges and a little grain.
// Every full-screen pass costs as much as a good part of the scene on a dense screen, so there are only two.

const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

/** The scene made smaller, for the glow. Nothing in it is brighter than 24: one stray pixel that is would bloom over half the screen. */
const small = {
  uniforms: { tScene: { value: null as THREE.Texture | null }, uTexel: { value: new THREE.Vector2() } },
  vertexShader,
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tScene; uniform vec2 uTexel;
    vec3 at(float x, float y) { return clamp(texture2D(tScene, vUv + uTexel * vec2(x, y)).rgb, 0.0, 24.0); }
    void main() { gl_FragColor = vec4((at(-0.25, -0.25) + at(0.25, -0.25) + at(-0.25, 0.25) + at(0.25, 0.25)) * 0.25, 1.0); }`,
}

const grading = {
  uniforms: {
    tScene: { value: null as THREE.Texture | null }, tGlow: { value: null as THREE.Texture | null },
    uSpeed: { value: 0 }, uBurn: { value: 0 }, uRing: { value: 1 }, uTint: { value: new THREE.Vector3(0.1, 0.3, 1) }, uTime: { value: 0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.42) }, uGlow: { value: 1 }, uAspect: { value: 1 }, uTexel: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader,
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tScene, tGlow; uniform float uSpeed, uTime, uAspect, uBurn, uRing, uGlow; uniform vec2 uCenter, uTexel; uniform vec3 uTint;
    #include <tonemapping_pars_fragment>
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 scene(vec2 p) { return clamp(texture2D(tScene, p).rgb, 0.0, 24.0); }
    void main() {
      vec2 to = vUv - uCenter;
      float r = length(to * vec2(uAspect, 1.0));
      // uRing runs 0 to 1 as the shock of lighting up spreads out.
      float edge = (r - uRing * 1.5) / 0.16;
      float ring = exp(-edge * edge) * (1.0 - uRing);
      vec2 at = vUv - to * ring * 0.09;
      // Only the far corners rush past. Blurring half the picture hid the very city it was meant to show off.
      float amount = smoothstep(0.78, 1.25, r) * (0.004 * uSpeed + 0.05 * uBurn); // speed alone barely blurs: the user saw a soft picture, not a fast one
      float fringe = (0.007 * uBurn + 0.03 * ring) * smoothstep(0.25, 1.0, r);
      vec3 c;
      if (amount + fringe > 0.0004) {
        // One row of samples does both jobs: spread out it blurs, and red leaning one way and blue the other fringes it.
        float j = hash(vUv * 917.0 + fract(uTime));
        c = vec3(0.0);
        for (int i = 0; i < 8; i++) {
          float t = (float(i) + j) / 8.0;
          c += scene(at - to * (amount * t + fringe * (t * 2.0 - 1.0))) * vec3(0.5 + t, 1.0, 1.5 - t);
        }
        c /= 8.0;
      } else {
        // Everywhere else a touch of sharpening, held between the neighbours' own values so no edge gets a halo.
        c = scene(at);
        vec3 n = scene(at + vec2(0.0, uTexel.y)), s = scene(at - vec2(0.0, uTexel.y));
        vec3 e = scene(at + vec2(uTexel.x, 0.0)), w = scene(at - vec2(uTexel.x, 0.0));
        vec3 low = min(c, min(min(n, s), min(e, w))), high = max(c, max(max(n, s), max(e, w)));
        c = clamp(c + (c - (n + s + e + w) * 0.25) * 0.9, low, high);
      }
      c += texture2D(tGlow, at).rgb * uGlow;
      c *= mix(1.0, 0.78, smoothstep(0.45, 1.3, r));
      float grey = dot(c, vec3(0.3, 0.59, 0.11));
      c = max(mix(vec3(grey), c, 1.17), 0.0);
      // Nitro lights the edges of the picture.
      float streak = 0.6 + 0.4 * sin(atan(to.y, to.x) * 46.0 + hash(vec2(floor(uTime * 24.0), 1.0)) * 40.0);
      c += uTint * (uBurn * 0.03 * smoothstep(0.7, 1.2, r) * streak + ring * 0.16);
      c = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb;
      // The film's own curve, on the finished picture: darks go down and lights come up. Without it the day was grey haze from
      // kerb to horizon, which the user took for blur.
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.34);
      float g = hash(vUv * 1331.0 + fract(uTime * 1.7)) - 0.5;
      gl_FragColor = vec4(c * (1.0 + g * 0.012) + g / 255.0, 1.0); // the last bit keeps a dark sky from showing bands
    }`,
}

/** Smooth edges by looking for them in the finished picture: a bright tube against the night stays a staircase however often the scene is sampled. */
const finishing = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, resolution: { value: new THREE.Vector2() } },
  vertexShader,
  fragmentShader: FXAAShader.fragmentShader.replace('_SubpixelBlending = 1.0', '_SubpixelBlending = 0.2'), // all of it softens every texture
}

/** The glow is worked out on about this many pixels whatever the screen, so it looks the same on all of them and stays cheap. */
const GLOW = 1.2e6

/** dense: a phone's screen, which can go without the pass that smooths edges. weak: a chip that works the glow out on fewer pixels. */
export function buildPicture(renderer: THREE.WebGLRenderer, dense = false, weak = dense) {
  const plain = { depthBuffer: false, generateMipmaps: false }
  // Only the scene is multisampled, and nobody reads its depth.
  const view = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, resolveDepthBuffer: false })
  const less = new THREE.WebGLRenderTarget(1, 1, { ...plain, type: THREE.HalfFloatType })
  const graded = new THREE.WebGLRenderTarget(1, 1, plain)
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.42, 1.1) // a glow round the lights themselves; more, or wider, turns the city to fog
  const [shrink, grade, finish] = [small, grading, finishing].map((s) => new THREE.ShaderMaterial({ ...s, depthTest: false, depthWrite: false, toneMapped: false }))
  shrink.uniforms.tScene.value = grade.uniforms.tScene.value = view.texture
  grade.uniforms.tGlow.value = bloom.renderTargetsHorizontal[0].texture // where the pass leaves the glow before adding it to what it was given
  finish.uniforms.tDiffuse.value = graded.texture
  /**
   * Depth first. The scene's shaders are dear (the wet road, the rock, the shop fronts), and drawn in whatever order, half of
   * what they work out is then covered by something nearer. So every solid thing is drawn once with no colour at all, which costs
   * next to nothing, and then again for real: by then the graphics card knows what is in front, and shades only that.
   * In the night town on the user's laptop this took a frame from 28 ms to 20.
   */
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }) // a hair behind, so the real thing always wins
  const left: THREE.Object3D[] = []
  const scene3d = (scene: THREE.Scene, camera: THREE.Camera) => {
    // Only what is plainly solid and stands where its vertices say: not the cars, which are drawn first of all (renderOrder below 0) and
    // hide what is behind them as well as this would, at half the price; no glass, no leaves cut out of squares, no points or
    // lines, and no shader of our own, which may move things.
    left.length = 0
    scene.traverseVisible((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      if (!m) return
      const solid = (o as THREE.Mesh).isMesh && o.renderOrder >= 0 && !Array.isArray(m) && !m.transparent && !m.alphaTest && !m.alphaToCoverage && m.depthWrite && m.depthTest && m.colorWrite && !(m as THREE.ShaderMaterial).isShaderMaterial
      if (!solid) left.push(o)
    })
    for (const o of left) o.visible = false
    const shadows = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false // the real pass casts them, with the leaves in place
    scene.overrideMaterial = depthOnly
    renderer.render(scene, camera)
    scene.overrideMaterial = null
    renderer.shadowMap.autoUpdate = shadows
    for (const o of left) o.visible = true
    scene.matrixWorldAutoUpdate = false // everything has just been put in its place
    const clears = renderer.autoClear
    renderer.autoClear = false
    renderer.render(scene, camera)
    renderer.autoClear = clears
    scene.matrixWorldAutoUpdate = true
  }
  let spared = false
  const quad = new FullScreenQuad()
  const pass = (material: THREE.Material, to: THREE.WebGLRenderTarget | null) => {
    quad.material = material
    renderer.setRenderTarget(to)
    quad.render(renderer)
  }
  return {
    /** A computer at the end of its strength goes without the glow round the lights: it is a dozen small passes of its own. */
    spare(on: boolean) {
      spared = on
      grade.uniforms.uGlow.value = on ? 0 : 1
    },
    /** Where the scene is drawn. Shaders must be built for it, see warmUp() in main.ts. */
    view,
    /** Speed, nitro and the like, set every frame. */
    look: grade.uniforms as typeof grading.uniforms,
    draw(scene: THREE.Scene, camera: THREE.Camera) {
      renderer.setRenderTarget(view)
      scene3d(scene, camera)
      if (!spared) {
        pass(shrink, less)
        bloom.render(renderer, less, less, 0, false)
      }
      if (dense) pass(grade, null)
      else {
        pass(grade, graded)
        pass(finish, null)
      }
    },
    size(w: number, h: number, samples: number) {
      if (view.samples !== samples) view.dispose()
      view.samples = samples
      view.setSize(w, h)
      graded.setSize(w, h)
      const k = Math.min(1, Math.sqrt((weak ? 0.3e6 : GLOW) / (w * h)))
      less.setSize(Math.round(w * k), Math.round(h * k))
      bloom.setSize(less.width, less.height)
      shrink.uniforms.uTexel.value.set(1 / less.width, 1 / less.height)
      grade.uniforms.uTexel.value.set(1 / w, 1 / h)
      finish.uniforms.resolution.value.set(1 / w, 1 / h)
      grade.uniforms.uAspect.value = w / h
    },
  }
}
