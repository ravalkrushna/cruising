// The landing page's photographs. Positions are [s, d, up]: metres along the road, right of centre, above it.
// turn is measured from the road's direction, so PI faces back up the hill, towards the camera.
const { PI } = Math
const studio = { size: [1600, 1000], studio: 0x0b0d12, look: [1300, 0, 0.62], fov: 29, haze: 0, beam: 0 }

export const SHOTS = {
  // Same frame as the opening of the hero film, shown while the 3D loads.
  hero: { size: [1920, 1080], car: { s: 438, d: 1.9, speed: 17 }, bike: { s: 450, d: 1.5, speed: 17 }, cam: [431, -1, 0.75], look: [450, 1.2, 2.2], fov: 46, follow: 17, shutter: 0.0105, aperture: 0.0048, focus: 7.6, haze: 0.35, beam: 0.25 },
  'hero-tall': { size: [900, 1950], car: { s: 438, d: 1.9, speed: 17 }, bike: { s: 450, d: 1.5, speed: 17 }, cam: [429, -0.2, 1], look: [450, 1.5, -2.6], fov: 78, follow: 17, shutter: 0.0105, aperture: 0.0048, focus: 9.6, haze: 0.35, beam: 0.25 },

  'ride-car': { size: [1600, 1300], exposure: 0.92, car: { s: 572, d: -1.75, turn: PI - 0.62 }, cam: [563.6, -2.6, 0.55], look: [573, -1.3, -0.35], fov: 40, focus: 8, aperture: 0.012, softbox: 0.42, haze: 0.05, beam: 0.3 },
  'ride-bike': { size: [1600, 1300], bike: { s: 1900, d: -1.5, turn: PI + 0.12, speed: 24, lean: -0.64, steer: -0.3 }, cam: [1894.9, -1.3, 0.55], look: [1901, -1.6, 0.1], fov: 40, focus: 5, follow: -24, shutter: 0.0098, aperture: 0.0072, softbox: 0.7, haze: 0.1, beam: 0.4 },

  // Out to sea, not across the bay behind the next bend: the town there stands on a cliff whose bare face fills the picture with flat violet.
  road: { size: [2000, 1125], exposure: 1.5, cam: [1310, 7, 18], look: [1440, 8, 8], fov: 54, trails: [{ from: 1270, to: 2710, d: 1.8, color: 0xff2a1c, power: 4 }, { from: 1270, to: 2710, d: -1.8, color: 0xfff0d8, power: 1.6 }] },
  bay: { size: [1800, 1013], car: { s: 1345.8, d: 6.4, turn: 0.95 }, bike: { s: 1341.6, d: 6.7, turn: 1.3, park: true }, cam: [1344.6, -2, 1.3], look: [1344, 7.2, 1.75], fov: 40, aperture: 0.008, softbox: 0.4, haze: 0 },
  finish: { size: [1600, 1200], gate: 8, exposure: 0.8, focus: 8.3, car: { s: 7328, d: 1.2, speed: 45 }, cam: [7320, -0.9, 0.7], look: [7334, 0.7, 1.9], fov: 42, follow: 45, shutter: 0.0105, aperture: 0.008, softbox: 0.4, haze: 0.3 },

  // The races, each in its own light and weather. The ride stands above the middle: the card's words cover the lower half.
  // hour is a time of day in weather.ts, rain 0 to 1.
  'race-coast': { size: [1000, 1250], exposure: 0.95, car: { s: 1700, d: 1.6, speed: 45 }, cam: [1692.4, 3.3, 0.8], look: [1706, 0.4, -1.3], fov: 58, follow: 45, shutter: 0.0105, aperture: 0.0048, focus: 7.6, haze: 0.3, beam: 0.3 },
  'race-pass': { size: [1000, 1250], course: 'pass', hour: 482, car: { s: 2690, d: 1.6, speed: 45 }, cam: [2682.6, -1.2, 1.1], look: [2697, 2.6, -1.7], fov: 58, follow: 45, shutter: 0.0105, aperture: 0.0048, focus: 7.6, haze: 0.05, beam: 0 },
  'race-storm': { size: [1000, 1250], course: 'storm', rain: 1, samples: 14, bike: { s: 527, d: 1.9, speed: 45, lean: 0.12 }, cam: [522.4, 0.5, 0.75], look: [531, 2.1, -0.4], fov: 60, follow: 45, shutter: 0.007, aperture: 0.0032, focus: 5.2, haze: 0.3, beam: 0.3 },

  'race-noon': { size: [1000, 1250], course: 'noon', hour: 362, car: { s: 3150, d: 1.6, speed: 45 }, cam: [3142.6, -1.2, 1.1], look: [3157, 2.6, -1.7], fov: 58, follow: 45, shutter: 0.0105, aperture: 0.0048, focus: 7.6, haze: 0.05, beam: 0 },
  'race-ridge': { size: [1000, 1250], course: 'ridge', hour: 236, car: { s: 1380, d: 1.6, speed: 45 }, cam: [1372.6, -1.2, 1.1], look: [1387, 2.6, -1.7], fov: 58, follow: 45, shutter: 0.0105, aperture: 0.0048, focus: 7.6, haze: 0.05, beam: 0 },
  'race-express': { size: [1000, 1250], course: 'express', bike: { s: 2440, d: 1.9, speed: 45, lean: 0.12 }, cam: [2435.4, 0.5, 0.75], look: [2444, 2.1, -0.4], fov: 60, follow: 45, shutter: 0.007, aperture: 0.0032, focus: 5.2, haze: 0.3, beam: 0.3 },

  'garage-car': { ...studio, car: { s: 1300, d: 0, turn: PI / 2 + 0.6 }, cam: [1292.6, 0, 0.8], softbox: 0.58 },
  'garage-car-rear': { ...studio, car: { s: 1300, d: 0, turn: PI / 2 - 0.75 }, cam: [1292.6, 0, 0.95], softbox: 0.58 },
  'garage-bike': { ...studio, bike: { s: 1300, d: -0.15, turn: PI / 2 + 0.6, park: true }, cam: [1295.6, 0, 0.72], softbox: 0.66 },
  'garage-bike-rear': { ...studio, bike: { s: 1300, d: 0.22, turn: PI / 2 - 0.75, park: true }, cam: [1295.6, 0, 0.85], softbox: 0.66 },
}
