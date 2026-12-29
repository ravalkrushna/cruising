import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { paceAt, paceNotes } from '../game/autopilot'
import { RIDES } from '../game/rides'
import { at, COUNT, LENGTH, road, STEP } from '../game/track'
import { buildDistricts } from './district'
import { skyUniforms } from './sky'
import { castBoth, castSun, COLOR, glowTexture, isDark, litByLamps, nightly, simple, stand, STONES, sweep, U, type Lamp, type Stretches } from './shared'

const range = (from: number, to: number, gap: number) => {
  const out: number[] = []
  for (let s = from; s < to; s += gap) out.push(s)
  return out
}

function asphalt(to: Stretches) {
  const { half, rail } = road
  const cols = [-rail - 1.15, -rail - 0.25, -half, -half / 2, 0, half / 2, half, rail + 0.25, rail + 1.15]
  const geo = sweep(0, LENGTH, 2, cols.length, (_, i) => [cols[i], Math.abs(cols[i]) > rail ? 0.03 : 0], 5, true)
  // The speed each ride can hold without sliding, for the studs to compare with yours.
  const notes = [paceNotes(RIDES.car, 1), paceNotes(RIDES.bike, 1)]
  const pace = new Float32Array(geo.attributes.aS.count * 3)
  for (let i = 0; i < pace.length / 3; i++) {
    const s = geo.attributes.aS.getX(i)
    notes.forEach((n, k) => (pace[i * 3 + k] = paceAt(n, s)))
    pace[i * 3 + 2] = Math.min(...road.jumps.map(([crest]) => (crest > s ? crest - s : 999)), 999) // metres to the next jump
  }
  geo.setAttribute('aPace', new THREE.BufferAttribute(pace, 3))

  // The way across the road, for the wet surface to know what it mirrors.
  const across = new Float32Array(geo.attributes.aS.count * 2)
  for (let i = 0; i < across.length / 2; i++) {
    const { h } = at(geo.attributes.aS.getX(i))
    across.set([Math.cos(h), Math.sin(h)], i * 2)
  }
  geo.setAttribute('aAcross', new THREE.BufferAttribute(across, 2))

  const mat = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.78, metalness: 0, ...(!simple && { bumpMap: U.uStones.value!, bumpScale: 0.9 }) }) // a weak chip sees the stones by their shade alone
  U.uStones.value!.repeat.setScalar(5 / STONES) // the strip's own texture runs once in 5 m
  litByLamps(mat, {
    uniforms: { uHaze: skyUniforms.uHaze, uGlow: skyUniforms.uGlow, uRain: U.uRain },
    vertexPars: 'attribute float aD; attribute vec3 aPace; attribute vec2 aAcross; varying float vD; varying vec3 vPace; varying vec2 vAcross;',
    vertex: 'vD = aD; vPace = aPace; vAcross = aAcross;',
    pars: /* glsl */ `
      varying float vD; varying vec3 vPace; varying vec2 vAcross; uniform vec3 uHaze, uGlow; uniform float uRain;
      float line(float x, float half_, float w) { return smoothstep(half_ + w, half_ - w, abs(x)); }
    `,
    color: /* glsl */ `
      vec4 grain = texture2D(uNoise, vec2(vS, vD) / 2.3);
      vec4 patchy = texture2D(uNoise, vec2(vS / 46.0, vD / 17.0));
      vec4 stones = texture2D(uStones, vec2(vS, vD) / ${STONES});
      float wear = exp(-sq((abs(abs(abs(vD) - 4.05) - 2.0) - 0.85) / 0.42));
      float close_ = smoothstep(60.0, 6.0, distance(vWorld, cameraPosition));
      // At speed the eye runs the stones together; as bright as they are standing still they would only flicker.
      float grit = (stones.g - 0.42) * mix(1.5, 0.5, smoothstep(5.0, 45.0, uPace.y)) * close_;
      diffuseColor.rgb *= 0.62 + 0.36 * grain.r + 0.25 * patchy.g + grit * (1.0 - 0.45 * wear);
      // Where the road has been dug up: a lane's width of newer, darker tarmac with a bead of tar round it.
      float plot = floor(vS / 60.0);
      float dice = fract(sin(plot * 91.7 + 3.0) * 43758.5453);
      float lane_ = floor(fract(dice * 17.0) * 4.0) * 4.05 - 6.075;
      vec2 hole = abs(vec2(mod(vS, 60.0) - 30.0 - 12.0 * (fract(dice * 7.0) - 0.5), vD - lane_)) - vec2(2.0 + 9.0 * fract(dice * 31.0), 1.45);
      float rim = max(hole.x, hole.y) + 0.03 * (grain.g - 0.5);
      float sharp = max(fwidth(rim), 0.004);
      float mend = smoothstep(sharp, -sharp, rim) * step(0.35, dice);
      diffuseColor.rgb *= 1.0 - 0.34 * mend;
      float tar = smoothstep(0.035 + sharp, 0.035, abs(rim)) * step(0.35, dice);
      // Tar along the joins between the lanes.
      tar = max(tar, smoothstep(0.035, 0.012, abs(abs(vD) - 4.05 - 0.22 + 0.05 * grain.g)));
      diffuseColor.rgb *= 1.0 - 0.5 * tar;
      diffuseColor.rgb *= 1.0 - 0.26 * wear;
      // Iron lids over the city's drains.
      vec2 lid = vec2(mod(vS + 11.0, 72.0) - 36.0, abs(vD) - 2.0);
      float round_ = length(lid);
      float fine_ = max(fwidth(round_), 0.003);
      float iron = smoothstep(0.36 + fine_, 0.36, round_) * vTown;
      float ribs = smoothstep(0.0, 0.02 + fine_, abs(fract((lid.x + lid.y) / 0.12) - 0.5) * 0.12 - 0.02) * smoothstep(0.0, 0.02 + fine_, abs(fract((lid.x - lid.y) / 0.12) - 0.5) * 0.12 - 0.02);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.052, 0.058) * (0.55 + 0.9 * mix(ribs, 0.6, smoothstep(0.01, 0.05, fine_))) * (1.0 - 0.8 * smoothstep(fine_, 0.0, abs(round_ - 0.31) - 0.012)), iron);
      float edge = smoothstep(${half.toFixed(2)}, ${(half + 0.35).toFixed(2)}, abs(vD) + grain.g * 0.3 - 0.15);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.066, 0.055) * (0.5 + grain.r), edge);
      // Paint: edge lines, a double centre line, and dashes between the lanes.
      float aa = max(fwidth(vD), 0.004);
      float dash = smoothstep(0.02, 0.05, abs(fract(vS / 9.0) - 0.5) - 0.28);
      float paint = max(line(abs(vD) - ${(half - 0.45).toFixed(2)}, 0.075, aa), line(abs(vD) - 0.15, 0.06, aa));
      paint = max(paint, line(abs(vD) - 4.05, 0.08, aa) * dash);
      paint *= smoothstep(0.22, 0.42, grain.g + 0.1) * (1.0 - edge) * (1.0 - iron) * mix(1.0, smoothstep(0.1, 0.3, stones.r + 0.35 * grain.r), close_ * 0.8); // worn off the stones, not off in clouds
      vec3 paintColor = mix(vec3(0.78), vec3(0.85, 0.56, 0.16), step(abs(vD), 1.0));
      // Start and finish: two rows of checks.
      for (int i = 0; i < 2; i++) {
        float ds = vS - (i == 0 ? uChecks.x : uChecks.y);
        float inside = step(abs(ds), 1.1) * step(abs(vD), ${(half - 0.5).toFixed(2)});
        float check = mod(floor(ds / 1.1 + 1.0) + floor(vD / 1.1 + 20.0), 2.0);
        paint = mix(paint, check, inside);
        paintColor = mix(paintColor, vec3(0.8), inside);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, paintColor, paint * 0.85);
    `,
    roughness: /* glsl */ `
      // Damp patches: smoother asphalt that picks up the lamps as long streaks.
      float pools = ${simple ? 'patchy.r' : 'texture2D(uNoise, vec2(vS / 46.0, vD / 17.0), 3.0).r'}; // blurred, or their edges are all ragged
      float damp = max((0.34 + 0.3 * smoothstep(0.42, 0.72, pools + 0.05 * (grain.g - 0.5))) * (0.12 + 0.88 * uNight), uRain * 0.85) * (1.0 - edge);
      // In the rain water stands in the hollows, and first of all in the tracks the wheels have worn. The highest stones look out at its shore.
      float low_ = uRain > 0.01 ? texture2D(uNoise, vec2(vS / 13.8, vD / 6.3), 2.0).g + 0.07 * wear + 0.06 * (grain.r - 0.5) : 0.0;
      float puddle = smoothstep(0.585, 0.625, low_ - 0.03 * (stones.r - 0.4) * close_) * smoothstep(0.15, 0.8, uRain) * (1.0 - edge) * (1.0 - iron);
      diffuseColor.rgb *= 1.0 - 0.3 * uRain * (1.0 - edge) - 0.35 * puddle;
      roughnessFactor = mix(roughnessFactor + 0.2 * edge, 0.24 + 0.2 * stones.g, damp * (1.0 - paint * 0.6));
      roughnessFactor = mix(roughnessFactor, 0.3, max(iron, 0.6 * tar));
    `,
    emissive: /* glsl */ `
      // Glass beads in the paint, and cat's-eyes down the middle, throw headlight straight back.
      float hl = headlight(vWorld);
      totalEmissiveRadiance += paintColor * paint * hl * (0.6 + 0.5 * stones.g);
      vec2 eye = vec2((fract(vS / 9.0) - 0.5) * 9.0, vD);
      float stud = smoothstep(0.075, 0.035, length(eye * vec2(0.8, 1.0)));
      float far = smoothstep(0.8, 0.985, dot(normalize(vWorld - uHeadPos), uHeadDir)) * smoothstep(260.0, 40.0, distance(vWorld, uHeadPos));
      totalEmissiveRadiance += vec3(1.0, 0.72, 0.36) * stud * (0.15 + 5.0 * far * uNight);
      // Smart studs along both edges: dark when the bend ahead can be held, amber when it wants a slide, red when it wants the brakes.
      // uPace is [arc length, speed, bike or car, on or off].
      float ahead = vS - uPace.x;
      if (uLap.w > 0.0) ahead = mod(ahead + uLap.w * 0.5, uLap.w) - uLap.w * 0.5;
      float over = uPace.y - mix(vPace.x, vPace.y, uPace.z);
      vec2 lamp = vec2((fract(vS / 4.5) - 0.5) * 4.5, abs(vD) - ${(half - 0.78).toFixed(2)});
      float shine = smoothstep(0.34, 0.1, length(lamp * vec2(0.3, 1.0))) + 0.3 * smoothstep(1.5, 0.0, length(lamp * vec2(0.6, 1.0)));
      float reach = smoothstep(3.0, 12.0, ahead) * smoothstep(290.0, 190.0, ahead);
      vec3 warn = mix(vec3(1.0, 0.42, 0.04), vec3(1.0, 0.03, 0.015), smoothstep(9.0, 17.0, over));
      totalEmissiveRadiance += warn * shine * reach * uPace.w * smoothstep(-1.0, 4.0, over) * (3.4 + 4.6 * smoothstep(6.0, 16.0, over));
      // Arrows of nitro blue run up to every crest that throws you into the air.
      float tip = vPace.z - abs(vD) * 0.55;
      float arrow = smoothstep(0.0, 0.25, 0.75 - abs(fract(tip / 9.0) - 0.5) * 9.0) * step(6.0, tip) * step(vPace.z, 60.0) * step(abs(vD), ${(half - 1.4).toFixed(2)});
      totalEmissiveRadiance += vec3(0.08, 0.42, 1.0) * arrow * (0.35 + 1.9 * pow(clamp(fract(tip / 54.0 + uTime * 1.1), 0.0, 1.0), 3.0)) * (0.35 + 0.65 * uNight);
      vec3 tail = vWorld - uTail.xyz;
      // Only in the dark: under the sun a brake lamp lights no road, and the red pool looked like paint spilled behind the ride.
      totalEmissiveRadiance += vec3(1.0, 0.012, 0.01) * uTail.w * 0.4 * (0.04 + 0.96 * uNight * uNight) * (diffuseColor.rgb + 0.05 * damp) / (0.5 + dot(tail, tail));
      ${WET}
    `,
    glare: 0.16, // wet, it would mirror the headlights as a white slab
    soak: 2.4,
  })
  for (const mesh of to.strip(geo, mat)) mesh.receiveShadow = true
}

