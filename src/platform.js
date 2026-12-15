// OpenGame SDK wrapper. Nothing here ever blocks the game: every call has a quiet fallback.
import { og } from '@opengamehq/sdk'
import manifest from '../opengame.json'

const SAVE_KEY = 'paradox-shift'

export const platform = {
  og,
  handle: null,
  connected: false,
  init(onPause, onMute) {
    let started
    try {
      started = og.init({ manifest })
    } catch (e) {
      started = Promise.resolve()
    }
    try {
      og.player.onChange((p) => { this.handle = p && p.handle ? p.handle : null; this.onPlayer && this.onPlayer(this.handle) })
    } catch {}
    Promise.resolve(started).then(() => {
      this.connected = !!(og.env && og.env.connected)
      try { og.onPause((p) => onPause(p)) } catch {}
      try { og.audio.onHostMute((m) => onMute(m)) } catch {}
    })
    return started
  },
  ready() { try { og.ready() } catch {} },
  track(name, props) { try { og.track(name, props) } catch {} },
  async submit(levelId, score, meta) {
    try {
      const r = await og.leaderboard(levelId).submit(score, meta)
      return r
    } catch (e) { return { ok: false, error: 'unavailable' } }
  },
  async top(levelId, limit = 10) {
    try { return await og.leaderboard(levelId).top({ limit }) } catch { return { ok: false, error: 'unavailable' } }
  },
  async me(levelId) {
    try { return await og.leaderboard(levelId).me() } catch { return { ok: false, error: 'unavailable' } }
  },
  unlocked: new Set(),
  async unlock(id) {
    if (this.unlocked.has(id)) return
    this.unlocked.add(id)
    try { await og.achievements.unlock(id) } catch {}
  },
}

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')
    return { best: s.best || {}, replays: s.replays || {}, settings: s.settings || {}, seenIntro: !!s.seenIntro }
  } catch {
    return { best: {}, replays: {}, settings: {}, seenIntro: false }
  }
}
export function writeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)) } catch {}
}
