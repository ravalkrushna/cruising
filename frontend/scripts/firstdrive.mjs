// A newcomer's first drive, from the landing page to the wheel, on three devices: does every control answer, with nothing lying over it?
//   node scripts/firstdrive.mjs [url] [phone|laptop]     the dev server, or any copy of the game, the live one too
// CHROME=/path/to/browser uses another browser than Chrome.
// Run it after a change to #wait, #touch or ui/input.ts: no unit test sees a dead button.
import { chromium, devices } from 'playwright-core'

const url = process.argv[2] ?? 'http://localhost:5174/'
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const phone = { ...devices['Pixel 7'], viewport: { width: 412, height: 780 }, deviceScaleFactor: 1 }
let dead = 0
const check = (what, ok, saw) => {
  console.log(`${ok ? 'ok  ' : 'DEAD'}  ${what}${ok ? '' : `: ${saw}`}`)
  if (!ok) dead++
}

for (const [name, options, leaning] of [['phone with buttons', phone], ['phone that tilts', phone, true], ['laptop', { viewport: { width: 1280, height: 720 } }]].filter(([name]) => name.includes(process.argv[3] ?? ''))) {
  const page = await (await browser.newContext(options)).newPage()
  page.on('pageerror', (e) => check(name, false, e.message))
  await page.route(/cloudflareinsights/, (r) => r.abort()) // on the live site this is no visit
  if (leaning)
    await page.addInitScript(() => {
      DeviceOrientationEvent.requestPermission = async () => 'granted' // Chrome asks now too, as an iPhone does
      setInterval(() => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 40, gamma: 0 })), 50)
    })
  const press = (at) => (options.hasTouch ? at.tap() : at.click())
  const kmh = () => page.evaluate(() => +document.querySelector('#kmh').textContent)
  const held = (bar) => page.evaluate((bar) => [...document.querySelectorAll(`${bar} .held`)].map((b) => b.dataset.control).join(), bar)
  await page.goto(url)
  await press(page.getByRole('link', { name: 'Start your journey' }).first())
  await page.locator('body.ready').waitFor()
  await press(page.locator('#drive'))
  await page.waitForTimeout(3000)
  if (options.hasTouch) {
    const cdp = await page.context().newCDPSession(page)
    const pads = await page.evaluate(() =>
      [...document.querySelectorAll('#touch [data-control]')].filter((b) => b.checkVisibility({ visibilityProperty: true })).map((b) => {
        const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y)
        return { control: b.dataset.control, x, y, over: b.contains(top) ? '' : top?.id || top?.tagName }
      }))
    check(`${name}: has ${leaning ? 'no arrows' : 'arrows'}`, pads.some((p) => p.control === 'left') === !leaning, pads.map((p) => p.control).join())
    for (const { control, x, y, over } of pads) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await page.waitForTimeout(control === 'brake' ? 3200 : 250)
      check(`${name}: ${control}`, (await held('#touch')) === control, over ? `#${over} lies over it` : 'the finger is not felt')
      if (control === 'brake') check(`${name}: braked to a stop`, (await kmh()) === 0, `${await kmh()} km/h`)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(150)
      if (control === 'brake') break // Reverse and Go have taken the others' places
    }
  } else {
    for (const [key, control, ms] of [['ArrowUp', 'gas', 2000], ['ArrowLeft', 'left', 250], ['ArrowRight', 'right', 250], ['Shift', 'nitro', 250], ['x', 'drift', 250], [' ', 'brake', 3200], ['ArrowDown', 'reverse', 1200]]) {
      await page.keyboard.down(key)
      await page.waitForTimeout(ms)
      check(`${name}: ${control}`, (await held('#keys')) === control, 'the key is not felt')
      if (control === 'gas') check(`${name}: it goes`, (await kmh()) > 60, `${await kmh()} km/h`)
      if (control === 'brake') check(`${name}: braked to a stop`, (await kmh()) === 0, `${await kmh()} km/h`)
      await page.keyboard.up(key)
    }
  }
  await page.context().close()
}
await browser.close()
console.log(dead ? `${dead} dead` : 'every control answers')
process.exit(dead ? 1 : 0)
