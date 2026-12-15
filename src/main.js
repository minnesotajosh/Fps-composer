import { Renderer } from './render/renderer.js'
import { Audio } from './audio.js'
import { Input } from './input.js'
import { UI, show } from './ui.js'
import { Play } from './play.js'
import { ReplayView } from './replay.js'
import { Recorder, canRecord } from './recorder.js'
import { platform, loadSave, writeSave } from './platform.js'
import { LEVELS, levelById } from './sim/levels.js'
import { createState, step, finalScore, FIELDS } from './sim/sim.js'
import { encodeReplay, decodeReplay } from './sim/codec.js'
import { keysFor, setBinds, sanitizeBinds } from './bindings.js'
import { sanitizeSettings } from './settings.js'

class App {
  constructor() {
    this.canvas = document.getElementById('game')
    this.ui = new UI(this)
    this.ui.boot(0.2)
    this.platform = platform
    this.save = loadSave()
    this.state = 'boot'
    this.paused = false
    this.hostPaused = false
    this.renderer = new Renderer(this.canvas)
    this.audio = new Audio()
    this.input = new Input(this.canvas)
    this.input.onLockChange = (locked, err) => this.onLock(locked, err)
    this.applySettings()
    this.ui.boot(0.5)

    platform.onPlayer = () => { if (this.state === 'menu') this.ui.levels(this.save, platform.handle); else if (this.state === 'title') this.ui.title(this.save, platform.handle) }
    this.sdkReady = platform.init(
      (p) => {
        this.hostPaused = p
        this.audio.suspend(p)
        if (p && this.state === 'play' && !this.paused) this.openPause()
      },
      (m) => this.audio.setHostMuted(m),
    )

    // resuming from the director slider needs pointer lock, which needs a key or click gesture
    addEventListener('keydown', (e) => {
      if (this.state === 'play' && !this.paused && this.play && this.play.frozen && !e.repeat && (keysFor('stop').includes(e.code) || e.code === 'Enter')) {
        e.preventDefault()
        this.resumeFromDirector()
      }
    })
    const unlockAudio = () => this.audio.unlock()
    addEventListener('pointerdown', unlockAudio, true)
    addEventListener('keydown', unlockAudio, true)
    addEventListener('resize', () => this.renderer.resize())
    new ResizeObserver(() => this.renderer.resize()).observe(this.canvas)

    this.last = performance.now()
    this.menuAngle = 0
    this.setMenuScene(levelById('l5'))
    // warm up shaders behind the boot screen
    this.renderer.render({}, true)
    this.ui.boot(1)
    requestAnimationFrame((t) => this.frame(t))
    Promise.race([this.sdkReady, new Promise((r) => setTimeout(r, 1500))]).then(() => this.boot())
  }

  async boot() {
    this.ui.hideBoot()
    this.toTitle()
    platform.ready()
    const m = location.hash.match(/replay=([^&]+)/)
    if (m) this.watchCode(decodeURIComponent(m[1]))
  }

  applySettings() {
    const st = (this.save.settings = sanitizeSettings(this.save.settings))
    setBinds(st.binds)
    this.input.sens = st.sens
    this.input.invert = st.invert
    this.input.raw = st.raw
    this.audio.volume = st.volume
    this.audio.setMusicVolume(st.music)
    this.audio.applyGain()
    this.renderer.baseFov = st.fov
    this.renderer.shakeScale = st.shake
    this.ui.hud.crosshair(st.crosshair, st.xhColor)
    if (this.quality !== (st.quality || 'med')) { this.quality = st.quality || 'med'; this.renderer.setQuality(this.quality) }
    writeSave(this.save)
  }

  setMenuScene(level) {
    this.renderer.buildLevel(level)
    const s = createState(level)
    step(s, { level, tracks: [{ spawnTick: 0, len: 0, data: new Int32Array(FIELDS) }] }, null)
    this.menuScene = { level, s }
  }

  unlock(id) { platform.unlock(id) }

