import type { Input } from '../game/vehicle'

type Control = 'left' | 'right' | 'gas' | 'reverse' | 'brake' | 'drift' | 'nitro'
// ---- Which key does what. Every one can be changed (ui/binds.ts), and the choice is kept in this browser. ----

/** Everything a key can be given to: the driving controls, and two that are not driving. */
export type Bindable = Control | 'view' | 'horn'
export const BINDABLE: [Bindable, string][] = [['gas', 'Gas'], ['reverse', 'Reverse'], ['left', 'Steer left'], ['right', 'Steer right'], ['brake', 'Brake'], ['drift', 'Drift, wheelie'], ['nitro', 'Nitro'], ['view', 'Change camera'], ['horn', 'Horn']]
/** Two keys each: one for a hand on the arrows, one for a hand on the letters. '' is no key. */
export type Binds = Record<Bindable, [string, string]>
export const DEFAULT_KEYS: Binds = {
  gas: ['ArrowUp', 'KeyW'], reverse: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  brake: ['Space', ''], drift: ['KeyX', 'KeyJ'], nitro: ['ShiftLeft', 'KeyK'], view: ['KeyC', ''], horn: ['KeyH', ''],
}
/** Keys the game keeps for itself, or that a browser will not hand over. */
const KEPT: Record<string, string> = { Escape: 'pause', KeyP: 'pause', KeyR: 'restart', KeyM: 'mute', KeyN: 'next song', Backspace: 'turn round', Enter: 'buttons', Tab: 'moving between buttons' }
const BINDS = 'cruising.keys'
const copy = (b: Binds) => Object.fromEntries(BINDABLE.map(([c]) => [c, [...b[c]]])) as Binds
let binds = copy(DEFAULT_KEYS)
try {
  const kept = JSON.parse(localStorage.getItem(BINDS) ?? 'null') as Partial<Binds> | null
  for (const [c] of BINDABLE) if (Array.isArray(kept?.[c]) && kept[c]!.length === 2 && kept[c]!.every((k) => typeof k === 'string')) binds[c] = [kept[c]![0], kept[c]![1]]
} catch {} // private windows may refuse: then the keys are the usual ones
const heard: (() => void)[] = []
const changed = () => {
  try {
    localStorage.setItem(BINDS, JSON.stringify(binds))
  } catch {}
  for (const tell of heard) tell()
}
/** Either Shift is Shift. */
const plain = (code: string) => (code === 'ShiftRight' ? 'ShiftLeft' : code)
export const getBinds = () => binds
/** Hear of every change to the keys. */
export const onBinds = (tell: () => void) => void heard.push(tell)
/** What this key is for, if anything, and which of the two hands it belongs to (0 arrows, 1 letters). */
export function boundTo(code: string): { control: Bindable; hand: number } | null {
  for (const [control] of BINDABLE) {
    const hand = binds[control].indexOf(plain(code))
    if (hand >= 0) return { control, hand }
  }
  return null
}
/**
 * Give a key to a control. Whatever had that key before loses it. Says why not, if it cannot be done: the game's own keys
 * stay its own, and Ctrl, Alt and the command key belong to the browser.
 */
export function bind(control: Bindable, hand: number, code: string): string | null {
  if (KEPT[code]) return `${keyLabel(code)} is kept for ${KEPT[code]}`
  if (/^(Control|Alt|Meta|OS|Context|Caps|F\d)/.test(code)) return 'That key belongs to the browser'
  const taken = boundTo(code)
  if (taken) binds[taken.control][taken.hand] = ''
  binds[control][hand] = plain(code)
  changed()
  return null
}
export function resetBinds() {
  binds = copy(DEFAULT_KEYS)
  changed()
}
/** A key as it is written on a keyboard. */
export function keyLabel(code: string) {
  if (!code) return ''
  const named: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', Space: 'Space', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: '’', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`' }
  return named[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ')
}
/** The key for a control in the hand that is driving: the letters' one if there is one, or else the other. */
export const keyOf = (control: Bindable, letters = document.body.classList.contains('wasd')) => keyLabel(binds[control][letters ? 1 : 0] || binds[control][letters ? 0 : 1])
const DRIVING = new Set<string>(['left', 'right', 'gas', 'reverse', 'brake', 'drift', 'nitro'])
/** The driving control a key is for. */
const driven = (code: string) => {
  const to = boundTo(code)
  return to && DRIVING.has(to.control) ? { control: to.control as Control, hand: to.hand } : null
}

const pad = () => navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') ?? null
/** Shake the gamepad, or a phone: strength 0 to 1. */
export function rumble(strength: number, ms: number) {
  const p = pad()
  if (p) void p.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(strength, 1), weakMagnitude: Math.min(strength * 0.6, 1) }).catch(() => {})
  else if (strength > 0.35 && document.body.classList.contains('touch')) navigator.vibrate?.(ms / 3)
}

