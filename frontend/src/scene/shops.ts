import * as THREE from 'three'
import { rng } from './shared'

// What is behind the glass along the city streets, painted once on one big sheet: six shops, each a back wall and the things
// that stand in the window, and a row of rooms for the flats above. district.ts looks into them.

/** The sheet, in cells: three shops across, four rows of them, and the rooms underneath. */
export const SHEET = { w: 4096, h: 2048, shop: [1365, 448], rooms: 12, room: [341, 256] } as const
/** Metres of street to one shop picture, and how high it is. */
export const SHOP = [10.4, 3.4] as const
export const SHOPS = 6

type Draw = CanvasRenderingContext2D
const TAU = Math.PI * 2

/** Pens that work in metres, with up being up. */
function pens(g: Draw) {
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  const disc = (x: number, y: number, r: number, color: string, tall = r) => {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(x, y, r, tall, 0, 0, TAU)
    g.fill()
  }
  const shape = (color: string, ...p: number[]) => {
    g.fillStyle = color
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
    g.fill()
  }
  const line = (color: string, width: number, ...p: number[]) => {
    g.strokeStyle = color
    g.lineWidth = width
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
    g.stroke()
  }
  /** Light in the air and on whatever is behind it. */
  const glow = (x: number, y: number, r: number, color: string, flat = 1) => {
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.translate(x, y)
    g.scale(1, flat)
    const wash = g.createRadialGradient(0, 0, 0, 0, 0, r)
    wash.addColorStop(0, color)
    wash.addColorStop(1, 'rgb(0 0 0 / 0)')
    g.fillStyle = wash
    g.fillRect(-r, -r, r * 2, r * 2)
    g.restore()
  }
  const wall = (low: string, high: string, w: number, h: number) => {
    const wash = g.createLinearGradient(0, 0, 0, h)
    wash.addColorStop(0, low)
    wash.addColorStop(1, high)
    g.fillStyle = wash
    g.fillRect(0, 0, w, h)
  }
  const words = (text: string, x: number, y: number, size: number, color: string) => {
    g.save()
    g.translate(x, y)
    g.scale(0.01, -0.01) // letters smaller than a pixel are not drawn, so write in centimetres
    g.font = `700 ${size * 100}px "Saira Extra Condensed", sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = color
    g.fillText(text, 0, 0)
    g.restore()
  }
  const tube = (color: string, width: number, path: () => void) => {
    g.lineCap = g.lineJoin = 'round'
    for (const [w, a] of [[5, 0.18], [2.4, 0.4], [1, 1]]) {
      g.globalAlpha = a
      g.strokeStyle = w === 1 ? `color-mix(in srgb, ${color}, white 55%)` : color
      g.lineWidth = width * w
      g.beginPath()
      path()
      g.stroke()
    }
    g.globalAlpha = 1
    g.lineCap = 'butt'
  }
  /** Somebody standing (or, with `cut`, seen above a counter of that height), or a dummy in the window. */
  const person = (x: number, tall: number, skin: string, top: string, legs: string, o: { cut?: number; dress?: boolean; turn?: number; hair?: string } = {}) => {
    const u = tall / 1.75
    g.save()
    if (o.cut) {
      g.beginPath()
      g.rect(x - 1, o.cut, 2, 3)
      g.clip()
    }
    g.translate(x, 0)
    g.scale(u * (o.turn ?? 1), u)
    if (o.dress) shape(top, -0.13, 1.02, 0.13, 1.02, 0.3, 0.42, -0.3, 0.42)
    for (const s of [-1, 1]) {
      shape(o.dress ? skin : legs, s * 0.02, 0.92, s * 0.17, 0.92, s * 0.13, 0.08, s * 0.05, 0.08)
      shape('#15131a', s * 0.04, 0.09, s * 0.14, 0.09, s * 0.17, 0, s * 0.03, 0)
      shape(top, s * 0.16, 1.42, s * 0.23, 1.36, s * 0.25, 0.98, s * 0.18, 0.98)
      disc(s * 0.215, 0.93, 0.045, skin)
    }
    if (o.dress) shape(top, -0.13, 1.02, 0.13, 1.02, 0.29, 0.45, -0.29, 0.45)
    shape(top, -0.07, 1.47, 0.07, 1.47, 0.21, 1.4, 0.15, 1.05, 0.17, 0.86, -0.17, 0.86, -0.15, 1.05, -0.21, 1.4)
    shape('rgb(0 0 0 / .16)', 0.03, 1.45, 0.21, 1.4, 0.15, 1.05, 0.17, 0.86, 0.06, 0.86)
    box(-0.045, 1.43, 0.09, 0.12, skin)
    disc(0, 1.63, 0.095, skin, 0.125)
    if (o.hair) {
      g.fillStyle = o.hair
      g.beginPath()
      g.ellipse(0, 1.665, 0.108, 0.115, 0, -0.25, Math.PI + 0.25)
      g.fill()
    }
    g.restore()
  }
  const plant = (x: number, y: number, tall: number, seed: number) => {
    const r = rng(seed)
    shape('#8d5a3c', x - 0.17, y + 0.3, x + 0.17, y + 0.3, x + 0.12, y, x - 0.12, y)
    for (let i = 0; i < 26; i++) {
      const a = (r() - 0.5) * 2.2
      const far = tall * (0.5 + r() * 0.5)
      g.strokeStyle = `hsl(${118 + r() * 34} ${34 + r() * 20}% ${16 + r() * 26}%)`
      g.lineWidth = 0.035 + r() * 0.04
      g.beginPath()
      g.moveTo(x, y + 0.28)
      g.quadraticCurveTo(x + Math.sin(a) * far * 0.3, y + 0.3 + far * 0.8, x + Math.sin(a) * far * 0.75, y + 0.28 + Math.cos(a) * far)
      g.stroke()
    }
  }
  /** A row of goods standing on a shelf at y: bottles, boxes, books or jars. */
  const row = (x: number, y: number, w: number, high: number, wide: number, r: () => number, color: (i: number) => string, bottle = false) => {
    let at = x
    for (let i = 0; at < x + w - wide * 0.6; i++) {
      const own = wide * (0.8 + r() * 0.4)
      const up = high * (0.72 + r() * 0.28)
      const c = color(i)
      if (bottle) {
        box(at, y, own * 0.8, up * 0.62, c)
        shape(c, at, y + up * 0.62, at + own * 0.8, y + up * 0.62, at + own * 0.52, y + up * 0.76, at + own * 0.28, y + up * 0.76)
        box(at + own * 0.28, y + up * 0.74, own * 0.24, up * 0.26, c)
        box(at + own * 0.12, y + up * 0.08, own * 0.12, up * 0.5, 'rgb(255 255 255 / .4)')
      } else {
        box(at, y, own * 0.92, up, c)
        box(at + own * 0.12, y + up * 0.55, own * 0.68, up * 0.2, 'rgb(255 255 255 / .5)')
        box(at + own * 0.76, y, own * 0.16, up, 'rgb(0 0 0 / .2)')
      }
      at += own
    }
  }
  return { box, disc, shape, line, glow, wall, words, tube, person, plant, row }
}
type Pens = ReturnType<typeof pens>

const [W, H] = SHOP
const SKIN = ['#e3b594', '#b98060', '#8a5a41', '#f0c9a8', '#6d4632']

/** [the back wall, what stands in the window]. The wall's two ends look the same, since the pictures stand side by side. */
const SHELVES: [(p: Pens, g: Draw) => void, (p: Pens, g: Draw) => void][] = [
  // A bar: bottles in lit shelves, a board with the day's drinks, tables at the window.
  [
    ({ box, glow, wall, row, words, line, person }) => {
      wall('#3a2116', '#5a3520', W, H)
      for (let x = 0; x < W; x += 0.4) box(x, 0, 0.02, H, 'rgb(0 0 0 / .28)')
      const r = rng(3)
      box(1.1, 0.9, 5.4, 1.75, '#20120c')
      for (let k = 0; k < 3; k++) {
        const y = 1.02 + k * 0.54
        glow(3.8, y + 0.1, 2.7, 'rgb(255 170 80 / .75)', 0.14)
        box(1.15, y - 0.05, 5.3, 0.05, '#ffcf8a')
        row(1.2, y, 5.2, 0.42, 0.115, r, () => ['#7fb36a', '#c9803a', '#e8d9b0', '#8e2f28', '#3f7f8c', '#d9a441', '#efeae0'][Math.floor(r() * 7)], true)
      }
      box(7.1, 1.35, 2.3, 1.3, '#a36d3f')
      box(7.17, 1.42, 2.16, 1.16, '#161a18')
      words('TONIGHT', 8.25, 2.38, 0.24, '#fff3d6')
      for (let k = 0; k < 4; k++) {
        line('rgb(255 243 214 / .75)', 0.025, 7.35, 2.12 - k * 0.17, 8.2 + r() * 0.5, 2.12 - k * 0.17)
        line('rgb(255 190 110 / .9)', 0.025, 8.95, 2.12 - k * 0.17, 9.15, 2.12 - k * 0.17)
      }
      person(3.1, 1.78, SKIN[0], '#e9e2d2', '#222', { cut: 1, hair: '#2a1a12' })
      person(5.2, 1.7, SKIN[2], '#1d1d22', '#222', { cut: 1, hair: '#120c0a' })
      box(0.7, 0, 6.3, 1.05, '#4a2a18')
      box(0.6, 1.03, 6.5, 0.07, '#b9804a')
      for (let x = 0.95; x < 6.8; x += 0.72) box(x, 0.12, 0.5, 0.75, 'rgb(0 0 0 / .22)')
    },
    ({ box, line, glow, disc, shape, person, plant }) => {
      for (const x of [1.5, 4.1, 6.7, 9.2]) {
        line('#17120f', 0.02, x, H, x, 2.62)
        shape('#1c1613', x - 0.24, 2.42, x + 0.24, 2.42, x + 0.07, 2.66, x - 0.07, 2.66)
        disc(x, 2.4, 0.09, '#fff2cf')
        glow(x, 2.36, 0.75, 'rgb(255 190 100 / .5)')
      }
      const seats: [number, number, string][] = [[1.0, 0, '#2f4858'], [2.0, 3, '#8c2f39'], [6.1, 1, '#d8c7a3'], [7.25, 4, '#3d5a45']]
      for (const [x, k, top] of seats) person(x, 1.32, SKIN[k], top, '#1a1a20', { hair: ['#2b1a10', '#0e0b0a', '#7a4a22'][k % 3] })
      for (const x of [1.5, 6.7]) {
        box(x - 0.44, 0.72, 0.88, 0.05, '#c99a62')
        box(x - 0.03, 0.04, 0.06, 0.7, '#201915')
        box(x - 0.25, 0, 0.5, 0.05, '#201915')
        for (const [dx, c] of [[-0.24, '#f2ede2'], [0.2, '#d9713c']] as const) box(x + dx, 0.77, 0.09, 0.13, c)
        disc(x, 0.84, 0.04, '#ffd27a')
        glow(x, 0.86, 0.3, 'rgb(255 180 80 / .5)')
      }
      plant(4.6, 0, 1.1, 5)
      plant(9.75, 0, 1.35, 6)
    },
  ],
  // Clothes: rails and shelves in a pale room, dressed dummies in the window.
  [
    ({ box, glow, wall, line, words, disc }) => {
      wall('#a59c90', '#cfc7ba', W, H)
      const r = rng(12)
      const cloth = ['#d9d2c5', '#26282e', '#8c3b3b', '#c79a5b', '#3f5a73', '#6e7f5e', '#e6b8ae', '#101114']
      const hang = (x: number, w: number, y: number, long: number) => {
        line('#6b6258', 0.03, x, y, x + w, y)
        for (let at = x + 0.06; at < x + w - 0.1; at += 0.085) {
          box(at, y - 0.05 - long * (0.8 + r() * 0.2), 0.08, long * 0.85, cloth[Math.floor(r() * 8)])
          box(at + 0.055, y - 0.05 - long, 0.025, long, 'rgb(0 0 0 / .25)')
        }
      }
      hang(0.5, 2.4, 2.35, 0.8)
      hang(0.5, 2.4, 1.2, 0.85)
      hang(7.3, 2.6, 1.95, 1.2)
      box(3.4, 0.25, 3.3, 2.35, '#8f7f6c')
      for (let k = 0; k < 4; k++)
        for (let i = 0; i < 4; i++) {
          const x = 3.48 + i * 0.81
          const y = 0.32 + k * 0.57
          box(x, y, 0.73, 0.5, '#3b332b')
          glow(x + 0.36, y + 0.46, 0.42, 'rgb(255 225 180 / .5)', 0.5)
          for (let n = 0; n < 5; n++) box(x + 0.08, y + n * 0.062, 0.57, 0.052, cloth[Math.floor(r() * 8)])
        }
      words('MARLOW', 5.05, 2.88, 0.36, '#3a332c')
      for (const x of [1.7, 5.05, 8.6]) glow(x, 2.6, 1.7, 'rgb(255 236 205 / .34)')
      disc(7, 1.5, 0.3, '#efe9df', 0.75)
      disc(7, 1.5, 0.25, '#b8c0c6', 0.69)
    },
    ({ box, person, glow, line, shape }) => {
      const wear: [number, string, string, boolean][] = [
        [1.2, '#b3263a', '#1b1b20', true], [2.35, '#23262e', '#8a7a5e', false], [5.5, '#e8dfcf', '#e8dfcf', true], [6.65, '#2f5d74', '#1d1f26', false], [9.1, '#d08a2e', '#24242a', false],
      ]
      box(0.55, 0, 2.6, 0.16, '#efe9dd')
      box(4.85, 0, 2.5, 0.16, '#efe9dd')
      box(8.5, 0, 1.2, 0.16, '#efe9dd')
      for (const [x, top, legs, dress] of wear) {
        glow(x, 1.1, 1.05, 'rgb(255 240 215 / .22)')
        person(x, 1.86, '#d9cdbd', top, legs, { dress })
        shape('rgb(255 236 200 / .07)', x - 0.09, H, x + 0.09, H, x + 0.55, 0.16, x - 0.55, 0.16)
      }
      for (const x of [3.9, 7.95]) {
        box(x - 0.3, 0, 0.6, 0.75, '#6e5b48')
        box(x - 0.17, 0.75, 0.34, 0.25, x < 5 ? '#7a2431' : '#1e2a35')
        line(x < 5 ? '#7a2431' : '#1e2a35', 0.025, x - 0.1, 0.99, x - 0.08, 1.14, x + 0.08, 1.14, x + 0.1, 0.99)
      }
    },
  ],
  // The corner shop that never closes: packed shelves, fridges humming in cold light.
  [
    ({ box, glow, wall, row, words, person }) => {
      wall('#8f9a9c', '#d7dedd', W, H)
      const r = rng(21)
      const bright = ['#e8443a', '#f2b632', '#2f8f5b', '#2b6cb0', '#f4f1e8', '#ec7d2d', '#8e4bb0', '#e7658b']
      box(0.4, 0.1, 5.2, 2.35, '#5c6466')
      for (let k = 0; k < 5; k++) {
        const y = 0.2 + k * 0.45
        box(0.4, y - 0.05, 5.2, 0.05, '#f7f7f2')
        for (let i = 0; i < 6; i++) {
          const c = bright[Math.floor(r() * 8)]
          row(0.45 + i * 0.86, y, 0.84, 0.34, 0.12, r, () => c, r() < 0.4)
        }
      }
      for (let i = 0; i < 4; i++) {
        const x = 6 + i * 0.98
        box(x, 0.05, 0.94, 2.45, '#c9d6dc')
        box(x + 0.05, 0.15, 0.84, 2.2, '#eefaff')
        for (let k = 0; k < 5; k++) row(x + 0.08, 0.2 + k * 0.43, 0.8, 0.33, 0.1, r, () => bright[(i * 3 + k) % 8], true)
        glow(x + 0.47, 1.3, 1.2, 'rgb(170 225 255 / .2)')
        box(x + 0.82, 0.9, 0.03, 0.7, '#8b989e')
      }
      box(0, 2.62, W, 0.42, '#1f7a4c')
      box(0, 2.6, W, 0.04, '#f2b632')
      words('FRESH', 1.9, 2.82, 0.32, '#fff')
      words('24 HOURS', 5.2, 2.82, 0.32, '#ffe08a')
      words('DRINKS', 8.5, 2.82, 0.32, '#fff')
      person(5.72, 1.7, SKIN[1], '#46708a', '#22252c', { hair: '#17110e' })
    },
    ({ box, disc, shape, words, person, line }) => {
      const r = rng(9)
      const fruit = ['#f08a24', '#d8332a', '#7fb23c', '#f3cf3c']
      for (let i = 0; i < 4; i++) {
        const x = 0.7 + i * 0.86
        shape('#8a5e36', x, 0.35, x + 0.8, 0.35, x + 0.8, 0.72, x, 0.72)
        box(x, 0.5, 0.8, 0.03, '#5f3e22')
        for (let n = 0; n < 22; n++) disc(x + 0.07 + r() * 0.66, 0.72 + r() * 0.13, 0.055, fruit[i])
        for (let n = 0; n < 12; n++) disc(x + 0.08 + r() * 0.62, 0.74 + r() * 0.12, 0.02, 'rgb(255 255 255 / .5)')
        box(x + 0.25, 0.86, 0.3, 0.2, '#fffbe8')
        words('1.20', x + 0.4, 0.96, 0.14, '#c4261d')
      }
      box(0.7, 0, 3.4, 0.35, '#4d3a2a')
      for (const [x, c, t] of [[5.6, '#e8322a', 'SALE'], [8.7, '#f2b632', '2 FOR 1']] as const) {
        line('#555', 0.012, x - 0.3, H, x - 0.3, 2.35)
        line('#555', 0.012, x + 0.3, H, x + 0.3, 2.35)
        box(x - 0.48, 1.98, 0.96, 0.4, c)
        words(t, x, 2.18, 0.28, c === '#e8322a' ? '#fff' : '#331b00')
      }
      person(7.2, 1.74, SKIN[3], '#c8a24a', '#2c3444', { hair: '#54321c' })
      box(7.45, 0.55, 0.3, 0.3, '#d8332a')
    },
  ],
  // An arcade: a dark room, a wall of tubes, a row of screens.
  [
    ({ box, glow, wall, tube, disc, shape }, g) => {
      wall('#0d0818', '#1a0f30', W, H)
      for (let i = 0; i < 40; i++) box((i * 1.37) % W, 0.1 + ((i * 0.73) % 3), 0.02, 0.02, 'rgb(255 255 255 / .35)')
      const r = rng(33)
      const tint = ['#ff3d9a', '#2fd0ff', '#ffb03a', '#4dffb0', '#a86bff', '#ff5148', '#2fd0ff', '#ff3d9a']
      tube('#ff3d9a', 0.05, () => g.arc(2.2, 2.62, 0.4, 0, TAU))
      tube('#2fd0ff', 0.05, () => { g.moveTo(4.3, 3.05); g.lineTo(4.05, 2.62); g.lineTo(4.45, 2.68); g.lineTo(4.15, 2.2) })
      tube('#ffb03a', 0.05, () => { for (let i = 0; i <= 10; i++) { const a = (i / 10) * TAU + Math.PI / 2, q = i % 2 ? 0.17 : 0.42; g.lineTo(6.5 + Math.cos(a) * q, 2.62 + Math.sin(a) * q) } })
      tube('#4dffb0', 0.05, () => { g.moveTo(7.9, 2.3); g.lineTo(8.35, 3); g.lineTo(8.8, 2.3); g.closePath() })
      for (let i = 0; i < 8; i++) {
        const x = 0.55 + i * 1.2
        const c = tint[i]
        shape('#0a0a12', x, 0, x + 0.86, 0, x + 0.86, 1.9, x, 1.9)
        shape(c, x, 0, x + 0.07, 0, x + 0.07, 1.9, x, 1.9)
        shape(c, x + 0.79, 0, x + 0.86, 0, x + 0.86, 1.9, x + 0.79, 1.9)
        box(x + 0.09, 1.66, 0.68, 0.2, c)
        box(x + 0.13, 1.71, 0.6, 0.1, 'rgb(255 255 255 / .75)')
        box(x + 0.12, 1.02, 0.62, 0.56, '#05101c')
        // Every screen shows a different game.
        for (let n = 0; n < 16; n++) box(x + 0.14 + Math.floor(r() * 11) * 0.052, 1.05 + Math.floor(r() * 9) * 0.056, 0.05, 0.05, tint[Math.floor(r() * 8)])
        box(x + 0.14, 1.06, 0.58, 0.05, tint[(i + 3) % 8])
        shape('#1b1b2a', x + 0.04, 0.78, x + 0.82, 0.78, x + 0.76, 0.98, x + 0.1, 0.98)
        disc(x + 0.26, 0.9, 0.035, '#e8322a')
        for (let n = 0; n < 3; n++) disc(x + 0.45 + n * 0.1, 0.88, 0.026, tint[(i + n) % 8])
        glow(x + 0.43, 1.3, 0.85, `${c}66`)
      }
    },
    ({ person, box, disc, glow }) => {
      person(1.6, 1.62, '#3a2b36', '#241c33', '#15121d', { hair: '#0d0a12' })
      person(4.05, 1.75, '#33283a', '#1d2740', '#15121d', { hair: '#0d0a12' })
      person(4.75, 1.5, '#33283a', '#43213b', '#15121d', { hair: '#0d0a12' })
      // The grabber, full of soft toys.
      box(7.1, 0, 1.25, 2.25, 'rgb(255 61 154 / .95)')
      box(7.18, 0.75, 1.09, 1.25, '#fff0f8')
      const r = rng(4)
      for (let i = 0; i < 26; i++) {
        const x = 7.3 + r() * 0.85
        const y = 0.84 + r() * 0.38
        const c = ['#ffb03a', '#2fd0ff', '#ff7ab8', '#8be36a', '#a86bff'][i % 5]
        disc(x, y, 0.1, c)
        disc(x - 0.06, y + 0.09, 0.035, c)
        disc(x + 0.06, y + 0.09, 0.035, c)
      }
      box(7.7, 1.55, 0.03, 0.45, '#777')
      box(7.62, 1.48, 0.19, 0.08, '#999')
      glow(7.72, 1.45, 1, 'rgb(255 150 210 / .4)')
    },
  ],
  // Noodles: an open kitchen, steam, red lanterns, backs at the counter.
  [
    ({ box, glow, wall, line, words, disc, person, shape }) => {
      wall('#4a2518', '#7a3d22', W, H)
      for (let i = 0; i < 26; i++) for (let k = 0; k < 6; k++) box(1 + i * 0.32, 1.1 + k * 0.2, 0.3, 0.18, (i + k) % 2 ? '#dcd2bd' : '#cfc3aa')
      box(1, 2.32, 8.4, 0.1, '#2a1710')
      line('#c0c4c6', 0.03, 1.3, 2.12, 9.1, 2.12)
      for (let i = 0; i < 9; i++) {
        const x = 1.7 + i * 0.85
        line('#9aa0a3', 0.02, x, 2.12, x, 1.92)
        if (i % 3) disc(x, 1.78, 0.15, i % 2 ? '#33373b' : '#b9703a')
        else shape('#8f979b', x - 0.03, 1.92, x + 0.03, 1.92, x + 0.07, 1.6, x - 0.07, 1.6)
      }
      for (let i = 0; i < 7; i++) {
        const x = 1.5 + i * 1.2
        box(x, 2.5, 0.62, 0.62, '#f3e6c4')
        line('#9c2a1c', 0.03, x + 0.1, 2.95, x + 0.5, 2.95)
        line('#9c2a1c', 0.03, x + 0.3, 3.02, x + 0.3, 2.62)
        line('#9c2a1c', 0.025, x + 0.14, 2.76, x + 0.46, 2.76)
      }
      person(3.4, 1.74, SKIN[3], '#f1eee6', '#222', { cut: 1, hair: '#f1eee6' })
      person(7, 1.7, SKIN[1], '#f1eee6', '#222', { cut: 1, hair: '#c8342a' })
      for (const x of [2.3, 5.2, 8.2]) {
        shape('#8f979b', x - 0.35, 1.1, x + 0.35, 1.1, x + 0.3, 1.42, x - 0.3, 1.42)
        for (let k = 0; k < 4; k++) glow(x + (k % 2 ? 0.12 : -0.1), 1.6 + k * 0.24, 0.32 + k * 0.07, 'rgb(255 236 215 / .2)')
      }
      box(0.6, 0, 9.2, 1.08, '#5b2c18')
      box(0.5, 1.06, 9.4, 0.08, '#d3945a')
      words('NOODLES', 5.2, 0.6, 0.5, 'rgb(255 205 130 / .8)')
      glow(5.2, 2.2, 5, 'rgb(255 170 90 / .3)', 0.5)
    },
    ({ box, disc, glow, line, person }) => {
      for (let i = 0; i < 6; i++) {
        const x = 0.9 + i * 1.72
        line('#1a100c', 0.02, x, H, x, 3.05)
        disc(x, 2.78, 0.25, '#d42a1f', 0.29)
        disc(x, 2.78, 0.13, '#ff7a4a', 0.27)
        for (const y of [3.05, 2.48]) box(x - 0.11, y, 0.22, 0.05, '#2a130c')
        glow(x, 2.78, 0.7, 'rgb(255 90 40 / .42)')
      }
      for (const [x, k, top] of [[1.8, 1, '#39536b'], [2.9, 4, '#a9a08e'], [6.1, 0, '#54302f'], [8.6, 3, '#2c3a2e']] as const) {
        box(x - 0.19, 0.62, 0.38, 0.07, '#c0392b')
        box(x - 0.025, 0, 0.05, 0.62, '#2c2522')
        person(x, 1.5, SKIN[k], top, '#1c1c24', { hair: ['#120d0b', '#2b1a10', '#6b3f1d'][k % 3] })
      }
    },
  ],
  // Records and books: sleeves on the wall, a listening corner, boxes to dig through.
  [
    ({ box, glow, wall, row, tube, disc, person }, g) => {
      wall('#22303a', '#33505a', W, H)
      const r = rng(41)
      const ink = ['#e4572e', '#f3a712', '#29335c', '#a8c686', '#669bbc', '#f4ecd8', '#d1495b', '#1b1b1e', '#7a5195']
      const pick = () => ink[Math.floor(r() * 9)]
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < 11; i++) {
          const x = 0.55 + i * 0.5
          const y = 1.28 + k * 0.48
          box(x, y, 0.42, 0.42, pick())
          const c = pick()
          if (i % 3 === 0) disc(x + 0.21, y + 0.21, 0.13, c)
          else if (i % 3 === 1) box(x + 0.06, y + 0.06, 0.3, 0.1, c)
          else for (let n = 0; n < 3; n++) box(x + 0.07 + n * 0.1, y + 0.08, 0.06, 0.12 + r() * 0.18, c)
          box(x, y - 0.03, 0.44, 0.025, 'rgb(0 0 0 / .4)')
        }
      box(6.4, 0.05, 3.5, 2.65, '#6a4327')
      for (let k = 0; k < 6; k++) {
        box(6.47, 0.12 + k * 0.43, 3.36, 0.38, '#1f130b')
        row(6.5, 0.12 + k * 0.43, 3.3, 0.33, 0.062, r, pick)
      }
      tube('#ffb03a', 0.035, () => g.arc(3.3, 2.98, 0.22, 0, TAU))
      tube('#ff3d9a', 0.035, () => { g.moveTo(3.75, 2.98); g.lineTo(5.3, 2.98) })
      tube('#ff3d9a', 0.035, () => { g.moveTo(2.85, 2.98); g.lineTo(1.3, 2.98) })
      person(5.95, 1.72, SKIN[4], '#c9b458', '#24324a', { hair: '#0f0b0a' })
      for (const x of [1.8, 4.6, 8.2]) glow(x, 2.3, 1.9, 'rgb(255 214 150 / .3)')
    },
    ({ box, person, plant, glow, disc, line }) => {
      const r = rng(8)
      for (const x of [0.7, 2.35, 4.0]) {
        box(x, 0, 1.45, 0.72, '#94643a')
        box(x + 0.05, 0.08, 1.35, 0.56, '#7a4f2b')
        for (let i = 0; i < 20; i++) box(x + 0.06 + i * 0.067, 0.7, 0.05, 0.12 + r() * 0.1, ['#e4572e', '#f4ecd8', '#669bbc', '#f3a712', '#1b1b1e', '#d1495b'][Math.floor(r() * 6)])
      }
      person(3.1, 1.76, SKIN[0], '#7b2d3b', '#1f2430', { hair: '#8a4b22' })
      box(6.6, 0, 1.3, 0.8, '#4b3423')
      box(6.75, 0.8, 1, 0.1, '#1b1b1e')
      disc(7.15, 0.92, 0.3, '#0d0d10', 0.05)
      line('#c9c9c9', 0.02, 7.6, 1.05, 7.25, 0.94)
      line('#2b2b2b', 0.03, 8.05, 0, 8.05, 1.75)
      disc(8.05, 1.8, 0.2, '#ffdf9e', 0.14)
      glow(8.05, 1.75, 0.9, 'rgb(255 200 110 / .5)')
      plant(9.5, 0, 1.5, 13)
    },
  ],
]

/** Twelve lit rooms, each 3 m wide and 2.6 m high, seen from the street. */
function room(i: number, p: Pens) {
  const { box, glow, wall, disc, line, row, person, plant, shape } = p
  const r = rng(60 + i)
  const tone = [['#a9714a', '#d59a68'], ['#7f8f8a', '#b3beb6'], ['#a8664f', '#cf8f70'], ['#b08a52', '#e0bd82'], ['#6f7f9b', '#9fb0c8'], ['#94604a', '#c98f66']][i % 6]
  wall(tone[0], tone[1], 3, 2.6)
  const what = i % 6
  const frame = (x: number, y: number, w: number, h: number) => {
    box(x, y, w, h, '#2b1d15')
    box(x + 0.04, y + 0.04, w - 0.08, h - 0.08, ['#e8dcc4', '#6f9aa8', '#d9a35b'][Math.floor(r() * 3)])
    shape(['#33566b', '#a4452f', '#4e6b46'][Math.floor(r() * 3)], x + 0.04, y + 0.04, x + w - 0.04, y + 0.04, x + w * 0.6, y + h * 0.7)
  }
  if (what === 0 || what === 3) {
    // A sofa, a picture, a lamp.
    frame(0.9, 1.45, 0.8, 0.55)
    box(0.55, 0.2, 1.6, 0.75, i < 6 ? '#3d5566' : '#7a3a32')
    box(0.45, 0.2, 0.25, 0.55, i < 6 ? '#34495a' : '#6b322b')
    box(2.05, 0.2, 0.25, 0.55, i < 6 ? '#34495a' : '#6b322b')
    box(0.8, 0.6, 0.35, 0.32, '#e2b45c')
    line('#2b1d15', 0.03, 2.6, 0, 2.6, 1.45)
    shape('#ffe7b8', 2.4, 1.42, 2.8, 1.42, 2.7, 1.75, 2.5, 1.75)
    glow(2.6, 1.5, 1.2, 'rgb(255 205 120 / .55)')
  } else if (what === 1) {
    // Books to the ceiling.
    box(0.4, 0, 2.2, 2.3, '#4b2f1e')
    for (let k = 0; k < 5; k++) {
      box(0.47, 0.08 + k * 0.45, 2.06, 0.38, '#20130c')
      row(0.5, 0.08 + k * 0.45, 2, 0.33, 0.07, r, () => ['#a4452f', '#d9b36a', '#33566b', '#e8dcc4', '#4e6b46', '#6b3a52'][Math.floor(r() * 6)])
    }
  } else if (what === 2) {
    // A kitchen.
    box(0.2, 1.5, 2.6, 0.7, '#efe6d6')
    for (let x = 0.2; x < 2.8; x += 0.65) line('rgb(0 0 0 / .3)', 0.02, x, 1.5, x, 2.2)
    glow(1.5, 1.45, 1.4, 'rgb(255 236 190 / .6)', 0.35)
    box(0.2, 0, 2.6, 0.92, '#c9b89c')
    box(0.15, 0.9, 2.7, 0.06, '#5a4636')
    row(0.4, 0.96, 0.8, 0.26, 0.1, r, () => ['#a4452f', '#e8dcc4', '#4e6b46'][Math.floor(r() * 3)], true)
    person(2, 1.7, SKIN[i % 5], '#5b7a8c', '#222', { cut: 0.96, hair: '#24150e' })
  } else if (what === 4) {
    // Somebody up late with the television on.
    box(0.9, 0.75, 1.3, 0.78, '#0b0f14')
    box(0.94, 0.79, 1.22, 0.7, '#9fd4ff')
    box(0.94, 0.79, 1.22, 0.26, '#3f7dbd')
    disc(1.5, 1.2, 0.14, '#ffe9b0')
    glow(1.55, 1.1, 1.6, 'rgb(120 190 255 / .4)')
    box(0.7, 0.3, 1.7, 0.4, '#2a323c')
    person(2.55, 1.65, '#3a3f4c', '#262c38', '#1c202a', { hair: '#14161c' })
  } else {
    plant(0.7, 0, 1.5, i)
    frame(1.35, 1.2, 0.5, 0.7)
    frame(2, 1.35, 0.42, 0.42)
    box(1.3, 0, 1.4, 0.6, '#5b3b26')
    box(1.35, 0.05, 0.62, 0.5, '#4a2f1d')
    row(1.5, 0.6, 0.6, 0.24, 0.1, r, () => '#e8dcc4', true)
  }
  line('#20160f', 0.02, 1.5, 2.6, 1.5, 2.25)
  if (what !== 4) {
    disc(1.5, 2.18, 0.17, '#fff3d2', 0.11)
    glow(1.5, 2.15, 1.5, 'rgb(255 214 140 / .5)')
  }
}

export function paintShops(half: boolean) {
  const c = document.createElement('canvas')
  const k = half ? 0.5 : 1
  c.width = SHEET.w * k
  c.height = SHEET.h * k
  const g = c.getContext('2d')!
  const p = pens(g)
  const cell = (x: number, y: number, w: number, h: number, wide: number, high: number, draw: () => void) => {
    g.save()
    g.scale(k, k)
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    g.translate(x, y + h)
    g.scale(w / wide, -h / high)
    draw()
    g.restore()
  }
  const [w, h] = SHEET.shop
  SHELVES.forEach((layers, i) => layers.forEach((draw, front) => cell(((i * 2 + front) % 3) * w, Math.floor((i * 2 + front) / 3) * h, w, h, W, H, () => draw(p, g))))
  const [rw, rh] = SHEET.room
  for (let i = 0; i < SHEET.rooms; i++) cell(i * rw, h * 4, rw, rh, 3, 2.6, () => room(i, p))
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 16
  map.premultiplyAlpha = true
  return map
}
