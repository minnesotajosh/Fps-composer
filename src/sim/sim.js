// The deterministic world simulation. step(state, ctx, emit) advances one tick.
// The state is plain data (structuredClone-able); ctx holds the immutable inputs
// (level + every actor's recorded pose track). Same ctx => same result, on any machine.

import { dsin, dcos, rngNext, dqPos, dqYaw, dqPitch, segSphere, rayWalls, pushOut } from './dmath.js'

export const TPS = 60
export const DT = 1 / TPS
export const ACT = { FIRE: 1, THROW: 2, PICK: 4, FF: 8 }
export const FIELDS = 5 // x, z, yaw, pitch, act

export const WEAPONS = {
  pistol: { ammo: 8, cd: 14, pSpeed: 46, eSpeed: 15, pellets: 1, spread: 0 },
  shotgun: { ammo: 4, cd: 40, pSpeed: 38, eSpeed: 13, pellets: 6, spread: 0.075 },
  rifle: { ammo: 5, cd: 30, pSpeed: 75, eSpeed: 42, pellets: 1, spread: 0 },
}
export const WEAPON_IDS = ['pistol', 'shotgun', 'rifle']

export const ENEMY = {
  gunner: { speed: 2.1, weapon: 'pistol', range: 17, prefer: 8, windup: 44, cd: 80, cdR: 50 },
  shotgunner: { speed: 2.6, weapon: 'shotgun', range: 9, prefer: 4, windup: 38, cd: 95, cdR: 40 },
  rusher: { speed: 3.7, weapon: null, range: 1.7, prefer: 0, windup: 18, cd: 40, cdR: 10 },
  sniper: { speed: 0, weapon: 'rifle', range: 70, prefer: 99, windup: 105, cd: 120, cdR: 60 },
}

export const BASE_POINTS = { SHOT: 100, HEADSHOT: 175, PUNCH: 225, THROW: 225, CROSSFIRE: 300, ECHO: 175 }
export const KIND_LABEL = {
  SHOT: 'SHOT', HEADSHOT: 'HEADSHOT', PUNCH: 'PUNCH', THROW: 'THROWN', CROSSFIRE: 'CROSSFIRE', ECHO: 'ECHO KILL', PARRY: 'PARRY',
}
export const COMBO_WINDOW = 150
export const EYE = 1.6

const ACTOR_SPHERES = [[1.58, 0.26], [1.15, 0.34], [0.6, 0.3]]
const ENEMY_SPHERES = [[1.72, 0.25, 1], [1.2, 0.38, 0], [0.62, 0.3, 0]]
const SHOTGUN_PATTERN = [[0, 0], [1, 0.3], [-1, 0.3], [0.5, -0.9], [-0.5, -0.9], [0, 1]]

export function createState(level, seed = 1) {
  const s = {
    tick: 0,
    rng: (seed * 2654435761) >>> 0,
    nextId: 1,
    actors: [],
    enemies: [],
    bullets: [],
    throws: [],
    pickups: [],
    score: { total: 0, combo: 0, maxCombo: 0, lastKill: -9999, kills: 0, kinds: {}, recent: [], parries: 0, echoKills: 0 },
    playerDead: false,
    deathTick: -1,
    cleared: false,
    clearTick: -1,
  }
  for (const e of level.enemies) {
    const def = ENEMY[e.type]
    s.enemies.push({
      id: s.nextId++, type: e.type, x: e.x, z: e.z, px: e.x, pz: e.z,
      fx: -e.x, fz: -e.z, alive: true, active: false, spawnTick: Math.round((e.t || 0) * TPS),
      state: 'move', timer: 0, cd: 50 + Math.floor(rngNext(s) * 70), strafe: rngNext(s) < 0.5 ? -1 : 1, strafeT: 0,
      weapon: def.weapon ? { type: def.weapon, ammo: 999 } : null, ax: 0, ay: 0, az: -1, walk: 0, deadTick: -1,
    })
    const en = s.enemies[s.enemies.length - 1]
    const l = Math.sqrt(en.fx * en.fx + en.fz * en.fz) || 1
    en.fx /= l; en.fz /= l
  }
  const sp = level.spawn
  s.actors.push({
    id: s.nextId++, track: 0, kind: 'player', alive: true, active: true, x: sp.x, z: sp.z, px: sp.x, pz: sp.z,
    yaw: sp.yaw, pitch: 0, cd: 0, punchCd: 0, weapon: level.startWeapon ? { ...level.startWeapon } : null,
  })
  for (const p of level.pickups) {
    s.pickups.push({ id: s.nextId++, x: p.x, z: p.z, y: p.y || 0.1, type: p.type, ammo: WEAPONS[p.type].ammo })
  }
  return s
}

