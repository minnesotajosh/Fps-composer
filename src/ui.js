import { LEVELS, TUTORIAL, starsFor, totalStars } from './sim/levels.js'
import { ACTIONS, keyName, keyFor, rebind, defaultBinds } from './bindings.js'
import { SCHEMA } from './settings.js'
import { TPS, COMBO_WINDOW, KIND_LABEL, BT_MAX, WEAPONS, HP_MAX } from './sim/sim.js'

const WEAPON_NAME = { pistol: 'pistol', shotgun: 'shotgun', rifle: 'sniper rifle', ar: 'assault rifle', boomerang: 'boomerang' }

const $ = (id) => document.getElementById(id)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const fmt = (n) => Math.round(n).toLocaleString('en-US')


export function show(id, on = true) { $(id).classList.toggle('show', on) }

// Focus the first button of a screen so Enter acts at once.
function focusFirst(el) { const b = el.querySelector('.mbtn.primary, .mbtn, .btn.primary'); if (b) b.focus({ preventScroll: true }) }

// Arrow keys move focus through the buttons of whatever screen is on top.
addEventListener('keydown', (e) => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return
  const top = ['modal', 'pause', 'results', 'menu', 'title'].map((id) => $(id)).find((x) => x && x.classList.contains('show'))
  if (!top || (e.target instanceof Element && e.target.matches('input[type=range], select, textarea'))) return
  const items = [...top.querySelectorAll('button:not([disabled]), select, input')].filter((b) => b.offsetParent)
  if (!items.length) return
  const i = items.indexOf(document.activeElement)
  const d = e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1
  items[(i + d + items.length) % items.length].focus({ preventScroll: false })
  e.preventDefault()
})

