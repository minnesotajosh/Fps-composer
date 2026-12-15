import { LEVELS, TUTORIAL } from './sim/levels.js'
import { TPS, COMBO_WINDOW, KIND_LABEL } from './sim/sim.js'

const $ = (id) => document.getElementById(id)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const fmt = (n) => Math.round(n).toLocaleString('en-US')

export function grade(level, score) {
  const n = level.enemies.length
  if (score >= n * 520 + 3200) return 'S'
  if (score >= n * 360 + 1800) return 'A'
  if (score >= n * 200 + 600) return 'B'
  return 'C'
}

export function show(id, on = true) { $(id).classList.toggle('show', on) }

class Hud {
  constructor() {
    this.el = $('hud')
    this.cache = {}
    this.tl = $('timeline').getContext('2d')
    this.shownScore = 0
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
    $('tut').classList.remove('on')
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
  flashCharges() {
    const c = $('charges')
    c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash')
    this.toast('NO CHARGES LEFT')
    clearTimeout(this.tt); this.tt = setTimeout(() => this.toast(null), 1200)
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
    const ch = $('crosshair')
    ch.classList.add('hit')
    setTimeout(() => ch.classList.remove('hit'), 120)
  }
  update(play, s) {
    const lv = play.level
    const sess = play.session
    this.set('levelName', esc(lv.name))
    let ch = ''
    for (let i = 0; i < lv.charges; i++) ch += `<i class="${i < sess.charges ? '' : 'used'}"></i>`
    this.set('charges', ch)
    let ts = '', cls = 'tstate'
    if (play.mode === 'frozen') {
      const back = play.dir.stopTick - play.dir.cursor
      if (back > 0) { ts = `◀◀  ${(back / TPS).toFixed(2)}s BACK`; cls += ' rewind' }
      else { ts = play.dir.dead ? '✕  DEAD' : '❚❚  STOPPED'; cls += ' frozen' }
    }
    else if (play.mode === 'cleared') ts = 'CLEARED'
    else ts = `▶  ${play.ts.toFixed(2)}×`
    const t = $('timeState')
    if (t.className !== cls) t.className = cls
    this.set('timeState', ts)
    this.set('clock', `<b>${(s.tick / TPS).toFixed(2)}</b>s  ·  par ${lv.par}s`)
    const target = s.score.total
    this.shownScore += (target - this.shownScore) * 0.25
    if (Math.abs(target - this.shownScore) < 1) this.shownScore = target
    this.set('score', fmt(this.shownScore))
    const since = s.tick - s.score.lastKill
    const left = since <= COMBO_WINDOW && s.score.combo > 0 ? 1 - since / COMBO_WINDOW : 0
    $('comboBar').firstChild.style.width = (left * 100).toFixed(1) + '%'
    const mult = Math.min(1 + 0.5 * (s.score.combo - 1), 5)
    this.set('comboText', left > 0 && s.score.combo > 1 ? `x${mult}` : '')
    const me = s.actors.find((a) => a.kind === 'player')
    const w = me && me.weapon
    this.set('weapon', w ? esc(w.type) : 'fists')
    let am = ''
    if (w) {
      const max = { pistol: 8, shotgun: 4, rifle: 5 }[w.type]
      for (let i = 0; i < max; i++) am += `<i class="${i < w.ammo ? '' : 'e'}"></i>`
      if (w.ammo === 0) am = '<span class="note">empty · right-click to throw</span>'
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
    c.fillStyle = 'rgba(255,255,255,0.08)'
    c.fillRect(0, 22, W, 6)
    c.fillStyle = 'rgba(255,255,255,0.25)'
    c.fillRect(x(play.level.par * TPS) - 1, 16, 2, 18)
    c.fillStyle = '#7df9ff'
    c.fillRect(0, 22, x(s.tick), 6)
    for (const g of play.ghosts) {
      c.fillStyle = 'rgba(191,233,255,0.85)'
      c.fillRect(x(g.tick) - 2, 15, 4, 4)
    }
    c.fillStyle = '#fff'
    c.fillRect(x(s.tick) - 1.5, 12, 3, 22)
    c.font = '600 10px ui-monospace, monospace'
    c.fillStyle = 'rgba(255,255,255,0.45)'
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
    $('dirPlay').addEventListener('click', (e) => { e.currentTarget.blur(); if (!e.currentTarget.dataset.retry) this.app.resumeFromDirector() })
  }
  span(play) { return Math.max(1, play.dir.stopTick) }
  show(play) { document.body.classList.add('directing'); this.el.classList.remove('hidden'); this.key = ''; this.flashT = 0; this.update(play) }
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
    q.querySelector('.dir-fill').style.width = pct(d.cursor)
    const fut = q.querySelector('.dir-future')
    fut.style.left = pct(d.cursor)
    fut.style.width = pct(d.stopTick - d.cursor)
    q.querySelector('.dir-handle').style.left = pct(d.cursor)
    const key = play.ghosts.length + ':' + d.stopTick + ':' + d.dead
    if (key !== this.key) {
      this.key = key
      let m = ''
      for (const g of play.ghosts) if (g.tick <= d.stopTick) m += `<i class="${g.tick === d.stopTick && !d.dead ? 'stop' : ''}" data-tick="${g.tick}" style="left:${pct(g.tick)}" title="Ghost at ${(g.tick / TPS).toFixed(2)}s"></i>`
      if (d.dead) m += `<i class="death" data-tick="${d.stopTick}" style="left:100%" title="Death"></i>`
      q.querySelector('.dir-marks').innerHTML = m
    }
    const back = d.stopTick - d.cursor
    $('dirTime').textContent = `${(d.cursor / TPS).toFixed(2)}s / ${(d.stopTick / TPS).toFixed(2)}s`
    const plan = play.resumePlan()
    const ch = play.session.charges
    let st = '', cls = 'dir-status'
    if (performance.now() < this.flashT) { st = this.flashMsg; cls += ' warn' }
    else if (!plan.ok) { st = plan.why; cls += ' warn' }
    else if (plan.snap) { st = `No rewinds left: resuming returns to ${(d.stopTick / TPS).toFixed(2)}s`; cls += ' warn' }
    else if (plan.rewind) { st = `Resuming here rewinds ${(back / TPS).toFixed(2)}s · uses 1 of ${ch} rewind${ch === 1 ? '' : 's'}`; cls += ' rewind' }
    else st = `Resume is free here · ${ch} rewind${ch === 1 ? '' : 's'} left`
    const sEl = $('dirStatus')
    if (sEl.className !== cls) sEl.className = cls
    if (sEl.textContent !== st) sEl.textContent = st
    const btn = $('dirPlay')
    const outOfTime = d.dead && ch <= 0
    const label = outOfTime ? '↻ Retry' : plan.rewind ? '◀ Rewind here' : '▶ Resume'
    if (btn.textContent !== label) btn.textContent = label
    btn.disabled = !plan.ok && !outOfTime
    btn.dataset.retry = outOfTime ? '1' : ''
    btn.onclick = outOfTime ? () => this.app.startLevel(play.level) : null
  }
}

export class UI {
  constructor(app) {
    this.app = app
    this.hud = new Hud()
    this.director = new Director(app)
    this.lbLevel = 'l1'
  }

