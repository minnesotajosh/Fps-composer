// Live play: the player moves in real time, the world advances only as fast as they move.
import { Session } from './sim/session.js'
import { ACT, DT, TPS, EYE, finalScore } from './sim/sim.js'
import { pushOut } from './sim/dmath.js'

const SPEED = 4.6
const BASE_TS = 0.035
const MAX_TICKS_PER_FRAME = 6

export class Play {
  constructor(app, level) {
    this.app = app
    this.level = level
    this.session = new Session(level)
    const sp = level.spawn
    this.ctrl = { x: sp.x, z: sp.z, yaw: sp.yaw, pitch: 0, vx: 0, vz: 0 }
    this.mode = 'play'
    this.ts = BASE_TS
    this.accum = 0
    this.latched = 0
    this.fireWait = 0
    this.actionT = 0
    this.post = { pause: 0, rewind: 0, ff: 0, dead: 0 }
    this.rewind = null
    this.clearT = 0
    this.hintQ = [...(level.hints || [])]
    this.hintT = 0.6
    this.stats = { pauses: 0, ffTicks: 0 }
    this.ffHeld = false
    this.camRoll = 0
    app.renderer.buildLevel(level)
    app.ui.hud.show(level, this.session)
    app.ui.hud.hint(null)
    app.ui.hud.banner(level.name.toUpperCase(), level.blurb)
    this.introT = 2.4
  }

  get state() { return this.session.state }
  get me() { return this.session.player }

  // ---------------- per frame ----------------
  update(dt) {
    const { input, renderer, audio, ui } = this.app
    const [mx, my] = input.takeMouse()

    if (input.hit('Escape')) { this.app.openPause(); return }

    if (this.introT > 0) { this.introT -= dt; if (this.introT <= 0 && this.mode === 'play') ui.hud.banner(null) }
    // hints, on the wall clock
    if (this.hintQ.length && this.mode !== 'rewind') {
      this.hintT -= dt
      if (this.hintT <= 0) { ui.hud.hint(this.hintQ.shift()); this.hintT = 6 }
    } else if (!this.hintQ.length && this.hintT > -999) {
      this.hintT -= dt
      if (this.hintT < -0.1) { ui.hud.hint(null); this.hintT = -1000 }
    }

    // rewind: hold R from play, pause or death
    const wantRewind = input.down('KeyR')
    if (this.mode === 'rewind') {
      if (!wantRewind) this.endRewind()
      else this.updateRewind(dt)
    } else if (input.hit('KeyR') && this.mode !== 'cleared') {
      if (this.session.charges <= 0) { ui.hud.flashCharges(); audio.dry() }
      else if (this.state.tick > 0) this.startRewind()
    }

    if (this.mode === 'play' || this.mode === 'pause') {
      this.ctrl.yaw -= mx * 0.0022
      this.ctrl.pitch = Math.max(-1.45, Math.min(1.45, this.ctrl.pitch - my * 0.0022))
      renderer.vm.swayX = Math.max(-0.04, Math.min(0.04, renderer.vm.swayX - mx * 0.00012))
      renderer.vm.swayY = Math.max(-0.04, Math.min(0.04, renderer.vm.swayY + my * 0.00012))
    }

    if (this.mode === 'play' || this.mode === 'pause') this.updateLive(dt, mx, my)
    else if (this.mode === 'dead') {
      if (input.hit('Enter') && this.session.charges <= 0) this.app.startLevel(this.level)
      this.ts = 0
    } else if (this.mode === 'cleared') {
      this.clearT += dt
      if (this.clearT > 1.6) { this.finish(); return }
    }

    // post-process blends
    const k = 1 - Math.exp(-dt * 10)
    this.post.pause += ((this.mode === 'pause' ? 1 : 0) - this.post.pause) * k
    this.post.rewind += ((this.mode === 'rewind' ? 1 : 0) - this.post.rewind) * k
    this.post.ff += ((this.ffHeld && this.mode === 'play' ? 1 : 0) - this.post.ff) * k
    this.post.dead += ((this.mode === 'dead' ? 1 : 0) - this.post.dead) * k

    // world-time effects
    const worldDt = this.mode === 'rewind' ? 0 : this.mode === 'cleared' ? dt * 0.25 : dt * this.ts
    renderer.updateFx(worldDt, dt)
    audio.setFlow(this.mode === 'pause' ? 0 : this.ts, 1, this.mode)

    // draw
    const shown = this.mode === 'rewind' ? this.rewind.view : this.state
    const alpha = this.mode === 'rewind' ? 1 : Math.min(1, this.accum / DT)
    renderer.sync(shown, alpha, { predict: this.mode === 'pause' })
    let cx = this.ctrl.x, cz = this.ctrl.z, cyaw = this.ctrl.yaw, cpitch = this.ctrl.pitch
    if (this.mode === 'rewind') {
      const p = shown.actors.find((a) => a.kind === 'player')
      if (p) { cx = p.x; cz = p.z; cyaw = p.yaw; cpitch = p.pitch }
    }
    const moving = Math.hypot(this.ctrl.vx, this.ctrl.vz) > 0.5 && this.mode === 'play'
    const bob = moving ? Math.sin(renderer.vm.bob) * 0.03 : 0
    const strafe = -(this.ctrl.vx * Math.cos(this.ctrl.yaw) - this.ctrl.vz * Math.sin(this.ctrl.yaw)) / SPEED
    this.camRoll += (strafe * 0.02 - this.camRoll) * k
    const deadDrop = this.post.dead * 1.0
    renderer.setCamera(cx, EYE + bob - deadDrop, cz, cyaw, cpitch, this.camRoll + this.post.dead * 0.4)
    const meShown = shown.actors.find((a) => a.kind === 'player')
    const held = meShown && meShown.weapon ? meShown.weapon.type : null
    renderer.updateViewModel(dt, held, moving, this.mode !== 'dead')
    renderer.render(this.post, this.mode !== 'dead')
    ui.hud.update(this, shown)
  }