/**
 * After rain. The eye's ray bounces off the road and runs on to the row of shops or the lit guardrail, both of which are
 * straight lines along it, so what they mirror can be worked out instead of drawn twice. Standing water is a mirror and shows
 * the very shops that are there; wet stones each tilt their own way and break the same picture into glitter. Painting the
 * road with soft colour instead looked like spilled paint.
 */
const WET = /* glsl */ `
{
  vec3 see = normalize(vWorld - cameraPosition);
  float reach_ = distance(vWorld, cameraPosition);
  float graze = pow(1.0 - clamp(-see.y, 0.0, 1.0), 5.0);
  float mirror = (0.02 + 0.98 * graze) * mix(mix(0.05, 0.5, damp), 1.0, puddle) * (1.0 - edge) * (1.0 - 0.6 * paint * (1.0 - puddle)) * (0.25 + 0.75 * max(uNight, uRain));
  vec2 tilt = (stones.ba - 0.5) * mix(0.16 + 0.1 * damp, 0.0, puddle);
  // Drops ring the puddles.
  if (uRain > 0.05 && reach_ < 30.0) {
    vec2 cell = vec2(vS, vD) / 0.42;
    float own = fract(sin(dot(floor(cell), vec2(41.3, 289.1))) * 43758.5453);
    float age = fract(uTime * (1.1 + own) + own * 7.0);
    vec2 from = fract(cell) - 0.5 - 0.2 * (vec2(own, fract(own * 13.0)) - 0.5);
    float ring = length(from) - age * 0.42;
    tilt += from / (length(from) + 1e-3) * sin(ring * 34.0) * exp(-sq(ring * 13.0)) * (1.0 - age) * 0.045 * uRain * puddle * smoothstep(30.0, 12.0, reach_);
  }
  float along_ = dot(see.xz, vec2(vAcross.y, -vAcross.x)) + 2.0 * tilt.x;
  float across_ = dot(see.xz, vAcross) + 2.0 * tilt.y;
  float side = across_ < 0.0 ? -1.0 : 1.0;
  float out_ = abs(across_) + 0.012;
  // A swell stretches a reflection up and down, hardly sideways.
  float ripple = texture2D(uNoise, vec2(vS, vD) / 6.9, 1.5).r - 0.45;
  float rise = max(abs(see.y) * (1.0 + mix(0.2, 0.03, puddle) * ripple) + dot(tilt, vec2(dot(see.xz, vec2(vAcross.y, -vAcross.x)), dot(see.xz, vAcross))) * 2.0, 0.004);
  float t = (12.6 - side * vD) / out_;
  float s2 = vS + along_ * t;
  float y = rise * t;
  float lot = floor(s2 / 24.0);
  float x = s2 - lot * 24.0;
  float high = lotAt(lot, side);
  float soft = mix(0.14, 0.02, puddle) + mix(0.016, 0.004, puddle) * t; // further off, more of it falls in one pixel
  float wall = smoothstep(1.4, 1.4 + soft * 2.0, x) * smoothstep(22.6, 22.6 - soft * 2.0, x) * smoothstep(high, high - soft * 3.0, y) * step(0.5, high);
  vec3 street = vec3(0.0);
  wall *= vTown * smoothstep(260.0, 120.0, t);
  if (wall * mirror > 0.002) {
  vec3 neon = neonOf(lot + side * 57.0);
  float mid = -side * (x - 12.0);
  float bay = fract(mid / 5.2);
  float grain_ = soft / 10.4; // how much of the picture one look takes in
  float trade = shopOn(floor(lot * 24.0 + 12.0), side);
  street = trade > 5.5 ? vec3(0.03) + neon * 0.05 : shopAt(trade * 2.0, vec2(mid, y - 0.1) / vec2(10.4, 3.4), vec2(grain_, 0.0), vec2(0.0, grain_ * 3.0)).rgb * 0.95;
  street *= smoothstep(0.35, 0.35 + soft, y) * smoothstep(3.5, 3.5 - soft, y) * smoothstep(0.025, 0.025 + soft * 0.2, bay) * smoothstep(0.975, 0.975 - soft * 0.2, bay);
  street += neon * 2.6 * (0.1 / (0.1 + soft)) * exp(-sq((y - 4.05) / (0.1 + soft)));
  street += vec3(1.0, 0.7, 0.42) * 0.07 * smoothstep(4.6, 6.0, y);
  }
  // The harbour: stacks of containers on the sea side, sheds with a lamp over every door on the other, and floodlights over both.
  vec3 lights = vec3(0.0);
  if (s2 > uDocks.x && s2 < uDocks.y && mirror > 0.004) {
    float from = abs(fract(s2 / 60.0 + 0.5) - 0.5) * 60.0;
    vec3 coat = side < 0.0 ? vec3(0.2, 0.15, 0.13) : 0.32 * fract(sin(floor(s2 / 14.0) * 12.9 + floor(y / 2.6) * vec3(3.7, 7.1, 9.3)) * 43.7);
    float stack = side < 0.0 ? 7.6 : (s2 > 520.0 && s2 < 700.0) || (s2 > 838.0 && s2 < 1050.0) ? 0.0 : 2.6 * floor(1.7 + 3.6 * (0.5 + 0.5 * sin(s2 / 47.0)));
    wall = smoothstep(stack, stack - soft * 3.0, y) * step(0.5, stack) * smoothstep(300.0, 120.0, t);
    street = coat * vec3(1.0, 0.86, 0.66) * (0.08 + 0.5 * exp(-from * from / 260.0));
    if (side < 0.0) street += vec3(1.0, 0.66, 0.34) * 1.7 * (0.12 / (0.12 + soft)) * exp(-sq((abs(fract(s2 / 8.0) - 0.5) * 8.0) / (0.3 + soft)) - sq((y - 5.9) / (0.2 + 2.0 * soft)));
    float t2 = (12.2 - side * vD) / out_;
    float s3 = vS + along_ * t2;
    float wide2 = 0.55 + soft * 1.4;
    lights = vec3(1.0, 0.86, 0.64) * 2.2 * (0.6 / wide2) * exp(-sq((fract(s3 / 60.0 + 0.5) - 0.5) * 60.0 / wide2) - sq((rise * t2 - 21.6) / (1.4 + 9.0 * soft))) * smoothstep(420.0, 160.0, t2);
  }
  vec3 above_ = uHaze + uGlow * exp(-abs(see.y) * 6.0);
  above_ *= 1.0 - 0.45 * uRain * uNight; // under thunderclouds
  above_ = mix(vec3(dot(above_, vec3(0.3, 0.59, 0.11))), above_, 0.6);
  totalEmissiveRadiance += (mix(above_, street * uNight + diffuseColor.rgb * 0.2, wall) + lights * uNight) * mirror;
  float r = (9.0 - side * vD) / out_;
  float ry = rise * r;
  float thick = mix(0.05, 0.035, puddle) + 0.006 * r;
  totalEmissiveRadiance += railGlow(side) * 2.2 * (0.07 / thick) * exp(-sq((ry - 0.65) / thick)) * smoothstep(120.0, 20.0, r) * mirror;
  // And the strips light the tarmac right beside them.
  float near = max(9.0 - abs(vD), 0.0);
  totalEmissiveRadiance += railGlow(sign(vD)) * diffuseColor.rgb * 0.55 * exp(-near / 0.9);
}`