class Hud {
  constructor() {
    this.el = $('hud')
    this.cache = {}
    this.tl = $('timeline').getContext('2d')
    this.shownScore = 0
  }
  // crosshair: four ticks and/or a dot, in the chosen colour; spreads briefly on each shot
  crosshair(style, color) {
    const x = $('crosshair')
    x.className = `xh-${style} xc-${color}`
    x.innerHTML = '<i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i><i class="d"></i><i class="o"></i>'
  }
  recoil() { this.spread = 1 }
  // kill: true for a kill, 'head' for a headshot that did not kill, anything else for a hit
  hitmark(kill) {
    const x = $('crosshair')
    x.classList.remove('hm', 'hk', 'hh'); void x.offsetWidth
    x.classList.add(kill === true ? 'hk' : kill === 'head' ? 'hh' : 'hm')
  }
  // a damage number where a round landed
  damage(ev, renderer) {
    const p = renderer.project(ev.x, ev.y, ev.z)
    if (!p.vis) return
    const d = document.createElement('div')
    d.className = 'dmg' + (ev.head ? ' head' : '')
    d.textContent = Math.round(ev.dmg)
    d.style.left = (p.x + (Math.random() - 0.5) * 30) + 'px'
    d.style.top = p.y + 'px'
    $('popups').appendChild(d)
    setTimeout(() => d.remove(), 700)
  }
  // DOUBLE KILL and the rest, big in the middle of the view
  callout(text, n) {
    const c = $('callout')
    c.textContent = text
    c.className = 'callout'; void c.offsetWidth
    c.className = 'callout on n' + Math.min(n, 5)
  }
  // which way a hit came from, as a red arc at the edge of the crosshair
  hurt(ev, yaw) {
    const ang = Math.atan2(-ev.dx, -ev.dz) - yaw // the bearing back toward the shooter
    const h = $('hurtDir')
    h.style.transform = `translate(-50%, -50%) rotate(${(-ang * 180 / Math.PI).toFixed(1)}deg)`
    h.classList.remove('on'); void h.offsetWidth
    h.classList.add('on')
  }
  scope(kind) {
    if (this.scopeKind === kind) return
    this.scopeKind = kind
    $('scope').className = kind ? 'scope on ' + kind : 'scope'
    document.body.classList.toggle('scoped', !!kind)
  }
  set(id, html) { if (this.cache[id] !== html) { this.cache[id] = html; $(id).innerHTML = html } }
  show(level, session) {
    this.el.classList.remove('hidden')
    this.level = level
    this.session = session
    this.cache = {}
    this.shownScore = 0
    $('feed').innerHTML = ''
    $('popups').innerHTML = ''
    this.scope(null)
    $('tut').classList.remove('on')
    const kb = (id, t) => `<span><kbd>${esc(keyFor(id))}</kbd> ${t}</span>`
    $('keys').innerHTML = kb('aim', 'aim · bullet time') + kb('stop', 'stop time') + kb('reload', 'reload') + kb('jump', 'jump') + kb('crouch', 'slide') + kb('kick', 'kick')
    this.banner(null)
    this.toast(null)
  }
  hide() { this.el.classList.add('hidden') }
  hint(text) {
    const h = $('hint')
    if (text) h.textContent = text
    h.classList.toggle('on', !!text)
  }
  banner(title, sub) {
    const b = $('banner')
    if (title) { b.querySelector('b').textContent = title; b.querySelector('span').textContent = sub || '' }
    b.classList.toggle('on', !!title)
  }
  toast(text) {
    const t = $('toast')
    if (text) t.textContent = text
    t.classList.toggle('on', !!text)
  }
  popup(ev, renderer) {
    const p = renderer.project(ev.x, ev.y, ev.z)
    const box = $('popups')
    const d = document.createElement('div')
    d.className = 'pop' + (ev.kind === 'ECHO' ? ' echo' : '')
    const mult = ev.kind !== 'PARRY' && ev.combo > 1 ? ` x${Math.min(1 + 0.5 * (ev.combo - 1), 5)}` : ''
    d.innerHTML = `${esc(ev.label)}<small>+${ev.pts}${mult}${ev.style ? ' STYLE' : ''}${ev.ff ? ' RECKLESS' : ''}</small>`
    const x = p.vis ? Math.max(80, Math.min(innerWidth - 80, p.x)) : innerWidth / 2
    const y = p.vis ? Math.max(60, Math.min(innerHeight - 120, p.y)) : innerHeight * 0.4
    d.style.left = x + 'px'
    d.style.top = y + 'px'
    box.appendChild(d)
    setTimeout(() => d.remove(), 1300)
    const f = document.createElement('div')
    if (ev.kind === 'ECHO') f.className = 'echo'
    if (ev.first) f.classList.add('first')
    f.textContent = `${ev.label} +${ev.pts}`
    const feed = $('feed')
    feed.prepend(f)
    while (feed.children.length > 5) feed.lastChild.remove()
    setTimeout(() => f.remove(), 4000)
    this.hitmark(!ev.stunt)
  }
  update(play, s) {
    // crosshair gap: shots and movement open it, aiming tightens it
    this.spread = Math.max(0, (this.spread || 0) - 0.08)
    const mv = Math.min(1, Math.hypot(play.ctrl.vx, play.ctrl.vz) / 6.8)
    const gap = (5 + this.spread * 9 + mv * 5 + (play.ctrl.grounded ? 0 : 4)) * (1 - play.aim * 0.45)
    const g = Math.round(gap * 2) / 2
    if (g !== this.gap) { this.gap = g; $('crosshair').style.setProperty('--gap', g + 'px') }
    const lv = play.level
    const sess = play.session
    this.set('levelName', esc(lv.name))
    let ch = ''
    // the pips are the rewind bonus; rewinds past them are free to take, they just cost the bonus
    for (let i = 0; i < lv.charges; i++) ch += `<i class="${i < sess.charges ? '' : 'used'}"></i>`
    const over = sess.chargesUsed - lv.charges
    if (over > 0) ch += `<b>+${over}</b>`
    this.set('charges', ch)
    let ts = '', cls = 'tstate'
    if (play.mode === 'frozen') {
      const back = play.dir.stopTick - play.dir.cursor
      if (back > 0) { ts = `◀◀  ${(back / TPS).toFixed(2)}s BACK`; cls += ' rewind' }
      else { ts = play.dir.dead ? '✕  DEAD' : '❚❚  STOPPED'; cls += ' frozen' }
    }
    else if (play.mode === 'cleared') ts = 'CLEARED'
    else if (play.slow || play.ts < 0.6) { ts = `◔  ${play.slow ? 'BULLET TIME ' : ''}${Math.min(1, play.ts).toFixed(2)}×`; cls += ' slow' }
    else ts = `▶  ${Math.min(1, play.ts).toFixed(2)}×`
    const t = $('timeState')
    if (t.className !== cls) t.className = cls
    this.set('timeState', ts)
    this.set('clock', `<b>${(s.tick / TPS).toFixed(2)}</b>s  ·  par ${lv.par}s`)
    // bullet-time meter
    const btf = s.bt / BT_MAX
    const btEl = $('bt')
    const bcls = 'bt' + (play.slow ? ' on' : s.bt >= 120 ? ' ready' : ' low')
    if (btEl.className !== bcls) btEl.className = bcls
    this.set('btKey', `<kbd>${esc(keyFor('aim'))}</kbd> BULLET TIME`)
    btEl.querySelector('i').style.transform = `scaleX(${btf.toFixed(3)})`
    const target = s.score.total
    this.shownScore += (target - this.shownScore) * 0.25
    if (Math.abs(target - this.shownScore) < 1) this.shownScore = target
    this.set('score', fmt(this.shownScore))
    const since = s.tick - s.score.lastKill
    const left = since <= COMBO_WINDOW && s.score.combo > 0 ? 1 - since / COMBO_WINDOW : 0
    $('comboBar').firstChild.style.width = (left * 100).toFixed(1) + '%'
    const mult = Math.min(1 + 0.5 * (s.score.combo - 1), 5)
    const live = left > 0 && s.score.combo > 1
    this.set('comboText', live ? `COMBO <b>x${mult}</b>` : '')
    $('comboText').classList.toggle('hot', live && mult >= 3)
    const me = s.actors.find((a) => a.kind === 'player')
    // health
    const hp = me ? Math.max(0, me.hp) : 0
    const hpEl = $('hp')
    const hcls = 'hp' + (hp < 35 ? ' low' : hp < HP_MAX ? ' hurt' : '')
    if (hpEl.className !== hcls) hpEl.className = hcls
    hpEl.querySelector('i').style.transform = `scaleX(${(hp / HP_MAX).toFixed(3)})`
    this.set('hpNum', String(Math.ceil(hp)))
    const w = me && me.weapon
    this.set('weapon', w ? esc(WEAPON_NAME[w.type] || w.type) + (WEAPONS[w.type].burst ? ' <small>burst</small>' : '') : 'fists')
    let am = ''
    if (w && WEAPONS[w.type].boomerang) {
      am = w.out ? '<span class="note">in flight · click to punch</span>' : '<span class="note ready">ready · click to throw</span>'
    } else if (w) {
      const def = WEAPONS[w.type]
      if (w.rl > 0) am += `<span class="rl"><i style="width:${(100 * (1 - w.rl / def.reload)).toFixed(0)}%"></i></span>`
      const many = def.ammo > 15 ? ' many' : ''
      let pips = ''
      for (let i = 0; i < def.ammo; i++) pips += `<i class="${i < w.ammo ? '' : 'e'}"></i>`
      am += `<span class="pips${many}">${pips}</span><span class="res">∞</span>`
      if (w.rl <= 0 && w.ammo === 0) am = `<span class="note">${esc(keyFor('reload'))} to reload</span>` + am
    } else am = '<span class="note">click to punch</span>'
    this.set('ammo', am)
    this.drawTimeline(play, s)
  }
  drawTimeline(play, s) {
    const c = this.tl
    const W = c.canvas.width, H = c.canvas.height
    c.clearRect(0, 0, W, H)
    const sess = play.session
    if (play.mode === 'frozen') { c.clearRect(0, 0, W, H); return }
    const now = sess.state.tick
    const span = Math.max(play.level.par * TPS * 1.15, sess.maxTick + 60, now + 60)
    const x = (t) => (t / span) * W
    c.fillStyle = 'rgba(21,23,28,0.1)'
    c.fillRect(0, 22, W, 6)
    c.fillStyle = 'rgba(21,23,28,0.35)'
    c.fillRect(x(play.level.par * TPS) - 1, 16, 2, 18)
    c.fillStyle = '#15171c'
    c.fillRect(0, 22, x(s.tick), 6)
    for (const g of play.ghosts) {
      c.fillStyle = '#0a9fa4'
      c.fillRect(x(g.tick) - 2, 15, 4, 4)
    }
    c.fillStyle = '#0a9fa4'
    c.fillRect(x(s.tick) - 1.5, 12, 3, 22)
    c.font = '600 10px ui-monospace, monospace'
    c.fillStyle = 'rgba(21,23,28,0.5)'
    c.fillText('PAR', x(play.level.par * TPS) + 4, 10)
  }
}