  boot(p) { $('boot').querySelector('i').style.width = Math.round(p * 100) + '%' }
  hideBoot() { show('boot', false) }

  menu(save, handle) {
    const unlocked = (i) => i === 0 || !!save.best[LEVELS[i - 1].id] || !!save.settings.unlockAll
    const cards = LEVELS.map((l, i) => {
      const b = save.best[l.id]
      const ok = unlocked(i)
      return `<button class="lv" data-level="${l.id}" ${ok ? '' : 'disabled'}>
        <div class="n">LEVEL ${i + 1}</div><div class="t">${esc(l.name)}</div><div class="b">${ok ? esc(l.blurb) : 'Clear the previous level to unlock.'}</div>
        <div class="s"><span>${b ? fmt(b.score) : '—'}</span>${b ? `<span class="medal ${grade(l, b.score)}">${grade(l, b.score)}</span>` : ''}</div></button>`
    }).join('')
    const tb = save.best[TUTORIAL.id]
    const tutCard = `<button class="lv lv-tut ${save.trained ? '' : 'pulse'}" data-level="${TUTORIAL.id}">
        <div class="n">START HERE</div><div class="t">${esc(TUTORIAL.name)}</div><div class="b">${esc(TUTORIAL.blurb)}</div>
        <div class="s"><span>${save.trained ? '✓ done' : 'Learn the moves'}</span></div></button>`
    const total = LEVELS.reduce((a, l) => a + (save.best[l.id] ? save.best[l.id].score : 0), 0)
    $('menu').innerHTML = `
      <div class="col left">
        <div class="logo">PARADOX<span>SHIFT</span></div>
        <div class="who">${handle ? 'Agent ' + esc(handle) : 'Agent unknown'}${total ? ` · campaign ${fmt(total)}` : ''}</div>
        <div class="tag">Time moves only when you move. Stop it whenever you like, then drag time back and forth like a film until you find the moment to strike. Every stop leaves a ghost of you behind, and the final timeline plays back as a replay you can record and share.</div>
        <div class="levels">${tutCard}${cards}</div>
        ${Object.keys(save.replays || {}).length ? `<div class="row"><span class="muted" style="align-self:center">Your best runs:</span>${LEVELS.filter((l) => save.replays[l.id]).map((l) => `<button class="btn small" data-best="${l.id}">▶ ${esc(l.name)}</button>`).join('')}</div>` : ''}
        <div class="row">
          <button class="btn" data-act="watch">Watch a replay code</button>
          <button class="btn" data-act="settings">Settings</button>
        </div>
        <div class="panel">
          <div class="controls">
            <kbd>WASD</kbd><span><b>Move</b> · time flows as you move · <kbd>Shift</kbd> sprint</span>
            <kbd>Space</kbd><span><b>Jump</b> · land on a glowing rail to grind it</span>
            <kbd>C</kbd><span><b>Crouch</b> · press while sprinting to <b>slide</b> (slide into someone to tackle them)</span>
            <kbd>Mouse</kbd><span><b>Shoot</b> (or punch empty-handed) · hold <kbd>RMB</kbd> to aim</span>
            <kbd>F</kbd><span><b>Kick</b> them into the air, then shoot to juggle · <kbd>G</kbd> throw your gun · <kbd>E</kbd> swap</span>
            <kbd>Q</kbd><span><b>Stop / resume time</b> · stopped, a slider scrubs time back and forth; resuming earlier costs a rewind charge</span>
          </div>
        </div>
      </div>
      <div class="col right">
        <div class="panel"><h3><span>Leaderboard</span><select id="lbSel">${LEVELS.map((l, i) => `<option value="${l.id}" ${l.id === this.lbLevel ? 'selected' : ''}>${i + 1}. ${esc(l.name)}</option>`).join('')}<option value="campaign" ${this.lbLevel === 'campaign' ? 'selected' : ''}>Campaign</option></select></h3>
          <ul class="board" id="lb"><li class="muted">Loading…</li></ul></div>
        <div class="panel"><h3>Scoring</h3><div class="muted">
          Kills chain into a combo up to <b>x5</b>. Three different kill types in a row score <b>STYLE x1.5</b>. The first of each kind scores <b>+250</b>.
          Headshots, punches, thrown guns, crossfire, wall slams, airshots and juggles all count as different kinds, and so do kills while sliding, in midair or on a rail. Stunts (launch, tackle, disarm, parry) score without killing and keep a combo alive.
          At the end: <b>time bonus</b> under par, <b>+400</b> per unused charge, <b>+1000</b> for no rewinds at all.</div></div>
      </div>`
    show('menu')
    $('menu').querySelectorAll('.lv').forEach((b) => b.addEventListener('click', () => this.app.chooseLevel(b.dataset.level)))
    $('menu').querySelectorAll('[data-best]').forEach((b) => (b.onclick = () => this.app.watchCode(save.replays[b.dataset.best])))
    $('menu').querySelector('[data-act=watch]').onclick = () => this.watchDialog()
    $('menu').querySelector('[data-act=settings]').onclick = () => this.settings()
    $('lbSel').onchange = (e) => { this.lbLevel = e.target.value; this.loadBoard() }
    this.loadBoard()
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
    el.innerHTML = `<div class="card"><h2>PAUSED</h2><div class="sub">${esc(play.level.name)} · ${(play.state.tick / TPS).toFixed(2)}s · ${fmt(play.state.score.total)} pts</div>
      <div class="row"><button class="btn primary" data-a="resume">Resume</button><button class="btn" data-a="restart">Restart level</button><button class="btn" data-a="settings">Settings</button><button class="btn" data-a="menu">Quit to menu</button></div></div>`
    show('pause')
    el.querySelector('[data-a=resume]').onclick = () => this.app.closePause()
    el.querySelector('[data-a=restart]').onclick = () => { show('pause', false); this.app.startLevel(play.level) }
    el.querySelector('[data-a=settings]').onclick = () => this.settings()
    el.querySelector('[data-a=menu]').onclick = () => { show('pause', false); this.app.toMenu() }
  }