/** racing() says when to claim the keys; at other times the arrows still scroll the page. press() hears gamepad menu buttons. */
export function buildInput(touchArea: HTMLElement, racing: () => boolean, press: (button: 'pause' | 'view') => void) {
  const keys = new Set<string>()
  const fingers = new Map<number, string>()
  onBinds(() => keys.clear()) // a key held while it was given away is let go
  /** Pressed since the last frame, so a tap shorter than a frame still counts. */
  const taps = new Set<string>()

  addEventListener('keydown', (e) => {
    const to = driven(e.code)
    if (!racing() || !to || e.metaKey || e.ctrlKey || e.altKey) return
    // Let Space press a focused button on the menus.
    if (e.code === 'Space' && e.target instanceof HTMLElement && e.target.closest('button, a')) return
    e.preventDefault()
    keys.add(e.code)
    if (!e.repeat) taps.add(to.control)
    if (document.body.classList.contains('touch')) {
      document.body.classList.remove('touch')
      park(false)
    }
    // Which hand steers: the one on the letters leaves the other free, and the keys on screen follow.
    if (to.control === 'left' || to.control === 'right' || to.control === 'gas') document.body.classList.toggle('wasd', to.hand === 1)
    paint()
  })
  addEventListener('keyup', (e) => {
    keys.delete(e.code)
    paint()
  })
  addEventListener('blur', () => {
    keys.clear()
    fingers.clear()
    taps.clear()
    paint()
  })

  // Track fingers rather than buttons, so a thumb can slide from left to right without lifting.
  const paint = () => {
    const held = new Set<string>(fingers.values())
    for (const k of keys) held.add(driven(k)?.control ?? '')
    for (const b of document.querySelectorAll<HTMLElement>('[data-control]')) b.classList.toggle('held', held.has(b.dataset.control!))
  }
  const touch = (e: PointerEvent) => {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-control]')
    if (hit) fingers.set(e.pointerId, hit.dataset.control!)
    else fingers.delete(e.pointerId)
    paint()
  }
  const lift = (e: PointerEvent) => {
    fingers.delete(e.pointerId)
    paint()
  }
  touchArea.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    touch(e)
    if (fingers.has(e.pointerId)) taps.add(fingers.get(e.pointerId)!)
  })
  addEventListener('pointermove', (e) => fingers.has(e.pointerId) && touch(e))
  addEventListener('pointerup', lift)
  addEventListener('pointercancel', lift)
  touchArea.addEventListener('contextmenu', (e) => e.preventDefault())
  // The hands decide: a finger on the road gets the pads and an automatic gas, a driving key takes both away again. On a laptop whose screen
  // can be touched, one tap anywhere used to leave the gas on for good, and the car could not be made to stop, not even in reverse.
  addEventListener('touchstart', (e) => {
    if (racing() && e.target instanceof HTMLCanvasElement) document.body.classList.add('touch')
  }, { passive: true })

  /**
   * A phone's gas is automatic, so a full stop has to be kept: once braked to a standstill it stays there, and Drift and
   * Nitro, no use at that speed, give their places to Reverse and Go.
   */
  let parked = false
  const park = (on: boolean) => {
    if (on !== parked) document.body.classList.toggle('parked', (parked = on))
  }

  const was = { pause: false, view: false }
  return {
    /** Gamepad buttons that aren't for driving; call once a frame. */
    poll() {
      const p = pad()
      if (!p) return
      for (const [name, i] of [['pause', 9], ['view', 3]] as const) {
        const down = !!p.buttons[i]?.pressed
        if (down && !was[name]) press(name)
        was[name] = down
      }
    },
    /** A new drive sets off by itself. */
    go: () => park(false),
    /** speed is the ride's, m/s. */
    read(speed: number): Input {
      const on = new Set<string>([...fingers.values(), ...taps])
      taps.clear()
      for (const k of keys) on.add(driven(k)?.control ?? '')
      const has = (c: Control) => (on.has(c) ? 1 : 0)
      const input: Input = { steer: has('right') - has('left'), throttle: has('gas'), brake: has('brake'), reverse: has('reverse'), drift: on.has('drift'), nitro: on.has('nitro') }
      // On a phone the thumbs have enough to do: the gas is always on, unless you brake or have stopped.
      if (document.body.classList.contains('touch')) {
        if (input.throttle) park(false)
        else if (input.brake && Math.abs(speed) < 0.5) park(true)
        if (!parked && !input.brake) input.throttle = 1
        if (parked && !input.reverse) input.brake = 1
      }
      const p = pad()
      if (p) {
        const b = (i: number) => p.buttons[i]?.value ?? 0
        const x = Math.abs(p.axes[0]) > 0.14 ? Math.sign(p.axes[0]) * ((Math.abs(p.axes[0]) - 0.14) / 0.86) ** 1.4 : 0
        input.steer = Math.min(Math.max(input.steer + x + (b(15) - b(14)), -1), 1)
        input.throttle = Math.max(input.throttle, b(7))
        input.brake = Math.max(input.brake, b(6) > 0.08 ? b(6) : 0)
        input.reverse = Math.max(input.reverse, b(4), b(13))
        input.drift ||= b(2) > 0.5 || b(1) > 0.5 || b(5) > 0.5
        input.nitro ||= b(0) > 0.5
      }
      return input
    },
  }
}