  updateLive(dt, mx, my) {
    const { input, audio } = this.app
    const c = this.ctrl

    if (input.hit('KeyQ', 'Space')) {
      if (this.mode === 'pause') this.resume()
      else { this.mode = 'pause'; this.stats.pauses++; audio.freeze(true); this.app.ui.hud.toast('TIME FROZEN') }
    }

    // actions are latched until the next tick runs
    for (const b of input.clicks) {
      if (b === 0) this.latched |= ACT.FIRE
      if (b === 2) this.latched |= ACT.THROW
    }
    if (input.hit('KeyE')) this.latched |= ACT.PICK
    if (input.hit('KeyG')) this.latched |= ACT.THROW
    if (this.latched) {
      this.actionT = 0.14
      if (this.mode === 'pause') this.resume()
    }

    let fw = 0, st = 0
    if (input.down('KeyW', 'ArrowUp')) fw += 1
    if (input.down('KeyS', 'ArrowDown')) fw -= 1
    if (input.down('KeyD', 'ArrowRight')) st += 1
    if (input.down('KeyA', 'ArrowLeft')) st -= 1
    if ((fw || st) && this.mode === 'pause') this.resume()

    const ff = input.down('KeyF', 'ShiftLeft', 'ShiftRight') && this.mode === 'play'
    if (ff && !this.ffHeld) audio.ffStart()
    this.ffHeld = ff

    if (this.mode === 'pause') {
      c.vx = c.vz = 0
      this.ts = 0
      return
    }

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
    nx = Math.max(-w / 2 + 0.3, Math.min(w / 2 - 0.3, nx))
    nz = Math.max(-d / 2 + 0.3, Math.min(d / 2 - 0.3, nz))
    c.x = nx; c.z = nz

    // time flows with motion, a little with looking, briefly with every action
    this.actionT = Math.max(0, this.actionT - dt)
    const moveK = Math.min(1, Math.hypot(c.vx, c.vz) / SPEED)
    const lookK = Math.min(0.25, Math.hypot(mx, my) * 0.004)
    let target = Math.max(BASE_TS, moveK, lookK, this.actionT > 0 ? 0.9 : 0)
    if (ff) target = 2
    const rate = target > this.ts ? 16 : 7
    this.ts += (target - this.ts) * (1 - Math.exp(-dt * rate))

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
      if (ff) { act |= ACT.FF; this.stats.ffTicks++ }
      this.session.advance(c.x, c.z, c.yaw, c.pitch, act, (ev) => this.onEvent(ev))
      if (this.state.playerDead) { this.die(); break }
      if (this.state.cleared) { this.clear(); break }
    }
    if (n === MAX_TICKS_PER_FRAME) this.accum = Math.min(this.accum, DT)
  }

  resume() {
    if (this.mode !== 'pause') return
    this.mode = 'play'
    this.app.audio.freeze(false)
    this.app.ui.hud.toast(null)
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
        if (ev.kind === 'ECHO') this.app.unlock('echo_kill')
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
      case 'actorDie': if (ev.kind === 'echo') audio.shatter(this.ts, pan(ev.x, ev.z)); break
      case 'echoSpawn': audio.echo(); break
    }
  }

  die() {
    this.mode = 'dead'
    this.ts = 0
    this.accum = 0
    this.app.audio.death()
    this.app.renderer.fx.hit = 1
    const left = this.session.charges
    this.app.ui.hud.banner(left > 0 ? 'TIMELINE COLLAPSED' : 'OUT OF TIME', left > 0 ? `Hold R to rewind  ·  ${left} charge${left > 1 ? 's' : ''} left` : 'Press Enter to try again')
    this.app.platform.track('player_died', { level: this.level.id, step: this.state.tick })
  }

  clear() {
    this.mode = 'cleared'
    this.ts = 0.25
    this.app.audio.clear()
    this.app.ui.hud.banner('CLEARED', `${(this.state.clearTick / TPS).toFixed(2)}s`)
  }

  startRewind() {
    this.rewind = { origin: this.state.tick, cursor: this.state.tick, held: 0, view: this.state, prevMode: this.mode }
    this.mode = 'rewind'
    this.app.audio.rewindStart()
    this.app.ui.hud.banner(null)
    this.app.ui.hud.toast('REWINDING  ·  release R to resume')
    this.app.renderer.shards.length = 0
  }
  updateRewind(dt) {
    const r = this.rewind
    r.held += dt
    const speed = Math.min(600, 75 + r.held * r.held * 180)
    r.cursor = Math.max(0, r.cursor - speed * dt)
    r.view = this.session.stateAt(Math.round(r.cursor))
    this.app.audio.rewindRate(speed)
  }
  endRewind() {
    const r = this.rewind
    const target = Math.round(r.cursor)
    this.app.audio.rewindStop()
    this.app.ui.hud.toast(null)
    if (r.origin - target < 6) {
      this.mode = r.prevMode === 'dead' ? 'dead' : 'play'
      if (this.mode === 'dead') this.die()
      this.rewind = null
      return
    }
    const echo = this.session.rewindTo(target)
    const p = this.me
    this.ctrl.x = p.x; this.ctrl.z = p.z; this.ctrl.yaw = p.yaw; this.ctrl.pitch = p.pitch
    if (target === 0) { this.ctrl.yaw = this.level.spawn.yaw; this.ctrl.pitch = 0 }
    this.ctrl.vx = this.ctrl.vz = 0
    this.accum = 0
    this.ts = BASE_TS
    this.mode = 'pause'
    this.app.renderer.fx.flash = 0.6
    this.app.ui.hud.toast(echo ? 'ECHO CREATED  ·  move to resume' : 'move to resume')
    this.app.platform.track('rewind', { level: this.level.id, step: r.origin - target })
    this.rewind = null
  }

  finish() {
    const s = this.state
    const res = finalScore(this.level, s, this.session.chargesUsed)
    this.app.finishLevel(this.level, this.session, res)
  }
}
