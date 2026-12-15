// Scripted stunts in the Training hall: disarm, kick + juggle, wall slam, slide tackle and a
// rail kill. Each must register, and the replay code must reproduce the run exactly.
import { TUTORIAL } from '../src/sim/levels.js'
import { Session } from '../src/sim/session.js'
import { step, ACT, createState, gunSphere, WEAPONS, BT_DRAIN, BT_REGEN } from '../src/sim/sim.js'
import { encodeReplay, decodeReplay } from '../src/sim/codec.js'

const S = new Session(TUTORIAL)
let x = 0, z = 19, y = 0, yaw = 0, pitch = 0
const log = []
const emit = (ev) => { if (ev.t === 'points') log.push(ev.label) }
const tick = (act = 0, n = 1) => { for (let i = 0; i < n; i++) S.advance(x, z, yaw, pitch, i === 0 ? act : 0, emit, y) }
const eye = (low) => y + (low ? 0.95 : 1.6)
function aimAt(tx, ty, tz, low) {
  const dx = tx - x, dy = ty - eye(low), dz = tz - z
  yaw = Math.atan2(-dx, -dz)
  pitch = Math.atan2(dy, Math.hypot(dx, dz))
}
const enemyAt = (ex, ez) => S.state.enemies.find((e) => Math.abs(e.x - ex) < 0.6 && Math.abs(e.z - ez) < 0.6 && e.alive)
const kinds = () => S.state.score.kinds
let fail = 0
const expect = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) fail++ }

// pick up the pistol on the table
x = 0; z = 12.4; tick(0, 10)
expect('picked up pistol', S.player.weapon && S.player.weapon.type === 'pistol')

// disarm: shoot the gun in the second dummy's hand
x = 5; z = 6
tick(0, 20)
const dB = enemyAt(5, 2)
const g = gunSphere(dB)
aimAt(g[0], g[1], g[2])
tick(ACT.FIRE); tick(0, 20)
expect('disarm', kinds().DISARM === 1 && dB.alive && !S.state.enemies.find((e) => e.id === dB.id).weapon)

// kick the rusher dummy up and juggle it with the pistol
x = -4; z = 1.5; yaw = 0; pitch = 0
tick(0, 30)
const cId = enemyAt(-4, 0).id
tick(ACT.KICK)
expect('kick launches', kinds().LAUNCH === 1 && S.state.enemies.find((e) => e.id === cId).air)
for (let i = 0; i < 90; i++) {
  const e = S.state.enemies.find((q) => q.id === cId)
  if (!e.alive) break
  const lead = Math.hypot(e.x - x, e.z - z) / 46
  aimAt(e.x + e.vx * lead, e.y + 1.15 + e.vy * lead, e.z + e.vz * lead)
  tick(S.player.cd <= 0 ? ACT.FIRE : 0)
}
expect('juggle (bounces then a juggle or airshot kill)', log.some((l) => l.startsWith('JUGGLE ×')) && (kinds().JUGGLE || kinds().AIRSHOT))

// wall slam: kick the dummy in front of the pillar into it
x = 6.5; z = -7.6; yaw = 0; pitch = 0
tick(0, 30)
tick(ACT.KICK); tick(0, 60)
expect('wall slam', kinds().SLAM === 1)

// slide tackle: run low and fast into the dummy in the middle
x = 0; z = -2; yaw = 0; pitch = 0
tick(0, 30)
for (let i = 0; i < 30; i++) { z -= 9.5 / 60; tick(ACT.SLIDE) }
expect('slide tackle', kinds().TACKLE === 1)
tick(0, 120)

// grind the rail and shoot from it
x = -7; z = -5; y = 1.0
for (let i = 0; i < 70; i++) {
  z -= 8.5 / 60
  const e = enemyAt(-2.5, -14)
  if (e) aimAt(e.x, e.y + 1.2, e.z)
  S.advance(x, z, yaw, pitch, ACT.RAIL | (i === 40 ? ACT.FIRE : 0), emit, y)
}
y = 0
expect('rail kill', kinds().GRIND >= 1)

