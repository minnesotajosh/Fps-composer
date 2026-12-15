// The deterministic world simulation. step(state, ctx, emit) advances one tick.
// The state is plain data (structuredClone-able); ctx holds the immutable inputs
// (level + every actor's recorded pose track). Same ctx => same result, on any machine.

import { dsin, dcos, rngNext, dqPos, dqYaw, dqPitch, segSphere, rayWalls, pushOut, pushOutAbove } from './dmath.js'

export const TPS = 60
export const DT = 1 / TPS
// SLIDE: low profile (crouched or sliding). RAIL: grinding a rail. KICK: the kick key.
// RELOAD: the reload key. SLOW: bullet time is on (it drains the meter while set).
export const ACT = { FIRE: 1, THROW: 2, PICK: 4, FF: 8, KICK: 16, SLIDE: 32, RAIL: 64, RELOAD: 128, SLOW: 256 }
export const FIELDS = 6 // x, z, yaw, pitch, act, y (feet height)

// Ammo is endless, but magazines are not. ammo: rounds in a full magazine. reload: ticks to
// reload. dmg: a player round's damage (a headshot does HEAD_MULT times that). eDmg: an enemy
// round's damage to you. zoom: how far aiming narrows the view (0..1 of the field of view).
// burst: rounds one pull of the trigger fires, burstGap ticks apart.
export const WEAPONS = {
  pistol: { ammo: 12, reload: 50, cd: 12, pSpeed: 46, eSpeed: 15, pellets: 1, spread: 0, dmg: 48, eDmg: 25, zoom: 0.3 },
  shotgun: { ammo: 6, reload: 70, cd: 40, pSpeed: 38, eSpeed: 13, pellets: 6, spread: 0.075, dmg: 24, eDmg: 12, zoom: 0.25 },
  rifle: { ammo: 5, reload: 80, cd: 34, pSpeed: 90, eSpeed: 42, pellets: 1, spread: 0, dmg: 110, eDmg: 70, zoom: 0.8 },
  ar: { ammo: 30, reload: 65, cd: 22, pSpeed: 62, eSpeed: 20, pellets: 1, spread: 0, dmg: 30, eDmg: 15, zoom: 0.55, burst: 3, burstGap: 4 },
  // thrown, never loaded: it always flies back to the hand that threw it
  boomerang: { ammo: 1, reload: 1, cd: 12, boomerang: true, zoom: 0.2 },
}
export const HEAD_MULT = 2.5
// A gun as it is held or lies on the floor. out: a boomerang that is in the air.
const gun = (type, ammo, rl = 0) => ({ type, ammo: ammo ?? WEAPONS[type].ammo, rl, out: false })
// A gun an enemy drops: half a magazine.
const dropped = (type) => gun(type, Math.max(1, WEAPONS[type].ammo >> 1))
export const WEAPON_IDS = ['pistol', 'shotgun', 'rifle', 'ar', 'boomerang']

// The player's health. It comes back on its own after REGEN_DELAY ticks without a hit.
export const HP_MAX = 100
export const REGEN_DELAY = 150
export const REGEN = 0.8
const MELEE_DMG = 45

export const ENEMY = {
  gunner: { speed: 2.1, weapon: 'pistol', range: 17, prefer: 8, windup: 44, cd: 80, cdR: 50, hp: 100 },
  shotgunner: { speed: 2.6, weapon: 'shotgun', range: 9, prefer: 4, windup: 38, cd: 95, cdR: 40, hp: 120 },
  rusher: { speed: 3.7, weapon: null, range: 1.7, prefer: 0, windup: 18, cd: 40, cdR: 10, hp: 80 },
  sniper: { speed: 0, weapon: 'rifle', range: 70, prefer: 99, windup: 105, cd: 120, cdR: 60, hp: 90 },
  // flies at fly metres, over low cover; a kick or a juggle brings it down for good
  drone: { speed: 2.6, weapon: 'pistol', range: 18, prefer: 7, windup: 40, cd: 90, cdR: 50, fly: 2.4, hp: 70 },
}

// Kills within MULTI_WINDOW ticks of each other are a multi-kill: a bonus, and an extra step of combo.
export const MULTI_WINDOW = 75
export const MULTI_BONUS = [0, 0, 150, 300, 500, 800]
export const MULTI_LABEL = ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'MULTI KILL']

// Bullet time, in meter units: full is BT_MAX. It drains while on, refills slowly, and kills refill it fast.
export const BT_MAX = 1000
export const BT_DRAIN = 22 // a full meter lasts 45 ticks of slowed world time
export const BT_REGEN = 1 // about 17 seconds from empty to full
export const BT_KILL = 220 // a kill by the player
export const BT_STUNT = 60

// Kills. Each kind pays once big the first time it is used in a run.
export const BASE_POINTS = {
  SHOT: 100, HEADSHOT: 175, PUNCH: 225, THROW: 225, CROSSFIRE: 300, ECHO: 175,
  SLAM: 325, AIRSHOT: 300, JUGGLE: 300, CRASH: 300, RICOCHET: 350, BOOMERANG: 200,
}
// Stunts: no kill, but they score and keep the combo chain alive.
export const STUNT_POINTS = { PARRY: 150, LAUNCH: 100, TACKLE: 150, DISARM: 200, BOUNCE: 90, CATCH: 200 }
// How the player was moving when they scored a kill.
export const MOD_MULT = { SLIDE: 1.25, AERIAL: 1.25, GRIND: 1.5 }
export const KIND_LABEL = {
  SHOT: 'SHOT', HEADSHOT: 'HEADSHOT', PUNCH: 'PUNCH', THROW: 'THROWN', CROSSFIRE: 'CROSSFIRE',
  SLAM: 'WALL SLAM', AIRSHOT: 'AIRSHOT', JUGGLE: 'JUGGLE',
  SLIDE: 'SLIDE KILL', AERIAL: 'MIDAIR KILL', GRIND: 'RAIL KILL',
  LAUNCH: 'LAUNCH', TACKLE: 'TACKLE', DISARM: 'DISARM', PARRY: 'PARRY',
  ECHO: 'ECHO KILL', BOUNCE: 'BOUNCE', CRASH: 'CRASH', RICOCHET: 'RICOCHET', CATCH: 'CATCH', BOOMERANG: 'BOOMERANG',
}
export const COMBO_WINDOW = 150
export const EYE = 1.6
export const EYE_LOW = 0.95
export const GRAV = 16
const JUGGLE_KILL = 3
const THROW_BOUNCES = 3 // a thrown gun that kills flies back to its thrower, up to this many times
const CATCH_R = 1.3 // how close a returning gun must pass to be caught

