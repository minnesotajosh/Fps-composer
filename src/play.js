// Live play. The player moves in real time; the world advances only as fast as they move.
// One key stops time and opens the director slider: scrub anywhere from the start of the
// level up to the moment time stopped, then resume from there. Every stop leaves a ghost.
import { Session } from './sim/session.js'
import { ACT, DT, TPS, EYE, finalScore } from './sim/sim.js'
import { pushOut } from './sim/dmath.js'

const SPEED = 4.6
const BASE_TS = 0.035
const MAX_TICKS_PER_FRAME = 6
const LOOK = 0.0022

export class Play {
  constructor(app, level) {
    this.app = app
    this.level = level
    this.session = new Session(level)
    const sp = level.spawn
    this.ctrl = { x: sp.x, z: sp.z, yaw: sp.yaw, pitch: 0, vx: 0, vz: 0 }
    this.mode = 'play' // play | frozen | cleared
    this.ts = BASE_TS
    this.accum = 0
    this.latched = 0
    this.fireWait = 0
    this.actionT = 0
    this.post = { pause: 0, rewind: 0, ff: 0, dead: 0 }
    this.dir = null
    this.ghosts = []
    this.clearT = 0
    this.hintQ = [...(level.hints || [])]
    this.hintT = 0.6
    this.stats = { stops: 0 }
    this.camRoll = 0
    app.renderer.buildLevel(level)
    app.ui.hud.show(level, this.session)
    app.ui.hud.hint(null)
    app.ui.hud.banner(level.name.toUpperCase(), level.blurb)
    this.introT = 2.4
  }

  get state() { return this.session.state }
  get me() { return this.session.player }
  get frozen() { return this.mode === 'frozen' }

  // ---------------- per frame ----------------
  update(dt) {
    const { input, renderer, audio, ui } = this.app
    const [mx, my] = input.takeMouse()

    if (input.hit('Escape')) { this.app.openPause(); return }

    if (this.introT > 0) { this.introT -= dt; if (this.introT <= 0 && this.mode === 'play') ui.hud.banner(null) }
    if (this.hintQ.length) {
      this.hintT -= dt
      if (this.hintT <= 0) { ui.hud.hint(this.hintQ.shift()); this.hintT = 6 }
    } else if (this.hintT > -999) {
      this.hintT -= dt
      if (this.hintT < -0.1) { ui.hud.hint(null); this.hintT = -1000 }
    }

    if (this.mode === 'play' || this.mode === 'frozen') {
      this.ctrl.yaw -= mx * LOOK
      this.ctrl.pitch = Math.max(-1.45, Math.min(1.45, this.ctrl.pitch - my * LOOK))
      renderer.vm.swayX = Math.max(-0.04, Math.min(0.04, renderer.vm.swayX - mx * 0.00012))
      renderer.vm.swayY = Math.max(-0.04, Math.min(0.04, renderer.vm.swayY + my * 0.00012))
    }

    if (this.mode === 'play') this.updateLive(dt, mx, my)
    else if (this.mode === 'frozen') this.updateFrozen(dt)
    else if (this.mode === 'cleared') {
      this.clearT += dt
      if (this.clearT > 1.6) { this.finish(); return }
    }

    const back = this.dir ? this.dir.stopTick - this.dir.cursor : 0
    const k = 1 - Math.exp(-dt * 10)
    this.post.pause += ((this.frozen ? 1 : 0) - this.post.pause) * k
    this.post.rewind += ((this.frozen && back > 0 ? Math.min(0.6, 0.25 + back / 240) : 0) - this.post.rewind) * k
    this.post.dead += ((this.frozen && this.dir.dead && back < 4 ? 1 : 0) - this.post.dead) * k

    const worldDt = this.frozen ? 0 : this.mode === 'cleared' ? dt * 0.25 : dt * this.ts
    renderer.updateFx(worldDt, dt)
    audio.setFlow(this.frozen ? 0 : this.ts, 1, this.frozen ? 'pause' : this.mode)

    // draw: while frozen, the world is shown at the slider's moment
    const shown = this.frozen ? this.dir.view : this.state
    const alpha = this.frozen ? 1 : Math.min(1, this.accum / DT)
    renderer.setGhosts(this.ghosts)
    renderer.sync(shown, alpha, { predict: this.frozen })
    const moving = Math.hypot(this.ctrl.vx, this.ctrl.vz) > 0.5 && this.mode === 'play'
    const bob = moving ? Math.sin(renderer.vm.bob) * 0.03 : 0
    const strafe = -(this.ctrl.vx * Math.cos(this.ctrl.yaw) - this.ctrl.vz * Math.sin(this.ctrl.yaw)) / SPEED
    this.camRoll += (strafe * 0.02 - this.camRoll) * k
    renderer.setCamera(this.ctrl.x, EYE + bob - this.post.dead, this.ctrl.z, this.ctrl.yaw, this.ctrl.pitch, this.camRoll + this.post.dead * 0.4)
    const meShown = shown.actors.find((a) => a.kind === 'player')
    const deadNow = this.post.dead > 0.5
    const held = meShown && meShown.weapon ? meShown.weapon.type : null
    renderer.updateViewModel(dt, held, moving, !deadNow)
    renderer.render(this.post, !deadNow)
    ui.hud.update(this, shown)
    if (this.frozen) ui.director.update(this)
  }

