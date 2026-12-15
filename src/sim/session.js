// A run through one level: the live world plus its timeline.
// Track 0 is the player. A rewind can optionally turn the abandoned stretch of the player's
// track into an echo track that replays itself (the sim and replay codec still support them).

import { createState, cloneState, step, FIELDS } from './sim.js'
import { qPos, qYaw, qPitch } from './dmath.js'

const KEY_EVERY = 10

export function newTrack(spawnTick, weapon, kind) {
  return { spawnTick, data: new Int32Array(FIELDS * 1024), len: 0, weapon: weapon ? { ...weapon } : null, kind }
}

function ensure(track, n) {
  if (track.data.length >= n * FIELDS) return
  let cap = track.data.length
  while (cap < n * FIELDS) cap *= 2
  const d = new Int32Array(cap)
  d.set(track.data)
  track.data = d
}

export class Session {
  constructor(level, seed = 1) {
    this.level = level
    this.seed = seed
    this.ctx = { level, tracks: [newTrack(0, level.startWeapon, 'player')] }
    this.state = createState(level, seed)
    this.keyframes = new Map([[0, cloneState(this.state)]])
    this.chargesUsed = 0
    this.maxTick = 0
  }
  // rewinds are unlimited; this counts the ones left before the rewind bonus is used up
  get charges() { return Math.max(0, this.level.charges - this.chargesUsed) }
  get player() { return this.state.actors.find((a) => a.kind === 'player') }

  // Record the player's pose for the tick about to run, then run it.
  advance(x, z, yaw, pitch, act, emit, y = 0) {
    const tr = this.ctx.tracks[0]
    const i = this.state.tick
    ensure(tr, i + 1)
    const o = i * FIELDS
    tr.data[o] = qPos(x); tr.data[o + 1] = qPos(z); tr.data[o + 2] = qYaw(yaw); tr.data[o + 3] = qPitch(pitch); tr.data[o + 4] = act; tr.data[o + 5] = qPos(y)
    tr.len = i + 1
    step(this.state, this.ctx, emit)
    if (this.state.tick % KEY_EVERY === 0) this.keyframes.set(this.state.tick, cloneState(this.state))
    if (this.state.tick > this.maxTick) this.maxTick = this.state.tick
  }

  // The world as it was at tick t (t <= current tick), recomputed from the nearest keyframe.
  stateAt(t) {
    t = Math.max(0, Math.min(t, this.state.tick))
    let k = Math.floor(t / KEY_EVERY) * KEY_EVERY
    while (!this.keyframes.has(k)) k -= KEY_EVERY
    const s = cloneState(this.keyframes.get(k))
    while (s.tick < t) step(s, this.ctx, null)
    return s
  }

  // Jump back to tick t. With makeEcho, the stretch [t, now) becomes an echo.
  rewindTo(t, makeEcho = false) {
    const from = this.state.tick
    const s = this.stateAt(t)
    const tr = this.ctx.tracks[0]
    let echo = false
    if (makeEcho && from - t >= 20) {
      const me = s.actors.find((a) => a.kind === 'player')
      const et = newTrack(t, me && me.weapon, 'echo')
      const n = Math.min(from, tr.len) - t
      ensure(et, n)
      et.data.set(tr.data.subarray(t * FIELDS, (t + n) * FIELDS))
      et.len = n
      this.ctx.tracks.push(et)
      echo = true
    }
    tr.len = t
    for (const k of [...this.keyframes.keys()]) if (k > t) this.keyframes.delete(k)
    this.state = s
    this.chargesUsed++
    return echo
  }
}

// Rebuild a run from its tracks (a replay). Returns { ctx, state } at tick 0.
export function replayContext(level, tracks, seed = 1) {
  return { ctx: { level, tracks }, state: createState(level, seed) }
}