/** W-beam guardrails on both sides, with posts and a strip of light in the groove. */
function rails(to: Stretches) {
  // [out from the rail face, up]: the pressed-steel W, top lip to bottom lip.
  const W: [number, number][] = [
    [0.05, 0.84], [0.0, 0.82], [-0.05, 0.77], [-0.05, 0.73], [0.03, 0.67], [0.03, 0.63], [-0.05, 0.57], [-0.05, 0.53], [0.0, 0.48], [0.05, 0.46],
  ]
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide })
  litByLamps(steel, {
    emissive: /* glsl */ `
      totalEmissiveRadiance += railGlow(vRail) * 2.3 * smoothstep(0.62, 0.42, abs(vRow - 4.5));
    `,
    pars: 'varying float vRow, vRail;',
    vertexPars: 'attribute float aD; attribute float aRow; varying float vRow, vRail;',
    vertex: 'vRow = aRow; vRail = aD;',
  })
  for (const side of [-1, 1]) {
    const geo = sweep(0, LENGTH, 2, W.length, (_, i) => [side * (road.rail + W[i][0]), W[i][1]], 1, side > 0)
    geo.setAttribute('aRow', new THREE.BufferAttribute(Float32Array.from(geo.attributes.aS.array, (_, i) => i % W.length), 1))
    for (const mesh of to.strip(geo, steel)) castBoth(mesh)
  }
  const postMat = litByLamps(new THREE.MeshStandardMaterial({ color: 0x6d747c, metalness: 0.6, roughness: 0.55 }))
  const post = new THREE.BoxGeometry(0.09, 0.95, 0.14).translate(0, 0.38, 0)
  const posts = to.scatter(post, postMat, range(2, LENGTH, 4).flatMap((s) => [-1, 1].map((side) => ({ s, matrix: stand(s, side * (road.rail + 0.12)) }))))
  for (const p of posts) castBoth(p)
}

