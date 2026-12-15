// Replay codes: every track of the final timeline, delta + zigzag varints, raw-deflated, base64url.
// A replay re-simulates exactly, so its score is reproduced, not trusted.

import { FIELDS, WEAPON_IDS } from './sim.js'
import { qPos, dqPos, qYaw, dqYaw, qPitch, dqPitch } from './dmath.js'
import { CODEC_ORDER, TUTORIAL } from './levels.js'
// codes store a level's index here, so new levels go after the tutorial and old codes keep working
const ALL = CODEC_ORDER.map((l) => l || TUTORIAL) // a fixed numbering, whatever order the campaign plays in

const MAGIC = 'PX8' // older codes predate enemy health, endless ammo and the new guns, and no longer re-simulate

class W {
  constructor() { this.b = new Uint8Array(4096); this.n = 0 }
  byte(v) {
    if (this.n >= this.b.length) { const nb = new Uint8Array(this.b.length * 2); nb.set(this.b); this.b = nb }
    this.b[this.n++] = v
  }
  uv(v) { while (v >= 0x80) { this.byte((v & 0x7f) | 0x80); v = Math.floor(v / 128) } this.byte(v) }
  sv(v) { this.uv(v >= 0 ? v * 2 : -v * 2 - 1) }
  out() { return this.b.subarray(0, this.n) }
}
class R {
  constructor(b) { this.b = b; this.i = 0 }
  byte() { if (this.i >= this.b.length) throw new Error('truncated'); return this.b[this.i++] }
  uv() { let v = 0, m = 1, c; do { c = this.byte(); v += (c & 0x7f) * m; m *= 128 } while (c & 0x80); return v }
  sv() { const u = this.uv(); return u % 2 ? -(u + 1) / 2 : u / 2 }
}

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}
function b64url(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function unb64url(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'))
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i)
  return b
}

export async function encodeReplay({ levelId, tracks, endTick, score, chargesUsed, name, ghosts = [] }) {
  const w = new W()
  w.uv(ALL.findIndex((l) => l.id === levelId))
  w.uv(endTick)
  w.uv(score)
  w.uv(chargesUsed)
  const nm = (name || '').slice(0, 20)
  w.uv(nm.length)
  for (const ch of nm) w.uv(ch.charCodeAt(0) & 0xffff)
  const used = tracks.filter((t, i) => i === 0 || t.spawnTick < endTick)
  w.uv(used.length)
  for (const t of used) {
    const len = Math.max(0, Math.min(t.len, endTick - t.spawnTick))
    w.uv(t.spawnTick)
    w.uv(len)
    w.uv(t.weapon ? WEAPON_IDS.indexOf(t.weapon.type) + 1 : 0)
    w.uv(t.weapon ? t.weapon.ammo : 0)
    w.uv(t.weapon ? t.weapon.res ?? 0 : 0)
    for (let f = 0; f < FIELDS; f++) {
      let prev = 0
      for (let i = 0; i < len; i++) {
        const v = t.data[i * FIELDS + f]
        if (f === 4) w.uv(v)
        else if (f === 2) { let d = v - prev; if (d > 32768) d -= 65536; if (d < -32768) d += 65536; w.sv(d) }
        else w.sv(v - prev)
        prev = v
      }
    }
  }
  // ghosts: still copies of the player where time was stopped (optional section)
  const gs = ghosts.slice(0, 32)
  w.uv(gs.length)
  for (const g of gs) {
    w.uv(g.tick); w.sv(qPos(g.x)); w.sv(qPos(g.z)); w.sv(qPos(g.y || 0)); w.uv(qYaw(g.yaw)); w.sv(qPitch(g.pitch))
    w.uv(g.w ? WEAPON_IDS.indexOf(g.w) + 1 : 0)
  }
  const z = await pipe(w.out(), new CompressionStream('deflate-raw'))
  return `${MAGIC}.${b64url(z)}`
}

export async function decodeReplay(code) {
  code = code.trim().replace(/^.*[#?&]replay=/, '')
  if (/^PX[1-7]\./.test(code)) throw new Error('This replay is from an older version of the game')
  if (!code.startsWith(MAGIC + '.')) throw new Error('Not a replay code')
  const raw = await pipe(unb64url(code.slice(MAGIC.length + 1)), new DecompressionStream('deflate-raw'))
  const r = new R(raw)
  const level = ALL[r.uv()]
  if (!level) throw new Error('Unknown level')
  const endTick = r.uv(), score = r.uv(), chargesUsed = r.uv()
  let name = ''
  const nl = r.uv()
  for (let i = 0; i < nl; i++) name += String.fromCharCode(r.uv())
  const nt = r.uv()
  if (nt > 64 || endTick > 60 * 60 * 30) throw new Error('Replay too large')
  const tracks = []
  for (let k = 0; k < nt; k++) {
    const spawnTick = r.uv(), len = r.uv(), wid = r.uv(), ammo = r.uv(), res = r.uv()
    const data = new Int32Array(Math.max(1, len) * FIELDS)
    for (let f = 0; f < FIELDS; f++) {
      let prev = 0
      for (let i = 0; i < len; i++) {
        let v
        if (f === 4) v = r.uv()
        else if (f === 2) v = (((prev + r.sv()) % 65536) + 65536) % 65536
        else v = prev + r.sv()
        data[i * FIELDS + f] = v
        prev = v
      }
    }
    tracks.push({ spawnTick, len, data, weapon: wid ? { type: WEAPON_IDS[wid - 1], ammo, res } : null, kind: k === 0 ? 'player' : 'echo' })
  }
  const ghosts = []
  if (r.i < raw.length) {
    const ng = Math.min(32, r.uv())
    for (let k = 0; k < ng; k++) {
      const tick = r.uv(), x = dqPos(r.sv()), z = dqPos(r.sv()), y = dqPos(r.sv()), yaw = dqYaw(r.uv()), pitch = dqPitch(r.sv()), wi = r.uv()
      ghosts.push({ tick, x, z, y, yaw, pitch, w: wi ? WEAPON_IDS[wi - 1] : null })
    }
  }
  return { level, endTick, score, chargesUsed, name, tracks, ghosts }
}