  // ---------------- flow ----------------
  // the front screens: the title, and the level select (state 'menu')
  leaveGame() {
    this.input.dragLook = false
    this.input.inGame = false
    this.ui.director.hide()
    this.state = 'menu'
    this.play = null
    this.replay = null
    this.paused = false
    this.input.unlock()
    this.ui.hud.hide()
    this.ui.hideReplay()
    this.intro = false
    for (const id of ['results', 'pause', 'lockPrompt', 'modal', 'menu', 'title', 'intro']) show(id, false)
    if (!this.menuScene || this.menuScene.level.tutorial) this.setMenuScene(levelById('l5'))
  }
  toTitle() {
    this.leaveGame()
    this.state = 'title'
    this.ui.title(this.save, platform.handle)
  }
  toLevels() {
    this.leaveGame()
    this.state = 'menu'
    this.ui.levels(this.save, platform.handle)
  }
  toMenu() { this.toLevels() }

  // from level select or Next level: the level's start screen first; retries skip it
  chooseLevel(id) { this.startLevel(levelById(id), true) }

  startLevel(level, intro = false) {
    for (const id of ['menu', 'title', 'results', 'pause', 'modal', 'intro']) show(id, false)
    this.input.inGame = true
    this.input.dragLook = false
    this.ui.director.hide()
    this.ui.hideReplay()
    this.replay = null
    this.paused = false
    this.play = new Play(this, level)
    this.state = 'play'
    this.audio.unlock()
    this.intro = intro
    if (intro) {
      // the world waits behind the start screen; the press that starts takes the mouse
      this.ui.hud.hide()
      this.introAngle = 0
      this.ui.intro(level, this.save.best[level.id])
      return
    }
    this.requestLock()
    if (!this.input.locked) this.ui.lockPrompt(true, level.name)
    platform.track('level_start', { level: level.id })
  }

  beginLevel() {
    if (this.state !== 'play' || !this.intro) return
    this.intro = false
    show('intro', false)
    this.ui.hud.el.classList.remove('hidden')
    this.audio.confirm()
    this.input.pressed.clear()
    this.requestLock()
    if (!this.input.locked) this.ui.lockPrompt(true, this.play.level.name)
    platform.track('level_start', { level: this.play.level.id })
  }

  // behind the start screen: a slow look round the level from above its spawn
  drawIntro(dt) {
    const r = this.renderer
    const p = this.play
    const sp = p.level.spawn
    this.introAngle += dt * 0.08
    const [w, d] = p.level.size
    const R = Math.min(w, d) * 0.32
    r.updateFx(dt * 0.2, dt)
    this.audio.menuScene()
    r.sync(p.state, 1, {})
    r.lookAt(Math.cos(this.introAngle) * R, 4 + (sp.y || 0), Math.sin(this.introAngle) * R, 0, 1, 0)
    r.render({ pause: 0.12 }, false)
  }

  requestLock() {
    this.audio.unlock()
    this.input.lock()
  }

  onLock(locked, err) {
    if (this.state !== 'play') return
    if (!locked && this.play && this.play.frozen) return
    if (locked) {
      this.ui.lockPrompt(false)
      if (this.paused) this.closePause(true)
    } else if (!this.paused) {
      this.openPause()
    }
    if (err) this.ui.lockPrompt(true, 'Click to capture the mouse')
  }

  openPause() {
    if (this.state !== 'play' || this.paused) return
    this.paused = true
    this.input.unlock()
    this.ui.lockPrompt(false)
    this.ui.pause(this.play)
    this.audio.setFlow(0, 0.3, 'pause')
  }

  closePause(fromLock) {
    show('pause', false)
    show('modal', false)
    this.paused = false
    this.last = performance.now()
    if (this.play && this.play.frozen) return
    if (!fromLock) {
      this.requestLock()
      if (!this.input.locked) this.ui.lockPrompt(true, 'Click to resume')
    }
  }

  enterDirector() {
    this.input.dragLook = true
    this.input.unlock()
    this.ui.lockPrompt(false)
    this.ui.director.show(this.play)
  }