export function cloneState(s) { return structuredClone(s) }

function actorInput(track, idx) {
  const o = idx * FIELDS
  const d = track.data
  return { x: dqPos(d[o]), z: dqPos(d[o + 1]), yaw: dqYaw(d[o + 2]), pitch: dqPitch(d[o + 3]), act: d[o + 4] }
}

export function aimDir(yaw, pitch) {
  const cp = dcos(pitch)
  return [-dsin(yaw) * cp, dsin(pitch), -dcos(yaw) * cp]
}

function norm3(x, y, z) {
  const l = Math.sqrt(x * x + y * y + z * z) || 1
  return [x / l, y / l, z / l]
}

function spreadDir(d, a, b) {
  // right = d x up, up' = right x d (no trig)
  let rx = -d[2], rz = d[0]
  const rl = Math.sqrt(rx * rx + rz * rz) || 1
  rx /= rl; rz /= rl
  const ux = -rz * d[1], uy = rz * d[0] - rx * d[2], uz = rx * d[1]
  return norm3(d[0] + rx * a + ux * b, d[1] + uy * b, d[2] + rz * a + uz * b)
}

function fire(s, emit, team, src, ox, oy, oz, dir, wtype, speedKey) {
  const w = WEAPONS[wtype]
  const sp = w[speedKey]
  for (let i = 0; i < w.pellets; i++) {
    let d = dir
    if (w.pellets > 1) {
      const p = SHOTGUN_PATTERN[i % SHOTGUN_PATTERN.length]
      d = spreadDir(dir, p[0] * w.spread, p[1] * w.spread)
    }
    s.bullets.push({
      id: s.nextId++, team, src, x: ox, y: oy, z: oz, px: ox, py: oy, pz: oz,
      vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, life: 4 * TPS, w: wtype,
    })
  }
  emit && emit({ t: 'shot', team, src, w: wtype, x: ox, y: oy, z: oz })
}

function addPoints(s, emit, kind, x, y, z, byEcho, ff) {
  const sc = s.score
  if (kind === 'PARRY') {
    sc.parries++
    let pts = 150
    let first = false
    if (!sc.kinds.PARRY) { sc.kinds.PARRY = 1; pts += 250; first = true } else sc.kinds.PARRY++
    sc.total += pts
    emit && emit({ t: 'points', kind, pts, label: KIND_LABEL.PARRY, first, combo: sc.combo, x, y, z })
    return
  }
  if (s.tick - sc.lastKill <= COMBO_WINDOW) sc.combo++
  else sc.combo = 1
  sc.lastKill = s.tick
  if (sc.combo > sc.maxCombo) sc.maxCombo = sc.combo
  sc.kills++
  if (byEcho) sc.echoKills++
  const mult = Math.min(1 + 0.5 * (sc.combo - 1), 5)
  sc.recent.push(kind)
  if (sc.recent.length > 3) sc.recent.shift()
  const style = sc.recent.length === 3 && sc.recent[0] !== sc.recent[1] && sc.recent[1] !== sc.recent[2] && sc.recent[0] !== sc.recent[2]
  let pts = BASE_POINTS[kind] * mult
  if (style) pts *= 1.5
  if (ff) pts *= 1.25
  pts = Math.round(pts)
  let first = false
  if (!sc.kinds[kind]) { sc.kinds[kind] = 1; pts += 250; first = true } else sc.kinds[kind]++
  sc.total += pts
  emit && emit({ t: 'points', kind, pts, label: KIND_LABEL[kind], first, style, ff, combo: sc.combo, mult, x, y, z })
}

function killEnemy(s, emit, e, kind, byEcho, dx, dy, dz, ff) {
  e.alive = false
  e.deadTick = s.tick
  if (e.weapon && e.type !== 'rusher') {
    s.pickups.push({ id: s.nextId++, x: e.x, z: e.z, y: 0.1, type: e.weapon.type, ammo: WEAPONS[e.weapon.type].ammo >> 1 })
  }
  emit && emit({ t: 'kill', id: e.id, etype: e.type, kind, x: e.x, z: e.z, dx, dy, dz })
  addPoints(s, emit, kind, e.x, 1.9, e.z, byEcho, ff)
}