function lamps(to: Stretches, all: Lamp[]) {
  const lit = all.filter((l) => !isDark(l))
  // Swan-neck post: a tapering pole, an arm over the road and a flat lantern.
  const pole = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.35, -0.4, 0), new THREE.Vector3(2.35, 4, 0), new THREE.Vector3(2.3, 6.4, 0),
      new THREE.Vector3(1.75, 7.45, 0), new THREE.Vector3(0.95, 7.72, 0), new THREE.Vector3(0.1, 7.66, 0),
    ]), 22, 0.065, 6,
  )
  const hood = new THREE.CylinderGeometry(0.12, 0.34, 0.16, 12).translate(0, 7.62, 0)
  const iron = litByLamps(new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.5, roughness: 0.5 }))
  const matrices = lit.map((l) => ({ s: l.s, matrix: stand(l.s, l.side * (road.rail - 1.85), 0, 1, l.side > 0 ? 0 : Math.PI) }))
  for (const p of to.scatter(mergeGeometries([pole, hood])!, iron, matrices)) castBoth(p)

  const glass = new THREE.MeshBasicMaterial({ color: COLOR.lamp.clone().lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(9) })
  nightly(glass.color, 0.05)
  to.scatter(new THREE.SphereGeometry(0.26, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.45, 1).translate(0, 7.55, 0), glass, matrices)

  // Light hanging in the damp air under each lamp.
  const cone = new THREE.ConeGeometry(4.6, 7.3, 28, 1, true).translate(0, 7.5 - 3.65, 0)
  const air = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uColor: { value: COLOR.lamp } },
    vertexShader: /* glsl */ `
      varying float vH; varying float vRim; varying float vFar;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vRim = abs(dot(n, normalize(mv.xyz)));
        vH = position.y / 7.5;
        vFar = smoothstep(3.0, 16.0, -mv.z) * smoothstep(420.0, 120.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vH, vRim, vFar; uniform vec3 uColor; uniform float uNight; void main(){ gl_FragColor = vec4(uColor * pow(max(vH, 0.0), 2.4) * pow(max(vRim, 0.0), 1.6) * vFar * 0.2 * uNight, 1.0); }`,
  })
  for (const c of to.scatter(cone, air, matrices)) c.renderOrder = 5

  const glow = new THREE.PointsMaterial({
    map: glowTexture(), color: COLOR.lamp.clone().multiplyScalar(1.1), size: 5.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
  })
  nightly(glow.color)
  to.each((i) => {
    const mine = lit.filter((l) => to.pick(l.s) === i)
    if (!mine.length) return null
    const pts = new THREE.BufferGeometry()
    pts.setAttribute('position', new THREE.Float32BufferAttribute(mine.flatMap((l) => [l.head[0], l.head[1] + 0.05, l.head[2]]), 3))
    const points = new THREE.Points(pts, glow)
    points.renderOrder = 6
    return points
  })
}