// Send a thrown gun back along an arc that ends at the thrower's chest.
function bounceBack(s, th, by) {
  th.bounces = (th.bounces || 0) + 1
  const tx = by.x, ty = by.y + 1.2, tz = by.z
  const dx = tx - th.x, dy = ty - th.y, dz = tz - th.z
  const d = Math.sqrt(dx * dx + dz * dz)
  const T = Math.max(0.35, Math.min(0.9, d / 14))
  th.vx = dx / T; th.vz = dz / T
  th.vy = dy / T + 0.5 * 9 * T
  th.life = Math.ceil(T * TPS) + 45
}

const ACTOR_SPHERES = [[1.58, 0.26], [1.15, 0.34], [0.6, 0.3]]
const ACTOR_LOW = [[0.98, 0.26], [0.62, 0.34], [0.28, 0.26]]
const SHOTGUN_PATTERN = [[0, 0], [1, 0.3], [-1, 0.3], [0.5, -0.9], [-0.5, -0.9], [0, 1]]

export const eyeOf = (a) => a.y + (a.low ? EYE_LOW : EYE)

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
    score: { total: 0, combo: 0, maxCombo: 0, lastKill: -9999, kills: 0, kinds: {}, recent: [], parries: 0, echoKills: 0, stunts: 0, maxJuggle: 0, multi: 0, mkTick: -9999, maxMulti: 0 },
    playerDead: false,
    deathTick: -1,
    cleared: false,
    clearTick: -1,
    bt: BT_MAX,
  }
  for (const e of level.enemies) {
    const def = ENEMY[e.type]
    s.enemies.push({
      id: s.nextId++, type: e.type, x: e.x, z: e.z, y: def.fly || 0, px: e.x, pz: e.z, py: def.fly || 0, fly: !!def.fly, hover: e.h || def.fly || 0,
      fx: -e.x, fz: -e.z, alive: true, active: false, spawnTick: Math.round((e.t || 0) * TPS),
      state: 'move', timer: 0, cd: 50 + Math.floor(rngNext(s) * 70), strafe: rngNext(s) < 0.5 ? -1 : 1, strafeT: 0,
      weapon: def.weapon ? { type: def.weapon, ammo: 999 } : null, ax: 0, ay: 0, az: -1, walk: 0, deadTick: -1,
      air: false, vx: 0, vy: 0, vz: 0, airT: 0, juggle: 0, jcd: 0, down: 0, disarmed: false, lby: 0, hitCd: 0,
      passive: !!e.passive, hp: def.hp, maxHp: def.hp,
    })
    const en = s.enemies[s.enemies.length - 1]
    const l = Math.sqrt(en.fx * en.fx + en.fz * en.fz) || 1
    en.fx /= l; en.fz /= l
  }
  const sp = level.spawn
  s.actors.push(newActor(s, 0, 'player', sp.x, sp.z, level.startWeapon))
  s.actors[0].yaw = sp.yaw
  s.actors[0].y = s.actors[0].py = sp.y || 0
  for (const p of level.pickups) {
    s.pickups.push({ id: s.nextId++, x: p.x, z: p.z, y: p.y || 0.1, ...gun(p.type) })
  }
  return s
}

function newActor(s, track, kind, x, z, weapon) {
  return {
    id: s.nextId++, track, kind, alive: true, active: true, x, z, y: 0, px: x, pz: z, py: 0,
    yaw: 0, pitch: 0, act: 0, low: false, spd: 0, cd: 0, punchCd: 0, kickCd: 0, burst: 0, bcd: 0,
    hp: HP_MAX, hurtTick: -9999,
    weapon: weapon ? gun(weapon.type, Math.min(weapon.ammo, WEAPONS[weapon.type].ammo), weapon.rl) : null,
  }
}

export function cloneState(s) { return structuredClone(s) }

function actorInput(track, idx) {
  const o = idx * FIELDS
  const d = track.data
  return { x: dqPos(d[o]), z: dqPos(d[o + 1]), yaw: dqYaw(d[o + 2]), pitch: dqPitch(d[o + 3]), act: d[o + 4], y: dqPos(d[o + 5]) }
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

// Hit spheres of an enemy as [cx, cy, cz, r, isHead]. Knocked-down enemies lie on their back.
export function enemySpheres(e) {
  if (e.fly) {
    // a round body with its eye out in front: the eye counts as the head
    return [
      [e.x + e.fx * 0.34, e.y, e.z + e.fz * 0.34, 0.19, 1],
      [e.x, e.y, e.z, 0.42, 0],
    ]
  }
  if (e.down > 0 && !e.air) {
    return [
      [e.x - e.fx * 1.62, 0.28, e.z - e.fz * 1.62, 0.27, 1],
      [e.x - e.fx * 1.1, 0.3, e.z - e.fz * 1.1, 0.4, 0],
      [e.x - e.fx * 0.45, 0.25, e.z - e.fz * 0.45, 0.32, 0],
    ]
  }
  return [
    [e.x, e.y + 1.72, e.z, 0.25, 1],
    [e.x, e.y + 1.2, e.z, 0.38, 0],
    [e.x, e.y + 0.62, e.z, 0.3, 0],
  ]
}

// The gun in an enemy's right hand: a small target that disarms instead of killing.
export function gunSphere(e) {
  if (!e.weapon || e.air || e.fly || e.down > 0 || e.type === 'rusher') return null
  const wind = e.state === 'windup'
  const fx = wind ? e.ax : e.fx, fz = wind ? e.az : e.fz
  const l = Math.sqrt(fx * fx + fz * fz) || 1
  const ux = fx / l, uz = fz / l
  const fwd = wind ? 0.62 : 0.5
  return [e.x + ux * fwd + uz * 0.35, e.y + (wind ? 1.52 : 1.22), e.z + uz * fwd - ux * 0.35, 0.19]
}

function fire(s, emit, team, src, ox, oy, oz, dir, wtype, speedKey, mods) {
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
      vx: d[0] * sp, vy: d[1] * sp, vz: d[2] * sp, life: 4 * TPS, w: wtype, mods,
    })
  }
  emit && emit({ t: 'shot', team, src, w: wtype, x: ox, y: oy, z: oz })
}