// reload: the key starts it, the magazine fills from the spare rounds when it ends
tick(0, 30)
const w0 = { ...S.player.weapon }
tick(ACT.RELOAD)
const reloading = S.player.weapon.rl > 0
tick(0, WEAPONS[w0.type].reload + 2)
const w1 = S.player.weapon
expect(`reload (${w0.ammo}+${w0.res} -> ${w1.ammo}+${w1.res})`, reloading && w0.ammo < WEAPONS[w0.type].ammo && w1.ammo === Math.min(WEAPONS[w0.type].ammo, w0.ammo + w0.res) && w1.ammo + w1.res === w0.ammo + w0.res)

// bullet time drains while on and refills when off
const bt0 = S.state.bt
for (let i = 0; i < 20; i++) tick(ACT.SLOW)
const bt1 = S.state.bt
tick(0, 30)
expect(`bullet time meter (${bt0} -> ${bt1} -> ${S.state.bt})`, bt1 === Math.max(0, bt0 - 20 * BT_DRAIN) && S.state.bt === bt1 + 30 * BT_REGEN)

// drone: jump up beside it and kick it out of the air, away from walls; it crashes
x = 8; z = -18; yaw = Math.PI / 2; pitch = 0.4
tick(0, 20)
y = 1.0
tick(ACT.KICK)
y = 0
tick(0, 120)
expect('drone kicked down (CRASH)', kinds().CRASH === 1)
// boomerang: throw the gun into a dummy, stand still, and catch it on the way back
{
  const e = S.state.enemies.find((q) => q.alive && !q.fly)
  x = e.x; z = e.z + 5; y = 0
  tick(0, 10)
  aimAt(e.x, 1.2, e.z)
  const had = S.player.weapon && S.player.weapon.type
  tick(ACT.THROW); tick(0, 90)
  expect(`thrown gun kills, flies back and is caught (${had})`, kinds().THROW >= 1 && kinds().CATCH === 1 && S.player.weapon && S.player.weapon.type === had)
}
console.log('  events:', log.join(' | '))

const s = S.state
const code = await encodeReplay({ levelId: TUTORIAL.id, tracks: S.ctx.tracks, endTick: s.tick, score: s.score.total, chargesUsed: 0, name: 'stunts' })
const r = await decodeReplay(code)
const rs = createState(r.level)
const ctx = { level: r.level, tracks: r.tracks }
while (rs.tick < r.endTick) step(rs, ctx, null)
expect(`replay reproduces stunts (${code.length} B, score ${s.score.total})`, JSON.stringify(rs.score) === JSON.stringify(s.score) && r.level.id === 'tut')

// an airborne kick goes where you look: up pops them higher, level drives them forward
function airKick(p) {
  const T = new Session(TUTORIAL)
  const adv = (px, pz, py, pt, act, n = 1) => { for (let i = 0; i < n; i++) T.advance(px, pz, 0, pt, i === 0 ? act : 0, null, py) }
  adv(-4, 1.5, 0, 0, 0, 30)
  const id = T.state.enemies.find((e) => Math.abs(e.x + 4) < 0.6 && Math.abs(e.z) < 0.6).id
  adv(-4, 1.5, 0, 0, ACT.KICK); adv(-4, 1.5, 0, 0, 0, 29)
  const e = T.state.enemies.find((q) => q.id === id)
  adv(e.x, e.z + 1.2, e.y - 0.4, p, ACT.KICK)
  const f = T.state.enemies.find((q) => q.id === id)
  return { air: f.air, up: f.vy, fwd: -f.vz }
}
const up = airKick(1.0), level = airKick(0)
expect(`air kick follows the look (up: vy ${up.up.toFixed(1)} fwd ${up.fwd.toFixed(1)} · level: vy ${level.up.toFixed(1)} fwd ${level.fwd.toFixed(1)})`,
  up.air && level.air && up.up > up.fwd && level.fwd > level.up && up.up > level.up)
if (fail) process.exit(1)