function killActor(s, emit, a, dx, dz) {
  a.alive = false
  if (a.kind === 'player') {
    s.playerDead = true
    s.deathTick = s.tick
  } else if (a.weapon) {
    s.pickups.push({ id: s.nextId++, x: a.x, z: a.z, y: 0.1, type: a.weapon.type, ammo: a.weapon.ammo })
    a.weapon = null
  }
  emit && emit({ t: 'actorDie', id: a.id, kind: a.kind, x: a.x, z: a.z, dx, dz })
}

function nearestTarget(s, e) {
  let best = null, bd = 1e9
  for (const a of s.actors) {
    if (!a.alive || !a.active) continue
    const dx = a.x - e.x, dz = a.z - e.z
    const d = dx * dx + dz * dz
    if (d < bd) { bd = d; best = a }
  }
  return best
}

function moveEnemy(s, level, e, dx, dz, dist) {
  // try the direct direction, then rotate +-45 / +-90 degrees if blocked
  const tries = [[1, 0], [0.7071, 0.7071], [0.7071, -0.7071], [0, 1], [0, -1]]
  for (const [c, sn] of tries) {
    const mx = dx * c - dz * sn, mz = dx * sn + dz * c
    const nx = e.x + mx * dist, nz = e.z + mz * dist
    const [rx, rz] = pushOut(level.walls, nx, nz, 0.38)
    const moved = (rx - e.x) * mx + (rz - e.z) * mz
    if (moved > dist * 0.5) { e.x = rx; e.z = rz; e.walk += dist; return }
  }
}

function stepEnemy(s, level, e, emit) {
  const def = ENEMY[e.type]
  const tgt = nearestTarget(s, e)
  if (e.cd > 0) e.cd--
  if (!tgt) { e.state = 'move'; return }
  let dx = tgt.x - e.x, dz = tgt.z - e.z
  const dist = Math.sqrt(dx * dx + dz * dz) || 0.001
  dx /= dist; dz /= dist
  e.fx = dx; e.fz = dz
  const los = rayWalls(level.walls, e.x, 1.45, e.z, tgt.x, 1.45, tgt.z) < 0

  if (e.type === 'rusher') {
    if (e.state === 'windup') {
      e.timer--
      if (e.timer <= 0) {
        e.state = 'move'
        e.cd = def.cd
        emit && emit({ t: 'swing', id: e.id, x: e.x, z: e.z })
        if (dist < def.range + 0.5) killActor(s, emit, tgt, dx, dz)
      }
      return
    }
    if (dist < def.range && e.cd <= 0) {
      e.state = 'windup'
      e.timer = def.windup
      emit && emit({ t: 'windup', id: e.id })
      return
    }
    if (dist > 1.1) moveEnemy(s, level, e, dx, dz, def.speed * DT)
    return
  }

  if (e.state === 'windup') {
    e.timer--
    if (e.timer > 8) {
      const ty = 1.3 + (e.type === 'sniper' ? 0.15 : 0)
      const d = norm3(tgt.x - e.x, ty - 1.45, tgt.z - e.z)
      e.ax = d[0]; e.ay = d[1]; e.az = d[2]
    }
    if (e.timer <= 0) {
      e.state = 'move'
      e.cd = def.cd + Math.floor(rngNext(s) * def.cdR)
      const jit = e.type === 'sniper' ? 0.004 : 0.03
      const d = norm3(e.ax + (rngNext(s) - 0.5) * jit, e.ay + (rngNext(s) - 0.5) * jit, e.az + (rngNext(s) - 0.5) * jit)
      fire(s, emit, 'e', e.id, e.x + d[0] * 0.55, 1.45, e.z + d[2] * 0.55, d, e.weapon.type, 'eSpeed')
    }
    return
  }

  if (los && dist <= def.range && e.cd <= 0) {
    e.state = 'windup'
    e.timer = def.windup
    const d = norm3(tgt.x - e.x, 1.3 - 1.45, tgt.z - e.z)
    e.ax = d[0]; e.ay = d[1]; e.az = d[2]
    emit && emit({ t: 'windup', id: e.id })
    return
  }
  if (def.speed <= 0) return
  e.strafeT--
  if (e.strafeT <= 0) { e.strafeT = 60 + Math.floor(rngNext(s) * 90); if (rngNext(s) < 0.5) e.strafe = -e.strafe }
  let mx, mz
  if (!los || dist > def.range) { mx = dx; mz = dz }
  else if (dist < def.prefer * 0.6) { mx = -dx * 0.8 + -dz * e.strafe * 0.6; mz = -dz * 0.8 + dx * e.strafe * 0.6 }
  else { mx = -dz * e.strafe + dx * 0.25; mz = dx * e.strafe + dz * 0.25 }
  const ml = Math.sqrt(mx * mx + mz * mz) || 1
  moveEnemy(s, level, e, mx / ml, mz / ml, def.speed * DT)
}

