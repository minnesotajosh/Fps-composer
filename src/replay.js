// Replay viewer: re-simulates the final timeline at full speed, with a director camera
// that cuts to slow-motion kill shots. The same view feeds the video recorder.
import { createState, step, DT, TPS, ACT, WEAPONS, eyeOf } from './sim/sim.js'
import { ENEMY_COLORS } from './render/models.js'

export const CAMS = ['director', 'fp', 'chase', 'orbit']

export class ReplayView {
  constructor(app, rep, opts = {}) {
    this.app = app
    this.rep = rep
    this.level = rep.level
    this.ctx = { level: rep.level, tracks: rep.tracks }
    this.state = createState(rep.level)
    this.cam = opts.cam || 'director'
    this.speed = 1
    this.paused = false
    this.accum = 0
    this.slow = 0
    this.shot = null
    this.ended = false
    this.endT = 0
    this.record = !!opts.record
    this.onEnd = opts.onEnd
    this.overlayFeed = []
    this.camPos = null
    this.orbitA = 0
    app.renderer.buildLevel(rep.level)
  }

  seek(tick) {
    this.state = createState(this.level)
    while (this.state.tick < tick && this.state.tick < this.rep.endTick) step(this.state, this.ctx, null)
    this.app.renderer.shards.length = 0
    this.shot = null
    this.slow = 0
    this.accum = 0
    this.ended = false
    this.endT = 0
  }

  get player() { return this.state.actors.find((a) => a.kind === 'player') }

  onEvent(ev) {
    const { renderer, audio } = this.app
    renderer.onEvent(ev, this.state)
    const ts = this.slow > 0 ? 0.35 : 1
    switch (ev.t) {
      case 'shot': audio.shot(ev.w, ev.team === 'p', ts); break
      case 'kill': {
        audio.shatter(ts)
        if (this.cam === 'director' && !this.shot) {
          // cut to a side-on kill shot in slow motion
          const p = this.player
          const ax = p ? ev.x - p.x : ev.dx, az = p ? ev.z - p.z : ev.dz
          const l = Math.hypot(ax, az) || 1
          const side = (ev.id % 2 ? 1 : -1)
          this.shot = {
            t: 1.3, x: ev.x, z: ev.z, y: ev.y || 0,
            cx: ev.x - (ax / l) * 2.2 + (-az / l) * 3.2 * side, cz: ev.z - (az / l) * 2.2 + (ax / l) * 3.2 * side,
          }
          this.slow = 1.1
        }
        break
      }
      case 'points':
        this.app.ui.hud.popup(ev, renderer)
        this.overlayFeed.push({ text: `${ev.label}${ev.combo > 1 && ev.kind !== 'PARRY' ? ' x' + Math.min(1 + 0.5 * (ev.combo - 1), 5) : ''}  +${ev.pts}`, t: 2.2, color: ev.kind === 'ECHO' ? '#0a9fa4' : '#15171c' })
        if (this.overlayFeed.length > 5) this.overlayFeed.shift()
        break
      case 'parry': audio.parry(); break
      case 'punch': ev.hit ? audio.punch() : audio.whoosh(); break
      case 'echoSpawn': audio.echo(); break
      case 'actorDie': audio.shatter(ts); break
    }
  }

