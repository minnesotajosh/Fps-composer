import { Music } from './music.js'

// Synthesised sound: no audio files. Every world sound is pitched by the time scale
// at the moment it plays, and a drone follows the flow of time.

export class Audio {
  constructor() {
    this.ctx = null
    this.muted = false
    this.hostMuted = false
    this.volume = 0.8
    this.musicVol = 0.5
  }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return
      this.ctx = new AC()
      const c = this.ctx
      this.master = c.createGain()
      this.comp = c.createDynamicsCompressor()
      this.comp.threshold.value = -14
      this.comp.ratio.value = 4
      this.master.connect(this.comp)
      this.comp.connect(c.destination)
      this.streamDest = c.createMediaStreamDestination()
      this.comp.connect(this.streamDest)
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
      const d = this.noise.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
      this.startDrone()
      this.music = new Music(c, this.master, this.noise)
      this.music.setVolume(this.musicVol)
      this.applyGain()
    }
    if (this.ctx.state === 'suspended') this.ctx.resume()
  }
  setMusicVolume(v) { this.musicVol = v; if (this.music) this.music.setVolume(v) }
  // menus: the score without the world's drone
  menuScene() {
    if (!this.ctx) return
    if (this.music) this.music.set('menu')
    this.droneGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3)
  }
  setHostMuted(m) { this.hostMuted = m; this.applyGain() }
  setMuted(m) { this.muted = m; this.applyGain() }
  applyGain() {
    if (!this.master) return
    const v = this.muted || this.hostMuted ? 0 : this.volume
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02)
  }
  suspend(p) {
    if (!this.ctx) return
    if (p) this.ctx.suspend()
    else if (!this.hostMuted) this.ctx.resume()
  }

  startDrone() {
    const c = this.ctx
    this.droneGain = c.createGain()
    this.droneGain.gain.value = 0.0
    this.droneFilter = c.createBiquadFilter()
    this.droneFilter.type = 'lowpass'
    this.droneFilter.frequency.value = 400
    this.droneFilter.connect(this.droneGain)
    this.droneGain.connect(this.master)
    this.droneOsc = []
    for (const [f, t] of [[55, 'sawtooth'], [82.4, 'triangle'], [110.3, 'sine']]) {
      const o = c.createOscillator()
      o.type = t
      o.frequency.value = f
      const g = c.createGain()
      g.gain.value = t === 'sawtooth' ? 0.25 : 0.4
      o.connect(g)
      g.connect(this.droneFilter)
      o.start()
      this.droneOsc.push([o, f])
    }
  }
  // ts: world time scale (0..2); level: 0 silence (menus), 1 in play
  setFlow(ts, level, mode) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const k = 0.45 + Math.min(ts, 2) * 0.55
    for (const [o, f] of this.droneOsc) o.frequency.setTargetAtTime(f * (mode === 'rewind' ? 0.7 : k), t, 0.08)
    this.droneFilter.frequency.setTargetAtTime(mode === 'pause' ? 160 : 220 + ts * 900, t, 0.1)
    this.droneGain.gain.setTargetAtTime(level * (mode === 'pause' ? 0.08 : 0.06 + ts * 0.06), t, 0.15)
    if (this.music) this.music.set(mode === 'pause' || level < 1 ? 'pause' : 'play', ts)
  }

  env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + a)
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec)
  }
  noiseHit({ freq = 1200, q = 1, type = 'bandpass', peak = 0.5, dec = 0.15, rate = 1, delay = 0, pan = 0 }) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime + delay
    const src = c.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = rate
    const f = c.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = c.createGain()
    this.env(g, t, 0.003, peak, dec)
    const p = c.createStereoPanner ? c.createStereoPanner() : null
    src.connect(f); f.connect(g)
    if (p) { p.pan.value = pan; g.connect(p); p.connect(this.master) } else g.connect(this.master)
    src.start(t, Math.random() * 1.5)
    src.stop(t + dec + 0.05)
  }
  tone({ f0 = 440, f1 = f0, type = 'sine', peak = 0.3, dec = 0.2, a = 0.004, delay = 0 }) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime + delay
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + dec)
    const g = c.createGain()
    this.env(g, t, a, peak, dec)
    o.connect(g); g.connect(this.master)
    o.start(t)
    o.stop(t + a + dec + 0.05)
  }

  // ---- game sounds ----
  shot(weapon, mine, ts = 1, pan = 0) {
    const p = 0.55 + Math.min(ts, 1.5) * 0.45
    if (mine) {
      this.noiseHit({ freq: weapon === 'shotgun' ? 700 : 1800, q: 0.7, peak: weapon === 'shotgun' ? 0.9 : 0.7, dec: weapon === 'shotgun' ? 0.35 : 0.18, rate: p })
      this.tone({ f0: weapon === 'rifle' ? 180 : 130 * p, f1: 40, type: 'sine', peak: 0.7, dec: 0.16 })
      this.noiseHit({ freq: 5000, type: 'highpass', peak: 0.2, dec: 0.05 })
    } else {
      this.noiseHit({ freq: 900 * p, q: 1.2, peak: 0.35, dec: 0.22 / p, rate: p, pan })
      this.tone({ f0: 220 * p, f1: 60 * p, type: 'triangle', peak: 0.15, dec: 0.12, })
    }
  }
  shatter(ts = 1, pan = 0) {
    const p = 0.5 + Math.min(ts, 1.5) * 0.5
    this.noiseHit({ freq: 3200 * p, q: 0.8, peak: 0.6, dec: 0.5 / p, rate: p, pan })
    for (let i = 0; i < 5; i++) this.tone({ f0: (2400 + Math.random() * 3000) * p, f1: 1500 * p, type: 'sine', peak: 0.06, dec: 0.15, delay: i * 0.025 / p })
    this.tone({ f0: 90, f1: 35, type: 'sine', peak: 0.5, dec: 0.25 })
  }
  punch() { this.noiseHit({ freq: 400, q: 1, peak: 0.7, dec: 0.12 }); this.tone({ f0: 120, f1: 50, peak: 0.6, dec: 0.12 }) }
  whoosh() { this.noiseHit({ freq: 800, q: 0.5, peak: 0.25, dec: 0.18, type: 'bandpass', rate: 0.7 }) }
  dry() { this.tone({ f0: 2200, f1: 1800, type: 'square', peak: 0.06, dec: 0.03 }) }
  pickup() { this.tone({ f0: 500, f1: 900, type: 'triangle', peak: 0.18, dec: 0.08 }); this.tone({ f0: 900, f1: 1400, type: 'triangle', peak: 0.12, dec: 0.08, delay: 0.06 }) }
  clank() { this.tone({ f0: 1800, f1: 900, type: 'square', peak: 0.08, dec: 0.08 }); this.noiseHit({ freq: 2500, peak: 0.2, dec: 0.08 }) }
  parry() { this.tone({ f0: 3200, f1: 2600, type: 'sine', peak: 0.35, dec: 0.5 }); this.tone({ f0: 4800, f1: 4700, type: 'sine', peak: 0.12, dec: 0.6 }) }
  windup(sniper) { this.tone({ f0: sniper ? 300 : 500, f1: sniper ? 1200 : 900, type: 'sawtooth', peak: 0.03, dec: sniper ? 1.2 : 0.5, a: 0.05 }) }
  combo(n) {
    const base = 440 * Math.pow(2, Math.min(n - 1, 8) / 12 * 2)
    this.tone({ f0: base, f1: base, type: 'triangle', peak: 0.12, dec: 0.18 })
    this.tone({ f0: base * 1.5, f1: base * 1.5, type: 'sine', peak: 0.08, dec: 0.25, delay: 0.05 })
  }
  freeze(on) {
    this.tone({ f0: on ? 900 : 120, f1: on ? 90 : 700, type: 'sine', peak: 0.25, dec: 0.3 })
    this.noiseHit({ freq: on ? 3000 : 600, type: 'bandpass', q: 2, peak: 0.12, dec: 0.3 })
  }
  rewindStart() {
    const c = this.ctx
    if (!c || this.rw) return
    const o = c.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = 220
    const lfo = c.createOscillator()
    lfo.frequency.value = 9
    const lg = c.createGain()
    lg.gain.value = 60
    lfo.connect(lg); lg.connect(o.frequency)
    const f = c.createBiquadFilter()
    f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 3
    const g = c.createGain()
    g.gain.value = 0
    g.gain.setTargetAtTime(0.12, c.currentTime, 0.05)
    o.connect(f); f.connect(g); g.connect(this.master)
    o.start(); lfo.start()
    this.rw = { o, lfo, g, f }
  }
  rewindRate(r) {
    if (!this.rw) return
    const t = this.ctx.currentTime
    this.rw.o.frequency.setTargetAtTime(160 + r * 1.2, t, 0.05)
    this.rw.f.frequency.setTargetAtTime(700 + r * 8, t, 0.05)
  }
  rewindStop() {
    if (!this.rw) return
    const { o, lfo, g } = this.rw
    const t = this.ctx.currentTime
    g.gain.setTargetAtTime(0, t, 0.04)
    o.stop(t + 0.3); lfo.stop(t + 0.3)
    this.rw = null
    this.tone({ f0: 1400, f1: 200, type: 'sine', peak: 0.2, dec: 0.25 })
  }
  tick() {
    const now = this.ctx ? this.ctx.currentTime : 0
    if (now - (this.lastTick || 0) < 0.03) return
    this.lastTick = now
    this.tone({ f0: 2600, f1: 2400, type: 'square', peak: 0.025, dec: 0.015 })
  }
  rewindJump() {
    this.tone({ f0: 1600, f1: 180, type: 'sawtooth', peak: 0.12, dec: 0.35 })
    this.noiseHit({ freq: 1800, q: 2, peak: 0.25, dec: 0.3, rate: 0.6 })
  }
  ffStart() { this.tone({ f0: 200, f1: 800, type: 'sawtooth', peak: 0.05, dec: 0.2 }) }
  death() { this.tone({ f0: 300, f1: 30, type: 'sawtooth', peak: 0.4, dec: 1.2 }); this.noiseHit({ freq: 500, type: 'lowpass', peak: 0.6, dec: 1.0 }) }
  echo() { this.tone({ f0: 660, f1: 1320, type: 'sine', peak: 0.15, dec: 0.35 }); this.tone({ f0: 990, f1: 1980, type: 'sine', peak: 0.08, dec: 0.4, delay: 0.08 }) }
  clear() { [523, 659, 784, 1047].forEach((f, i) => this.tone({ f0: f, f1: f, type: 'triangle', peak: 0.16, dec: 0.5, delay: i * 0.09 })) }
  // interface kit: one family of short sine and triangle blips, so every screen sounds alike
  ui() { this.tone({ f0: 1200, f1: 1000, type: 'sine', peak: 0.07, dec: 0.05 }); this.tone({ f0: 2400, f1: 2400, type: 'sine', peak: 0.02, dec: 0.03 }) }
  hover() {
    const now = performance.now()
    if (now - (this.hoverT || 0) < 45) return // a sweep across a grid stays a patter, not a roar
    this.hoverT = now
    this.tone({ f0: 1700, f1: 1650, type: 'sine', peak: 0.025, dec: 0.03 })
  }
  back() { this.tone({ f0: 900, f1: 600, type: 'sine', peak: 0.07, dec: 0.08 }) }
  confirm() { [660, 990].forEach((f, i) => this.tone({ f0: f, f1: f * 1.02, type: 'triangle', peak: 0.1, dec: 0.16, delay: i * 0.06 })) }
  deny() { this.tone({ f0: 220, f1: 180, type: 'square', peak: 0.05, dec: 0.12 }); this.tone({ f0: 233, f1: 190, type: 'square', peak: 0.04, dec: 0.12, delay: 0.07 }) }
  tip(d) { this.tone({ f0: d > 0 ? 880 : 1100, f1: d > 0 ? 1100 : 880, type: 'triangle', peak: 0.05, dec: 0.08 }); this.noiseHit({ freq: 4000, q: 1, peak: 0.03, dec: 0.05 }) }
  toggle(on) { this.tone({ f0: on ? 900 : 700, f1: on ? 1300 : 500, type: 'sine', peak: 0.06, dec: 0.06 }) }
  slider() {
    const now = performance.now()
    if (now - (this.sliderT || 0) < 60) return
    this.sliderT = now
    this.tone({ f0: 1400, f1: 1400, type: 'sine', peak: 0.025, dec: 0.025 })
  }
  // the score counting up: a tick whose pitch climbs with the count (k 0..1)
  tally(k) {
    const now = performance.now()
    if (now - (this.tallyT || 0) < 38) return
    this.tallyT = now
    const f = 600 + 900 * k
    this.tone({ f0: f, f1: f, type: 'triangle', peak: 0.04, dec: 0.03 })
  }
  tallyEnd() { [1047, 1319].forEach((f, i) => this.tone({ f0: f, f1: f, type: 'triangle', peak: 0.09, dec: 0.3, delay: i * 0.05 })) }
  star(i) { const f = [784, 988, 1175][i] || 1175; this.tone({ f0: f, f1: f, type: 'triangle', peak: 0.13, dec: 0.45 }); this.tone({ f0: f * 2, f1: f * 2, type: 'sine', peak: 0.04, dec: 0.3 }) }
  newBest() { [784, 988, 1175, 1568].forEach((f, i) => this.tone({ f0: f, f1: f, type: 'triangle', peak: 0.1, dec: 0.4, delay: i * 0.08 })) }
  // a round landing: a headshot rings higher
  hit(head) { this.tone({ f0: head ? 1900 : 1300, f1: head ? 2400 : 1100, type: 'triangle', peak: head ? 0.14 : 0.08, dec: head ? 0.09 : 0.05 }) }
  hurt() { this.tone({ f0: 160, f1: 70, type: 'sawtooth', peak: 0.22, dec: 0.18 }); this.noiseHit({ freq: 350, type: 'lowpass', peak: 0.35, dec: 0.14 }) }
  multi(n) { [0, 4, 7, 12, 16].slice(0, Math.min(5, n + 1)).forEach((s, i) => this.tone({ f0: 523 * 2 ** (s / 12), f1: 523 * 2 ** (s / 12), type: 'square', peak: 0.06, dec: 0.18, delay: i * 0.05 })) }
  bcatch() { this.tone({ f0: 700, f1: 1100, type: 'triangle', peak: 0.12, dec: 0.07 }); this.noiseHit({ freq: 900, peak: 0.15, dec: 0.05 }) }
  swing() { this.noiseHit({ freq: 600, q: 0.6, peak: 0.3, dec: 0.15, rate: 0.8 }) }
  slide() { this.noiseHit({ freq: 380, q: 0.4, type: 'lowpass', peak: 0.35, dec: 0.5, rate: 0.6 }) }
  land() { this.tone({ f0: 110, f1: 45, peak: 0.35, dec: 0.12 }); this.noiseHit({ freq: 300, type: 'lowpass', peak: 0.25, dec: 0.08 }) }
  grind() { this.tone({ f0: 1400, f1: 1100, type: 'sawtooth', peak: 0.05, dec: 0.35 }); this.noiseHit({ freq: 3200, q: 2, peak: 0.18, dec: 0.3 }) }
  launch() { this.tone({ f0: 180, f1: 520, type: 'triangle', peak: 0.22, dec: 0.18 }) }
  // magazine out (a low clack and a slide of noise), magazine home (two sharp clicks)
  reload(done) {
    if (done) { this.tone({ f0: 1500, f1: 1100, type: 'square', peak: 0.07, dec: 0.04 }); this.tone({ f0: 1900, f1: 1500, type: 'square', peak: 0.06, dec: 0.04, delay: 0.07 }) }
    else { this.tone({ f0: 420, f1: 260, type: 'square', peak: 0.06, dec: 0.06 }); this.noiseHit({ freq: 1800, q: 1.5, peak: 0.12, dec: 0.14, delay: 0.05 }) }
  }
  // bullet time: a falling sweep in, a rising one out
  bulletTime(on) {
    this.tone({ f0: on ? 900 : 120, f1: on ? 120 : 900, type: 'sine', peak: 0.16, dec: 0.45, a: 0.02 })
    this.noiseHit({ freq: on ? 500 : 1500, q: 0.7, type: 'bandpass', peak: 0.12, dec: 0.4, rate: on ? 0.5 : 1.4 })
  }
  step(ok) { ok ? [784, 1175].forEach((f, i) => this.tone({ f0: f, f1: f, type: 'triangle', peak: 0.12, dec: 0.25, delay: i * 0.07 })) : this.ui() }
}