function stepActor(s, ctx, a, emit) {
  const tr = ctx.tracks[a.track]
  const idx = s.tick - tr.spawnTick
  a.px = a.x; a.pz = a.z
  if (idx >= tr.len) {
    if (a.kind === 'echo') {
      a.active = false
      emit && emit({ t: 'echoEnd', id: a.id, x: a.x, z: a.z })
    }
    return 0
  }
  const inp = actorInput(tr, idx)
  a.x = inp.x; a.z = inp.z; a.yaw = inp.yaw; a.pitch = inp.pitch
  if (a.cd > 0) a.cd--
  if (a.punchCd > 0) a.punchCd--
  const isEcho = a.kind === 'echo'
  const ff = !isEcho && (inp.act & ACT.FF) !== 0

  // pick up: automatic when empty-handed, or swap on PICK
  let pickR = a.weapon ? 0 : 1.25
  if (inp.act & ACT.PICK) pickR = 2.3
  if (pickR > 0) {
    let best = -1, bd = pickR * pickR
    for (let i = 0; i < s.pickups.length; i++) {
      const p = s.pickups[i]
      const dx = p.x - a.x, dz = p.z - a.z
      const d = dx * dx + dz * dz
      if (d < bd) { bd = d; best = i }
    }
    if (best >= 0) {
      const p = s.pickups[best]
      s.pickups.splice(best, 1)
      if (a.weapon) s.pickups.push({ id: s.nextId++, x: a.x, z: a.z, y: 0.1, type: a.weapon.type, ammo: a.weapon.ammo })
      a.weapon = { type: p.type, ammo: p.ammo }
      a.cd = 6
      emit && emit({ t: 'pickup', id: a.id, kind: a.kind, w: p.type })
    }
  }

  const dir = aimDir(a.yaw, a.pitch)
  if (inp.act & ACT.THROW && a.weapon) {
    const sp = 21
    s.throws.push({
      id: s.nextId++, src: a.id, echo: isEcho, x: a.x + dir[0] * 0.5, y: EYE - 0.15 + dir[1] * 0.5, z: a.z + dir[2] * 0.5,
      px: a.x, py: EYE, pz: a.z, vx: dir[0] * sp, vy: dir[1] * sp + 1.2, vz: dir[2] * sp, life: 50, type: a.weapon.type, ammo: a.weapon.ammo, spin: 0,
    })
    a.weapon = null
    emit && emit({ t: 'throw', id: a.id, kind: a.kind })
  } else if (inp.act & ACT.FIRE) {
    if (a.weapon) {
      if (a.cd <= 0) {
        if (a.weapon.ammo > 0) {
          a.weapon.ammo--
          a.cd = WEAPONS[a.weapon.type].cd
          fire(s, emit, 'p', a.id, a.x + dir[0] * 0.4, EYE - 0.12 + dir[1] * 0.4, a.z + dir[2] * 0.4, dir, a.weapon.type, 'pSpeed')
        } else {
          a.cd = 10
          emit && emit({ t: 'dry', id: a.id, kind: a.kind })
        }
      }
    } else if (a.punchCd <= 0) {
      a.punchCd = 22
      let hit = null, hd = 2.2 * 2.2
      for (const e of s.enemies) {
        if (!e.alive || !e.active) continue
        const dx = e.x - a.x, dz = e.z - a.z
        const d2 = dx * dx + dz * dz
        if (d2 > hd) continue
        const d = Math.sqrt(d2) || 1
        const fl = Math.sqrt(dir[0] * dir[0] + dir[2] * dir[2]) || 1
        if ((dx * dir[0] + dz * dir[2]) / (d * fl) < 0.55) continue
        hit = e; hd = d2
      }
      emit && emit({ t: 'punch', id: a.id, kind: a.kind, hit: !!hit })
      if (hit) killEnemy(s, emit, hit, isEcho ? 'ECHO' : 'PUNCH', isEcho, dir[0], 0.2, dir[2], ff)
    }
  }
  return ff
}