class Director {
  constructor(app) {
    this.app = app
    this.el = $('director')
    this.track = $('dirTrack')
    this.key = ''
    this.flashT = 0
    const toTick = (e) => {
      const play = this.app.play
      if (!play || !play.dir) return
      const r = this.track.getBoundingClientRect()
      const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))
      play.setCursor(f * this.span(play))
    }
    this.track.addEventListener('pointerdown', (e) => {
      if (e.target.dataset.tick) { this.app.play.setCursor(+e.target.dataset.tick); return }
      this.drag = true
      this.track.setPointerCapture(e.pointerId)
      toTick(e)
    })
    this.track.addEventListener('pointermove', (e) => { if (this.drag) toTick(e) })
    this.track.addEventListener('pointerup', () => { this.drag = false })
    $('dirPlay').addEventListener('click', (e) => { e.currentTarget.blur(); this.app.resumeFromDirector() })
    // restart asks for a second press
    $('dirRestart').addEventListener('click', (e) => {
      e.currentTarget.blur()
      if (performance.now() < this.restartArm) { this.restartArm = 0; this.app.startLevel(this.app.play.level); return }
      this.restartArm = performance.now() + 2500
    })
  }
  span(play) { return Math.max(1, play.dir.stopTick) }
  show(play) { $('dirKeys').innerHTML = `<kbd>${esc(keyFor('stop'))}</kbd> resume · <kbd>${esc(keyFor('left'))}</kbd><kbd>${esc(keyFor('right'))}</kbd> hold to scrub (${esc(keyFor('sprint'))} faster)`; document.body.classList.add('directing'); this.el.classList.remove('hidden'); this.key = ''; this.flashT = 0; this.restartArm = 0; this.update(play) }
  hide() { document.body.classList.remove('directing'); this.el.classList.add('hidden') }
  flash(msg) {
    this.flashT = performance.now() + 1800
    this.flashMsg = msg
    this.app.audio.dry()
  }
  update(play) {
    const d = play.dir
    const span = this.span(play)
    const pct = (t) => (100 * t / span).toFixed(3) + '%'
    const q = this.track
    const cf = d.cf ?? d.cursor
    q.querySelector('.dir-fill').style.width = pct(cf)
    const fut = q.querySelector('.dir-future')
    fut.style.left = pct(cf)
    fut.style.width = pct(d.stopTick - cf)
    q.querySelector('.dir-handle').style.left = pct(cf)
    const key = play.ghosts.length + ':' + d.stopTick + ':' + d.dead
    if (key !== this.key) {
      this.key = key
      let m = ''
      for (const g of play.ghosts) if (g.tick <= d.stopTick) m += `<i class="${g.tick === d.stopTick && !d.dead ? 'stop' : ''}" data-tick="${g.tick}" style="left:${pct(g.tick)}" title="Ghost at ${(g.tick / TPS).toFixed(2)}s"></i>`
      if (d.dead) m += `<i class="death" data-tick="${play.state.deathTick}" style="left:${pct(play.state.deathTick)}" title="Death"></i>`
      q.querySelector('.dir-marks').innerHTML = m
    }
    const back = d.stopTick - d.cursor
    $('dirTime').textContent = `${(cf / TPS).toFixed(2)}s / ${(d.stopTick / TPS).toFixed(2)}s`
    const plan = play.resumePlan()
    const ch = play.session.charges
    const bonus = ch > 0 ? ` · ${ch} before the rewind bonus is gone` : ''
    let st = '', cls = 'dir-status'
    if (performance.now() < this.flashT) { st = this.flashMsg; cls += ' warn' }
    else if (!plan.ok) { st = plan.why; cls += ' warn' }
    else if (plan.rewind) { st = `Resuming here rewinds ${(back / TPS).toFixed(2)}s${bonus}`; cls += ' rewind' }
    else st = 'Resume carries on from here'
    const sEl = $('dirStatus')
    if (sEl.className !== cls) sEl.className = cls
    if (sEl.textContent !== st) sEl.textContent = st
    const btn = $('dirPlay')
    const label = plan.rewind ? '◀ Rewind here' : '▶ Resume'
    if (btn.textContent !== label) btn.textContent = label
    btn.disabled = !plan.ok
    const rb = $('dirRestart')
    const rl = performance.now() < this.restartArm ? 'Restart?' : '↻ Restart'
    if (rb.textContent !== rl) { rb.textContent = rl; rb.classList.toggle('armed', rl === 'Restart?') }
  }
}

export class UI {
  constructor(app) {
    this.app = app
    this.hud = new Hud()
    this.director = new Director(app)
    this.lbLevel = 'l1'
    this.wireSounds()
  }

  boot(p) { $('boot').querySelector('i').style.width = Math.round(p * 100) + '%' }
  hideBoot() { show('boot', false) }