  updateLive(dt, mx, my) {
    const { input, audio } = this.app
    const c = this.ctrl

    if (input.hit('KeyQ', 'Space')) { this.freeze(false); return }

    for (const b of input.clicks) {
      if (b === 0) this.latched |= ACT.FIRE
      if (b === 2) this.latched |= ACT.THROW
    }
    if (input.hit('KeyE')) this.latched |= ACT.PICK
    if (input.hit('KeyG')) this.latched |= ACT.THROW
    if (this.latched) this.actionT = 0.14

    let fw = 0, st = 0
    if (input.down('KeyW', 'ArrowUp')) fw += 1
    if (input.down('KeyS', 'ArrowDown')) fw -= 1
    if (input.down('KeyD', 'ArrowRight')) st += 1
    if (input.down('KeyA', 'ArrowLeft')) st -= 1

    // movement in real time
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw)
    let wx = -sy * fw + cy * st, wz = -cy * fw - sy * st
    const wl = Math.hypot(wx, wz)
    if (wl > 0) { wx /= wl; wz /= wl }
    const acc = 1 - Math.exp(-dt * 14)
    c.vx += (wx * SPEED - c.vx) * acc
    c.vz += (wz * SPEED - c.vz) * acc
    let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt
    ;[nx, nz] = pushOut(this.level.walls, nx, nz, 0.32)
    const [w, d] = this.level.size
    c.x = Math.max(-w / 2 + 0.3, Math.min(w / 2 - 0.3, nx))
    c.z = Math.max(-d / 2 + 0.3, Math.min(d / 2 - 0.3, nz))

    // time flows with motion, a little with looking, briefly with every action
    this.actionT = Math.max(0, this.actionT - dt)
    const moveK = Math.min(1, Math.hypot(c.vx, c.vz) / SPEED)
    const lookK = Math.min(0.25, Math.hypot(mx, my) * 0.004)
    const target = Math.max(BASE_TS, moveK, lookK, this.actionT > 0 ? 0.9 : 0)
    this.ts += (target - this.ts) * (1 - Math.exp(-dt * (target > this.ts ? 16 : 7)))

