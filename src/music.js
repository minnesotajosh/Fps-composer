// Minimal generative score, synthesised: no audio files. Four chords in D dorian, two bars each,
// under a sparse plucked pattern with an echo; in play a soft pulse and tick join. The score
// follows the game: bullet time slows its tempo and closes its filter, stopped time leaves
// only the pads, and menus get pads and a slower, thinner pattern.

const BPM = 84
const STEP = 60 / BPM / 2 // an eighth note
const LOOKAHEAD = 0.15

// chords as MIDI notes: Dm9, Bbmaj7, Gm9, Asus4
const CHORDS = [
  [50, 53, 57, 64],
  [46, 53, 57, 62],
  [43, 50, 53, 58],
  [45, 52, 55, 62],
]
const ROOTS = [38, 34, 31, 33]
// which chord tone each eighth of a bar plays (-1 rests); the second bar answers the first
const ARP = [0, 2, 1, 3, -1, 2, 0, -1, 1, 3, -1, 2, 0, -1, 3, 1]
// thinned pattern for menus and the stopped clock
const ARP_THIN = [0, -1, -1, 2, -1, -1, 1, -1, -1, -1, 3, -1, -1, 2, -1, -1]

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12)

export class Music {
  constructor(ctx, out, noise) {
    this.ctx = ctx
    this.noise = noise
    this.gain = ctx.createGain()
    this.gain.gain.value = 0
    this.gain.connect(out)
    this.vol = 0.5
    // pads through a gentle lowpass
    this.padF = ctx.createBiquadFilter()
    this.padF.type = 'lowpass'
    this.padF.frequency.value = 900
    this.padF.connect(this.gain)
    // plucks through their own filter, with a feedback echo
    this.plF = ctx.createBiquadFilter()
    this.plF.type = 'lowpass'
    this.plF.frequency.value = 2600
    this.plF.connect(this.gain)
    this.delay = ctx.createDelay(2)
    this.delay.delayTime.value = STEP * 3
    const fb = ctx.createGain()
    fb.gain.value = 0.32
    const wet = ctx.createGain()
    wet.gain.value = 0.35
    this.plF.connect(this.delay)
    this.delay.connect(fb)
    fb.connect(this.delay)
    this.delay.connect(wet)
    wet.connect(this.gain)
    this.step = 0
    this.next = ctx.currentTime + 0.1
    this.scene = 'menu' // menu | play | pause
    this.ts = 1
    this.timer = setInterval(() => this.schedule(), 40)
  }

  setVolume(v) { this.vol = v; this.applyGain() }
  applyGain() {
    const g = this.scene === 'pause' ? 0.6 : 1
    this.gain.gain.setTargetAtTime(this.vol * 0.55 * g, this.ctx.currentTime, 0.4)
  }
  // scene: menu | play | pause; ts: world time scale in play
  set(scene, ts = 1) {
    if (scene !== this.scene) { this.scene = scene; this.applyGain() }
    this.ts = ts
    const t = this.ctx.currentTime
    const slow = scene === 'play' ? Math.max(0, Math.min(1, (1 - ts) / 0.86)) : 0
    this.padF.frequency.setTargetAtTime(scene === 'pause' ? 500 : 900 - slow * 450, t, 0.2)
    this.plF.frequency.setTargetAtTime(scene === 'pause' ? 1200 : 2600 - slow * 1600, t, 0.2)
  }

  // Schedule every step that falls inside the look-ahead window.
  schedule() {
    const c = this.ctx
    if (c.state !== 'running') { this.next = c.currentTime + 0.1; return }
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05 // the tab slept
    while (this.next < c.currentTime + LOOKAHEAD) {
      this.play(this.step, this.next)
      // bullet time stretches the beat (to half speed at the slowest); menus run a little slower
      const tempo = this.scene === 'play' ? 0.5 + 0.5 * Math.min(1, this.ts) : this.scene === 'pause' ? 0.6 : 0.8
      this.next += STEP / tempo
      this.step = (this.step + 1) % 64
    }
  }

  play(step, t) {
    const ci = Math.floor(step / 16)
    const chord = CHORDS[ci]
    const inBar = step % 16
    const playing = this.scene === 'play'
    const tempo = playing ? 0.5 + 0.5 * Math.min(1, this.ts) : 0.7
    if (inBar === 0) this.pad(chord, t, (16 * STEP) / tempo)
    const pat = playing ? ARP : ARP_THIN
    const n = pat[inBar]
    if (n >= 0) this.pluck(hz(chord[n] + 12), t, playing ? 0.07 : 0.05)
    if (playing) {
      if (inBar === 0 || inBar === 6 || inBar === 10) this.bass(hz(ROOTS[ci]), t)
      if (inBar % 4 === 0) this.pulse(t)
      if (inBar % 2 === 1 && this.ts > 0.5) this.tick(t)
    }
  }

  pad(chord, t, len) {
    const c = this.ctx
    for (const m of chord) {
      for (const [type, det] of [['triangle', 0], ['sine', 5]]) {
        const o = c.createOscillator()
        o.type = type
        o.frequency.value = hz(m)
        o.detune.value = det
        const g = c.createGain()
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(0.022, t + 1.4)
        g.gain.setValueAtTime(0.022, t + Math.max(1.5, len - 0.2))
        g.gain.exponentialRampToValueAtTime(0.0001, t + len + 1.6)
        o.connect(g); g.connect(this.padF)
        o.start(t); o.stop(t + len + 1.7)
      }
    }
  }

  pluck(f, t, peak) {
    const c = this.ctx
    const o = c.createOscillator()
    o.type = 'triangle'
    o.frequency.value = f
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
    o.connect(g); g.connect(this.plF)
    o.start(t); o.stop(t + 0.6)
  }

  bass(f, t) {
    const c = this.ctx
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.value = f
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
    o.connect(g); g.connect(this.gain)
    o.start(t); o.stop(t + 1)
  }

  // a soft felt thump on the beat
  pulse(t) {
    const c = this.ctx
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(110, t)
    o.frequency.exponentialRampToValueAtTime(48, t + 0.14)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
    o.connect(g); g.connect(this.gain)
    o.start(t); o.stop(t + 0.25)
  }

  // a dry tick on the off-beat
  tick(t) {
    const c = this.ctx
    const src = c.createBufferSource()
    src.buffer = this.noise
    const f = c.createBiquadFilter()
    f.type = 'highpass'
    f.frequency.value = 7000
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.025, t + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
    src.connect(f); f.connect(g); g.connect(this.gain)
    src.start(t, Math.random()); src.stop(t + 0.06)
  }
}