function stepBullets(s, level, emit, ff) {
  // parries: player-team bullets/throws vs enemy bullets, exact closest approach over the tick
  for (let i = 0; i < s.bullets.length; i++) {
    const eb = s.bullets[i]
    if (eb.team !== 'e' || eb.life <= 0) continue
    const others = []
    for (const pb of s.bullets) if (pb.team === 'p' && pb.life > 0) others.push([pb, 0.3])
    for (const th of s.throws) if (th.life > 0) others.push([th, 0.5])
    for (const [pb, rad] of others) {
      const wx = eb.x - pb.x, wy = eb.y - pb.y, wz = eb.z - pb.z
      const ux = (eb.vx - pb.vx) * DT, uy = (eb.vy - pb.vy) * DT, uz = (eb.vz - pb.vz) * DT
      const uu = ux * ux + uy * uy + uz * uz
      let t = uu > 0 ? -(wx * ux + wy * uy + wz * uz) / uu : 0
      if (t < 0) t = 0; else if (t > 1) t = 1
      const cx = wx + ux * t, cy = wy + uy * t, cz = wz + uz * t
      if (cx * cx + cy * cy + cz * cz < rad * rad) {
        eb.life = 0
        if (pb.team === 'p') pb.life = 0
        emit && emit({ t: 'parry', x: eb.x + eb.vx * DT * t, y: eb.y + eb.vy * DT * t, z: eb.z + eb.vz * DT * t })
        addPoints(s, emit, 'PARRY', eb.x, eb.y + 0.4, eb.z, false, ff)
        break
      }
    }
  }

  for (const b of s.bullets) {
    if (b.life <= 0) continue
    b.life--
    b.px = b.x; b.py = b.y; b.pz = b.z
    const qx = b.x + b.vx * DT, qy = b.y + b.vy * DT, qz = b.z + b.vz * DT
    let tHit = rayWalls(level.walls, b.x, b.y, b.z, qx, qy, qz)
    if (qy < 0 && (tHit < 0 || -b.y / (qy - b.y) < tHit)) tHit = b.y / (b.y - qy)
    let victim = null, vkind = 0, head = false
    const consider = (t, obj, k, h) => {
      if (t >= 0 && (tHit < 0 || t < tHit) && (victim === null || t <= vt)) { victim = obj; vkind = k; head = h; vt = t }
    }
    let vt = 1e9
    if (b.team === 'e') {
      for (const a of s.actors) {
        if (!a.alive || !a.active) continue
        for (const sp of ACTOR_SPHERES) consider(segSphere(b.x, b.y, b.z, qx, qy, qz, a.x, sp[0], a.z, sp[1]), a, 1, false)
      }
    }
    for (const e of s.enemies) {
      if (!e.alive || !e.active || (b.team === 'e' && e.id === b.src)) continue
      for (const sp of ENEMY_SPHERES) consider(segSphere(b.x, b.y, b.z, qx, qy, qz, e.x, sp[0], e.z, sp[1]), e, 2, sp[2] === 1)
    }
    if (victim) {
      const t = vt
      b.x = b.x + (qx - b.x) * t; b.y = b.y + (qy - b.y) * t; b.z = b.z + (qz - b.z) * t
      b.life = 0
      const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 1
      if (vkind === 1) killActor(s, emit, victim, b.vx / sp, b.vz / sp)
      else {
        let kind
        if (b.team === 'e') kind = 'CROSSFIRE'
        else {
          const shooter = s.actors.find((a) => a.id === b.src)
          if (shooter && shooter.kind === 'echo') kind = 'ECHO'
          else kind = head ? 'HEADSHOT' : 'SHOT'
        }
        killEnemy(s, emit, victim, kind, kind === 'ECHO', b.vx / sp, b.vy / sp, b.vz / sp, ff)
      }
    } else if (tHit >= 0) {
      b.x = b.x + (qx - b.x) * tHit; b.y = b.y + (qy - b.y) * tHit; b.z = b.z + (qz - b.z) * tHit
      b.life = 0
      emit && emit({ t: 'spark', x: b.x, y: b.y, z: b.z, team: b.team })
    } else {
      b.x = qx; b.y = qy; b.z = qz
    }
  }
  s.bullets = s.bullets.filter((b) => b.life > 0)

  for (const th of s.throws) {
    if (th.life <= 0) continue
    th.life--
    th.spin++
    th.px = th.x; th.py = th.y; th.pz = th.z
    th.vy -= 9 * DT
    const qx = th.x + th.vx * DT, qy = th.y + th.vy * DT, qz = th.z + th.vz * DT
    let tHit = rayWalls(level.walls, th.x, th.y, th.z, qx, qy, qz)
    let land = th.life <= 0 || qy <= 0.1
    let victim = null, vt = 1e9
    for (const e of s.enemies) {
      if (!e.alive || !e.active) continue
      for (const sp of ENEMY_SPHERES) {
        const t = segSphere(th.x, th.y, th.z, qx, qy, qz, e.x, sp[0], e.z, sp[1] + 0.18)
        if (t >= 0 && (tHit < 0 || t < tHit) && t < vt) { victim = e; vt = t }
      }
    }
    if (victim) {
      const sp = Math.sqrt(th.vx * th.vx + th.vz * th.vz) || 1
      killEnemy(s, emit, victim, th.echo ? 'ECHO' : 'THROW', th.echo, th.vx / sp, 0.3, th.vz / sp, ff)
      th.x = victim.x; th.z = victim.z
      land = true
    } else if (tHit >= 0) {
      th.x = th.x + (qx - th.x) * tHit - th.vx * DT * 0.3
      th.z = th.z + (qz - th.z) * tHit - th.vz * DT * 0.3
      land = true
      emit && emit({ t: 'clank', x: th.x, y: th.y, z: th.z })
    } else {
      th.x = qx; th.y = qy; th.z = qz
    }
    if (land) {
      th.life = 0
      const [x, z] = pushOut(level.walls, th.x, th.z, 0.3)
      s.pickups.push({ id: s.nextId++, x, z, y: 0.1, type: th.type, ammo: th.ammo })
    }
  }
  s.throws = s.throws.filter((t) => t.life > 0)
}