  results(level, res, info) {
    const el = $('results')
    const g = grade(level, res.total)
    const kinds = Object.keys(KIND_LABEL).filter((k) => k !== 'BOUNCE' && (k !== 'ECHO' || info.kinds.ECHO)).map((k) => `<span class="${info.kinds[k] ? '' : 'off'}">${KIND_LABEL[k]}${info.kinds[k] > 1 ? ' ×' + info.kinds[k] : ''}</span>`).join('')
    const idx = LEVELS.indexOf(level)
    const next = LEVELS[idx + 1] // after training (-1) this is level 1
    el.innerHTML = `<div class="card">
      <h2>${esc(level.name)} CLEARED</h2>
      <div class="sub">${res.secs.toFixed(2)}s (par ${level.par}s) · ${info.kills} kills · max combo x${Math.min(1 + 0.5 * (info.maxCombo - 1), 5)} · ${info.rewinds} rewind${info.rewinds === 1 ? '' : 's'} · ${info.ghosts} ghost${info.ghosts === 1 ? '' : 's'}</div>
      <div><span class="big">${fmt(res.total)}</span><span class="grade ${g}">${g}</span></div>
      ${info.newBest ? '<div class="newbest">NEW PERSONAL BEST</div>' : `<div class="muted">Best: ${fmt(info.best)}</div>`}
      <table class="breakdown">
        <tr><td>Combat</td><td>${fmt(res.combat)}</td></tr>
        <tr><td>Time bonus</td><td>${fmt(res.time)}</td></tr>
        <tr><td>Unused charges</td><td>${fmt(res.chrono)}</td></tr>
        <tr><td>No rewinds</td><td>${fmt(res.purist)}</td></tr>
        <tr><td>Variety (${res.kinds} kinds)</td><td>${fmt(res.variety)}</td></tr>
        <tr class="total"><td>Total</td><td>${fmt(res.total)}</td></tr>
      </table>
      <div class="kinds">${kinds}</div>
      <div class="row">
        <button class="btn primary" data-a="replay">▶ Watch replay</button>
        <button class="btn" data-a="save">⬇ Save replay file</button>
        <button class="btn" data-a="record">● Record video</button>
        <button class="btn" data-a="retry">Retry</button>
        ${next ? '<button class="btn" data-a="next">Next level</button>' : ''}
        <button class="btn" data-a="menu">Menu</button>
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
    on('menu', () => this.app.toMenu())
    on('copy', () => this.copy($('codeBox').value))
    on('save', () => this.app.saveReplayFile())
    this.setCode(info.code)
  }
  setCode(code) {
    const b = $('codeBox'); if (b) b.value = code
    const z = $('repSize'); if (z && code && code.startsWith('PX2.')) z.textContent = (code.length / 1024).toFixed(1) + ' KB'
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
      <textarea id="watchBox" placeholder="PX2.…"></textarea><div class="status">${esc(err || '')}</div>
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

  settings() {
    const st = this.app.save.settings
    const el = $('modal')
    el.innerHTML = `<div class="card"><h2>Settings</h2>
      <div class="settings">
        <label for="sSens">Mouse sensitivity</label><input id="sSens" type="range" min="0.2" max="3" step="0.05" value="${st.sens ?? 1}">
        <label for="sVol">Volume</label><input id="sVol" type="range" min="0" max="1" step="0.05" value="${st.volume ?? 0.8}">
        <label for="sFov">Field of view</label><input id="sFov" type="range" min="65" max="100" step="1" value="${st.fov ?? 78}">
        <label for="sQ">Graphics</label><select id="sQ"><option value="low">Performance</option><option value="med">Balanced</option><option value="high">Sharp</option></select>
        <label for="sInv">Invert mouse Y</label><input id="sInv" type="checkbox" ${st.invert ? 'checked' : ''}>
        <label for="sUnl">Unlock all levels</label><input id="sUnl" type="checkbox" ${st.unlockAll ? 'checked' : ''}>
      </div>
      <div class="row"><button class="btn primary" data-a="close">Done</button></div></div>`
    $('sQ').value = st.quality || 'med'
    show('modal')
    const apply = () => {
      st.sens = +$('sSens').value; st.volume = +$('sVol').value; st.fov = +$('sFov').value
      st.quality = $('sQ').value; st.invert = $('sInv').checked; st.unlockAll = $('sUnl').checked
      this.app.applySettings()
    }
    el.querySelectorAll('input,select').forEach((i) => i.addEventListener('input', apply))
    el.querySelector('[data-a=close]').onclick = () => { apply(); show('modal', false); if (this.app.state === 'menu') this.menu(this.app.save, this.app.platform.handle) }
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
