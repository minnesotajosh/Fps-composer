// Keyboard and mouse, with the OpenGame frame rules: keys never leak to the page while
// playing, held keys are released on blur, and the wheel / arrows / Space never scroll it.
// Mouse buttons are treated as keys named Mouse0..Mouse4 so they can be rebound.
import { keysFor } from './bindings.js'

const CONSUMED = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'])

export class Input {
  constructor(canvas) {
    this.canvas = canvas
    this.keys = new Set()
    this.pressed = new Set()
    this.released = new Set()
    this.mdx = 0
    this.mdy = 0
    this.locked = false
    this.sens = 1
    this.raw = true
    this.onLockChange = null
    this.inGame = false // true while a level is running: game keys are kept from the page
    this.capture = null // set while the settings screen waits for a key to bind

    addEventListener('keydown', (e) => {
      if (this.capture) {
        e.preventDefault(); e.stopPropagation()
        const f = this.capture; this.capture = null
        f(e.code === 'Escape' ? null : e.code)
        return
      }
      if (e.target instanceof Element && e.target.matches('textarea, select, input[type=text]')) return
      if (this.inGame && CONSUMED.has(e.code)) e.preventDefault()
      // a repeat still says the key is down: it restores a hold that was dropped (by losing the
      // pointer lock, say) without counting as a fresh press
      if (!e.repeat) { this.keys.add(e.code); this.pressed.add(e.code) } else this.keys.add(e.code)
    }, true)
    addEventListener('keyup', (e) => {
      if (this.keys.has(e.code)) this.released.add(e.code)
      this.keys.delete(e.code)
    }, true)
    const release = () => {
      for (const k of this.keys) this.released.add(k)
      this.keys.clear()
    }
    addEventListener('blur', release)
    document.addEventListener('visibilitychange', () => { if (document.hidden) release() })
    addEventListener('wheel', (e) => { if (this.locked) e.preventDefault() }, { passive: false })

    this.dragging = false
    document.addEventListener('mousemove', (e) => {
      if (!this.locked && !this.dragging) return
      // ignore the occasional huge spike some browsers emit on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
      this.mdx += e.movementX
      this.mdy += e.movementY
    })
    addEventListener('mousedown', (e) => {
      if (this.capture) {
        e.preventDefault(); e.stopPropagation()
        const f = this.capture; this.capture = null
        f('Mouse' + e.button)
      }
    }, true)
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked && this.dragLook) { this.dragging = true; canvas.style.cursor = 'grabbing'; e.preventDefault() }
    })
    // While the pointer is locked, presses are heard on the window: inside an embedding frame
    // (such as a preview pane) the right button can land somewhere other than the canvas.
    addEventListener('mousedown', (e) => {
      if (!this.locked || this.capture) return
      e.preventDefault()
      const k = 'Mouse' + e.button
      this.keys.add(k); this.pressed.add(k)
    })
    // releases are heard on the window, wherever the button comes up
    addEventListener('mouseup', (e) => {
      const k = 'Mouse' + e.button
      if (this.keys.has(k)) { this.keys.delete(k); this.released.add(k) }
      if (this.dragging) { this.dragging = false; canvas.style.cursor = '' }
    })
    // no page menu on right click anywhere in play (it would steal the aim button)
    addEventListener('contextmenu', (e) => { if (this.locked || this.inGame) e.preventDefault() })
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas
      this.mdx = this.mdy = 0
      // Keys held across the lock change stay held: the director opens by releasing the lock, and
      // a scrub key already down must scrub at once. Mouse buttons may come up outside the
      // window, so they are let go; blur still releases everything.
      if (!this.locked) for (const k of [...this.keys]) if (k.startsWith('Mouse')) { this.keys.delete(k); this.released.add(k) }
      this.onLockChange && this.onLockChange(this.locked)
    })
    document.addEventListener('pointerlockerror', () => {
      this.onLockChange && this.onLockChange(false, true)
    })
  }
  lock() {
    const plain = () => { try { this.canvas.requestPointerLock() } catch {} }
    if (!this.raw) { plain(); return }
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true })
      if (p && p.catch) p.catch(plain)
    } catch { plain() }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock() }
  down(...codes) { return codes.some((c) => this.keys.has(c)) }
  hit(...codes) { return codes.some((c) => this.pressed.has(c)) }
  up(...codes) { return codes.some((c) => this.released.has(c)) }
  // actions, through the current key table
  act(id) { return keysFor(id).some((c) => this.keys.has(c)) }
  actHit(id) { return keysFor(id).some((c) => this.pressed.has(c)) }
  takeMouse() { const r = [this.mdx * this.sens, this.mdy * this.sens * (this.invert ? -1 : 1)]; this.mdx = this.mdy = 0; return r }
  endFrame() { this.pressed.clear(); this.released.clear() }
}