export function step(s, ctx, emit) {
  const level = ctx.level
  for (const e of s.enemies) {
    if (!e.active && e.alive && e.spawnTick <= s.tick) {
      e.active = true
      emit && emit({ t: 'spawn', id: e.id, x: e.x, z: e.z })
    }
  }
  for (let i = 0; i < ctx.tracks.length; i++) {
    const tr = ctx.tracks[i]
    if (i === 0 || tr.spawnTick !== s.tick || !(tr.len > 0)) continue
    if (s.actors.some((a) => a.track === i)) continue
    const x = dqPos(tr.data[0]), z = dqPos(tr.data[1])
    s.actors.push({
      id: s.nextId++, track: i, kind: 'echo', alive: true, active: true,
      x, z, px: x, pz: z, yaw: 0, pitch: 0, cd: 0, punchCd: 0,
      weapon: tr.weapon ? { type: tr.weapon.type, ammo: tr.weapon.ammo } : null,
    })
    emit && emit({ t: 'echoSpawn', x, z })
  }

  let ff = false
  for (const a of s.actors) {
    if (!a.alive || !a.active) continue
    if (stepActor(s, ctx, a, emit)) ff = true
  }
  for (const e of s.enemies) {
    e.px = e.x; e.pz = e.z
    if (e.alive && e.active) stepEnemy(s, level, e, emit)
  }
  // keep enemies apart
  for (let i = 0; i < s.enemies.length; i++) {
    const a = s.enemies[i]
    if (!a.alive || !a.active) continue
    for (let j = i + 1; j < s.enemies.length; j++) {
      const b = s.enemies[j]
      if (!b.alive || !b.active) continue
      const dx = b.x - a.x, dz = b.z - a.z
      const d2 = dx * dx + dz * dz
      if (d2 < 0.81 && d2 > 1e-8) {
        const d = Math.sqrt(d2)
        const push = (0.9 - d) * 0.5
        a.x -= (dx / d) * push; a.z -= (dz / d) * push
        b.x += (dx / d) * push; b.z += (dz / d) * push
      }
    }
  }
  stepBullets(s, level, emit, ff)

  if (!s.cleared && s.enemies.every((e) => !e.alive)) {
    s.cleared = true
    s.clearTick = s.tick
    emit && emit({ t: 'cleared' })
  }
  s.tick++
}

// Score breakdown at the end of a run. Bonuses use only replay-recorded facts.
export function finalScore(level, state, chargesUsed) {
  const secs = state.clearTick / TPS
  const time = Math.max(0, Math.round((level.par - secs) * 120))
  const unused = level.charges - chargesUsed
  const chrono = unused * 400
  const purist = chargesUsed === 0 ? 1000 : 0
  const kinds = Object.keys(state.score.kinds).length
  const variety = kinds >= 4 ? (kinds - 3) * 500 : 0
  return {
    combat: state.score.total, time, chrono, purist, variety,
    total: state.score.total + time + chrono + purist + variety,
    secs, kinds,
  }
}