  resumeFromDirector() {
    if (!this.play || !this.play.frozen) return
    if (!this.play.resume()) return
    this.input.pressed.clear()
    this.input.dragLook = false
    this.input.dragging = false
    this.requestLock()
    setTimeout(() => {
      if (this.state === 'play' && this.play && this.play.mode === 'play' && !this.input.locked && !this.paused) this.ui.lockPrompt(true, 'Click to resume')
    }, 400)
  }

  async finishLevel(level, session, res, ghosts = []) {
    this.state = 'results'
    this.input.dragLook = false
    this.ui.director.hide()
    this.input.unlock()
    this.ui.hud.hide()
    const s = session.state
    const prev = this.save.best[level.id]
    const newBest = !prev || res.total > prev.score
    const rep = {
      level, tracks: session.ctx.tracks.map((t) => ({ ...t, data: t.data.slice(0, Math.max(1, t.len) * FIELDS) })),
      endTick: s.tick, score: res.total, chargesUsed: session.chargesUsed, name: platform.handle || '', ghosts: ghosts.filter((g) => g.tick <= s.tick),
    }
    this.lastRun = rep
    this.lastInfo = {
      kinds: { ...s.score.kinds }, kills: s.score.kills, maxCombo: s.score.maxCombo, rewinds: session.chargesUsed, ghosts: ghosts.length,
      newBest, best: newBest ? res.total : prev.score, code: '', status: '',
    }
    this.lastResult = { level, res }
    this.ui.results(level, res, this.lastInfo)
    this.setMenuScene(level)

    // achievements
    this.unlock('first_clear')
    if (session.chargesUsed === 0) this.unlock('purist')
    if (Object.keys(s.score.kinds).filter((k) => k !== 'PARRY').length >= 5) this.unlock('variety')
    platform.track('level_clear', { level: level.id, score: res.total, duration_ms: Math.round(res.secs * 1000) })

    let code = ''
    try { code = await encodeReplay({ levelId: level.id, tracks: rep.tracks, endTick: rep.endTick, score: res.total, chargesUsed: rep.chargesUsed, name: rep.name, ghosts: rep.ghosts }) } catch (e) { code = '' }
    this.lastInfo.code = code || 'Replay codes are not supported in this browser.'
    if (this.state === 'results') this.ui.setCode(this.lastInfo.code)

    if (newBest) {
      this.save.best[level.id] = { score: res.total, secs: res.secs, at: Date.now() }
      if (code) this.save.replays[level.id] = code
      writeSave(this.save)
    }
    if (level.tutorial) {
      this.unlock('trained')
      this.save.trained = true
      writeSave(this.save)
      this.lastInfo.status = 'Training scores stay on this device. Level 1 is next.'
      this.ui.status(this.lastInfo.status)
      return
    }
    if (LEVELS.every((l) => this.save.best[l.id])) this.unlock('campaign')
    const meta = { level: level.id, duration_ms: Math.round(res.secs * 1000), combo: s.score.maxCombo, label: `${session.chargesUsed} rewinds` }
    const sub = await platform.submit(level.id, res.total, meta)
    const total = LEVELS.reduce((a, l) => a + (this.save.best[l.id] ? this.save.best[l.id].score : 0), 0)
    platform.submit('campaign', total, { label: `${LEVELS.filter((l) => this.save.best[l.id]).length}/${LEVELS.length} levels` })
    if (this.state === 'results') {
      if (sub && sub.ok) this.lastInfo.status = sub.value.best ? 'Score posted to the leaderboard. New best!' : 'Score posted to the leaderboard.'
      else this.lastInfo.status = 'Scores are unavailable right now; your best is saved on this device.'
      this.ui.status(this.lastInfo.status)
    }
  }

  // ---------------- replays ----------------
  saveReplayFile() {
    const code = this.lastInfo && this.lastInfo.code
    if (!code || !code.startsWith('PX5.')) { this.ui.status('The replay is still encoding.'); return }
    const r = this.lastRun
    this.ui.download(new Blob([code + '\n'], { type: 'text/plain' }), `paradox-shift-${r.level.id}-${r.score}.pxr`)
    this.ui.status(`Saved a ${(code.length / 1024).toFixed(1)} KB replay file.`)
  }

