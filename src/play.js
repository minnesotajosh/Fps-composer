// Live play. The world runs in real time; aiming down the sight gives a couple of seconds of
// bullet time while its meter lasts, and the player slows less than the world does. One key
// stops time and opens the director slider: scrub anywhere from the start of the level up to
// the moment time stopped, then resume from there, as often as you like. Every stop leaves a
// ghost. Time speed moves on a spring, so every change of pace is elastic.
import { Session } from './sim/session.js'
import { ACT, DT, TPS, EYE, EYE_LOW, GRAV, WEAPONS, HP_MAX, finalScore } from './sim/sim.js'
import { pushOutAbove, groundAt } from './sim/dmath.js'
import { Tutorial } from './tutorial.js'
import { starsFor } from './sim/levels.js'
import { keyFor } from './bindings.js'

const SPEED = 5.3
const STRAFE = 5.9 // sideways is quicker than forward, for dodging
const SPRINT = 7.6
const CROUCH = 2.4
const SLIDE_V = 9.6
const SLIDE_TURN = 3.2 // radians per second a slide can carve
const SLIDE_BRAKE = 4.5 // how hard pulling back slows a slide
const JUMP_V = 6.2
const RAIL_V = 8.5
const RAIL_MAX = 12 // pushing along a rail builds speed up to this
const RAIL_ACC = 6 // m/s² pushing with your motion
const RAIL_BRAKE = 13 // m/s² pushing against it
const RAIL_DRAG = 0.02 // the faintest friction when coasting
const STEP = 0.35
const BT_TS = 0.14 // the world's speed in bullet time
const BT_SELF = 0.45 // the player's own speed in bullet time
const BT_MIN = 120 // meter needed to switch it on
const SCOPE_BT = 2 // real seconds of bullet time per press of aim
const WAKE_BT = 0.45 // real seconds of slow motion after leaving the director
const DYING = 1.1 // real seconds of slow motion between a fatal hit and the director
const STOPPING = 0.45 // most real seconds the world takes to wind down before it stops
const SCRUB_V0 = 10 // ticks per second when a scrub key is first held
const SCRUB_A = 40 // then it gathers speed
const SCRUB_J = 150
const SCRUB_MAX = 720 // twelve seconds of timeline per second
const TS_K = 70 // time spring stiffness
const TS_C = 10 // and damping: a little under critical, so it overshoots and settles
const MAX_TICKS_PER_FRAME = 6
const LOOK = 0.0022

