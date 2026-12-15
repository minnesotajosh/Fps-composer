// Deterministic math for the simulation.
// Only + - * / and Math.sqrt/Math.round/Math.floor are used, which are exact (IEEE-754)
// in every JS engine, so a replay simulates bit-identically on any browser.
// Never call Math.sin/cos/atan2/random inside the sim.

const HALF_PI = 1.5707963267948966
const INV_HALF_PI = 0.6366197723675814

function sinPoly(x) {
  const x2 = x * x
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 * (1 / 6227020800)))))))
}
function cosPoly(x) {
  const x2 = x * x
  return 1 + x2 * (-1 / 2 + x2 * (1 / 24 + x2 * (-1 / 720 + x2 * (1 / 40320 + x2 * (-1 / 3628800 + x2 * (1 / 479001600 + x2 * (-1 / 87178291200)))))))
}

export function dsin(a) {
  const k = Math.round(a * INV_HALF_PI)
  const r = a - k * HALF_PI
  switch (((k % 4) + 4) % 4) {
    case 0: return sinPoly(r)
    case 1: return cosPoly(r)
    case 2: return -sinPoly(r)
    default: return -cosPoly(r)
  }
}
export function dcos(a) { return dsin(a + HALF_PI) }

// Quantization of the player's pose. Positions in 1/256 m, yaw in 1/65536 turn, pitch in 1/20000 rad.
export const POS_Q = 256
export const YAW_Q = 65536
export const PITCH_Q = 20000
export const TWO_PI = 6.283185307179586

export const qPos = (v) => Math.round(v * POS_Q)
export const dqPos = (q) => q / POS_Q
export function qYaw(y) {
  let u = Math.round((y / TWO_PI) * YAW_Q) % YAW_Q
  if (u < 0) u += YAW_Q
  return u
}
export const dqYaw = (u) => (u / YAW_Q) * TWO_PI
export const qPitch = (p) => Math.round(p * PITCH_Q)
export const dqPitch = (q) => q / PITCH_Q

// mulberry32, state kept in the sim state as a uint32.
export function rngNext(s) {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// ---- geometry helpers (deterministic) ----

// Segment p->q against AABB; returns entry t in [0,1] or -1.
export function segAabb(px, py, pz, qx, qy, qz, b) {
  let t0 = 0, t1 = 1
  const d = [qx - px, qy - py, qz - pz]
  const p = [px, py, pz]
  const lo = [b.x0, b.y0, b.z0]
  const hi = [b.x1, b.y1, b.z1]
  for (let i = 0; i < 3; i++) {
    if (d[i] === 0) {
      if (p[i] < lo[i] || p[i] > hi[i]) return -1
    } else {
      let ta = (lo[i] - p[i]) / d[i]
      let tb = (hi[i] - p[i]) / d[i]
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp }
      if (ta > t0) t0 = ta
      if (tb < t1) t1 = tb
      if (t0 > t1) return -1
    }
  }
  return t0
}

// Segment p->q against sphere; returns entry t in [0,1] or -1.
export function segSphere(px, py, pz, qx, qy, qz, cx, cy, cz, r) {
  const dx = qx - px, dy = qy - py, dz = qz - pz
  const fx = px - cx, fy = py - cy, fz = pz - cz
  const a = dx * dx + dy * dy + dz * dz
  const c = fx * fx + fy * fy + fz * fz - r * r
  if (c <= 0) return 0
  if (a === 0) return -1
  const b = 2 * (fx * dx + fy * dy + fz * dz)
  const disc = b * b - 4 * a * c
  if (disc < 0) return -1
  const t = (-b - Math.sqrt(disc)) / (2 * a)
  return t >= 0 && t <= 1 ? t : -1
}

// First wall hit along a segment; returns t or -1.
export function rayWalls(walls, px, py, pz, qx, qy, qz) {
  let best = -1
  for (let i = 0; i < walls.length; i++) {
    const t = segAabb(px, py, pz, qx, qy, qz, walls[i])
    if (t >= 0 && (best < 0 || t < best)) best = t
  }
  return best
}

// Push a circle (x,z,r) out of walls that reach body height. Returns [x,z].
export function pushOut(walls, x, z, r) {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < walls.length; i++) {
      const b = walls[i]
      if (b.y1 < 0.5) continue
      const cx = x < b.x0 ? b.x0 : x > b.x1 ? b.x1 : x
      const cz = z < b.z0 ? b.z0 : z > b.z1 ? b.z1 : z
      const dx = x - cx, dz = z - cz
      const d2 = dx * dx + dz * dz
      if (d2 >= r * r) continue
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2)
        x = cx + (dx / d) * r
        z = cz + (dz / d) * r
      } else {
        // centre inside box: push out along the shallowest axis
        const l = x - b.x0, rr = b.x1 - x, f = z - b.z0, bk = b.z1 - z
        const m = Math.min(l, rr, f, bk)
        if (m === l) x = b.x0 - r
        else if (m === rr) x = b.x1 + r
        else if (m === f) z = b.z0 - r
        else z = b.z1 + r
      }
    }
  }
  return [x, z]
}

// Like pushOut, but walls whose top is below `feet` are stepped over (bodies in the air, or
// a player standing on a crate).
export function pushOutAbove(walls, x, z, r, feet) {
  const tall = []
  for (let i = 0; i < walls.length; i++) if (walls[i].y1 > feet && walls[i].y1 >= 0.5) tall.push(walls[i])
  return pushOut(tall, x, z, r)
}

// Height of the highest surface under a circle whose top is at most `maxY`.
export function groundAt(walls, x, z, r, maxY) {
  let g = 0
  for (let i = 0; i < walls.length; i++) {
    const b = walls[i]
    if (b.y1 > maxY || b.y1 <= g) continue
    if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) g = b.y1
  }
  return g
}