    this.accum += dt * this.ts
    let n = 0
    while (this.accum >= DT && n < MAX_TICKS_PER_FRAME) {
      this.accum -= DT
      n++
      let act = this.latched
      let keep = 0
      // a shot waits (briefly) for the weapon to be ready instead of being lost
      const me = this.me
      if (act & ACT.FIRE && me && me.weapon && me.weapon.ammo > 0 && me.cd > 1 && this.fireWait < 0.4) {
        act &= ~ACT.FIRE
        keep = ACT.FIRE
        this.fireWait += DT
      } else this.fireWait = 0
      this.latched = keep
      this.session.advance(c.x, c.z, c.yaw, c.pitch, act, (ev) => this.onEvent(ev))
      if (this.state.playerDead) { this.die(); break }
      if (this.state.cleared) { this.clear(); break }
    }
    if (n === MAX_TICKS_PER_FRAME) this.accum = Math.min(this.accum, DT)
  }

  // ---------------- stopping time ----------------
  freeze(dead) {
    const s = this.state
    const me = this.me
    this.dir = { stopTick: s.tick, cursor: s.tick, view: s, dead, stopX: this.ctrl.x, stopZ: this.ctrl.z, stopYaw: this.ctrl.yaw, stopPitch: this.ctrl.pitch }
    if (!dead) {
      this.ghosts.push({ tick: s.tick, x: this.ctrl.x, z: this.ctrl.z, yaw: this.ctrl.yaw, pitch: this.ctrl.pitch, w: me && me.weapon ? me.weapon.type : null })
      if (this.ghosts.length > 24) this.ghosts.shift()
      this.stats.stops++
      if (this.ghosts.length >= 5) this.app.unlock('ghosts')
      this.app.audio.freeze(true)
    }
    this.mode = 'frozen'
    this.ctrl.vx = this.ctrl.vz = 0
    this.latched = 0
    this.ts = 0
    this.accum = 0
    this.app.ui.hud.toast(null)
    this.app.enterDirector()
  }

  // Move the slider. The view jumps to that moment, seen from where you stood then.
  setCursor(t) {
    const d = this.dir
    if (!d) return
    t = Math.max(0, Math.min(d.stopTick, Math.round(t)))
    if (t === d.cursor) return
    d.cursor = t
    d.view = t === d.stopTick ? this.state : this.session.stateAt(t)
    if (t === d.stopTick && !d.dead) {
      this.ctrl.x = d.stopX; this.ctrl.z = d.stopZ; this.ctrl.yaw = d.stopYaw; this.ctrl.pitch = d.stopPitch
    } else {
      const p = d.view.actors.find((a) => a.kind === 'player')
      if (p) { this.ctrl.x = p.x; this.ctrl.z = p.z; this.ctrl.yaw = p.yaw; this.ctrl.pitch = p.pitch }
      if (t === 0) { this.ctrl.yaw = this.level.spawn.yaw; this.ctrl.pitch = 0 }
    }
    this.app.renderer.shards.length = 0
    this.app.audio.tick()
  }

  updateFrozen(dt) {
    const { input } = this.app
    const d = this.dir
    const big = input.down('ShiftLeft', 'ShiftRight') ? 60 : 6
    if (input.hit('ArrowLeft', 'KeyA', 'Comma')) this.setCursor(d.cursor - big)
    if (input.hit('ArrowRight', 'KeyD', 'Period')) this.setCursor(d.cursor + big)
    if (input.hit('Home')) this.setCursor(0)
    if (input.hit('End')) this.setCursor(d.stopTick)
  }

  // What resuming at the cursor would do: 'resume', 'rewind', or a reason it cannot.
  resumePlan() {
    const d = this.dir
    if (!d) return { ok: false }
    const back = d.stopTick - d.cursor
    const charges = this.session.charges
    if (d.dead) {
      if (charges <= 0) return { ok: false, why: 'Out of rewinds. Retry the level.' }
      if (back < 6) return { ok: false, why: 'Drag the slider back to before you died.' }
      return { ok: true, rewind: true }
    }
    if (back <= 0) return { ok: true, rewind: false }
    if (charges <= 0) return { ok: true, rewind: false, snap: true }
    return { ok: true, rewind: true }
  }

  resume() {
    const d = this.dir
    const plan = this.resumePlan()
    if (!plan.ok) { this.app.ui.director.flash(plan.why); return false }
    this.app.ui.hud.banner(null)
    if (plan.snap) this.setCursor(d.stopTick)
    if (plan.rewind) {
      this.session.rewindTo(d.cursor, false)
      this.app.platform.track('rewind', { level: this.level.id, step: d.stopTick - d.cursor })
      this.app.renderer.fx.flash = 0.5
      this.app.audio.rewindJump()
    } else this.app.audio.freeze(false)
    const p = this.me
    if (plan.rewind || d.dead) { this.ctrl.x = p.x; this.ctrl.z = p.z }
    this.ctrl.vx = this.ctrl.vz = 0
    this.accum = 0
    this.ts = BASE_TS
    this.mode = 'play'
    this.dir = null
    this.app.ui.director.hide()
    return true
  }

  onEvent(ev) {
    const { renderer, audio, ui } = this.app
    renderer.onEvent(ev, this.state)
    const me = this.me
    const pan = (x, z) => {
      const dx = x - this.ctrl.x, dz = z - this.ctrl.z
      const right = dx * Math.cos(this.ctrl.yaw) - dz * Math.sin(this.ctrl.yaw)
      return Math.max(-1, Math.min(1, right / (Math.hypot(dx, dz) + 1)))
    }
    switch (ev.t) {
      case 'shot': {
        const mine = me && ev.src === me.id
        audio.shot(ev.w, mine, this.ts, mine ? 0 : pan(ev.x, ev.z))
        if (mine) { renderer.vm.kick = ev.w === 'shotgun' ? 1.6 : 1; renderer.fx.shake = Math.max(renderer.fx.shake, ev.w === 'shotgun' ? 0.25 : 0.1) }
        break
      }
      case 'kill': audio.shatter(this.ts, pan(ev.x, ev.z)); break
      case 'points':
        ui.hud.popup(ev, renderer)
        if (ev.combo > 1 && ev.kind !== 'PARRY') audio.combo(ev.combo)
        if (ev.kind === 'PARRY') { audio.parry(); this.app.unlock('parry') }
        if (ev.kind === 'CROSSFIRE') this.app.unlock('crossfire')
        if (ev.mult >= 5) this.app.unlock('combo5')
        break
      case 'punch': if (me && ev.id === me.id) { renderer.vm.punch = 1; ev.hit ? audio.punch() : audio.whoosh() } break
      case 'throw': if (me && ev.id === me.id) { renderer.vm.throwT = 1; audio.whoosh() } break
      case 'pickup': if (me && ev.id === me.id) { renderer.vm.pick = 1; audio.pickup() } break
      case 'dry': if (me && ev.id === me.id) audio.dry(); break
      case 'clank': audio.clank(); break
      case 'windup': {
        const e = this.state.enemies.find((x) => x.id === ev.id)
        if (e) audio.windup(e.type === 'sniper')
        break
      }
      case 'swing': audio.swing(); break
    }
  }

  die() {
    this.app.audio.death()
    this.app.renderer.fx.hit = 1
    const left = this.session.charges
    this.app.ui.hud.banner(left > 0 ? 'TIMELINE COLLAPSED' : 'OUT OF TIME', left > 0 ? 'Drag the slider back, then resume' : 'No rewinds left')
    this.app.platform.track('player_died', { level: this.level.id, step: this.state.tick })
    this.freeze(true)
  }

  clear() {
    this.mode = 'cleared'
    this.ts = 0.25
    this.app.audio.clear()
    this.app.ui.hud.banner('CLEARED', `${(this.state.clearTick / TPS).toFixed(2)}s`)
  }

  finish() {
    const res = finalScore(this.level, this.state, this.session.chargesUsed)
    this.app.finishLevel(this.level, this.session, res, this.ghosts)
  }
}