  watchLast() { if (this.lastRun) this.startReplay(this.lastRun, false, 'results') }
  recordLast() {
    if (!this.lastRun) return
    if (!canRecord()) { this.ui.status('This browser cannot record video. Share the replay code instead.'); return }
    this.startReplay(this.lastRun, true, 'results')
  }

  async watchCode(code) {
    try {
      const r = await decodeReplay(code)
      // re-simulate to check the claimed score before showing it
      const s = createState(r.level)
      const ctx = { level: r.level, tracks: r.tracks }
      while (s.tick < r.endTick) step(s, ctx, null)
      const fs = s.cleared ? finalScore(r.level, s, r.chargesUsed) : { total: s.score.total }
      show('modal', false)
      this.startReplay({ ...r, score: fs.total }, false, this.state === 'title' ? 'title' : 'menu')
    } catch (e) {
      this.ui.watchDialog('That code could not be read. Check it was copied whole.')
    }
  }

  startReplay(rep, record, returnTo) {
    for (const id of ['results', 'menu', 'title', 'modal', 'pause']) show(id, false)
    this.input.inGame = true
    this.ui.hud.hide()
    this.ui.hideReplay()
    this.audio.unlock()
    this.state = 'replay'
    this.replayReturn = returnTo
    this.recorder = null
    this.replay = new ReplayView(this, rep, {
      record,
      cam: 'director',
      onEnd: () => {
        if (this.recorder) this.finishRecording()
        else if (this.replay) this.replay.paused = true
      },
    })
    if (record) {
      this.recorder = new Recorder(this.canvas, this.audio.streamDest && this.audio.streamDest.stream)
      try { this.recorder.start() } catch (e) { this.recorder = null; this.replay.record = false }
    }
  }

  async finishRecording() {
    const rec = this.recorder
    this.recorder = null
    const blob = await rec.stop()
    const url = URL.createObjectURL(blob)
    this.unlock('director')
    const name = `paradox-shift-${this.replay.level.id}-${this.replay.rep.score}`
    this.exitReplay()
    this.ui.videoReady(url, rec.ext, name)
    this.ui.status('Video recorded.')
  }

  exitReplay() {
    if (this.recorder) { this.recorder.stop(); this.recorder = null }
    this.ui.hideReplay()
    const lvl = this.replay ? this.replay.level : null
    this.replay = null
    if (this.replayReturn === 'results' && this.lastResult) {
      this.state = 'results'
      if (lvl) this.setMenuScene(lvl)
      this.ui.results(this.lastResult.level, this.lastResult.res, this.lastInfo)
    } else if (this.replayReturn === 'title') this.toTitle()
    else this.toLevels()
  }

  // ---------------- loop ----------------
  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt))
    let dt = (t - this.last) / 1000
    this.last = t
    if (!(dt > 0)) dt = 0
    dt = Math.min(dt, 1 / 20)
    try {
      if (this.state === 'play') {
        if (this.intro) this.drawIntro(dt)
        else if (!this.paused && !this.hostPaused && (this.input.locked || this.play.frozen)) this.play.update(dt)
      } else if (this.state === 'replay') {
        if (!this.hostPaused || this.recorder) this.replay.update(dt)
        if (this.recorder && this.replay) this.recorder.frame((g, W, H) => this.replay.drawOverlay(g, W, H))
      } else if (this.state !== 'boot' || true) {
        this.drawMenu(dt)
      }
    } catch (e) {
      console.error(e)
    }
    this.input.endFrame()
  }

  drawMenu(dt) {
    const r = this.renderer
    const { level, s } = this.menuScene
    this.menuAngle += dt * 0.06
    const [w, d] = level.size
    const R = Math.min(w, d) * 0.36
    r.updateFx(dt * 0.2, dt)
    this.audio.menuScene()
    r.sync(s, 1, {})
    r.lookAt(Math.cos(this.menuAngle) * R, 3.2, Math.sin(this.menuAngle) * R, 0, 1.4, 0)
    r.render({ pause: 0.12 }, false)
  }
}

window.__app = new App()