export class Play {
  constructor(app, level) {
    this.app = app
    this.level = level
    this.session = new Session(level)
    const sp = level.spawn
    this.ctrl = { x: sp.x, z: sp.z, y: 0, yaw: sp.yaw, pitch: 0, vx: 0, vz: 0, vy: 0, grounded: true, low: false, slideT: 0, eye: EYE, rail: null, railCd: 0, sprint: false }
    this.aim = 0
    this.rec = { x: sp.x, z: sp.z, y: sp.y || 0 }
    if (sp.rail != null) {
      // some levels start you riding a rail
      const r = level.rails[sp.rail]
      const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0)
      const t = ((sp.x - r.x0) * (r.x1 - r.x0) + (sp.z - r.z0) * (r.z1 - r.z0)) / (len * len)
      const fwd = (-Math.sin(sp.yaw) * (r.x1 - r.x0) - Math.cos(sp.yaw) * (r.z1 - r.z0)) / len
      Object.assign(this.ctrl, { y: r.y, grounded: false, rail: { r, t, dir: fwd >= 0 ? 1 : -1, len, speed: RAIL_V } })
    }
    this.tutorial = null
    this.mode = 'play' // play | frozen | cleared
    this.ts = 1
    this.tsV = 0
    this.slow = false
    this.scopeT = 0
    this.wakeT = 0
    this.stopT = -1 // >= 0 while time winds down to a stop
    this.dyingT = -1 // >= 0 between a fatal hit and the director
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
    if (level.tutorial) this.tutorial = new Tutorial(this)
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
      if (this.hintT <= 0) { ui.hud.hint(this.hintQ.shift().replace(/\{(\w+)\}/g, (_, id) => keyFor(id))); this.hintT = 6 }
    } else if (this.hintT > -999) {
      this.hintT -= dt
      if (this.hintT < -0.1) { ui.hud.hint(null); this.hintT = -1000 }
    }

    if (this.mode === 'play' || this.mode === 'frozen') {
      // scopes that zoom further turn slower, so the aim stays steady at any magnification
      const zr = (1 - renderer.zoomAmt * this.aim) / (1 - 0.3 * this.aim)
      const look = LOOK * (1 + ((this.app.save.settings.adsSens ?? 0.6) - 1) * this.aim) * zr
      this.ctrl.yaw -= mx * look
      this.ctrl.pitch = Math.max(-1.45, Math.min(1.45, this.ctrl.pitch - my * look))
      renderer.vm.swayX = Math.max(-0.04, Math.min(0.04, renderer.vm.swayX - mx * 0.00012))
      renderer.vm.swayY = Math.max(-0.04, Math.min(0.04, renderer.vm.swayY + my * 0.00012))
    }

    if (this.mode === 'play') this.updateLive(dt, mx, my)
    else if (this.mode === 'frozen') this.updateFrozen(dt)
    else if (this.mode === 'cleared') {
      this.clearT += dt
      if (!this.clearChoice) { if (this.clearT > 1.6) { this.finish(); return } }
      else if (input.actHit('stop')) { ui.hud.banner('REWIND FOR MORE', 'Drag the slider back, then resume'); this.freeze(false) } // back into the director
      else if (this.clearT > 0.6 && (input.hit('Enter') || input.actHit('fire') || input.actHit('interact'))) { this.finish(); return }
    }

    if (this.tutorial) this.tutorial.update(dt)
    const back = this.dir ? this.dir.stopTick - this.dir.cursor : 0
    const k = 1 - Math.exp(-dt * 10)
    const slowK = this.mode === 'play' ? Math.max(0, Math.min(1.2, (1 - this.ts) / (1 - BT_TS))) : 0
    this.post.pause += ((this.frozen ? 1 : slowK * 0.4) - this.post.pause) * k
    this.post.rewind += ((this.frozen && back > 0 ? Math.min(0.6, 0.25 + back / 240) : 0) - this.post.rewind) * k
    this.post.dead += (((this.frozen && this.dir.dead && back < 4) || this.dyingT >= 0 ? 1 : 0) - this.post.dead) * (this.dyingT >= 0 ? 1 - Math.exp(-dt * 4) : k)

    const worldDt = this.frozen ? 0 : this.mode === 'cleared' ? dt * 0.25 : dt * this.ts
    renderer.updateFx(worldDt, dt)
    audio.setFlow(this.frozen ? 0 : this.ts, 1, this.frozen ? 'pause' : this.mode)

    // draw: while frozen, the world is shown at the slider's moment
    const shown = this.frozen ? this.dir.view : this.state
    const alpha = this.frozen ? this.dir.alpha ?? 1 : Math.min(1, this.accum / DT)
    renderer.setGhosts(this.ghosts)
    renderer.sync(shown, alpha, { predict: this.frozen })
    const moving = Math.hypot(this.ctrl.vx, this.ctrl.vz) > 0.5 && this.mode === 'play'
    const bob = moving ? Math.sin(renderer.vm.bob) * 0.03 : 0
    const strafe = -(this.ctrl.vx * Math.cos(this.ctrl.yaw) - this.ctrl.vz * Math.sin(this.ctrl.yaw)) / SPEED
    this.camRoll += (strafe * 0.02 - this.camRoll) * k
    const aimOn = this.mode === 'play' && this.app.input.act('aim')
    this.aim += ((aimOn ? 1 : 0) - this.aim) * (1 - Math.exp(-dt * 14))
    renderer.zoom = this.aim
    const slideRoll = this.ctrl.slideT > 0 ? 0.06 : 0
    renderer.setCamera(this.ctrl.x, this.ctrl.y + this.ctrl.eye + bob * (this.ctrl.grounded ? 1 : 0) - this.post.dead, this.ctrl.z, this.ctrl.yaw, this.ctrl.pitch, this.camRoll + slideRoll + this.post.dead * 0.4)
    const meShown = shown.actors.find((a) => a.kind === 'player')
    const deadNow = this.post.dead > 0.5
    // a boomerang in flight leaves the hand empty
    const held = meShown && meShown.weapon && !meShown.weapon.out ? meShown.weapon.type : null
    renderer.zoomAmt = held ? WEAPONS[held].zoom : 0.3
    renderer.lowHp = meShown && meShown.alive ? Math.max(0, 1 - meShown.hp / HP_MAX - 0.25) / 0.75 : 0
    // the sniper rifle's scope fills the view once it is up to the eye
    const scoped = held === 'rifle' && this.aim > 0.8 && !this.frozen
    ui.hud.scope(scoped ? 'sniper' : held === 'ar' && this.aim > 0.7 && !this.frozen ? 'dot' : null)
    // 0..1 through a reload (0 when not reloading)
    renderer.vm.reloadK = meShown && meShown.weapon && meShown.weapon.rl > 0 ? 1 - meShown.weapon.rl / WEAPONS[meShown.weapon.type].reload : 0
    renderer.updateViewModel(dt, held, moving, !deadNow && !scoped)
    renderer.render(this.post, !deadNow)
    ui.hud.update(this, shown)
    if (this.frozen) ui.director.update(this)
  }

  updateLive(dt, mx, my) {
    const { input } = this.app
    const c = this.ctrl

    // after a fatal hit the world plays on in slow motion for a moment, then the director opens
    if (this.dyingT >= 0) {
      this.dyingT -= dt
      this.springTime(dt, BT_TS * 0.6)
      if (this.dyingT < 0) { this.freeze(true); return }
      this.runTicks(dt, true)
      return
    }
    // the stop key winds time down elastically, then stops it
    if (this.stopT < 0 && input.actHit('stop')) { this.stopT = 0; this.app.audio.freeze(true) }
    if (this.stopT >= 0) {
      this.stopT += dt
      if (this.stopT > STOPPING || (this.stopT > 0.1 && this.ts < 0.03)) { this.stopT = -1; this.freeze(false, true); return }
    }

    if (input.actHit('fire')) { this.latched |= ACT.FIRE; this.app.ui.hud.recoil() }
    if (input.actHit('throw')) this.latched |= ACT.THROW
    if (input.actHit('interact')) this.latched |= ACT.PICK
    if (input.actHit('kick')) this.latched |= ACT.KICK
    if (input.actHit('reload')) this.latched |= ACT.RELOAD

    // bullet time: each press of aim gives a couple of seconds of it, while aim is held and the
    // meter lasts; aiming with an empty meter just aims
    if (input.actHit('aim') && !this.slow && this.state.bt >= BT_MIN) { this.setSlow(true); this.scopeT = SCOPE_BT }
    if (this.slow) {
      this.scopeT -= dt
      if (!input.act('aim') || this.scopeT <= 0 || this.state.bt <= 0) this.setSlow(false)
    }
    if (this.wakeT > 0) this.wakeT -= dt

    let fw = 0, st = 0
    if (input.act('forward')) fw += 1
    if (input.act('back')) fw -= 1
    if (input.act('right')) st += 1
    if (input.act('left')) st -= 1
    // in bullet time the world slows a lot and you slow a little, so you are fast within it
    this.springTime(dt, this.stopT >= 0 ? 0 : this.slow || this.wakeT > 0 ? BT_TS : 1)
    const self = 1 - (1 - BT_SELF) * Math.min(1, Math.max(0, (1 - this.ts) / (1 - BT_TS)))
    this.move(dt * self, fw, st, input.actHit('jump'), input.actHit('crouch'), input.act('crouch'), input.act('sprint'))
    this.runTicks(dt, false)
  }

  // Time speed follows its target on a slightly underdamped spring: it overshoots a little
  // (briefly faster than real time on the way out of bullet time) and settles.
  springTime(dt, target) {
    const n = Math.ceil(dt / 0.008)
    const h = dt / n
    for (let i = 0; i < n; i++) {
      this.tsV += (TS_K * (target - this.ts) - TS_C * this.tsV) * h
      this.ts += this.tsV * h
    }
    if (this.ts < 0.012) { this.ts = 0.012; if (this.tsV < 0) this.tsV = 0 }
    if (this.ts > 1.15) { this.ts = 1.15; if (this.tsV > 0) this.tsV = 0 }
  }

  // Run the sim ticks this frame's share of world time covers. While dying, the player's
  // track holds still and does nothing.
  runTicks(dt, dying) {
    const c = this.ctrl
    this.accum += dt * this.ts
    // ticks take the path from the last recorded pose to this one
    const ox = this.rec.x, oz = this.rec.z, oy = this.rec.y
    const n = Math.min(MAX_TICKS_PER_FRAME, Math.floor(this.accum / DT))
    for (let i = 1; i <= n; i++) {
      this.accum -= DT
      let act = dying ? 0 : this.latched
      let keep = 0
      // a shot waits (briefly) for the weapon to be ready instead of being lost
      const me = this.me
      if (act & ACT.FIRE && me && me.weapon && me.weapon.rl > 0) act &= ~ACT.FIRE // no shots mid-reload
      if (act & ACT.FIRE && me && me.weapon && me.weapon.ammo > 0 && me.cd > 1 && this.fireWait < 0.4) {
        act &= ~ACT.FIRE
        keep = ACT.FIRE
        this.fireWait += DT
      } else this.fireWait = 0
      // a kick during its cooldown waits for it too
      if (act & ACT.KICK && me && me.kickCd > 0) { act &= ~ACT.KICK; keep |= ACT.KICK }
      if (!dying) {
        this.latched = keep
        if (c.low) act |= ACT.SLIDE
        if (c.rail) act |= ACT.RAIL
        if (this.slow) act |= ACT.SLOW
      }
      // spread this frame's motion over its ticks so speed reads the same at any frame rate
      const f = i / n
      this.session.advance(ox + (c.x - ox) * f, oz + (c.z - oz) * f, c.yaw, c.pitch, act, (ev) => this.onEvent(ev), oy + (c.y - oy) * f)
      if (this.state.playerDead && this.dyingT < 0) { this.die(); break }
      if (this.state.cleared) { this.clear(); break }
    }
    if (n > 0) this.rec = { x: c.x, z: c.z, y: c.y }
    if (n === MAX_TICKS_PER_FRAME) this.accum = Math.min(this.accum, DT)
  }

  // Real-time body: walk, sprint, jump, crouch, slide and grind rails.
  move(dt, fw, st, jump, crouchHit, crouchHeld, sprint) {
    const c = this.ctrl
    const walls = this.level.walls
    c.railCd = Math.max(0, c.railCd - dt)
    if (c.rail) {
      const r = c.rail
      const len = r.len
      const ux = (r.r.x1 - r.r.x0) / len, uz = (r.r.z1 - r.r.z0) / len
      // forward and back push along the rail relative to where you look. Momentum carries:
      // pushing against your motion brakes you, then sends you back the other way
      let v = r.dir * r.speed
      const along = -Math.sin(c.yaw) * ux - Math.cos(c.yaw) * uz // how much the view points along the rail
      const push = fw * Math.sign(along) * Math.min(1, Math.abs(along) * 2)
      if (push) {
        const acc = push * v < 0 ? RAIL_BRAKE : RAIL_ACC
        v += push * acc * dt
        v = Math.max(-RAIL_MAX, Math.min(RAIL_MAX, v))
      } else {
        // coasting: speed above the usual grind settles back to it; below it barely fades
        const sp = Math.abs(v)
        const k = sp > RAIL_V ? RAIL_V + (sp - RAIL_V) * Math.exp(-dt * 0.6) : sp * Math.exp(-dt * RAIL_DRAG)
        v = Math.sign(v) * k
      }
      if (v !== 0) r.dir = v > 0 ? 1 : -1
      r.speed = Math.abs(v)
      r.t += (v * dt) / len
      c.vx = ux * v; c.vz = uz * v
      // at the end of a rail, carry on along one that starts where it stops (a loop, a corner)
      if (!jump && (r.t < 0 || r.t > 1)) {
        const ex = r.t > 1 ? r.r.x1 : r.r.x0, ez = r.t > 1 ? r.r.z1 : r.r.z0
        for (const q of this.level.rails || []) {
          if (q === r.r || Math.abs(q.y - r.r.y) > 0.3) continue
          const atStart = Math.hypot(q.x0 - ex, q.z0 - ez) < 0.6
          if (!atStart && Math.hypot(q.x1 - ex, q.z1 - ez) >= 0.6) continue
          c.rail = { r: q, t: atStart ? 0 : 1, dir: atStart ? 1 : -1, len: Math.hypot(q.x1 - q.x0, q.z1 - q.z0), speed: r.speed }
          this.app.audio.grind()
          return this.move(0, fw, st, false, crouchHit, crouchHeld, sprint)
        }
      }
      if (jump || r.t < 0 || r.t > 1) {
        r.t = Math.max(0, Math.min(1, r.t))
        c.rail = null
        c.railCd = 0.35
        c.vy = jump ? JUMP_V : 3.2
        c.grounded = false
        if (jump) this.app.audio.whoosh()
      } else {
        c.x = r.r.x0 + (r.r.x1 - r.r.x0) * r.t
        c.z = r.r.z0 + (r.r.z1 - r.r.z0) * r.t
        c.y = r.r.y
        c.vy = 0
        c.low = false
        c.eye += (EYE - c.eye) * (1 - Math.exp(-dt * 14))
        return
      }
    }

    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw)
    c.sprint = sprint && fw > 0 && !c.low
    // forward and sideways have their own top speeds; diagonals take the faster of the two
    const fs = fw * (c.sprint ? SPRINT : SPEED), ss = st * STRAFE
    let wx = -sy * fs + cy * ss, wz = -cy * fs - sy * ss
    const wl = Math.hypot(wx, wz)
    const cap = Math.max(Math.abs(fs), Math.abs(ss))
    if (wl > 0) { wx *= cap / wl; wz *= cap / wl }
    const hs = Math.hypot(c.vx, c.vz)
    if (crouchHit && c.grounded && hs > 5.6 && c.slideT <= 0) {
      // slide: a burst of speed along the way you were already going
      c.slideT = 0.85
      c.vx = (c.vx / hs) * SLIDE_V; c.vz = (c.vz / hs) * SLIDE_V
      this.app.audio.slide()
    }
    if (c.slideT > 0) {
      c.slideT -= dt
      let sp = Math.hypot(c.vx, c.vz) * Math.exp(-dt * 1.7)
      let head = Math.atan2(c.vx, c.vz)
      if (wl > 0) {
        // steer: the slide turns toward the way you push (so holding forward and turning the view
        // carves it round); pushing against it brakes
        let diff = Math.atan2(wx, wz) - head
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        if (Math.abs(diff) > 2.3) sp *= Math.exp(-dt * SLIDE_BRAKE)
        else {
          const turn = Math.max(-SLIDE_TURN * dt, Math.min(SLIDE_TURN * dt, diff))
          head += turn
          sp *= 1 - Math.abs(turn) * 0.12 // carving costs a little speed
        }
      }
      c.vx = Math.sin(head) * sp; c.vz = Math.cos(head) * sp
      if (!crouchHeld && c.slideT < 0.45) c.slideT = 0
      if (Math.hypot(c.vx, c.vz) < CROUCH) c.slideT = 0
    } else {
      const k = crouchHeld && c.grounded ? CROUCH / SPEED : 1
      const acc = 1 - Math.exp(-dt * (c.grounded ? 18 : 3.5))
      c.vx += (wx * k - c.vx) * acc
      c.vz += (wz * k - c.vz) * acc
    }
    if (jump && c.grounded) {
      c.vy = JUMP_V
      c.grounded = false
      c.slideT = 0
      this.app.audio.whoosh()
    }
    c.low = c.grounded && (crouchHeld || c.slideT > 0)
    c.eye += ((c.low ? EYE_LOW : EYE) - c.eye) * (1 - Math.exp(-dt * 14))

    let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt
    ;[nx, nz] = pushOutAbove(walls, nx, nz, 0.32, c.y + STEP)
    const [w, d] = this.level.size
    nx = Math.max(-w / 2 + 0.3, Math.min(w / 2 - 0.3, nx))
    nz = Math.max(-d / 2 + 0.3, Math.min(d / 2 - 0.3, nz))
    c.x = nx; c.z = nz
    c.vy -= GRAV * dt
    let ny = c.y + c.vy * dt
    const g = groundAt(walls, c.x, c.z, 0.22, c.y + STEP)
    if (ny <= g) {
      if (!c.grounded && c.vy < -4) this.app.audio.land()
      ny = g; c.vy = 0; c.grounded = true
    } else c.grounded = false
    c.y = ny

    // catch a rail on the way down
    if (!c.grounded && c.vy <= 1.5 && c.railCd <= 0) {
      for (const r of this.level.rails || []) {
        const ux = r.x1 - r.x0, uz = r.z1 - r.z0
        const len = Math.hypot(ux, uz)
        let t = ((c.x - r.x0) * ux + (c.z - r.z0) * uz) / (len * len)
        if (t < 0 || t > 1) continue
        const px = r.x0 + ux * t, pz = r.z0 + uz * t
        if (Math.hypot(c.x - px, c.z - pz) > 0.6 || c.y < r.y - 0.55 || c.y > r.y + 0.35) continue
        const along = (c.vx * ux + c.vz * uz) / len
        const fwd = (-Math.sin(c.yaw) * ux - Math.cos(c.yaw) * uz) / len
        const dir = Math.abs(along) > 0.5 ? Math.sign(along) : fwd >= 0 ? 1 : -1
        c.rail = { r, t, dir, len, speed: Math.max(RAIL_V, Math.abs(along)) }
        c.x = px; c.z = pz; c.y = r.y; c.vy = 0
        c.slideT = 0
        this.app.audio.grind()
        this.stats.grinds = (this.stats.grinds || 0) + 1
        break
      }
    }
  }

  // Put the player on the rail they are on top of, facing the way they look. True if one was found.
  attachRail() {
    const c = this.ctrl
    for (const r of this.level.rails || []) {
      const ux = r.x1 - r.x0, uz = r.z1 - r.z0
      const len = Math.hypot(ux, uz)
      const t = ((c.x - r.x0) * ux + (c.z - r.z0) * uz) / (len * len)
      if (t < 0 || t > 1 || Math.abs(c.y - r.y) > 0.4) continue
      if (Math.hypot(c.x - (r.x0 + ux * t), c.z - (r.z0 + uz * t)) > 0.6) continue
      const fwd = (-Math.sin(c.yaw) * ux - Math.cos(c.yaw) * uz) / len
      c.rail = { r, t, dir: fwd >= 0 ? 1 : -1, len, speed: RAIL_V }
      c.y = r.y; c.vy = 0; c.railCd = 0
      return true
    }
    return false
  }

  setSlow(on) {
    if (this.slow === on) return
    this.slow = on
    if (!on) this.scopeT = 0
    this.app.audio.bulletTime(on)
    if (on) this.stats.slows = (this.stats.slows || 0) + 1
  }

  // ---------------- stopping time ----------------
  freeze(dead, quiet = false) {
    const s = this.state
    const me = this.me
    this.dir = { stopTick: s.tick, cursor: s.tick, view: s, dead, stopX: this.ctrl.x, stopZ: this.ctrl.z, stopY: this.ctrl.y, stopYaw: this.ctrl.yaw, stopPitch: this.ctrl.pitch, stopRail: this.ctrl.rail, stopVel: [this.ctrl.vx, this.ctrl.vy, this.ctrl.vz] }
    if (!dead) {
      this.ghosts.push({ tick: s.tick, x: this.ctrl.x, z: this.ctrl.z, y: this.ctrl.y, yaw: this.ctrl.yaw, pitch: this.ctrl.pitch, w: me && me.weapon ? me.weapon.type : null })
      if (this.ghosts.length > 24) this.ghosts.shift()
      this.stats.stops++
      if (this.ghosts.length >= 5) this.app.unlock('ghosts')
      if (!quiet) this.app.audio.freeze(true)
    }
    this.mode = 'frozen'
    this.latched = 0
    this.ts = 0
    this.tsV = 0
    this.stopT = -1
    this.dyingT = -1
    if (this.slow) { this.slow = false; this.scopeT = 0 }
    this.accum = 0
    this.app.ui.hud.toast(null)
    this.app.enterDirector()
  }

  // Move the slider. The view goes to that moment, seen from where you stood then. The cursor
  // may sit between ticks: the view blends the two, so scrubbing moves smoothly.
  setCursor(tf, quiet = false) {
    const d = this.dir
    if (!d) return
    tf = Math.max(0, Math.min(d.stopTick, tf))
    const t = Math.ceil(tf - 1e-6)
    const alpha = t > 0 ? 1 - (t - tf) : 1
    const moved = t !== d.cursor
    d.cf = tf
    d.alpha = alpha
    if (moved) {
      d.cursor = t
      d.view = t === d.stopTick ? this.state : this.session.stateAt(t)
      this.app.renderer.shards.length = 0
      if (!quiet) this.app.audio.tick()
    }
    if (t === d.stopTick && alpha === 1 && !d.dead) {
      this.ctrl.x = d.stopX; this.ctrl.z = d.stopZ; this.ctrl.y = d.stopY; this.ctrl.yaw = d.stopYaw; this.ctrl.pitch = d.stopPitch
      return
    }
    const p = d.view.actors.find((a) => a.kind === 'player')
    if (p) {
      const l = (a, b) => a + (b - a) * alpha
      this.ctrl.x = l(p.px, p.x); this.ctrl.z = l(p.pz, p.z); this.ctrl.y = l(p.py, p.y)
      // the view angle follows only when the tick changes, so you can look around mid-scrub
      if (moved) { this.ctrl.yaw = p.yaw; this.ctrl.pitch = p.pitch }
    }
    if (t === 0 && moved) { this.ctrl.yaw = this.level.spawn.yaw; this.ctrl.pitch = 0 }
  }

  updateFrozen(dt) {
    const { input } = this.app
    const d = this.dir
    // hold left/right to scrub: it starts slow and speeds up the longer you hold, and glides to
    // a stop when you let go
    const dirn = (input.act('right') || input.keys.has('Period') ? 1 : 0) - (input.act('left') || input.keys.has('Comma') ? 1 : 0)
    if (dirn !== (d.holdDir || 0)) { d.holdDir = dirn; d.holdT = 0 }
    let target = 0
    if (dirn) {
      d.holdT += dt
      const h = d.holdT
      target = dirn * Math.min(SCRUB_MAX, SCRUB_V0 + SCRUB_A * h + SCRUB_J * h * h) * (input.act('sprint') ? 3 : 1)
    }
    d.vel = d.vel || 0
    d.vel += (target - d.vel) * (1 - Math.exp(-dt * (dirn ? 9 : 14)))
    if (Math.abs(d.vel) < 0.5 && !dirn) d.vel = 0
    if (d.vel) {
      const from = d.cf ?? d.cursor
      const to = Math.max(0, Math.min(d.stopTick, from + d.vel * dt))
      if (to === from) d.vel = 0
      else {
        // a tick sound every quarter second of timeline crossed
        if (Math.floor(to / 15) !== Math.floor(from / 15)) this.app.audio.tick()
        this.setCursor(to, true)
      }
    }
    if (input.hit('Home')) { d.vel = 0; this.setCursor(0) }
    if (input.hit('End')) { d.vel = 0; this.setCursor(d.stopTick) }
  }

  // What resuming at the cursor would do: 'resume', 'rewind', or a reason it cannot.
  resumePlan() {
    const d = this.dir
    if (!d) return { ok: false }
    const back = d.stopTick - d.cursor
    if (d.dead) {
      if (d.cursor > this.state.deathTick - 6) return { ok: false, why: 'Drag the slider back to before you died.' }
      return { ok: true, rewind: true }
    }
    if (back <= 0) return { ok: true, rewind: false }
    return { ok: true, rewind: true }
  }

  resume() {
    const d = this.dir
    const plan = this.resumePlan()
    if (!plan.ok) { this.app.ui.director.flash(plan.why); return false }
    this.app.ui.hud.banner(null)
    if (plan.rewind) {
      this.session.rewindTo(d.cursor, false)
      this.app.platform.track('rewind', { level: this.level.id, step: d.stopTick - d.cursor })
      this.app.renderer.fx.flash = 0.5
      this.app.audio.rewindJump()
    } else this.app.audio.freeze(false)
    const p = this.me
    const c = this.ctrl
    if (plan.rewind || d.dead) {
      // you come back where you stood then, standing still
      c.x = p.x; c.z = p.z; c.y = p.y
      c.vx = c.vz = c.vy = 0
      c.rail = null; c.slideT = 0; c.railCd = 0.4
      c.grounded = p.y <= groundAt(this.level.walls, p.x, p.z, 0.22, p.y + STEP) + 0.01
      // back on a rail if you were riding one then
      if (!c.grounded) this.attachRail()
    } else {
      // a plain stop and go keeps your momentum, even mid-jump or mid-grind
      c.rail = d.stopRail
      ;[c.vx, c.vy, c.vz] = d.stopVel
    }
    this.rec = { x: c.x, z: c.z, y: c.y }
    if (this.tutorial) this.tutorial.onResume(plan)
    this.accum = 0
    // time comes back on the spring: a beat of slow motion, then it snaps up to speed
    this.ts = 0.05
    this.tsV = 0
    this.wakeT = WAKE_BT
    this.mode = 'play'
    this.dir = null
    this.app.ui.director.hide()
    return true
  }

  onEvent(ev) {
    const { renderer, audio, ui } = this.app
    renderer.onEvent(ev, this.state)
    if (this.tutorial) this.tutorial.onEvent(ev)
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
        if (mine) { renderer.vm.kick = ev.w === 'shotgun' ? 1.6 : ev.w === 'ar' ? 0.6 : 1; renderer.fx.shake = Math.max(renderer.fx.shake, ev.w === 'shotgun' ? 0.25 : ev.w === 'rifle' ? 0.18 : 0.08) }
        break
      }
      case 'kill': audio.shatter(this.ts, pan(ev.x, ev.z)); break
      case 'points':
        ui.hud.popup(ev, renderer)
        if (ev.combo > 1 && ev.kind !== 'PARRY') audio.combo(ev.combo)
        if (ev.kind === 'PARRY') { audio.parry(); this.app.unlock('parry') }
        if (ev.kind === 'CROSSFIRE') this.app.unlock('crossfire')
        if (ev.mult >= 5) this.app.unlock('combo5')
        if (ev.kind === 'JUGGLE' || ev.kind === 'AIRSHOT') this.app.unlock('juggler')
        if (ev.mods && ev.mods.includes('GRIND')) this.app.unlock('grinder')
        if (ev.multi) { ui.hud.callout(ev.multi, ev.multiN); audio.multi(ev.multiN) }
        break
      case 'hit':
        if (ev.mine) { ui.hud.hitmark(ev.head ? 'head' : 'body'); ui.hud.damage(ev, renderer); audio.hit(ev.head) }
        break
      case 'hurt':
        if (me && ev.id === me.id) { renderer.fx.hit = Math.max(renderer.fx.hit, 0.35 + ev.dmg / 80); renderer.fx.shake = Math.max(renderer.fx.shake, 0.2); audio.hurt(); ui.hud.hurt(ev, this.ctrl.yaw) }
        break
      case 'bcatch': if (me && ev.id === me.id) { renderer.vm.pick = 0.6; audio.bcatch() } break
      case 'punch': if (me && ev.id === me.id) { renderer.vm.punch = 1; ev.hit ? audio.punch() : audio.whoosh() } break
      case 'kick': if (me && ev.id === me.id) { renderer.vm.kickT = 1; ev.hit ? audio.punch() : audio.whoosh() } break
      case 'launch': audio.launch(); break
      case 'disarm': audio.clank(); this.app.unlock('disarm'); break
      case 'slam': audio.shatter(1, pan(ev.x, ev.z)); renderer.fx.shake = Math.max(renderer.fx.shake, 0.35); break
      case 'land': audio.land(); break
      case 'throw': if (me && ev.id === me.id) { renderer.vm.throwT = ev.boomer ? 0 : 1; audio.whoosh() } break
      case 'pickup': if (me && ev.id === me.id) { renderer.vm.pick = 1; audio.pickup() } break
      case 'catch': if (me && ev.id === me.id) { renderer.vm.pick = 1; audio.pickup(); this.app.unlock('catch') } break
      case 'ricochet': audio.clank(); break
      case 'dry': if (me && ev.id === me.id) audio.dry(); break
      case 'reload': if (me && ev.id === me.id) audio.reload(false); break
      case 'reloaded': if (me && ev.id === me.id) audio.reload(true); break
      case 'clank': audio.clank(); break
      case 'windup': {
        const e = this.state.enemies.find((x) => x.id === ev.id)
        if (e) audio.windup(e.type === 'sniper')
        break
      }
      case 'swing': audio.swing(); break
    }
  }

  // A fatal hit: the world plays on in slow motion for a moment, then the director opens.
  die() {
    this.app.audio.death()
    this.app.renderer.fx.hit = 1
    this.app.ui.hud.banner('TIMELINE COLLAPSED', 'Drag the slider back, then resume')
    this.app.platform.track('player_died', { level: this.level.id, step: this.state.tick })
    if (this.slow) { this.slow = false; this.scopeT = 0 }
    this.stopT = -1
    this.dyingT = DYING
    this.latched = 0
    this.ctrl.vx = this.ctrl.vz = 0
  }

  // Cleared. The run waits: finish now, or stop time and rewind to try for a higher final
  // score (the first few rewinds are free of cost; past them the rewind bonus is gone).
  clear() {
    this.mode = 'cleared'
    this.ts = 0.25
    this.stopT = -1
    if (this.slow) { this.slow = false; this.scopeT = 0 }
    this.clearT = 0
    this.app.audio.clear()
    this.clearChoice = !this.level.tutorial
    const secs = `${(this.state.clearTick / TPS).toFixed(2)}s`
    if (!this.clearChoice) { this.app.ui.hud.banner('CLEARED', secs); return }
    const res = finalScore(this.level, this.state, this.session.chargesUsed)
    const stars = '★'.repeat(starsFor(this.level, res.total)).padEnd(3, '☆')
    this.app.ui.hud.banner('CLEARED', `${secs} · ${res.total.toLocaleString()} pts ${stars}  —  Enter to finish  ·  ${keyFor('stop')} to rewind for more`)
  }

  finish() {
    const res = finalScore(this.level, this.state, this.session.chargesUsed)
    this.app.finishLevel(this.level, this.session, res, this.ghosts)
  }
}