/** Open galleries cut under the cliff: slab roof, columns on the sea side, a line of warm lights. */
function galleries(to: Stretches) {
  const concrete = litByLamps(new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.92, bumpMap: U.uNoise.value!, bumpScale: 2, side: THREE.DoubleSide }), {
    color: 'diffuseColor.rgb *= 0.55 + 0.75 * texture2D(uNoise, (vWorld.xy + (vWorld.zz - vMoved.zz) * 0.83 - vMoved.xy) / 9.0).r;',
    // The strip light is a line source, so its falloff is analytic too.
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.3) * 0.32;',
  })
  const w = road.rail - 5.95
  const roof: [number, number][] = [[-7.4 - w, 5.3], [-6.4 - w, 6.0], [7.0 + w, 6.2], [7.6 + w, 6.1], [7.6 + w, 7.1], [-9 - w, 7.6]]
  const column = new THREE.BoxGeometry(0.55, 6.3, 0.8).translate(0, 3.1, 0)
  const tube = new THREE.BoxGeometry(0.16, 0.07, 3.4)
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.66, 0.34).multiplyScalar(7) })
  for (const [a, b] of road.galleries) {
    const slab = new THREE.Mesh(sweep(a, b, 2, roof.length, (_, i) => roof[i], 5), concrete)
    castBoth(slab)
    const wall = new THREE.Mesh(sweep(a, b, 2, 3, (_, i) => [[-6.35 - w, 0], [-6.5 - w, 3], [-7.4 - w, 5.4]][i] as [number, number], 5), concrete)
    to.add(a, slab)
    to.add(a, wall)
    for (const c of to.scatter(column, concrete, range(a + 1, b, 9).map((s) => ({ s, matrix: stand(s, 7 + w) })))) castBoth(c)
    to.scatter(tube, lit, range(a + 4, b, 9).flatMap((s) => [-4.05, 4.05].map((d) => ({ s, matrix: stand(s, d, 5.9) }))))
  }
}

