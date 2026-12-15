// Every setting in one schema: the settings screen is built from it and every load goes
// through sanitizeSettings, so a stored value can only be an allowed one.
import { sanitizeBinds, BINDS_V } from './bindings.js'

export const SCHEMA = [
  { tab: 'Mouse', key: 'sens', label: 'Sensitivity', type: 'range', min: 0.1, max: 4, step: 0.05, def: 1 },
  { tab: 'Mouse', key: 'adsSens', label: 'Sensitivity while aiming', type: 'range', min: 0.2, max: 1.5, step: 0.05, def: 0.6 },
  { tab: 'Mouse', key: 'invert', label: 'Invert vertical look', type: 'bool', def: false },
  { tab: 'Mouse', key: 'raw', label: 'Raw input (skip system acceleration)', type: 'bool', def: true },
  { tab: 'Video', key: 'fov', label: 'Field of view', type: 'range', min: 65, max: 110, step: 1, def: 80 },
  { tab: 'Video', key: 'quality', label: 'Graphics', type: 'select', options: [['low', 'Performance'], ['med', 'Balanced'], ['high', 'Sharp']], def: 'med' },
  { tab: 'Video', key: 'crosshair', label: 'Crosshair', type: 'select', options: [['cross', 'Cross'], ['dot', 'Dot'], ['circle', 'Circle'], ['cross-dot', 'Cross and dot']], def: 'cross-dot' },
  { tab: 'Video', key: 'xhColor', label: 'Crosshair colour', type: 'select', options: [['ink', 'Black'], ['teal', 'Teal'], ['red', 'Red'], ['white', 'White']], def: 'ink' },
  { tab: 'Video', key: 'shake', label: 'Screen shake', type: 'range', min: 0, max: 1, step: 0.05, def: 1 },
  { tab: 'Audio', key: 'volume', label: 'Volume', type: 'range', min: 0, max: 1, step: 0.05, def: 0.8 },
  { tab: 'Audio', key: 'music', label: 'Music', type: 'range', min: 0, max: 1, step: 0.05, def: 0.5 },
  { tab: 'Game', key: 'unlockAll', label: 'Unlock all levels', type: 'bool', def: false },
]

export function sanitizeSettings(st) {
  const out = {}
  for (const f of SCHEMA) {
    const v = st ? st[f.key] : undefined
    if (f.type === 'range') out[f.key] = typeof v === 'number' && isFinite(v) ? Math.min(f.max, Math.max(f.min, v)) : f.def
    else if (f.type === 'bool') out[f.key] = typeof v === 'boolean' ? v : f.def
    else out[f.key] = f.options.some((o) => o[0] === v) ? v : f.def
  }
  out.binds = sanitizeBinds(st && st.binds, st && typeof st.bindsV === 'number' ? st.bindsV : st && st.binds ? 1 : BINDS_V)
  out.bindsV = BINDS_V
  return out
}