  update(dt) {
    const { renderer, input, audio } = this.app
    if (!this.record) {
      if (input.hit('Digit1')) this.cam = 'director'
      if (input.hit('Digit2')) this.cam = 'fp'
      if (input.hit('Digit3')) this.cam = 'chase'
      if (input.hit('Digit4')) this.cam = 'orbit'
      if (input.hit('KeyC')) this.cam = CAMS[(CAMS.indexOf(this.cam) + 1) % CAMS.length]
      if (input.hit('Space')) this.paused = !this.paused
      if (input.hit('Escape')) { this.app.exitReplay(); return }
    }
    let rate = this.paused ? 0 : this.speed
    if (this.slow > 0) { this.slow -= dt; rate *= 0.3 }
    // bullet time in the run plays back in slow motion too
    const btOn = this.player && this.player.act & ACT.SLOW ? 1 : 0
    this.btK = (this.btK || 0) + (btOn - (this.btK || 0)) * Math.min(1, dt * 8)
    rate *= 1 - 0.65 * this.btK
    if (this.shot) { this.shot.t -= dt; if (this.shot.t <= 0) this.shot = null }

    this.accum += dt * rate
    let n = 0
    while (this.accum >= DT && n < 8 && this.state.tick < this.rep.endTick) {
      this.accum -= DT
      n++
      step(this.state, this.ctx, (ev) => this.onEvent(ev))
    }
    if (this.state.tick >= this.rep.endTick) {
      this.accum = 0
      if (!this.ended) { this.ended = true; audio.clear() }
      this.endT += dt
      if (this.endT > 2.2 && this.onEnd) { const f = this.onEnd; this.onEnd = null; f() }
    }
    for (const f of this.overlayFeed) f.t -= dt
    this.overlayFeed = this.overlayFeed.filter((f) => f.t > 0)

    renderer.updateFx(dt * rate, dt)
    audio.setFlow(rate, 1, 'play')
    const alpha = Math.min(1, this.accum / DT)
    const p = this.player
    const fp = (this.cam === 'fp' || (this.cam === 'director' && !this.shot)) && p
    renderer.setGhosts(this.rep.ghosts || [], this.state.tick)
    renderer.sync(this.state, alpha, { showSelf: !fp })
    if (p) {
      const px = p.px + (p.x - p.px) * alpha, pz = p.pz + (p.z - p.pz) * alpha
      const py = (p.py ?? p.y) + (p.y - (p.py ?? p.y)) * alpha
      if (fp) {
        renderer.setCamera(px, eyeOf(p) - p.y + py, pz, p.yaw, p.pitch)
      } else if (this.shot) {
        renderer.lookAt(this.shot.cx, 1.5 + this.shot.y * 0.7, this.shot.cz, this.shot.x, 1.2 + this.shot.y, this.shot.z)
      } else if (this.cam === 'chase') {
        const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw)
        const back = 3.4
        renderer.lookAt(px - fx * back + fz * 0.6, 2.4 + py, pz - fz * back - fx * 0.6, px + fx * 6, 1.3 + py, pz + fz * 6)
      } else {
        this.orbitA += dt * 0.12
        const [w, d] = this.level.size
        const R = Math.max(w, d) * 0.62
        renderer.lookAt(Math.cos(this.orbitA) * R, 10, Math.sin(this.orbitA) * R, px, 1, pz)
      }
      const held = p.weapon && !p.weapon.out ? p.weapon.type : null
      renderer.vm.reloadK = p.weapon && p.weapon.rl > 0 ? 1 - p.weapon.rl / WEAPONS[p.weapon.type].reload : 0
      renderer.updateViewModel(dt, held, Math.hypot(p.x - p.px, p.z - p.pz) > 0.001, !!fp)
    }
    renderer.render({ pause: this.paused ? 0.6 : this.btK * 0.4, ff: 0, rewind: 0, dead: 0 }, !!fp)
    this.app.ui.replayHud(this)
  }

  // Burned-in caption for recorded video, drawn over the composited frame.
  drawOverlay(g, W, H) {
    const s = this.state
    g.save()
    g.textBaseline = 'top'
    g.fillStyle = 'rgba(255,255,255,0.86)'
    g.fillRect(0, 0, W, 54)
    g.fillStyle = '#15171c'
    g.font = '700 22px system-ui, sans-serif'
    g.fillText('PARADOX SHIFT', 22, 15)
    g.fillStyle = '#4a4f58'
    g.font = '500 18px system-ui, sans-serif'
    const who = this.rep.name ? `  ·  ${this.rep.name}` : ''
    g.fillText(`${this.level.name}${who}`, 210, 17)
    g.textAlign = 'right'
    g.font = '700 26px ui-monospace, monospace'
    g.fillStyle = '#15171c'
    g.fillText(String(s.score.total).padStart(6, ' '), W - 22, 13)
    g.font = '500 16px ui-monospace, monospace'
    g.fillStyle = '#6b717b'
    g.fillText(`${(s.tick / TPS).toFixed(2)}s`, W - 150, 19)
    let y = 80
    for (const f of this.overlayFeed) {
      g.globalAlpha = Math.min(1, f.t * 2)
      g.font = '700 20px system-ui, sans-serif'
      g.lineWidth = 4
      g.strokeStyle = 'rgba(255,255,255,0.9)'
      g.strokeText(f.text, W - 22, y)
      g.fillStyle = f.color
      g.fillText(f.text, W - 22, y)
      y += 28
    }
    g.globalAlpha = 1
    const echoes = s.actors.filter((a) => a.kind === 'echo' && a.active && a.alive).length
    if (echoes) {
      g.textAlign = 'left'
      g.fillStyle = '#0a9fa4'
      g.font = '600 18px system-ui, sans-serif'
      g.fillText(`${echoes} echo${echoes > 1 ? 'es' : ''} active`, 22, 70)
    }
    if (this.slow > 0) {
      g.textAlign = 'left'
      g.fillStyle = '#15171c'
      g.font = '600 15px system-ui, sans-serif'
      g.fillText('KILL CAM', 22, H - 36)
    }
    if (this.ended) {
      g.textAlign = 'center'
      g.fillStyle = 'rgba(255,255,255,0.88)'
      g.fillRect(0, H / 2 - 60, W, 120)
      g.fillStyle = '#15171c'
      g.font = '800 44px system-ui, sans-serif'
      g.fillText(`${this.rep.score.toLocaleString()} POINTS`, W / 2, H / 2 - 40)
      g.fillStyle = '#0a9fa4'
      g.font = '500 20px system-ui, sans-serif'
      g.fillText(`${this.level.name}  ·  ${(this.rep.endTick / TPS).toFixed(2)}s  ·  ${this.rep.chargesUsed} rewind${this.rep.chargesUsed === 1 ? '' : 's'}`, W / 2, H / 2 + 14)
    }
    g.restore()
  }
}

export { ENEMY_COLORS }