/** Boards of light on the outside of every bend that wants a slide, running the way the road goes. */
function chevrons(to: Stretches) {
  const items: { s: number; matrix: THREE.Matrix4 }[] = []
  for (let s = 0; s < LENGTH; s += 12) {
    const { k } = at(s)
    if (Math.abs(k) < 1 / 190 || road.galleries.some(([a, b]) => s > a - 8 && s < b + 8)) continue
    const way = Math.sign(k)
    items.push({ s, matrix: stand(s, -way * (road.rail + 0.75), 1.75, [way, 1, 1], way * 0.35) })
  }
  const board = litByLamps(new THREE.MeshStandardMaterial({ color: 0x0a0b0e, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }), {
    vertexPars: 'varying vec2 vAt;',
    vertex: 'vAt = uv;',
    pars: 'varying vec2 vAt;',
    emissive: /* glsl */ `
      vec2 p = vec2(vAt.x * 1.7, (vAt.y - 0.5) * 1.5);
      float arm = abs(p.x - 0.62 + abs(p.y) * 0.8 - 0.28);
      float bar = smoothstep(0.2, 0.16, arm) * step(abs(p.y), 0.6);
      float run = pow(max(1.0 - fract(vS / 72.0 - uTime * 1.6), 0.0), 3.0);
      totalEmissiveRadiance += vec3(1.0, 0.36, 0.05) * bar * (0.9 + 3.6 * run + 2.0 * headlight(vWorld));
    `,
  })
  to.scatter(new THREE.PlaneGeometry(1.7, 1.5), board, items)
  const leg = new THREE.BoxGeometry(0.09, 1.9, 0.09).translate(0, -0.95, -0.06)
  to.scatter(leg, litByLamps(new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.5, roughness: 0.5 })), items)
}

