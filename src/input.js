// Keyboard and mouse, with the OpenGame frame rules: keys never leak to the page,
// held keys are released on blur, and the wheel / arrows / Space never scroll it.

const CONSUMED = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'])
const isControl = (t) => t instanceof Element && !!t.closest('input, select, textarea, button, a[href]')

export class Input {
  constructor(canvas) {
    this.canvas = canvas
    this.keys = new Set()
    this.pressed = new Set()
    this.released = new Set()
    this.mdx = 0
    this.mdy = 0
    this.buttons = 0
    this.clicks = []
    this.locked = false
    this.sens = 1
    this.onLockChange = null
    this.allowTab = false

    addEventListener('keydown', (e) => {
      if (e.target instanceof Element && e.target.matches('textarea, select, input[type=text]')) return
      if (e.key === 'Tab' && this.allowTab) return
      if (CONSUMED.has(e.code)) e.preventDefault()
      if (!e.repeat) { this.keys.add(e.code); this.pressed.add(e.code) }
    }, true)
    addEventListener('keyup', (e) => {
      if (this.keys.has(e.code)) this.released.add(e.code)
      this.keys.delete(e.code)
    }, true)
    const release = () => {
      for (const k of this.keys) this.released.add(k)
      this.keys.clear()
      this.buttons = 0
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
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) {
        // with the cursor free (time stopped), dragging on the view looks around
        if (this.dragLook) { this.dragging = true; canvas.style.cursor = 'grabbing'; e.preventDefault() }
        return
      }
      e.preventDefault()
      this.buttons |= 1 << e.button
      this.clicks.push(e.button)
    })
    addEventListener('mouseup', (e) => {
      this.buttons &= ~(1 << e.button)
      if (this.dragging) { this.dragging = false; canvas.style.cursor = '' }
    })
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas
      this.mdx = this.mdy = 0
      if (!this.locked) release()
      this.onLockChange && this.onLockChange(this.locked)
    })
    document.addEventListener('pointerlockerror', () => {
      this.onLockChange && this.onLockChange(false, true)
    })
  }
  lock() {
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true })
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock() } catch {} })
    } catch {
      try { this.canvas.requestPointerLock() } catch {}
    }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock() }
  down(...codes) { return codes.some((c) => this.keys.has(c)) }
  hit(...codes) { return codes.some((c) => this.pressed.has(c)) }
  up(...codes) { return codes.some((c) => this.released.has(c)) }
  takeMouse() { const r = [this.mdx * this.sens, this.mdy * this.sens * (this.invert ? -1 : 1)]; this.mdx = this.mdy = 0; return r }
  endFrame() { this.pressed.clear(); this.released.clear(); this.clicks.length = 0 }
}
