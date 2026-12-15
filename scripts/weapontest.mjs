// Weapons and enemy health: assault-rifle bursts, endless reloads, body shots against headshots,
// the boomerang's return, multi-kills, and an enemy round still killing the player outright.
import { TUTORIAL } from '../src/sim/levels.js'
import { Session } from '../src/sim/session.js'
import { ACT, WEAPONS, HEAD_MULT, ENEMY, RISE_PAUSE } from '../src/sim/sim.js'

let fail = 0
const expect = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) fail++ }

// a Training hall with a given gun in hand and (optionally) its own enemies
function setup(weapon, enemies) {
  const level = { ...TUTORIAL, startWeapon: weapon ? { type: weapon, ammo: WEAPONS[weapon].ammo } : null, pickups: [], enemies: enemies || TUTORIAL.enemies }
  const S = new Session(level)
  const p = { x: 0, z: 19, y: 0, yaw: 0, pitch: 0 }
  const evs = []
  const tick = (act = 0, n = 1) => { for (let i = 0; i < n; i++) S.advance(p.x, p.z, p.yaw, p.pitch, i === 0 ? act : 0, (e) => evs.push(e), p.y) }
  const aimAt = (tx, ty, tz) => {
    const dx = tx - p.x, dy = ty - (p.y + 1.6), dz = tz - p.z
    p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz))
  }
  const enemy = (ex, ez) => S.state.enemies.find((e) => Math.abs(e.x - ex) < 0.6 && Math.abs(e.z - ez) < 0.6)
  return { S, p, evs, tick, aimAt, enemy }
}
const mine = (evs, t) => evs.filter((e) => e.t === t && e.team !== 'e')

// one pull of the assault rifle's trigger fires a three-round burst
{
  const T = setup('ar')
  T.p.z = 12; T.tick(0, 10)
  T.aimAt(0, 6, -21)
  T.tick(ACT.FIRE); T.tick(0, 30)
  const shots = T.evs.filter((e) => e.t === 'shot' && e.team === 'p').length
  expect(`AR burst fires 3 rounds per pull (${shots}, ${T.S.player.weapon.ammo} left)`, shots === 3 && T.S.player.weapon.ammo === WEAPONS.ar.ammo - 3)
  // empty the magazine, then the trigger reloads it full: ammo is endless
  for (let i = 0; i < 12; i++) T.tick(ACT.FIRE, 26)
  const w = T.S.player.weapon
  expect(`AR reloads to a full magazine (${w.ammo}/${WEAPONS.ar.ammo})`, w.ammo === WEAPONS.ar.ammo || w.rl > 0)
}

// a body shot wounds, a headshot does HEAD_MULT times the damage
{
  const T = setup('pistol')
  T.p.z = 12; T.tick(0, 10)
  const e = T.enemy(0, 5)
  T.aimAt(e.x, 1.2, e.z); T.tick(ACT.FIRE); T.tick(0, 20)
  const e1 = T.enemy(0, 5)
  const hit = T.evs.find((v) => v.t === 'hit')
  expect(`body shot wounds (hp ${e1.hp}/${e1.maxHp})`, e1.alive && e1.hp === ENEMY.gunner.hp - WEAPONS.pistol.dmg && hit && !hit.head)
  T.aimAt(e.x, 1.72, e.z); T.tick(ACT.FIRE); T.tick(0, 20)
  expect(`headshot kills (${WEAPONS.pistol.dmg * HEAD_MULT} damage)`, !T.enemy(0, 5).alive && T.S.state.score.kinds.HEADSHOT === 1)
}

// two kills close together: a DOUBLE KILL, and the combo jumps
{
  const T = setup('rifle')
  T.p.z = 12; T.tick(0, 10)
  const a = T.enemy(0, 5), b = T.enemy(5, 2)
  T.aimAt(a.x, 1.72, a.z); T.tick(ACT.FIRE); T.tick(0, 36)
  T.aimAt(b.x, 1.72, b.z); T.tick(ACT.FIRE); T.tick(0, 10)
  const pts = T.evs.filter((v) => v.t === 'points')
  expect(`double kill (${pts.map((v) => v.multi || v.label).join(', ')}, combo ${T.S.state.score.combo})`, pts.length === 2 && pts[1].multi === 'DOUBLE KILL' && T.S.state.score.combo === 3)
}

// the boomerang kills on the way out and always comes back to the hand
{
  const T = setup('boomerang')
  T.p.x = -4; T.p.z = 5; T.tick(0, 10)
  const e = T.enemy(-4, 0)
  T.aimAt(e.x, 1.2, e.z)
  T.tick(ACT.FIRE)
  const out = T.S.player.weapon.out
  T.tick(0, 150)
  const w = T.S.player.weapon
  expect(`boomerang kills and returns (out ${out} -> ${w && w.out}, kills ${T.S.state.score.kinds.BOOMERANG})`, out && w && w.type === 'boomerang' && !w.out && T.S.state.score.kinds.BOOMERANG === 1 && !T.S.state.throws.length)
  // thrown at a wall and with the thrower walking away, it still finds its way home
  T.p.x = 0; T.p.z = 15; T.p.yaw = Math.PI / 2; T.p.pitch = 0
  T.tick(ACT.FIRE)
  for (let i = 0; i < 200; i++) { T.p.x += 0.03; T.tick() }
  const w2 = T.S.player.weapon
  expect('boomerang returns after hitting a wall while you move', w2 && !w2.out && !T.S.state.throws.length)
}

// an enemy that stands back up waits RISE_PAUSE ticks before it attacks or moves
for (const type of ['gunner', 'rusher']) {
  const T = setup(null, [{ type, x: 0, z: 17 }])
  T.tick(0, 2)
  const e = T.S.state.enemies[0]
  e.down = 1 // about to stand up, a couple of metres from the player
  const x0 = e.x, z0 = e.z
  T.tick()
  T.evs.length = 0
  T.tick(0, RISE_PAUSE - 2)
  const early = T.evs.some((v) => v.t === 'windup' || (v.t === 'shot' && v.team === 'e'))
  const still = Math.hypot(e.x - x0, e.z - z0) < 0.01
  for (let i = 0; i < 240 && !T.evs.some((v) => v.t === 'windup'); i++) T.tick()
  expect(`a ${type} waits 2 s after getting up before attacking`, !early && still && !T.S.state.playerDead && T.evs.some((v) => v.t === 'windup'))
}

// the player has no health: one enemy round kills
{
  const T = setup('pistol', [{ type: 'gunner', x: 0, z: 10 }])
  T.p.z = 16; T.tick(0, 2)
  for (let i = 0; i < 600 && !T.S.state.playerDead; i++) { T.aimAt(0, 30, 10); T.tick() }
  const shots = T.evs.filter((v) => v.t === 'shot' && v.team === 'e').length
  expect(`one enemy round kills the player (${shots} shot)`, T.S.state.playerDead && shots === 1)
}

if (fail) process.exit(1)