const SIGNS = [['Cape Lumen', 'Harbour'], ['Marina', 'Old Lighthouse'], ['Coast Road', 'City'], ['Bay Tunnel', 'Cape Lumen'], ['Harbour', 'City']]

/** Where the sign bridges stand: over the straights. */
function gantrySpots() {
  const spots: number[] = []
  for (let s = 140; s < LENGTH - 140; s += 10)
    if (s - (spots.at(-1) ?? -999) > 620 && [-90, -40, 0, 40, 90].every((o) => Math.abs(at(s + o).k) < 1e-3) && !road.galleries.some(([a, b]) => s > a - 60 && s < b + 60) && !road.gates.some((g) => Math.abs(g - s) < 90)) spots.push(s)
  return spots
}

/** Something big to rush under. */
function gantries(to: Stretches, spots: number[]) {
  const w = road.rail + 0.75
  const steel = litByLamps(new THREE.MeshStandardMaterial({ color: 0x59616b, metalness: 0.6, roughness: 0.5 }))
  const bar = (x: number, y: number, z: number, a: number, b: number, c: number) => new THREE.BoxGeometry(a, b, c).translate(x, y, z)
  const truss = [bar(-w, 3.6, 0, 0.32, 8, 0.32), bar(w, 3.6, 0, 0.32, 8, 0.32)]
  for (const y of [6.5, 7.5]) for (const z of [-0.4, 0.4]) truss.push(bar(0, y, z, w * 2, 0.1, 0.1))
  for (let x = -w; x < w - 0.5; x += 1.3) truss.push(new THREE.BoxGeometry(0.06, 1.62, 0.06).rotateZ(((x + w) / 1.3) % 2 < 1 ? 0.9 : -0.9).translate(x + 0.65, 7, 0.4))
  to.scatter(mergeGeometries(truss)!, steel, spots.map((s) => ({ s, matrix: stand(s, 0) }))).forEach(castSun)
  spots.forEach((s, i) => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 224
    const g = c.getContext('2d')!
    SIGNS[i % SIGNS.length].forEach((name, k) => {
      g.fillStyle = '#0b3f63'
      g.beginPath()
      g.roundRect(8 + k * 512, 8, 496, 208, 18)
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = g.fillStyle = '#e8f2ff'
      g.stroke()
      g.font = '600 76px "Saira Extra Condensed", sans-serif'
      g.fillText(name, 44 + k * 512, 98)
      g.font = '500 60px "Saira Extra Condensed", sans-serif'
      g.fillText(`${2 + ((i * 7 + k * 5) % 11)} km`, 44 + k * 512, 180)
      // An arrow down to the lane it names.
      g.lineWidth = 13
      g.beginPath()
      g.moveTo(430 + k * 512, 104)
      g.lineTo(430 + k * 512, 184)
      g.moveTo(398 + k * 512, 152)
      g.lineTo(430 + k * 512, 186)
      g.lineTo(462 + k * 512, 152)
      g.stroke()
    })
    const map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 1.8).translate(4.3, 7, 0.55), new THREE.MeshBasicMaterial({ map }))
    stand(s, 0).decompose(sign.position, sign.quaternion, sign.scale)
    to.add(s, sign)
  })
}

export interface Gates {
  group: THREE.Group
  update(next: number, dt: number): void
  burst(i: number): void
  reset(): void
}

