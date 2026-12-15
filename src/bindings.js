// Actions and their keys. One table drives the input, the settings screen, the HUD hints and
// the training text. Each action has two slots; mouse buttons are named Mouse0/1/2.

export const ACTIONS = [
  { id: 'forward', label: 'Move forward', keys: ['KeyW', 'ArrowUp'] },
  { id: 'back', label: 'Move back', keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'Move left', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Move right', keys: ['KeyD', 'ArrowRight'] },
  { id: 'sprint', label: 'Sprint', keys: ['ShiftLeft', 'ShiftRight'] },
  { id: 'jump', label: 'Jump', keys: ['Space', ''] },
  { id: 'crouch', label: 'Crouch / slide', keys: ['KeyC', ''] },
  { id: 'fire', label: 'Shoot / punch', keys: ['Mouse0', ''] },
  { id: 'aim', label: 'Aim (bullet time)', keys: ['Mouse2', 'KeyZ'] },
  { id: 'kick', label: 'Kick', keys: ['KeyF', 'KeyV'] },
  { id: 'throw', label: 'Throw weapon', keys: ['KeyG', 'Mouse1'] },
  { id: 'reload', label: 'Reload', keys: ['KeyR', ''] },
  { id: 'interact', label: 'Pick up / swap weapon', keys: ['KeyE', ''] },
  { id: 'stop', label: 'Stop / resume time', keys: ['KeyQ', ''] },
]

const VALID = /^(Key[A-Z]|Digit[0-9]|Numpad[0-9A-Za-z]+|Arrow(Up|Down|Left|Right)|Mouse[0-4]|(Shift|Control|Alt|Meta)(Left|Right)|F([1-9]|1[0-2])|Space|Tab|Enter|Backspace|CapsLock|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End|PageUp|PageDown)$/

export function defaultBinds() {
  const b = {}
  for (const a of ACTIONS) b[a.id] = [...a.keys]
  return b
}

// Version of the default layout. 2 moved swap weapon from E to X for bullet time; 3 put swap
// back on E and moved bullet time to Z. 4 dropped the bullet-time key: aiming triggers it, and
// Z became a second aim key.
export const BINDS_V = 4

// Any stored or pasted value ends up as a valid table: two slots per action, no key used twice.
export function sanitizeBinds(raw, v = BINDS_V) {
  const out = defaultBinds()
  if (raw && typeof raw === 'object' && v === 2) {
    // a save from the layout with bullet time on E: swap goes back to E, bullet time to Z
    raw = { ...raw }
    if (Array.isArray(raw.slow)) raw.slow = raw.slow.map((k) => (k === 'KeyE' ? 'KeyZ' : k))
    if (Array.isArray(raw.interact)) raw.interact = raw.interact.map((k) => (k === 'KeyX' ? 'KeyE' : k))
  }
  if (raw && typeof raw === 'object' && v < 4 && Array.isArray(raw.aim) && !raw.aim[1]) {
    // bullet time now comes from aiming, so its old key becomes a second aim key
    raw = { ...raw, aim: [raw.aim[0], (Array.isArray(raw.slow) && raw.slow[0]) || 'KeyZ'] }
  }
  if (raw && typeof raw === 'object') {
    for (const a of ACTIONS) {
      const v = raw[a.id]
      if (Array.isArray(v)) out[a.id] = [0, 1].map((i) => (typeof v[i] === 'string' && (v[i] === '' || VALID.test(v[i])) ? v[i] : ''))
    }
  }
  const seen = new Set()
  for (const a of ACTIONS) {
    out[a.id] = out[a.id].map((k) => { if (!k || seen.has(k)) return ''; seen.add(k); return k })
    // an action never ends up with no key at all
    if (!out[a.id][0] && !out[a.id][1]) {
      const d = a.keys.find((k) => k && !seen.has(k))
      if (d) { out[a.id][0] = d; seen.add(d) }
    }
  }
  return out
}

// Bind `code` to action/slot. If another slot holds it, that slot takes this slot's old key.
export function rebind(binds, id, slot, code) {
  const old = binds[id][slot]
  for (const a of ACTIONS) {
    for (let s = 0; s < 2; s++) {
      if (binds[a.id][s] === code && !(a.id === id && s === slot)) binds[a.id][s] = old
    }
  }
  binds[id][slot] = code
  return binds
}

const NAMES = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', AltRight: 'R-Alt',
  MetaLeft: 'Meta', MetaRight: 'R-Meta', Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', CapsLock: 'Caps', Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab',
}
export function keyName(code) {
  if (!code) return '—'
  if (NAMES[code]) return NAMES[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6)
  return code
}

// The live table, shared by everything that shows a key.
let current = defaultBinds()
export function setBinds(b) { current = b }
export function getBinds() { return current }
export function keyFor(id) { const k = current[id] || []; return keyName(k[0] || k[1]) }
export function keysFor(id) { return (current[id] || []).filter(Boolean) }
