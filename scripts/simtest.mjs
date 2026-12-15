// Headless checks: a scripted bot plays every level with rewinds; the replay code must
// re-simulate to the same score, and two runs must be identical.
import { LEVELS } from '../src/sim/levels.js'
import { Session } from '../src/sim/session.js'
import { step, ACT, finalScore } from '../src/sim/sim.js'
import { encodeReplay, decodeReplay } from '../src/sim/codec.js'
import { createState } from '../src/sim/sim.js'

function bot(level, rewindPlan) {
  const S = new Session(level)
  let x = level.spawn.x, z = level.spawn.z, yaw = level.spawn.yaw
  let frame = 0, rewinds = 0
  while (frame++ < 60 * 120) {
    const s = S.state
    if (s.cleared) break
    if (s.playerDead) {
      if (S.charges <= 0) break
      S.rewindTo(Math.max(0, s.tick - 90)); rewinds++
      const me = S.player; x = me.x; z = me.z
      continue
    }
    if (rewindPlan.includes(s.tick) && S.charges > 0 && !S._done?.[s.tick]) {
      S._done = { ...(S._done || {}), [s.tick]: 1 }
      S.rewindTo(s.tick - 60, true); rewinds++
      const me = S.player; x = me.x; z = me.z
      continue
    }
    const me = S.player
    let tgt = null, bd = 1e9
    for (const e of s.enemies) if (e.alive && e.active) { const d = (e.x - x) ** 2 + (e.z - z) ** 2; if (d < bd) { bd = d; tgt = e } }
    let act = 0
    if (!me.weapon) {
      let pk = null, pd = 1e9
      for (const p of s.pickups) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < pd) { pd = d; pk = p } }
      const goal = pk || tgt
      if (goal) { const dx = goal.x - x, dz = goal.z - z, d = Math.hypot(dx, dz) || 1; x += dx / d * 0.07; z += dz / d * 0.07 }
      if (!pk && tgt && bd < 4) act |= ACT.FIRE
    } else if (tgt && s.tick % 15 === 0) act |= ACT.FIRE // an empty magazine reloads on the trigger
    if (me.weapon && tgt && s.tick % 240 === 120) act |= ACT.THROW
    if (tgt && bd < 4 && s.tick % 20 === 0) act |= ACT.KICK
    if (tgt && bd < 2 && s.tick % 7 === 0) act |= ACT.SLIDE
    if (tgt) yaw = Math.atan2(-(tgt.x - x), -(tgt.z - z))
    const pitch = tgt ? Math.atan2(1.3 - 1.6, Math.sqrt(bd)) : 0
    S.advance(x, z, yaw, pitch, act, null, (s.tick % 200) < 20 ? 0.5 : 0)
  }
  return { S, rewinds }
}

let fail = 0
for (const level of LEVELS) {
  const { S, rewinds } = bot(level, [200, 500])
  const s = S.state
  const fs = s.cleared ? finalScore(level, s, S.chargesUsed) : null
  const code = await encodeReplay({ levelId: level.id, tracks: S.ctx.tracks, endTick: s.tick, score: fs ? fs.total : 0, chargesUsed: S.chargesUsed, name: 'bot', ghosts: [{ tick: 30, x: 1.5, z: -2.25, y: 0.5, yaw: 1, pitch: -0.1, w: 'pistol' }] })
  const r = await decodeReplay(code)
  const ctx = { level: r.level, tracks: r.tracks }
  const rs = createState(r.level)
  while (rs.tick < r.endTick) step(rs, ctx, null)
  if (r.ghosts.length !== 1 || r.ghosts[0].tick !== 30 || r.ghosts[0].w !== 'pistol' || r.ghosts[0].y !== 0.5) { console.error('ghost roundtrip failed'); fail++ }
  const same = JSON.stringify(rs.score) === JSON.stringify(s.score) && rs.cleared === s.cleared && rs.playerDead === s.playerDead
  if (!same) fail++
  console.log(`${level.id} ${level.name.padEnd(14)} ticks=${s.tick} cleared=${s.cleared} dead=${s.playerDead} kills=${s.score.kills}/${s.enemies.length} combat=${s.score.total} kinds=${Object.keys(s.score.kinds).join(',')} final=${fs ? fs.total : '-'} echoes=${S.ctx.tracks.length - 1} rewinds=${rewinds} code=${code.length}B replayMatch=${same}`)
}
if (fail) { console.error(`${fail} replay mismatches`); process.exit(1) }