  // ---------------- title ----------------
  title(save, handle) {
    const el = $('title')
    const stars = totalStars(save.best)
    el.innerHTML = `<div class="title-inner">
        <h1 class="wordmark">PARADOX<span>SHIFT</span></h1>
        <p class="tagline">Slow it. Stop it. Rewind it.</p>
        <nav class="menu-list" aria-label="Main menu">
          <button class="mbtn primary" data-a="play">Play</button>
          <button class="mbtn" data-a="training">Training${save.trained ? '' : ' <em>start here</em>'}</button>
          <button class="mbtn" data-a="watch">Watch a replay</button>
          <button class="mbtn" data-a="settings">Settings</button>
        </nav>
        <div class="title-foot"><span>${handle ? esc(handle) : 'Guest'}</span><span>★ ${stars} / ${LEVELS.length * 3}</span><span>Enter to play · arrows to choose</span></div>
      </div>`
    show('title')
    const on = (a, f) => (el.querySelector(`[data-a=${a}]`).onclick = () => { f() })
    on('play', () => this.app.toLevels())
    on('training', () => this.app.chooseLevel(TUTORIAL.id))
    on('watch', () => this.watchDialog())
    on('settings', () => this.settings())
    focusFirst(el)
  }

  // ---------------- level select ----------------
  levels(save, handle) {
    const el = $('menu')
    const have = totalStars(save.best)
    const open = (l) => !!save.settings.unlockAll || have >= (l.need || 0)
    const starRow = (n) => [1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')
    const cards = LEVELS.map((l, i) => {
      const b = save.best[l.id]
      const n = starsFor(l, b ? b.score : 0)
      const ok = open(l)
      return `<button class="lv ${ok ? '' : 'locked'}" data-level="${l.id}" ${ok ? '' : 'aria-disabled="true"'}>
        <div class="n">${String(i + 1).padStart(2, '0')}</div>
        <div class="t">${esc(l.name)}</div>
        <div class="stars">${starRow(n)}</div>
        <div class="b">${ok ? esc(l.blurb) : `Locked · needs ★ ${l.need} (you have ${have})`}</div>
        <div class="s"><span>${b ? fmt(b.score) : ok ? 'Not cleared' : ''}</span><span class="th">★★ ${fmt(l.stars[0])} · ★★★ ${fmt(l.stars[1])}</span></div></button>`
    }).join('')
    const tb = save.best[TUTORIAL.id]
    el.innerHTML = `
      <div class="col left">
        <div class="head"><button class="mbtn back" data-a="back">← Title</button><h2>Select level</h2><div class="total">★ ${have} / ${LEVELS.length * 3}</div></div>
        <div class="muted">Clear a level for ★. Beat its score marks for ★★ and ★★★. Stars unlock the next level.</div>
        <div class="levels">
          <button class="lv lv-tut" data-level="${TUTORIAL.id}"><div class="n">00</div><div class="t">${esc(TUTORIAL.name)}</div><div class="stars">${save.trained ? '<i class="on">✓</i>' : ''}</div><div class="b">${esc(TUTORIAL.blurb)}</div><div class="s"><span>${tb ? fmt(tb.score) : 'Learn the moves'}</span></div></button>
          ${cards}
        </div>
        ${Object.keys(save.replays || {}).length ? `<div class="row"><span class="muted" style="align-self:center">Your best runs:</span>${LEVELS.filter((l) => save.replays[l.id]).map((l) => `<button class="btn small" data-best="${l.id}">▶ ${esc(l.name)}</button>`).join('')}</div>` : ''}
      </div>
      <div class="col right">
        <div class="panel"><h3><span>Leaderboard</span><select id="lbSel">${LEVELS.map((l, i) => `<option value="${l.id}" ${l.id === this.lbLevel ? 'selected' : ''}>${i + 1}. ${esc(l.name)}</option>`).join('')}<option value="campaign" ${this.lbLevel === 'campaign' ? 'selected' : ''}>Campaign</option></select></h3>
          <ul class="board" id="lb"><li class="muted">Loading…</li></ul></div>
        <div class="panel"><h3>Scoring</h3><div class="muted">Pick a level: its start screen has tips on how scoring works, and you can page through them before you play.</div></div>
      </div>`
    show('menu')
    el.querySelectorAll('.lv').forEach((b) => b.addEventListener('click', () => {
      if (b.classList.contains('locked')) { this.app.audio.deny(); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return }
      this.app.audio.confirm()
      this.app.chooseLevel(b.dataset.level)
    }))
    el.querySelectorAll('[data-best]').forEach((b) => (b.onclick = () => this.app.watchCode(save.replays[b.dataset.best])))
    el.querySelector('[data-a=back]').onclick = () => this.app.toTitle()
    $('lbSel').onchange = (e) => { this.lbLevel = e.target.value; this.loadBoard() }
    this.loadBoard()
    const firstOpen = [...el.querySelectorAll('.lv:not(.locked)')].pop()
    if (firstOpen) firstOpen.focus({ preventScroll: true })
  }

  async loadBoard() {
    const el = $('lb')
    if (!el) return
    const key = this.lbLevel
    const r = await this.app.platform.top(key, 10)
    if ($('lb') !== el || this.lbLevel !== key) return
    if (!r.ok) { el.innerHTML = '<li class="muted">Scores are unavailable right now.</li>'; return }
    const rows = r.value.entries || []
    if (!rows.length) { el.innerHTML = '<li class="muted">No scores yet. Be the first.</li>'; return }
    el.innerHTML = rows.map((e) => `<li class="${e.isMe ? 'me' : ''}"><span class="rk">${e.rank ?? ''}</span><span class="nm">${esc(e.name || 'anonymous')}</span><span class="sc">${fmt(e.score)}</span></li>`).join('')
  }

  lockPrompt(on, text) {
    const el = $('lockPrompt')
    if (on) {
      el.innerHTML = `<div class="card" style="text-align:center;width:auto"><h2>${text || 'Click to play'}</h2><div class="sub">Your mouse is captured while you play. Esc to pause.</div></div>`
      el.onclick = () => this.app.requestLock()
    }
    show('lockPrompt', on)
  }

  pause(play) {
    const el = $('pause')
    const s = play.state
    el.innerHTML = `<div class="card pause-card"><h2>Paused</h2><div class="sub">${esc(play.level.name)} · ${(s.tick / TPS).toFixed(2)}s · ${fmt(s.score.total)} pts · ${play.session.chargesUsed} rewind${play.session.chargesUsed === 1 ? '' : 's'}</div>
      <nav class="menu-list">
        <button class="mbtn primary" data-a="resume">Resume</button>
        <button class="mbtn" data-a="restart" data-confirm="Press again to restart">Restart level</button>
        <button class="mbtn" data-a="settings">Settings</button>
        <button class="mbtn" data-a="keys">Controls</button>
        <button class="mbtn" data-a="levels" data-confirm="Press again to quit the level">Level select</button>
        <button class="mbtn" data-a="title" data-confirm="Press again to quit to the title">Quit to title</button>
      </nav>
      <div class="muted">Esc resumes.</div></div>`
    show('pause')
    const on = (a, f) => {
      const b = el.querySelector(`[data-a=${a}]`)
      b.onclick = () => {
        // leaving the level asks twice
        if (b.dataset.confirm && !b.dataset.armed) { b.dataset.armed = '1'; b.dataset.label = b.textContent; b.textContent = b.dataset.confirm; b.classList.add('armed'); return }
        f()
      }
      b.onblur = () => { if (b.dataset.armed) { b.dataset.armed = ''; b.textContent = b.dataset.label; b.classList.remove('armed') } }
    }
    on('resume', () => this.app.closePause())
    on('restart', () => { show('pause', false); this.app.startLevel(play.level) })
    on('settings', () => this.settings())
    on('keys', () => this.settings('Keyboard'))
    on('levels', () => { show('pause', false); this.app.toLevels() })
    on('title', () => { show('pause', false); this.app.toTitle() })
    focusFirst(el)
  }


  // The results tally: each row counts up in turn and the total follows; then the stars land
  // one by one. A click on the card (not a button) skips to the end.
  countUp(el, res, earned, newBest) {
    const token = (this.tallyToken = {})
    const audio = this.app.audio
    const cells = [...el.querySelectorAll('[data-v]')]
    const big = $('resBig'), totalCell = el.querySelector('[data-total]')
    const stars = [...el.querySelectorAll('[data-star]')]
    const best = $('resBest')
    if (best) best.classList.add('later')
    const PER = 0.42 // seconds per row that has points
    const plan = []
    let t = 0.25
    for (const c of cells) { const v = +c.dataset.v; plan.push({ c, v, t0: t, t1: t + (v ? PER : 0) }); t += v ? PER : 0.05 }
    const end = t
    const total = res.total
    let done = false, skip = false
    const card = el.querySelector('.card')
    card.addEventListener('click', (e) => { if (!(e.target instanceof Element) || !e.target.closest('button, textarea, a')) skip = true })
    const start = performance.now()
    const finish = () => {
      done = true
      for (const p of plan) p.c.textContent = fmt(p.v)
      big.textContent = totalCell.textContent = fmt(total)
      audio.tallyEnd()
      stars.forEach((st, i) => setTimeout(() => {
        if (this.tallyToken !== token) return
        if (i < earned) { st.classList.add('on'); audio.star(i) }
      }, 250 + i * 260))
      setTimeout(() => {
        if (this.tallyToken !== token) return
        if (best) best.classList.remove('later')
        if (newBest) audio.newBest()
      }, 250 + stars.length * 260 + 120)
    }
    const step = () => {
      if (this.tallyToken !== token || done) return
      const now = (performance.now() - start) / 1000
      if (skip || now >= end) { finish(); return }
      let sum = 0
      for (const p of plan) {
        const k = p.t1 > p.t0 ? Math.max(0, Math.min(1, (now - p.t0) / (p.t1 - p.t0))) : now >= p.t0 ? 1 : 0
        const e = 1 - Math.pow(1 - k, 3)
        const v = p.v * e
        p.c.textContent = fmt(v)
        sum += v
        if (k > 0 && k < 1) audio.tally(Math.min(1, total > 0 ? sum / total : 0))
      }
      big.textContent = totalCell.textContent = fmt(sum)
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  // The level's start screen: what it is, its marks, and tips to page through before playing.
  intro(level, best) {
    const el = $('intro')
    const k = (id) => `<kbd>${esc(keyFor(id))}</kbd>`
    const tips = [
      'Kills within 2.5 seconds of each other chain a <b>combo</b>, up to <b>×5</b>. Stunts keep a chain alive.',
      'Three different kinds of kill in a row score <b>STYLE ×1.5</b>.',
      'The first kill of each kind scores <b>+250</b>. Headshots, punches, thrown guns, crossfire, wall slams, airshots and juggles are all different kinds.',
      'Kills while sliding (<b>×1.25</b>), in midair (<b>×1.25</b>) or on a rail (<b>×1.5</b>) score more, and each counts as a kind of its own.',
      'Stunts score without killing: <b>launch</b> (kick one up), <b>tackle</b> (slide into one), <b>disarm</b> (shoot the gun out of a hand) and <b>parry</b> (shoot a bullet out of the air).',
      'Clear the level under par for a <b>time bonus</b>: 120 points for every second to spare.',
      `Rewinds are unlimited. Each of the level's ${level.charges || 3} bonus rewinds you leave unused is worth <b>+400</b>, and a run with no rewinds at all earns <b>+1000</b>.`,
      'Four or more kinds of kill in one run earn a <b>variety bonus</b>: +500 for each kind past three.',
      `Aim with ${k('aim')} for a couple of seconds of <b>bullet time</b>. The meter refills slowly, and fast with every kill.`,
      `${k('kick')} kicks an enemy into the air. Kick it again up there and it goes <b>where you look</b>: up to keep it aloft, level to drive it into a wall.`,
      `On a rail, ${k('forward')} speeds you up and ${k('back')} brakes, then reverses. Kills on a rail score ×1.5.`,
      `${k('throw')} throws your gun. A throw that kills flies back to you: <b>catch</b> it empty-handed for a stunt.`,
      `Cleared it? The run waits for you: press ${k('stop')} to rewind and chase a higher score before you finish.`,
    ]
    this.tipI = ((this.tipI ?? Math.floor(Math.random() * tips.length)) + 1) % tips.length
    const idx = level.tutorial ? 0 : LEVELS.indexOf(level) + 1
    el.innerHTML = `<div class="card intro-card">
      <div class="intro-n">${level.tutorial ? 'TRAINING' : `LEVEL ${String(idx).padStart(2, '0')}`}</div>
      <h2>${esc(level.name)}</h2>
      <div class="sub">${esc(level.blurb || '')}</div>
      ${level.tutorial ? '' : `<div class="intro-facts"><span>Par <b>${level.par}s</b></span><span>★★ <b>${fmt(level.stars[0])}</b></span><span>★★★ <b>${fmt(level.stars[1])}</b></span><span>Best <b>${best ? fmt(best.score) : '—'}</b></span></div>`}
      <div class="tip">
        <div class="tip-head"><span>TIP <b id="tipN"></b> / ${tips.length}</span><span><button class="btn small" data-a="prev" aria-label="Previous tip">◀</button> <button class="btn small" data-a="nextTip" aria-label="Next tip">▶</button></span></div>
        <div class="tip-text" id="tipText"></div>
      </div>
      <div class="row intro-go"><button class="btn huge primary" data-a="start" data-sfx="none">▶ Start</button><button class="btn" data-a="back">Level select</button></div>
      <div class="muted">Enter to start · ← → for more tips · Esc to go back</div>
    </div>`
    const draw = () => { $('tipN').textContent = this.tipI + 1; $('tipText').innerHTML = tips[this.tipI] }
    this.flipTip = (d) => { this.tipI = (this.tipI + d + tips.length) % tips.length; draw(); this.app.audio.tip(d); const t = $('tipText'); t.classList.remove('flip'); void t.offsetWidth; t.classList.add('flip') }
    draw()
    el.querySelector('[data-a=prev]').onclick = () => this.flipTip(-1)
    el.querySelector('[data-a=nextTip]').onclick = () => this.flipTip(1)
    el.querySelector('[data-a=start]').onclick = () => this.app.beginLevel()
    el.querySelector('[data-a=back]').onclick = () => this.app.toLevels()
    show('intro')
    el.querySelector('[data-a=start]').focus({ preventScroll: true })
  }

  // One sound kit for every screen: hover and keyboard focus tick, clicks click, going back
  // drops in pitch, sliders and toggles answer as they move.
  wireSounds() {
    // the audio engine is made after the UI, so look it up on each sound
    const audio = new Proxy({}, { get: (_, k) => (...a) => { const au = this.app.audio; if (au && au[k]) au[k](...a) } })
    const target = (e) => (e.target instanceof Element ? e.target.closest('button, .lv, select, input, [data-tick]') : null)
    let last = null, pointerAt = 0
    addEventListener('pointerover', (e) => {
      const t = target(e)
      if (t && t !== last && !t.disabled && !t.closest('#hud')) audio.hover()
      last = t
    })
    addEventListener('pointerdown', () => { pointerAt = performance.now() }, true)
    addEventListener('focusin', (e) => {
      if (performance.now() - pointerAt < 300) return // focus from a click already made its sound
      const t = target(e)
      if (t && !t.disabled) audio.hover()
    })
    addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('button') : null
      if (!b || b.disabled || b.classList.contains('lv')) return
      const sfx = b.dataset.sfx
      if (sfx === 'none') return
      if (sfx === 'confirm') audio.confirm()
      else if (b.classList.contains('back') || ['back', 'menu', 'levels', 'title'].includes(b.dataset.a)) audio.back()
      else audio.ui()
    })
    addEventListener('input', (e) => { if (e.target instanceof HTMLInputElement && e.target.type === 'range') audio.slider() })
    addEventListener('change', (e) => {
      const t = e.target
      if (t instanceof HTMLInputElement && t.type === 'checkbox') audio.toggle(t.checked)
      else if (t instanceof HTMLSelectElement) audio.ui()
    })
    // the start screen pages its tips with the arrow keys
    addEventListener('keydown', (e) => {
      if (!$('intro').classList.contains('show') || !this.flipTip) return
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { this.flipTip(-1); e.preventDefault(); e.stopImmediatePropagation() }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { this.flipTip(1); e.preventDefault(); e.stopImmediatePropagation() }
      else if (e.code === 'Escape') { this.app.toLevels(); e.preventDefault() }
    }, true)
  }

  results(level, res, info) {
    const el = $('results')
    const save = this.app.save
    const best = { ...save.best }
    if (!level.tutorial && (!best[level.id] || best[level.id].score < res.total)) best[level.id] = { score: res.total }
    const earned = level.tutorial ? 0 : starsFor(level, res.total)
    const have = totalStars(best)
    const kinds = Object.keys(KIND_LABEL).filter((k) => k !== 'BOUNCE' && (k !== 'ECHO' || info.kinds.ECHO)).map((k) => `<span class="${info.kinds[k] ? '' : 'off'}">${KIND_LABEL[k]}${info.kinds[k] > 1 ? ' ×' + info.kinds[k] : ''}</span>`).join('')
    const idx = LEVELS.indexOf(level)
    const next = LEVELS[idx + 1] // after training (-1) this is level 1
    const nextOpen = next && (save.settings.unlockAll || have >= (next.need || 0))
    const starLine = level.tutorial ? '' : `<div class="res-stars">${[1, 2, 3].map((i) => `<i data-star="${i}">★</i>`).join('')}</div>
      <div class="muted">★★ at ${fmt(level.stars[0])} · ★★★ at ${fmt(level.stars[1])} · you have ★ ${have} in total${next && !nextOpen ? ` · ${next.name} needs ★ ${next.need}` : ''}</div>`
    const rows = [['Combat', res.combat], ['Time bonus', res.time], ['Rewind bonus', res.chrono], ['No rewinds', res.purist], [`Variety (${res.kinds} kinds)`, res.variety]]
    el.innerHTML = `<div class="card">
      <h2>${esc(level.name)} CLEARED</h2>
      <div class="sub">${res.secs.toFixed(2)}s (par ${level.par}s) · ${info.kills} kills · max combo x${Math.max(1, Math.min(1 + 0.5 * (info.maxCombo - 1), 5))} · ${info.rewinds} rewind${info.rewinds === 1 ? '' : 's'} · ${info.ghosts} ghost${info.ghosts === 1 ? '' : 's'}</div>
      <div><span class="big" id="resBig">0</span></div>
      ${starLine}
      <div id="resBest" class="res-best">${info.newBest ? '<div class="newbest">NEW PERSONAL BEST</div>' : `<div class="muted">Best: ${fmt(info.best)}</div>`}</div>
      <div class="res-main">
        ${next ? `<button class="btn huge ${nextOpen ? 'primary' : ''}" data-a="next" data-sfx="confirm" ${nextOpen ? '' : 'disabled'}>${nextOpen ? `Next level ▶<small>${esc(next.name)}</small>` : `Next level<small>needs ★ ${next.need}</small>`}</button>` : ''}
        <button class="btn huge ${next && nextOpen ? '' : 'primary'}" data-a="retry" data-sfx="confirm">↻ Retry<small>${esc(level.name)}</small></button>
      </div>
      <table class="breakdown">
        ${rows.map(([n, v]) => `<tr><td>${n}</td><td data-v="${Math.round(v)}">0</td></tr>`).join('')}
        <tr class="total"><td>Total</td><td data-total>0</td></tr>
      </table>
      <div class="kinds">${kinds}</div>
      <div class="row">
        <button class="btn" data-a="replay">▶ Watch replay</button>
        <button class="btn" data-a="save">⬇ Save replay file</button>
        <button class="btn" data-a="record">● Record video</button>
        <button class="btn" data-a="menu">Level select</button>
      </div>
      <div class="share"><div class="muted">The replay is a tiny data file (<b id="repSize">…</b>) that the game re-simulates exactly, far smaller than a video. Share the file or the code below; anyone can open it with <b>Watch a replay</b>. Record video exports a regular video file instead.</div>
        <textarea readonly id="codeBox">${esc(info.code || 'encoding…')}</textarea>
        <div class="row"><button class="btn small" data-a="copy">Copy code</button></div>
        <div class="status" id="resStatus">${esc(info.status || '')}</div>
        <div id="videoOut"></div></div>
    </div>`
    show('results')
    const on = (a, f) => { const b = el.querySelector(`[data-a=${a}]`); if (b) b.onclick = f }
    on('replay', () => this.app.watchLast())
    on('record', () => this.app.recordLast())
    on('retry', () => this.app.startLevel(level))
    on('next', () => this.app.chooseLevel(next.id))
    on('menu', () => this.app.toLevels())
    on('copy', () => this.copy($('codeBox').value))
    on('save', () => this.app.saveReplayFile())
    const main = el.querySelector('.res-main .primary')
    if (main) main.focus({ preventScroll: true })
    this.countUp(el, res, earned, info.newBest)
    this.setCode(info.code)
  }
  setCode(code) {
    const b = $('codeBox'); if (b) b.value = code
    const z = $('repSize'); if (z && code && code.startsWith('PX5.')) z.textContent = (code.length / 1024).toFixed(1) + ' KB'
  }
  download(blob, name) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = name
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  status(t) { const s = $('resStatus'); if (s) s.textContent = t }

  async copy(text) {
    try { await navigator.clipboard.writeText(text); this.status('Copied.') }
    catch {
      const b = $('codeBox') || $('watchBox')
      if (b) { b.focus(); b.select() }
      try { document.execCommand('copy'); this.status('Copied.') } catch { this.status('Select the code and copy it with Ctrl+C.') }
    }
  }

  videoReady(url, ext, name) {
    const out = $('videoOut')
    if (!out) return
    out.innerHTML = `<video class="preview" src="${url}" controls playsinline></video>
      <div class="row" style="margin-top:8px"><a class="btn small" href="${url}" download="${esc(name)}.${ext}">Download video (.${ext})</a></div>
      <div class="muted">If the download does not start, right-click the video and choose Save video. Tag #opengamejam when you post it.</div>`
  }

  watchDialog(err) {
    const el = $('modal')
    el.innerHTML = `<div class="card"><h2>Watch a replay</h2><div class="sub">Open a replay file (.pxr) or paste a replay code. The run re-simulates exactly as it was played.</div>
      <div class="row" style="margin-bottom:10px"><label class="btn small" for="watchFile">Open replay file…</label><input id="watchFile" type="file" accept=".pxr,.txt,text/plain" hidden></div>
      <textarea id="watchBox" placeholder="PX5.…"></textarea><div class="status">${esc(err || '')}</div>
      <div class="row" style="margin-top:10px"><button class="btn primary" data-a="go">Watch</button><button class="btn" data-a="close">Close</button></div></div>`
    show('modal')
    el.querySelector('[data-a=go]').onclick = () => this.app.watchCode($('watchBox').value)
    el.querySelector('[data-a=close]').onclick = () => show('modal', false)
    $('watchFile').onchange = async (e) => {
      const f = e.target.files && e.target.files[0]
      if (!f) return
      if (f.size > 512 * 1024) { this.watchDialog('That file is too large to be a replay.'); return }
      this.app.watchCode(await f.text())
    }
    setTimeout(() => $('watchBox').focus(), 0)
  }

  settings(tab) {
    const app = this.app
    const st = app.save.settings
    const tabs = ['Mouse', 'Keyboard', 'Video', 'Audio', 'Game']
    this.setTab = tab || this.setTab || 'Mouse'
    const el = $('modal')
    const field = (f) => {
      const v = st[f.key]
      if (f.type === 'range') return `<label for="s_${f.key}">${f.label}</label><span class="rng"><input id="s_${f.key}" data-k="${f.key}" type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${v}"><output>${+(+v).toFixed(2)}</output></span>`
      if (f.type === 'bool') return `<label for="s_${f.key}">${f.label}</label><input id="s_${f.key}" data-k="${f.key}" type="checkbox" ${v ? 'checked' : ''}>`
      return `<label for="s_${f.key}">${f.label}</label><select id="s_${f.key}" data-k="${f.key}">${f.options.map((o) => `<option value="${o[0]}" ${o[0] === v ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`
    }
    const keysTab = () => `<div class="keys">${ACTIONS.map((a) => `<span class="kl">${a.label}</span>${[0, 1].map((i) => `<button class="kbtn" data-act="${a.id}" data-slot="${i}">${esc(keyName(st.binds[a.id][i]))}</button>`).join('')}`).join('')}</div>
      <div class="muted">Click a slot, then press a key or mouse button. Esc cancels. A key already in use swaps places. Ctrl is allowed, but Ctrl+W closes the browser tab, so avoid it for crouching.</div>
      <div class="row"><button class="btn small" data-a="resetKeys" data-confirm="Press again to reset">Reset keys</button></div>`
    const body = this.setTab === 'Keyboard' ? keysTab() : `<div class="settings">${SCHEMA.filter((f) => f.tab === this.setTab).map(field).join('')}</div>`
    el.innerHTML = `<div class="card settings-card"><h2>Settings</h2>
      <div class="tabs" role="tablist">${tabs.map((t) => `<button class="tab ${t === this.setTab ? 'on' : ''}" role="tab" data-tab="${t}">${t}</button>`).join('')}</div>
      ${body}
      <div class="row"><button class="btn primary" data-a="close">Done</button></div></div>`
    show('modal')
    el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { this.settings(b.dataset.tab) }))
    el.querySelectorAll('[data-k]').forEach((i) => i.addEventListener('input', () => {
      const f = SCHEMA.find((x) => x.key === i.dataset.k)
      st[f.key] = f.type === 'range' ? +i.value : f.type === 'bool' ? i.checked : i.value
      if (f.type === 'range') i.nextElementSibling.textContent = +(+i.value).toFixed(2)
      app.applySettings()
    }))
    el.querySelectorAll('.kbtn').forEach((b) => (b.onclick = (e) => {
      e.stopPropagation()
      b.textContent = 'Press a key…'
      b.classList.add('wait')
      // wait for the click that opened this to finish before listening
      setTimeout(() => {
        app.input.capture = (code) => {
          if (code) rebind(st.binds, b.dataset.act, +b.dataset.slot, code)
          app.applySettings()
          this.settings('Keyboard')
        }
      }, 0)
    }))
    const rk = el.querySelector('[data-a=resetKeys]')
    if (rk) rk.onclick = () => {
      if (!rk.dataset.armed) { rk.dataset.armed = '1'; rk.textContent = rk.dataset.confirm; return }
      st.binds = defaultBinds(); app.applySettings(); this.settings('Keyboard')
    }
    el.querySelector('[data-a=close]').onclick = () => {
      app.input.capture = null
      app.applySettings(); show('modal', false)
      if (app.state === 'title') this.title(app.save, app.platform.handle)
      else if (app.state === 'menu') this.levels(app.save, app.platform.handle)
      else { const f = document.querySelector('.screen.show .mbtn'); if (f) f.focus() }
    }
    const first = el.querySelector('.tab.on'); if (first) first.focus({ preventScroll: true })
  }


  replayHud(view) {
    const el = $('replayUi')
    if (el.classList.contains('hidden')) {
      el.classList.remove('hidden')
      el.innerHTML = `<div class="top"><div class="lvl" id="rpTitle"></div><div class="score" id="rpScore">0</div><div id="rpRec"></div></div>
        <div class="bar panel" id="rpBar"><button class="btn small" id="rpPlay">❚❚</button><div class="scrub" id="rpScrub"><i></i></div><span class="t" id="rpTime"></span>
        <span class="cams" id="rpCams">${['director', 'fp', 'chase', 'orbit'].map((c, i) => `<button class="btn small" data-cam="${c}">${i + 1} ${c}</button>`).join(' ')}</span>
        <button class="btn small" id="rpSpeed">1×</button><button class="btn small" id="rpExit">Exit</button></div>`
      $('rpPlay').onclick = () => { view.paused = !view.paused }
      $('rpExit').onclick = () => this.app.exitReplay()
      $('rpSpeed').onclick = () => { const s = [0.25, 0.5, 1, 2]; this.app.replay.speed = s[(s.indexOf(this.app.replay.speed) + 1) % s.length] }
      $('rpCams').querySelectorAll('button').forEach((b) => (b.onclick = () => { this.app.replay.cam = b.dataset.cam }))
      $('rpScrub').onclick = (e) => {
        const r = e.currentTarget.getBoundingClientRect()
        const f = (e.clientX - r.left) / r.width
        this.app.replay.seek(Math.round(f * this.app.replay.rep.endTick))
      }
    }
    const rep = view.rep
    $('rpTitle').textContent = `REPLAY · ${view.level.name}${rep.name ? ' · ' + rep.name : ''}`
    $('rpScore').textContent = fmt(view.state.score.total)
    $('rpRec').innerHTML = view.record ? '<span class="rec">● REC</span>' : ''
    $('rpBar').style.display = view.record ? 'none' : ''
    $('rpPlay').textContent = view.paused ? '▶' : '❚❚'
    $('rpSpeed').textContent = view.speed + '×'
    $('rpScrub').firstChild.style.width = (100 * view.state.tick / rep.endTick).toFixed(1) + '%'
    $('rpTime').textContent = `${(view.state.tick / TPS).toFixed(1)} / ${(rep.endTick / TPS).toFixed(1)}s`
    $('rpCams').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.cam === view.cam))
  }
  hideReplay() { const el = $('replayUi'); el.classList.add('hidden'); el.innerHTML = '' }
}
