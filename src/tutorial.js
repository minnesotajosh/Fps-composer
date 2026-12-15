// The Training level's checklist. Steps can be done in any order; the first one not yet
// done is shown large. Everything is read from the player's controller and sim events,
// so nothing here changes how the level plays or replays.

import { keyFor } from './bindings.js'

const K = (id) => `<kbd>${keyFor(id)}</kbd>`

const STEPS = [
  { id: 'move', short: 'Move', text: `${K('forward')}${K('left')}${K('back')}${K('right')} to move.`, done: (t) => t.walked > 4 },
  { id: 'sprint', short: 'Sprint', text: `Hold ${K('sprint')} while moving forward to sprint.`, done: (t) => t.sprintT > 0.7 },
  { id: 'jump', short: 'Jump', text: `${K('jump')} jumps. Hop up onto the low block on your left.`, done: (t) => t.c.grounded && t.c.y > 0.5 },
  { id: 'pick', short: 'Pick up a gun', text: `Walk over the pistol on the table to pick it up. ${K('interact')} swaps your gun for one on the floor.`, done: (t) => !!(t.me && t.me.weapon) },
  { id: 'shoot', short: 'Shoot', text: `${K('fire')} to shoot a dummy. Hold ${K('aim')} to aim down the sight.`, done: (t) => t.s.score.kills > 0 },
  { id: 'slow', short: 'Bullet time', text: `Aiming is bullet time too: each press of ${K('aim')} slows the world right down for a couple of seconds while you slow much less. Let go and aim again for more. The meter at the top refills slowly, and fast with every kill.`, done: (t) => (t.play.stats.slows || 0) > 0 },
  { id: 'reload', short: 'Reload', text: `${K('reload')} reloads. An empty magazine reloads by itself when you pull the trigger. The number by your ammo is spare rounds.`, done: (t) => t.flags.reload },
  { id: 'disarm', short: 'Disarm', text: 'Shoot the gun out of a dummy’s hand: aim at the gun, not the body. It drops the gun and can only punch after that.', done: (t) => t.kinds.DISARM },
  { id: 'kick', short: 'Kick', text: `${K('kick')} kicks. Walk right up to a dummy and kick it into the air. It goes up more than away, so follow it and kick it again: in the air a kick goes where you look.`, done: (t) => t.kinds.LAUNCH || t.kinds.TACKLE },
  { id: 'juggle', short: 'Juggle', text: 'Shoot a dummy while it is in the air. Body hits keep it up (JUGGLE); the third hit or a headshot kills.', done: (t) => t.flags.juggle },
  { id: 'slide', short: 'Slide tackle', text: `Sprint, then press ${K('crouch')} to slide. Steer the slide with the movement keys, pull back to brake. Slide into a dummy to knock it off its feet.`, done: (t) => t.kinds.TACKLE },
  { id: 'slam', short: 'Wall slam', text: 'Kick a dummy into a wall or the pillar on the right for a WALL SLAM.', done: (t) => t.kinds.SLAM },
  { id: 'drone', short: 'Down a drone', text: `The drone hovers at the back right. Shoot it down, or jump and kick it out of the air for a CRASH.`, done: (t) => t.flags.drone },
  { id: 'rail', short: 'Grind a rail', text: `Jump onto the glowing rail on the left and grind it. ${K('jump')} jumps off. Kills on a rail score ×1.5.`, done: (t) => t.flags.rail },
  { id: 'stop', short: 'Stop and rewind', text: `Press ${K('stop')} to stop time. Drag the slider at the bottom back a little, then press ${K('stop')} again to resume from there. Rewinds are unlimited.`, done: (t) => t.session.chargesUsed > 0 },
  { id: 'finish', short: 'Clear the hall', text: `Finish the last dummies. Kills within 2.5 s chain a combo; mixing kinds pays more. ${K('throw')} throws your gun; a kill sends it back to you, so catch it empty-handed. Out of dummies? Stop time and rewind.`, done: (t) => t.s.cleared },
]

export class Tutorial {
  constructor(play) {
    this.play = play
    this.walked = 0
    this.sprintT = 0
    this.flags = {}
    this.done = new Set()
    this.key = ''
    this.el = document.getElementById('tut')
    this.el.classList.add('on')
    this.render()
  }

  get c() { return this.play.ctrl }
  get me() { return this.play.me }
  get s() { return this.play.state }
  get session() { return this.play.session }
  get kinds() { return this.s.score.kinds }

  update(dt) {
    const p = this.play
    if (p.mode === 'play') {
      const sp = Math.hypot(this.c.vx, this.c.vz)
      this.walked += sp * dt
      if (this.c.sprint && sp > 5) this.sprintT += dt
      if (this.c.rail) this.flags.rail = true
    }
    let changed = false
    for (const st of STEPS) {
      if (this.done.has(st.id)) continue
      if (st.done(this)) {
        this.done.add(st.id)
        changed = true
        if (st.id !== 'finish') this.play.app.audio.step(true)
        this.play.app.platform.track('tutorial_step', { step: st.id })
      }
    }
    if (changed) {
      this.el.classList.remove('ping'); void this.el.offsetWidth; this.el.classList.add('ping')
      this.render()
    }
  }

  onEvent(ev) {
    if (ev.t === 'points' && (ev.kind === 'BOUNCE' || ev.kind === 'JUGGLE' || (ev.kind === 'AIRSHOT' && !this.droneKill))) this.flags.juggle = true
    this.droneKill = false
    if (ev.t === 'kill' && ev.etype === 'drone') { this.flags.drone = true; this.droneKill = true }
    if (ev.t === 'reload' && this.me && ev.id === this.me.id) this.flags.reload = true
  }

  onResume() {}

  render() {
    const cur = STEPS.find((s) => !this.done.has(s.id))
    const n = this.done.size
    this.el.innerHTML = `<h4><span>TRAINING</span><span>${n}/${STEPS.length}</span></h4>
      <div class="now">${cur ? cur.text : 'All done. Clear the hall to finish.'}</div>
      <ol>${STEPS.map((s) => `<li class="${this.done.has(s.id) ? 'done' : s === cur ? 'cur' : ''}">${s.short}</li>`).join('')}</ol>`
  }

  dispose() { this.el.classList.remove('on'); this.el.innerHTML = '' }
}