const comboMult = (combo) => Math.min(1 + 0.5 * (combo - 1), 5)

// A stunt pays at the running combo multiplier and keeps the chain from timing out.
function addStunt(s, emit, kind, x, y, z, extra) {
  const sc = s.score
  const live = sc.combo > 0 && s.tick - sc.lastKill <= COMBO_WINDOW
  const mult = live ? comboMult(sc.combo) : 1
  if (live) sc.lastKill = s.tick
  let pts = Math.round(STUNT_POINTS[kind] * mult)
  let first = false
  if (kind !== 'BOUNCE') {
    if (!sc.kinds[kind]) { sc.kinds[kind] = 1; pts += 250; first = true } else sc.kinds[kind]++
  }
  if (kind === 'PARRY') sc.parries++
  sc.stunts++
  s.bt = Math.min(BT_MAX, s.bt + BT_STUNT)
  sc.total += pts
  emit && emit({ t: 'points', kind, pts, label: (extra && extra.label) || KIND_LABEL[kind], first, combo: sc.combo, mult: live ? mult : 1, stunt: true, x, y, z })
}

function addPoints(s, emit, kind, x, y, z, byEcho, mods) {
  const sc = s.score
  // kills close together are a multi-kill, which also pushes the combo up a further step
  if (s.tick - sc.mkTick <= MULTI_WINDOW) sc.multi++
  else sc.multi = 1
  sc.mkTick = s.tick
  if (sc.multi > sc.maxMulti) sc.maxMulti = sc.multi
  if (s.tick - sc.lastKill <= COMBO_WINDOW) sc.combo += sc.multi >= 2 ? 2 : 1
  else sc.combo = 1
  sc.lastKill = s.tick
  if (sc.combo > sc.maxCombo) sc.maxCombo = sc.combo
  sc.kills++
  if (byEcho) sc.echoKills++
  const mult = comboMult(sc.combo)
  sc.recent.push(kind)
  if (sc.recent.length > 3) sc.recent.shift()
  const style = sc.recent.length === 3 && sc.recent[0] !== sc.recent[1] && sc.recent[1] !== sc.recent[2] && sc.recent[0] !== sc.recent[2]
  let pts = BASE_POINTS[kind] * mult
  if (style) pts *= 1.5
  const tags = mods || []
  for (const m of tags) pts *= MOD_MULT[m]
  pts = Math.round(pts)
  let first = false
  if (!sc.kinds[kind]) { sc.kinds[kind] = 1; pts += 250; first = true } else sc.kinds[kind]++
  for (const m of tags) {
    if (!sc.kinds[m]) { sc.kinds[m] = 1; pts += 250; first = true } else sc.kinds[m]++
  }
  const mk = Math.min(sc.multi, MULTI_BONUS.length - 1)
  const multi = sc.multi >= 2 ? MULTI_LABEL[mk] : null
  if (multi) pts += MULTI_BONUS[mk]
  sc.total += pts
  const label = [KIND_LABEL[kind], ...tags.map((m) => KIND_LABEL[m].replace(' KILL', ''))].join(' + ')
  emit && emit({ t: 'points', kind, pts, label, first, style, mods: tags, combo: sc.combo, mult, multi, multiN: sc.multi, x, y, z })
}

// The way the player is moving right now, as kill modifiers.
function moveMods(a) {
  if (!a || a.kind !== 'player') return null
  const m = []
  if (a.act & ACT.RAIL) m.push('GRIND')
  else if (a.y > 0.4) m.push('AERIAL')
  if (a.low && a.spd > 5.5 && !(a.act & ACT.RAIL)) m.push('SLIDE')
  return m.length ? m : null
}

function killEnemy(s, emit, e, kind, by, dx, dy, dz, mods) {
  e.alive = false
  e.deadTick = s.tick
  const byEcho = !!(by && by.kind === 'echo')
  if (by && by.kind === 'player') s.bt = Math.min(BT_MAX, s.bt + BT_KILL)
  if (e.weapon && e.type !== 'rusher') {
    const [x, z] = pushOut(s._walls, e.x, e.z, 0.3)
    s.pickups.push({ id: s.nextId++, x, z, y: 0.1, ...dropped(e.weapon.type) })
  }
  if (e.air && e.juggle > s.score.maxJuggle) s.score.maxJuggle = e.juggle
  emit && emit({ t: 'kill', id: e.id, etype: e.type, kind, x: e.x, y: e.y, z: e.z, dx, dy, dz })
  addPoints(s, emit, byEcho && kind !== 'CROSSFIRE' ? 'ECHO' : kind, e.x, e.y + 1.9, e.z, byEcho, byEcho ? null : mods)
}

function killActor(s, emit, a, dx, dz) {
  a.alive = false
  if (a.kind === 'player') {
    s.playerDead = true
    s.deathTick = s.tick
  } else if (a.weapon) {
    if (!a.weapon.out) s.pickups.push({ id: s.nextId++, x: a.x, z: a.z, y: 0.1, ...gun(a.weapon.type, a.weapon.ammo) })
    a.weapon = null
  }
  emit && emit({ t: 'actorDie', id: a.id, kind: a.kind, x: a.x, y: a.y, z: a.z, dx, dz })
}

// A hit on the player or a ghost. Health comes back after a while without one.
function hurtActor(s, emit, a, dmg, dx, dz) {
  a.hp -= dmg
  a.hurtTick = s.tick
  if (a.hp <= 0) { a.hp = 0; killActor(s, emit, a, dx, dz); return }
  emit && emit({ t: 'hurt', id: a.id, kind: a.kind, dmg, hp: a.hp, dx, dz })
}

// A round that does not kill outright: it takes health, a headshot HEAD_MULT times as much.
function hurtEnemy(s, emit, e, dmg, head, kind, by, dx, dy, dz, mods) {
  e.hp -= dmg
  if (e.hp <= 0) { e.hp = 0; killEnemy(s, emit, e, kind, by, dx, dy, dz, mods); return }
  emit && emit({ t: 'hit', id: e.id, head, dmg, hp: e.hp, max: e.maxHp, x: e.x, y: e.y + (head ? 1.75 : 1.2), z: e.z, mine: !!(by && by.kind === 'player') })
}

