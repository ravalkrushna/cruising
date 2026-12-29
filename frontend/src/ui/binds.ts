import { $ } from './hud'
import { bind, BINDABLE, getBinds, keyLabel, onBinds, resetBinds, type Bindable } from './input'

// The keys, and changing them: a sheet with two keys for everything, one for a hand on the arrows and one for a hand on
// the letters. Press a key's plate, then the key it should be. The bar of keys shown at the start of a drive follows.

/** The arrows as they were drawn before anybody could change them. */
const ARROWS: Record<string, string> = { ArrowUp: 'm6 14 6-6 6 6', ArrowDown: 'm6 10 6 6 6-6', ArrowLeft: 'm14 6-6 6 6 6', ArrowRight: 'm10 6 6 6-6 6' }

export function buildBinds() {
  const sheet = $<HTMLDialogElement>('#binds')
  const rows = $('#bind-rows')
  const said = $('#bind-said')
  /** The plate waiting for a key, if any. */
  let asking: { control: Bindable; hand: number; plate: HTMLButtonElement } | null = null

  const draw = () => {
    const binds = getBinds()
    rows.replaceChildren(...BINDABLE.map(([control, name]) => {
      const row = document.createElement('div')
      const what = document.createElement('span')
      what.textContent = name
      row.append(what)
      binds[control].forEach((code, hand) => {
        const plate = document.createElement('button')
        plate.type = 'button'
        plate.textContent = keyLabel(code) || '—'
        plate.ariaLabel = `${name}, ${hand ? 'second' : 'first'} key: ${keyLabel(code) || 'none'}. Press to change`
        plate.addEventListener('click', () => {
          asking = { control, hand, plate }
          for (const b of rows.querySelectorAll('button')) b.removeAttribute('aria-pressed')
          plate.setAttribute('aria-pressed', 'true')
          plate.textContent = 'Press a key'
          said.textContent = 'Esc leaves it as it was.'
        })
        row.append(plate)
      })
      return row
    }))
    // The page that shows while a ride is on its way: every key for each thing, hand by hand.
    for (const box of document.querySelectorAll<HTMLElement>('[data-keys]')) {
      const controls = box.dataset.keys!.split(' ') as Bindable[]
      box.replaceChildren(...[0, 1].map((hand) => controls.map((c) => binds[c][hand]).filter(Boolean)).filter((codes) => codes.length).map((codes) => {
        const span = document.createElement('span')
        for (const code of codes) {
          const kbd = span.appendChild(document.createElement('kbd'))
          if (ARROWS[code]) kbd.innerHTML = `<svg viewBox="0 0 24 24" role="img" aria-label="${keyLabel(code)}"><path d="${ARROWS[code]}" /></svg>`
          else kbd.textContent = keyLabel(code)
        }
        return span
      }))
    }
    // The bar on the road: each control's two keys, of which CSS shows the hand that is driving.
    for (const kbd of document.querySelectorAll<HTMLElement>('#keys kbd[data-control]')) {
      const [first, second] = binds[kbd.dataset.control as Bindable]
      const face = (code: string, hand: string) => (ARROWS[code] ? `<svg class="${hand}" viewBox="0 0 24 24"><path d="${ARROWS[code]}" /></svg>` : `<b class="${hand}"></b>`)
      kbd.innerHTML = face(first || second, 'right') + face(second || first, 'left')
      kbd.querySelectorAll('b').forEach((b) => (b.textContent = keyLabel(b.className === 'right' ? first || second : second || first)))
    }
  }
  onBinds(draw)
  draw()

  // The next key pressed is the answer, and nothing else in the game hears it.
  addEventListener('keydown', (e) => {
    if (!asking) return
    e.preventDefault()
    e.stopImmediatePropagation()
    const { control, hand } = asking
    asking = null
    const no = e.code === 'Escape' ? '' : bind(control, hand, e.code)
    said.textContent = no ?? ''
    if (no !== null) draw() // refused or left alone: the plate shows what it had
  }, true)
  $('#bind-reset').addEventListener('click', () => {
    resetBinds()
    said.textContent = 'Back to the usual keys.'
  })
  sheet.addEventListener('close', () => {
    asking = null
    said.textContent = ''
    draw()
  })
  for (const b of document.querySelectorAll('[data-binds]')) b.addEventListener('click', () => sheet.showModal())
}