/** Checkpoint gates: a slim lit arch with a curtain of light that tears open as the car goes through. */
export function buildGates(): Gates {
  const group = new THREE.Group()
  const shape = (w: number, h: number, r: number) => {
    const path = new THREE.CurvePath<THREE.Vector3>()
    const v = (x: number, y: number) => new THREE.Vector3(x, y, 0)
    path.add(new THREE.LineCurve3(v(-w, -0.6), v(-w, h - r)))
    path.add(new THREE.QuadraticBezierCurve3(v(-w, h - r), v(-w, h), v(-w + r, h)))
    path.add(new THREE.LineCurve3(v(-w + r, h), v(w - r, h)))
    path.add(new THREE.QuadraticBezierCurve3(v(w - r, h), v(w, h), v(w, h - r)))
    path.add(new THREE.LineCurve3(v(w, h - r), v(w, -0.6)))
    return path
  }
  const w = road.rail + 0.5
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x15181e, metalness: 0.7, roughness: 0.35 })
  const all = [...road.gates, road.finish].map((s, i) => {
    const finish = i === road.gates.length
    const color = finish ? COLOR.finish : COLOR.gate
    const h = finish ? 8.6 : 7
    const g = new THREE.Group()
    stand(s, 0).decompose(g.position, g.quaternion, g.scale)
    const frame = new THREE.Mesh(new THREE.TubeGeometry(shape(w, h, 1.6), 90, 0.2, 8), frameMat)
    const light = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(4.2) })
    const tube = new THREE.Mesh(new THREE.TubeGeometry(shape(w - 0.25, h - 0.24, 1.42), 90, 0.075, 8), light)
    const uniforms = { ...U, uColor: { value: color }, uOpen: { value: 0 }, uPower: { value: 1 }, uFinish: { value: finish ? 1 : 0 }, uH: { value: h }, uW: { value: w - 0.3 } }
    const curtain = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 2 - 0.6, h - 0.3).translate(0, (h - 0.3) / 2, 0),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms,
        vertexShader: `varying vec3 vP; varying float vZ; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `
          varying vec3 vP; varying float vZ;
          uniform vec3 uColor; uniform float uTime, uOpen, uPower, uFinish, uH, uW; uniform sampler2D uNoise;
          void main() {
            float up = vP.y / uH;
            float side = abs(vP.x) / uW;
            float streak = texture2D(uNoise, vec2(vP.x * 0.11, uTime * 0.05)).r * texture2D(uNoise, vec2(vP.x * 0.31, vP.y * 0.02 - uTime * 0.12)).g * 2.0;
            up = clamp(up, 0.0, 1.0);
            side = clamp(side, 0.0, 1.0);
            float a = streak * (0.42 * up * up + 0.34 * pow(1.0 - up, 3.0)) + 0.42 * pow(side, 12.0) + 0.3 * pow(up, 14.0);
            vec2 cell = floor(vec2(vP.x, vP.y) / 0.62);
            float check = mod(cell.x + cell.y, 2.0) * smoothstep(uH - 2.1, uH - 1.4, vP.y);
            a = mix(a, a * 0.7 + check * 0.75, uFinish);
            // The hole that opens from the car outwards.
            float r = length(vec2(vP.x, vP.y - 0.8));
            float hole = uOpen * 19.0;
            float ring = exp(-(r - hole) * (r - hole) * 2.56) * step(0.001, uOpen) * (1.0 - uOpen);
            a = a * smoothstep(hole - 0.4, hole + 0.4, r + step(uOpen, 0.0) * 99.0) + ring * 2.4;
            gl_FragColor = vec4(uColor * a * uPower * smoothstep(3.0, 20.0, vZ) * smoothstep(0.0, 0.16, up), 1.0);
          }`,
      }),
    )
    curtain.renderOrder = 7
    g.add(frame, tube, curtain)
    group.add(g)
    return { g, light, base: color.clone().multiplyScalar(4.2), uniforms, power: 1, opening: false, finish }
  })
  // No lamp of its own: the number of lights is part of every shader, so one that came and went with the gates had forty of them
  // made anew at each change of screen, with the page frozen meanwhile. On Windows that took many seconds.
  return {
    group,
    update(next, dt) {
      all.forEach((gate, i) => {
        if (gate.opening) gate.uniforms.uOpen.value = Math.min(gate.uniforms.uOpen.value + dt * 1.7, 1)
        // The next gate is brightest; later ones wait dimmer, passed ones go out.
        const target = i < next ? 0.05 : i === next ? 1 + 0.12 * Math.sin(U.uTime.value * 4) : 0.45
        gate.power += (target - gate.power) * Math.min(dt * 4, 1)
        gate.uniforms.uPower.value = gate.power
        gate.light.color.copy(gate.base).multiplyScalar(gate.power)
        gate.g.children[2].visible = !(gate.opening && gate.uniforms.uOpen.value >= 1)
      })
    },
    burst(i) {
      all[i].opening = true
    },
    reset() {
      for (const gate of all) {
        gate.opening = false
        gate.uniforms.uOpen.value = 0
      }
    },
  }
}

/** Plan of the road as an SVG path with direction of travel upwards, plus a lookup for the marker. */
export function roadMap() {
  const from = road.start / STEP
  const to = Math.min(road.finish / STEP, COUNT - 1)
  const pts: [number, number][] = []
  for (let i = from; i <= to; i += 5) {
    const c = at(i * STEP)
    pts.push([c.x, c.z])
  }
  const x0 = Math.min(...pts.map((p) => p[0]))
  const x1 = Math.max(...pts.map((p) => p[0]))
  const z0 = Math.min(...pts.map((p) => p[1]))
  const z1 = Math.max(...pts.map((p) => p[1]))
  const plot = (x: number, z: number): [number, number] => [x - x0, z - z0]
  return {
    width: x1 - x0,
    height: z1 - z0,
    path: 'M' + pts.map(([a, b]) => `${(a - x0).toFixed(0)} ${(b - z0).toFixed(0)}`).join('L'),
    plot,
  }
}

export function buildRoad(to: Stretches, all: Lamp[]) {
  asphalt(to)
  rails(to)
  lamps(to, all)
  galleries(to)
  chevrons(to)
  const spots = gantrySpots()
  gantries(to, spots)
  return buildDistricts(to, spots)
}