// Send an enemy into the air. It drops out of any attack it was winding up.
function launch(s, emit, e, vx, vy, vz, byId) {
  e.air = true
  e.vx = vx; e.vy = vy; e.vz = vz
  e.state = 'move'; e.timer = 0
  e.down = 0
  e.airT = 0
  e.lby = byId
  emit && emit({ t: 'launch', id: e.id, x: e.x, y: e.y, z: e.z })
}

function disarm(s, emit, e, dx, dz) {
  const w = e.weapon
  e.weapon = null
  e.disarmed = true
  e.state = 'move'
  e.timer = 0
  e.cd = 45
  const [x, z] = pushOut(s._walls, e.x + dx * 1.3, e.z + dz * 1.3, 0.3)
  s.pickups.push({ id: s.nextId++, x, z, y: 0.1, ...dropped(w.type) })
  emit && emit({ t: 'disarm', id: e.id, w: w.type, x: e.x, y: 1.3, z: e.z })
  addStunt(s, emit, 'DISARM', e.x, 1.9, e.z)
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

// Ballistic flight after a kick, a slide tackle or a juggling shot.
function stepAirborne(s, level, e, emit) {
  if (e.jcd > 0) e.jcd--
  e.airT++
  e.vy -= GRAV * DT
  const nx = e.x + e.vx * DT, nz = e.z + e.vz * DT
  const ny = e.y + e.vy * DT
  const [rx, rz] = pushOutAbove(level.walls, nx, nz, 0.36, ny + 0.3)
  const hsp = Math.sqrt(e.vx * e.vx + e.vz * e.vz)
  const bx = rx - nx, bz = rz - nz
  e.x = rx; e.z = rz
  if (bx * bx + bz * bz > 1e-6) {
    if (hsp > 1.8 && e.airT > 2) {
      const by = s.actors.find((a) => a.id === e.lby)
      killEnemy(s, emit, e, 'SLAM', by, e.vx / hsp, 0.2, e.vz / hsp, null)
      emit && emit({ t: 'slam', x: e.x, y: e.y + 1, z: e.z })
      return
    }
    e.vx *= -0.2; e.vz *= -0.2
  }
  // a body in flight bowls over anyone it hits
  if (hsp > 1.8) {
    for (const o of s.enemies) {
      if (o === e || !o.alive || !o.active || o.air) continue
      const dx = o.x - e.x, dz = o.z - e.z
      if (dx * dx + dz * dz < 0.72 && ny < 1.4) {
        launch(s, emit, o, e.vx * 0.6, 7.5, e.vz * 0.6, e.lby)
        addStunt(s, emit, 'LAUNCH', o.x, 1.9, o.z, { label: 'KNOCK-ON' })
        e.vx *= 0.5; e.vz *= 0.5
      }
    }
  }
  if (e.fly && ny <= 0.3) {
    // a drone knocked out of its hover does not get up again
    e.y = 0.3
    const by = s.actors.find((a) => a.id === e.lby)
    killEnemy(s, emit, e, 'CRASH', by, e.vx / (hsp || 1), 0.4, e.vz / (hsp || 1), null)
    emit && emit({ t: 'slam', x: e.x, y: 0.4, z: e.z })
    return
  }
  if (ny <= 0) {
    e.y = 0
    e.air = false
    e.vx = e.vy = e.vz = 0
    e.down = 75
    e.juggle = 0
    emit && emit({ t: 'land', id: e.id, x: e.x, z: e.z })
  } else e.y = ny
}

// Fly toward a spot over the floor, passing over anything lower than the hover height.
function moveFlyer(level, e, dx, dz, dist) {
  const [rx, rz] = pushOutAbove(level.walls, e.x + dx * dist, e.z + dz * dist, 0.5, e.y - 0.45)
  e.x = rx; e.z = rz; e.walk += dist
}

function stepDrone(s, level, e, emit, tgt) {
  const def = ENEMY.drone
  // a slow bob around the hover height
  const want = e.hover + 0.18 * dsin(s.tick * 0.06 + e.id)
  e.y += (want - e.y) * 0.1
  if (e.cd > 0) e.cd--
  if (!tgt) { e.state = 'move'; return }
  let dx = tgt.x - e.x, dz = tgt.z - e.z
  const dist = Math.sqrt(dx * dx + dz * dz) || 0.001
  dx /= dist; dz /= dist
  e.fx = dx; e.fz = dz
  if (e.passive) return
  const ty = tgt.y + (tgt.low ? 0.8 : 1.3)
  const los = rayWalls(level.walls, e.x, e.y, e.z, tgt.x, ty + 0.15, tgt.z) < 0
  if (e.state === 'windup') {
    e.timer--
    if (e.timer > 8) {
      const d = norm3(tgt.x - e.x, ty - e.y, tgt.z - e.z)
      e.ax = d[0]; e.ay = d[1]; e.az = d[2]
    }
    if (e.timer <= 0) {
      e.state = 'move'
      e.cd = def.cd + Math.floor(rngNext(s) * def.cdR)
      const d = norm3(e.ax + (rngNext(s) - 0.5) * 0.03, e.ay + (rngNext(s) - 0.5) * 0.03, e.az + (rngNext(s) - 0.5) * 0.03)
      fire(s, emit, 'e', e.id, e.x + d[0] * 0.6, e.y - 0.25 + d[1] * 0.6, e.z + d[2] * 0.6, d, 'pistol', 'eSpeed', null)
    }
    return
  }
  if (los && dist <= def.range && e.cd <= 0) {
    e.state = 'windup'
    e.timer = def.windup
    const d = norm3(tgt.x - e.x, ty - e.y, tgt.z - e.z)
    e.ax = d[0]; e.ay = d[1]; e.az = d[2]
    emit && emit({ t: 'windup', id: e.id })
    return
  }
  e.strafeT--
  if (e.strafeT <= 0) { e.strafeT = 50 + Math.floor(rngNext(s) * 70); if (rngNext(s) < 0.5) e.strafe = -e.strafe }
  let mx, mz
  if (!los || dist > def.range) { mx = dx; mz = dz }
  else if (dist < def.prefer * 0.6) { mx = -dx * 0.8 - dz * e.strafe * 0.6; mz = -dz * 0.8 + dx * e.strafe * 0.6 }
  else { mx = -dz * e.strafe + dx * 0.2; mz = dx * e.strafe + dz * 0.2 }
  const ml = Math.sqrt(mx * mx + mz * mz) || 1
  moveFlyer(level, e, mx / ml, mz / ml, def.speed * DT)
}

function stepEnemy(s, level, e, emit) {
  if (e.air) { stepAirborne(s, level, e, emit); return }
  if (e.fly) { stepDrone(s, level, e, emit, nearestTarget(s, e)); return }
  if (e.hitCd > 0) e.hitCd--
  if (e.down > 0) { e.down--; return }
  const melee = e.type === 'rusher' || e.disarmed
  const def = melee ? ENEMY.rusher : ENEMY[e.type]
  const tgt = nearestTarget(s, e)
  if (e.cd > 0) e.cd--
  if (!tgt) { e.state = 'move'; return }
  let dx = tgt.x - e.x, dz = tgt.z - e.z
  const dist = Math.sqrt(dx * dx + dz * dz) || 0.001
  dx /= dist; dz /= dist
  e.fx = dx; e.fz = dz
  if (e.passive) return // training dummies only watch you
  const ty = tgt.y + (tgt.low ? 0.8 : 1.3)

  if (melee) {
    const speed = e.type === 'rusher' ? def.speed : 3.0
    if (e.state === 'windup') {
      e.timer--
      if (e.timer <= 0) {
        e.state = 'move'
        e.cd = def.cd
        emit && emit({ t: 'swing', id: e.id, x: e.x, z: e.z })
        // a swing cannot reach someone standing on a rail or a box
        if (dist < def.range + 0.5 && tgt.y < 1.0) hurtActor(s, emit, tgt, MELEE_DMG, dx, dz)
      }
      return
    }
    if (dist < def.range && e.cd <= 0 && tgt.y < 1.0) {
      e.state = 'windup'
      e.timer = def.windup
      emit && emit({ t: 'windup', id: e.id })
      return
    }
    if (dist > 1.1) moveEnemy(s, level, e, dx, dz, speed * DT)
    return
  }

  const los = rayWalls(level.walls, e.x, 1.45, e.z, tgt.x, ty + 0.15, tgt.z) < 0
  if (e.state === 'windup') {
    e.timer--
    if (e.timer > 8) {
      const d = norm3(tgt.x - e.x, ty + (e.type === 'sniper' ? 0.15 : 0) - 1.45, tgt.z - e.z)
      e.ax = d[0]; e.ay = d[1]; e.az = d[2]
    }
    if (e.timer <= 0) {
      e.state = 'move'
      e.cd = def.cd + Math.floor(rngNext(s) * def.cdR)
      const jit = e.type === 'sniper' ? 0.004 : 0.03
      const d = norm3(e.ax + (rngNext(s) - 0.5) * jit, e.ay + (rngNext(s) - 0.5) * jit, e.az + (rngNext(s) - 0.5) * jit)
      fire(s, emit, 'e', e.id, e.x + d[0] * 0.55, 1.45, e.z + d[2] * 0.55, d, e.weapon.type, 'eSpeed', null)
    }
    return
  }

  if (los && dist <= def.range && e.cd <= 0) {
    e.state = 'windup'
    e.timer = def.windup
    const d = norm3(tgt.x - e.x, ty - 1.45, tgt.z - e.z)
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
  a.px = a.x; a.pz = a.z; a.py = a.y
  if (idx >= tr.len) {
    if (a.kind === 'echo') {
      a.active = false
      emit && emit({ t: 'echoEnd', id: a.id, x: a.x, z: a.z })
    }
    return
  }
  const inp = actorInput(tr, idx)
  a.x = inp.x; a.z = inp.z; a.y = inp.y; a.yaw = inp.yaw; a.pitch = inp.pitch; a.act = inp.act
  a.low = (inp.act & ACT.SLIDE) !== 0
  const mdx = a.x - a.px, mdz = a.z - a.pz
  a.spd = idx > 0 ? Math.sqrt(mdx * mdx + mdz * mdz) * TPS : 0
  if (a.cd > 0) a.cd--
  if (a.punchCd > 0) a.punchCd--
  if (a.kickCd > 0) a.kickCd--
  const isEcho = a.kind === 'echo'
  const eye = eyeOf(a)

  // pick up: automatic when empty-handed, or swap on PICK
  let pickR = a.weapon ? 0 : 1.25
  if (inp.act & ACT.PICK && !(a.weapon && a.weapon.out)) pickR = 2.3
  if (pickR > 0) {
    let best = -1, bd = pickR * pickR
    for (let i = 0; i < s.pickups.length; i++) {
      const p = s.pickups[i]
      if (p.y - a.y > 1.6 || a.y - p.y > 1.6) continue
      const dx = p.x - a.x, dz = p.z - a.z
      const d = dx * dx + dz * dz
      if (d < bd) { bd = d; best = i }
    }
    if (best >= 0) {
      const p = s.pickups[best]
      s.pickups.splice(best, 1)
      if (a.weapon) s.pickups.push({ id: s.nextId++, x: a.x, z: a.z, y: Math.max(0.1, a.y + 0.1), ...gun(a.weapon.type, a.weapon.ammo) })
      a.weapon = gun(p.type, p.ammo)
      a.burst = 0
      a.cd = 6
      emit && emit({ t: 'pickup', id: a.id, kind: a.kind, w: p.type })
    }
  }

  // reloading: the key, or pulling the trigger on an empty magazine. Rounds never run out.
  const w = a.weapon
  if (w && !WEAPONS[w.type].boomerang) {
    if (w.rl > 0) {
      w.rl--
      if (w.rl === 0) {
        w.ammo = WEAPONS[w.type].ammo
        emit && emit({ t: 'reloaded', id: a.id, kind: a.kind })
      }
    } else if (w.ammo < WEAPONS[w.type].ammo && (inp.act & ACT.RELOAD || (inp.act & ACT.FIRE && w.ammo === 0 && a.cd <= 0 && a.burst <= 0))) {
      w.rl = WEAPONS[w.type].reload
      a.burst = 0
      emit && emit({ t: 'reload', id: a.id, kind: a.kind, w: w.type })
    }
  }

  const dir = aimDir(a.yaw, a.pitch)
  const fl = Math.sqrt(dir[0] * dir[0] + dir[2] * dir[2]) || 1
  const hx = dir[0] / fl, hz = dir[2] / fl

  // slide tackle: hit someone at speed while low and they go up
  if (a.low && a.spd > 5.5 && a.y < 0.3) {
    const sl = Math.sqrt(mdx * mdx + mdz * mdz) || 1
    for (const e of s.enemies) {
      if (!e.alive || !e.active || e.air || e.fly || e.hitCd > 0) continue
      const dx = e.x - a.x, dz = e.z - a.z
      if (dx * dx + dz * dz > 0.95 * 0.95) continue
      e.hitCd = 20
      launch(s, emit, e, (mdx / sl) * 3.5, 7.8, (mdz / sl) * 3.5, a.id)
      addStunt(s, emit, 'TACKLE', e.x, 1.9, e.z)
    }
  }

  // kick: whatever is on the ground in front goes up (and a little away); in the air, it goes
  // the way you look
  if (inp.act & ACT.KICK && a.kickCd <= 0) {
    a.kickCd = 28
    let hit = null, hd = 2.3 * 2.3
    for (const e of s.enemies) {
      if (!e.alive || !e.active) continue
      if (e.y - a.y > 1.7 || a.y - e.y > 1.4) continue
      const dx = e.x - a.x, dz = e.z - a.z
      const d2 = dx * dx + dz * dz
      if (d2 > hd) continue
      const d = Math.sqrt(d2) || 1
      if ((dx * hx + dz * hz) / d < 0.45) continue
      hit = e; hd = d2
    }
    emit && emit({ t: 'kick', id: a.id, kind: a.kind, hit: !!hit })
    if (hit) {
      if (hit.air) {
        // in the air a kick goes where you look: look up to pop them higher, level to drive
        // them forward (into a wall for a slam), down to spike them
        const cp = dcos(a.pitch), sp = dsin(a.pitch)
        hit.vx = hx * cp * 8.5; hit.vz = hz * cp * 8.5
        const vy = 3.2 + sp * 7.5
        hit.vy = vy < -6 ? -6 : vy
        hit.lby = a.id
        hit.juggle++
        emit && emit({ t: 'launch', id: hit.id, x: hit.x, y: hit.y, z: hit.z })
        addStunt(s, emit, 'BOUNCE', hit.x, hit.y + 1.9, hit.z, { label: `JUGGLE ×${hit.juggle}` })
      } else {
        launch(s, emit, hit, hx * 2.6, 10, hz * 2.6, a.id)
        addStunt(s, emit, 'LAUNCH', hit.x, 1.9, hit.z)
      }
    }
  }

  const mods = moveMods(a)
  const muzzle = () => [a.x + dir[0] * 0.4, eye - 0.12 + dir[1] * 0.4, a.z + dir[2] * 0.4]
  // the rest of a burst follows the first round by itself
  if (a.burst > 0) {
    const bw = a.weapon
    if (!bw || bw.rl > 0 || bw.ammo <= 0) a.burst = 0
    else if (--a.bcd <= 0) {
      bw.ammo--
      a.burst--
      a.bcd = WEAPONS[bw.type].burstGap
      const [ox, oy, oz] = muzzle()
      fire(s, emit, 'p', a.id, ox, oy, oz, dir, bw.type, 'pSpeed', mods)
    }
  }
  const boom = a.weapon && WEAPONS[a.weapon.type].boomerang
  if (boom && inp.act & (ACT.THROW | ACT.FIRE) && !a.weapon.out && a.cd <= 0) {
    // the boomerang goes out along the look and always comes back
    const sp = 28
    s.throws.push({
      id: s.nextId++, src: a.id, echo: isEcho, boomer: true, age: 0, back: false, hits: [],
      x: a.x + dir[0] * 0.5, y: eye - 0.2 + dir[1] * 0.5, z: a.z + dir[2] * 0.5, px: a.x, py: eye, pz: a.z,
      vx: dir[0] * sp, vy: dir[1] * sp, vz: dir[2] * sp, life: 6 * TPS, type: 'boomerang', ammo: 1, spin: 0, mods,
    })
    a.weapon.out = true
    a.cd = WEAPONS.boomerang.cd
    emit && emit({ t: 'throw', id: a.id, kind: a.kind, boomer: true })
  } else if (inp.act & ACT.THROW && a.weapon && !boom) {
    const sp = 21
    s.throws.push({
      id: s.nextId++, src: a.id, echo: isEcho, x: a.x + dir[0] * 0.5, y: eye - 0.15 + dir[1] * 0.5, z: a.z + dir[2] * 0.5,
      px: a.x, py: eye, pz: a.z, vx: dir[0] * sp, vy: dir[1] * sp + 1.2, vz: dir[2] * sp, life: 50, type: a.weapon.type, ammo: a.weapon.ammo, spin: 0, mods,
    })
    a.weapon = null
    a.burst = 0
    emit && emit({ t: 'throw', id: a.id, kind: a.kind })
  } else if (inp.act & ACT.FIRE && !boom) {
    if (a.weapon) {
      if (a.cd <= 0 && a.weapon.rl <= 0 && a.burst <= 0 && a.weapon.ammo > 0) {
        const def = WEAPONS[a.weapon.type]
        a.weapon.ammo--
        a.cd = def.cd
        const [ox, oy, oz] = muzzle()
        fire(s, emit, 'p', a.id, ox, oy, oz, dir, a.weapon.type, 'pSpeed', mods)
        if (def.burst) { a.burst = def.burst - 1; a.bcd = def.burstGap }
      }
    } else if (a.punchCd <= 0) {
      a.punchCd = 22
      let hit = null, hd = 2.2 * 2.2
      for (const e of s.enemies) {
        if (!e.alive || !e.active) continue
        if (e.y - a.y > 1.6 || a.y - e.y > 1.6) continue
        const dx = e.x - a.x, dz = e.z - a.z
        const d2 = dx * dx + dz * dz
        if (d2 > hd) continue
        const d = Math.sqrt(d2) || 1
        if ((dx * hx + dz * hz) / d < 0.55) continue
        hit = e; hd = d2
      }
      emit && emit({ t: 'punch', id: a.id, kind: a.kind, hit: !!hit })
      if (hit) killEnemy(s, emit, hit, 'PUNCH', a, dir[0], 0.2, dir[2], mods)
    }
  } else if (inp.act & ACT.FIRE && boom && a.weapon.out && a.punchCd <= 0) {
    // the hand is free while the boomerang flies: punch
    a.punchCd = 22
    let hit = null, hd = 2.2 * 2.2
    for (const e of s.enemies) {
      if (!e.alive || !e.active || e.y - a.y > 1.6 || a.y - e.y > 1.6) continue
      const dx = e.x - a.x, dz = e.z - a.z
      const d2 = dx * dx + dz * dz
      if (d2 > hd || (dx * hx + dz * hz) / (Math.sqrt(d2) || 1) < 0.55) continue
      hit = e; hd = d2
    }
    emit && emit({ t: 'punch', id: a.id, kind: a.kind, hit: !!hit })
    if (hit) killEnemy(s, emit, hit, 'PUNCH', a, dir[0], 0.2, dir[2], mods)
  }
}

// A player bullet meets an airborne enemy: a headshot ends it, body hits keep it up.
function airHit(s, emit, e, b, head, by) {
  const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 1
  if (head) { killEnemy(s, emit, e, 'AIRSHOT', by, b.vx / sp, b.vy / sp, b.vz / sp, b.mods); return }
  if (e.jcd > 0) return // the rest of a shotgun blast lands on the same bump
  e.jcd = 8
  e.juggle++
  if (e.juggle >= JUGGLE_KILL) { killEnemy(s, emit, e, 'JUGGLE', by, b.vx / sp, 0.5, b.vz / sp, b.mods); return }
  e.vy = e.vy > 6 ? e.vy : 6
  e.vx = e.vx * 0.5 + (b.vx / sp) * 1.2
  e.vz = e.vz * 0.5 + (b.vz / sp) * 1.2
  emit && emit({ t: 'launch', id: e.id, x: e.x, y: e.y, z: e.z })
  addStunt(s, emit, 'BOUNCE', e.x, e.y + 1.9, e.z, { label: `JUGGLE ×${e.juggle}` })
}

function stepBullets(s, level, emit) {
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
        addStunt(s, emit, 'PARRY', eb.x, eb.y + 0.4, eb.z)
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
    let vt = 1e9
    const consider = (t, obj, k, h) => {
      if (t >= 0 && (tHit < 0 || t < tHit) && (victim === null || t <= vt)) { victim = obj; vkind = k; head = h; vt = t }
    }
    if (b.team === 'e') {
      for (const a of s.actors) {
        if (!a.alive || !a.active) continue
        for (const sp of a.low ? ACTOR_LOW : ACTOR_SPHERES) consider(segSphere(b.x, b.y, b.z, qx, qy, qz, a.x, a.y + sp[0], a.z, sp[1]), a, 1, false)
      }
    }
    for (const e of s.enemies) {
      if (!e.alive || !e.active || (b.team === 'e' && e.id === b.src)) continue
      for (const sp of enemySpheres(e)) consider(segSphere(b.x, b.y, b.z, qx, qy, qz, sp[0], sp[1], sp[2], sp[3]), e, 2, sp[4] === 1)
      if (b.team === 'p') {
        const g = gunSphere(e)
        if (g) consider(segSphere(b.x, b.y, b.z, qx, qy, qz, g[0], g[1], g[2], g[3]), e, 3, false)
      }
    }
    if (victim) {
      const t = vt
      b.x = b.x + (qx - b.x) * t; b.y = b.y + (qy - b.y) * t; b.z = b.z + (qz - b.z) * t
      b.life = 0
      const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 1
      if (vkind === 1) hurtActor(s, emit, victim, WEAPONS[b.w].eDmg, b.vx / sp, b.vz / sp)
      else if (vkind === 3) disarm(s, emit, victim, b.vx / sp, b.vz / sp)
      else if (b.team === 'e') killEnemy(s, emit, victim, 'CROSSFIRE', null, b.vx / sp, b.vy / sp, b.vz / sp, null)
      else {
        const shooter = s.actors.find((a) => a.id === b.src)
        if (victim.air) airHit(s, emit, victim, b, head, shooter)
        else {
          const dmg = WEAPONS[b.w].dmg * (head ? HEAD_MULT : 1)
          const kind = victim.fly ? 'AIRSHOT' : head ? 'HEADSHOT' : 'SHOT'
          hurtEnemy(s, emit, victim, dmg, head, kind, shooter, b.vx / sp, b.vy / sp, b.vz / sp, b.mods)
        }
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
    if (th.boomer) { stepBoomerang(s, level, emit, th); continue }
    th.life--
    th.spin++
    th.px = th.x; th.py = th.y; th.pz = th.z
    th.vy -= 9 * DT
    const qx = th.x + th.vx * DT, qy = th.y + th.vy * DT, qz = th.z + th.vz * DT
    const tHit = rayWalls(level.walls, th.x, th.y, th.z, qx, qy, qz)
    let land = th.life <= 0 || qy <= 0.1
    let victim = null, vt = 1e9
    for (const e of s.enemies) {
      if (!e.alive || !e.active) continue
      for (const sp of enemySpheres(e)) {
        const t = segSphere(th.x, th.y, th.z, qx, qy, qz, sp[0], sp[1], sp[2], sp[3] + 0.18)
        if (t >= 0 && (tHit < 0 || t < tHit) && t < vt) { victim = e; vt = t }
      }
    }
    const by = s.actors.find((a) => a.id === th.src)
    if (victim) {
      const sp = Math.sqrt(th.vx * th.vx + th.vz * th.vz) || 1
      killEnemy(s, emit, victim, th.bounces ? 'RICOCHET' : 'THROW', by, th.vx / sp, 0.3, th.vz / sp, th.mods)
      th.x = th.x + (qx - th.x) * vt; th.y = th.y + (qy - th.y) * vt; th.z = th.z + (qz - th.z) * vt
      if (by && by.alive && (th.bounces || 0) < THROW_BOUNCES) {
        bounceBack(s, th, by)
        emit && emit({ t: 'ricochet', x: th.x, y: th.y, z: th.z })
        continue
      }
      land = true
    } else if (th.bounces && by && by.alive && !by.weapon) {
      // on the way back: an empty hand catches it
      const cx = by.x - qx, cy = by.y + 1.1 - qy, cz = by.z - qz
      if (cx * cx + cy * cy + cz * cz < CATCH_R * CATCH_R) {
        th.life = 0
        by.weapon = gun(th.type, th.ammo)
        by.cd = 6
        emit && emit({ t: 'catch', id: by.id, kind: by.kind, w: th.type })
        addStunt(s, emit, 'CATCH', by.x, by.y + 2, by.z)
        continue
      }
    }
    if (!victim && tHit >= 0) {
      th.x = th.x + (qx - th.x) * tHit - th.vx * DT * 0.3
      th.z = th.z + (qz - th.z) * tHit - th.vz * DT * 0.3
      land = true
      emit && emit({ t: 'clank', x: th.x, y: th.y, z: th.z })
    } else if (!victim) {
      th.x = qx; th.y = qy; th.z = qz
    }
    if (land) {
      th.life = 0
      const [x, z] = pushOut(level.walls, th.x, th.z, 0.3)
      s.pickups.push({ id: s.nextId++, x, z, y: 0.1, ...gun(th.type, th.ammo) })
    }
  }
  s.throws = s.throws.filter((t) => t.life > 0)
}

const BOOM_OUT = 36 // ticks a boomerang flies out before it turns (about 12 m)
const BOOM_BACK = 27 // its top speed on the way back, m/s

// A boomerang flies out, slowing, and turns for home; on the way back nothing stops it, so it
// always reaches the hand that threw it. Everyone it passes through on the way is down.
function stepBoomerang(s, level, emit, th) {
  const by = s.actors.find((a) => a.id === th.src)
  th.life--
  th.age++
  th.spin += 2
  th.px = th.x; th.py = th.y; th.pz = th.z
  if (!by || !by.alive || !by.active) { th.life = 0; return }
  const hw = by.weapon && by.weapon.type === 'boomerang' ? by.weapon : null
  const tx = by.x, ty = eyeOf(by) - 0.35, tz = by.z
  if (!th.back) {
    const k = 0.98 // it slows on the way out
    th.vx *= k; th.vy *= k; th.vz *= k
    if (th.age >= BOOM_OUT) th.back = true
  } else {
    const dx = tx - th.x, dy = ty - th.y, dz = tz - th.z
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
    const sp = Math.min(BOOM_BACK, 6 + (th.age - BOOM_OUT) * 0.9)
    const f = 0.22
    th.vx += ((dx / d) * sp - th.vx) * f
    th.vy += ((dy / d) * sp - th.vy) * f
    th.vz += ((dz / d) * sp - th.vz) * f
  }
  const qx = th.x + th.vx * DT, qy = th.y + th.vy * DT, qz = th.z + th.vz * DT
  // a wall turns it round early on the way out; on the way back it passes through
  if (!th.back) {
    const t = rayWalls(level.walls, th.x, th.y, th.z, qx, qy, qz)
    if (t >= 0 || qy < 0.1) {
      th.back = true
      th.vx *= -0.3; th.vy = Math.abs(th.vy) * 0.3; th.vz *= -0.3
      emit && emit({ t: 'clank', x: th.x, y: th.y, z: th.z })
      return
    }
  }
  for (const e of s.enemies) {
    if (!e.alive || !e.active || th.hits.includes(e.id)) continue
    for (const sp of enemySpheres(e)) {
      if (segSphere(th.x, th.y, th.z, qx, qy, qz, sp[0], sp[1], sp[2], sp[3] + 0.22) < 0) continue
      th.hits.push(e.id)
      const l = Math.sqrt(th.vx * th.vx + th.vz * th.vz) || 1
      killEnemy(s, emit, e, 'BOOMERANG', by, th.vx / l, 0.3, th.vz / l, th.mods)
      break
    }
  }
  th.x = qx; th.y = qy; th.z = qz
  const cx = tx - qx, cy = ty - qy, cz = tz - qz
  const home = th.back && cx * cx + cy * cy + cz * cz < 0.8 * 0.8
  if (home || th.life <= 0) {
    th.life = 0
    if (hw) hw.out = false
    else if (!by.weapon) by.weapon = gun('boomerang')
    else s.pickups.push({ id: s.nextId++, x: by.x, z: by.z, y: Math.max(0.1, by.y + 0.1), ...gun('boomerang') })
    emit && emit({ t: 'bcatch', id: by.id, kind: by.kind })
  }
}

export function step(s, ctx, emit) {
  const level = ctx.level
  // not part of the state: the walls, for helpers deep in the call tree
  Object.defineProperty(s, '_walls', { value: level.walls, configurable: true, enumerable: false })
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
    s.actors.push(newActor(s, i, 'echo', x, z, tr.weapon))
    emit && emit({ t: 'echoSpawn', x, z })
  }

  for (const a of s.actors) {
    if (!a.alive || !a.active) continue
    stepActor(s, ctx, a, emit)
  }
  for (const e of s.enemies) {
    e.px = e.x; e.pz = e.z; e.py = e.y
    if (e.alive && e.active) stepEnemy(s, level, e, emit)
  }
  // keep enemies apart
  for (let i = 0; i < s.enemies.length; i++) {
    const a = s.enemies[i]
    if (!a.alive || !a.active || a.air || a.fly) continue
    for (let j = i + 1; j < s.enemies.length; j++) {
      const b = s.enemies[j]
      if (!b.alive || !b.active || b.air || b.fly) continue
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
  stepBullets(s, level, emit)

  // health comes back after a while without a hit
  for (const a of s.actors) {
    if (a.alive && a.hp < HP_MAX && s.tick - a.hurtTick > REGEN_DELAY) a.hp = Math.min(HP_MAX, a.hp + REGEN)
  }
  // the bullet-time meter follows the player's SLOW flag
  const me = s.actors[0]
  if (me && me.alive && me.act & ACT.SLOW && s.bt > 0) s.bt = Math.max(0, s.bt - BT_DRAIN)
  else if (s.bt < BT_MAX) s.bt = Math.min(BT_MAX, s.bt + BT_REGEN)

  if (!s.cleared && !s.playerDead && s.enemies.every((e) => !e.alive)) {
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
  // rewinds are unlimited; the first few (the level's allowance) still cost the rewind bonus
  const unused = Math.max(0, level.charges - chargesUsed)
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
