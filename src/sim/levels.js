// Level data. Coordinates in metres; x right, z toward the start camera, yaw 0 looks along -z.
// Walls are axis-aligned boxes { x0,x1,y0,y1,z0,z1 }. Rails are grindable bars { x0,z0,x1,z1,y }.
// Enemies marked passive are training dummies: they turn to watch you and never attack.

function box(cx, cz, w, d, h = 3.2, y0 = 0) {
  return { x0: cx - w / 2, x1: cx + w / 2, y0, y1: y0 + h, z0: cz - d / 2, z1: cz + d / 2 }
}
function room(w, d, h = 5) {
  const t = 1
  return [
    box(0, -d / 2 - t / 2, w + 2 * t, t, h),
    box(0, d / 2 + t / 2, w + 2 * t, t, h),
    box(-w / 2 - t / 2, 0, t, d, h),
    box(w / 2 + t / 2, 0, t, d, h),
  ]
}
const deco = (b, kind) => Object.assign(b, { deco: kind })

const rail = (x0, z0, x1, z1, y = 1.0) => ({ x0, z0, x1, z1, y })

// The training hall. Not on the leaderboards; it teaches every control in order.
export const TUTORIAL = {
  id: 'tut',
  name: 'Training',
  blurb: 'Every move, one at a time. The dummies do not shoot back.',
  tutorial: true,
  par: 120,
  charges: 9,
  size: [20, 44],
  spawn: { x: 0, z: 19, yaw: 0 },
  startWeapon: null,
  walls: [
    ...room(20, 44),
    deco(box(-6, 14.5, 2.6, 2.6, 0.9), 'table'),
    deco(box(0, 12, 2.2, 1, 0.9), 'table'),
    deco(box(6.5, -11.6, 2.6, 1, 3.2), 'pillar'),
    deco(box(5, 8, 1.4, 1.4, 2.2), 'crate'),
  ],
  rails: [rail(-7, -4, -7, -18)],
  pickups: [
    { type: 'pistol', x: 0, z: 12, y: 0.95 },
    { type: 'shotgun', x: -2.5, z: 3, y: 0.1 },
    { type: 'pistol', x: 2.5, z: -3, y: 0.1 },
    { type: 'rifle', x: -5, z: -2.5, y: 0.1 },
    { type: 'pistol', x: 2, z: -12, y: 0.1 },
  ],
  enemies: [
    { type: 'gunner', x: 0, z: 5, passive: true },
    { type: 'gunner', x: 5, z: 2, passive: true },
    { type: 'rusher', x: -4, z: 0, passive: true },
    { type: 'rusher', x: 0, z: -6, passive: true },
    { type: 'gunner', x: 6.5, z: -9.2, passive: true },
    { type: 'shotgunner', x: -2.5, z: -14, passive: true },
    { type: 'gunner', x: -4, z: -19, passive: true },
    { type: 'drone', x: 6.5, z: -18, passive: true },
  ],
  hints: [],
}

export const LEVELS = [
  {
    id: 'l1',
    stars: [3500, 5500], // scores for 2 and 3 stars; clearing gives 1
    need: 0, // stars needed in total to unlock
    name: 'First Second',
    blurb: 'Take the pistol. Bullet time is yours.',
    par: 14,
    charges: 3,
    size: [18, 18],
    spawn: { x: 0, z: 7, yaw: 0 },
    startWeapon: null,
    walls: [
      ...room(18, 18),
      deco(box(0, 4.6, 2.2, 1, 0.9), 'table'),
      deco(box(-4.5, -1, 1.4, 1.4, 2.2), 'crate'),
      deco(box(4.5, -1, 1.4, 1.4, 2.2), 'crate'),
      deco(box(0, -4.5, 3, 0.6, 2.6), 'pillar'),
    ],
    pickups: [{ type: 'pistol', x: 0, z: 4.6, y: 0.95 }],
    enemies: [
      { type: 'gunner', x: -5, z: -6 },
      { type: 'gunner', x: 5, z: -6 },
      { type: 'rusher', x: 0, z: -8, t: 4 },
    ],
    hints: [
      'Press {slow} for bullet time: the world slows right down, you barely do. Kills refill the meter.',
      'Press {stop} to stop time completely. Drag the view to look around, then press {stop} to resume.',
      'Click to shoot, {reload} to reload. Empty-handed, click to punch. {kick} kicks them into the air. {throw} throws your gun: a kill sends it flying back, so catch it.',
      'While stopped, drag the slider back to rewind. Every stop leaves a ghost of you.',
    ],
  },
  {
    id: 'l2',
    stars: [5000, 8000], // scores for 2 and 3 stars; clearing gives 1
    need: 2, // stars needed in total to unlock
    name: 'Crossfire',
    blurb: 'Their bullets kill each other. Stand in the middle.',
    par: 20,
    charges: 3,
    size: [12, 34],
    spawn: { x: 0, z: 0, yaw: 0 },
    startWeapon: { type: 'pistol', ammo: 8 },
    walls: [
      ...room(12, 34),
      deco(box(-3.5, -6, 1.2, 1.2, 3.2), 'pillar'),
      deco(box(3.5, -6, 1.2, 1.2, 3.2), 'pillar'),
      deco(box(-3.5, 6, 1.2, 1.2, 3.2), 'pillar'),
      deco(box(3.5, 6, 1.2, 1.2, 3.2), 'pillar'),
      deco(box(0, -11, 3, 1, 1.2), 'table'),
      deco(box(0, 11, 3, 1, 1.2), 'table'),
    ],
    rails: [rail(0, 8, 0, -8)],
    pickups: [{ type: 'shotgun', x: 4.5, z: 0, y: 0.1 }],
    enemies: [
      { type: 'gunner', x: -3, z: -14 },
      { type: 'gunner', x: 3, z: -14 },
      { type: 'gunner', x: -3, z: 14 },
      { type: 'gunner', x: 3, z: 14 },
      { type: 'shotgunner', x: 0, z: -15, t: 5 },
      { type: 'shotgunner', x: 0, z: 15, t: 5 },
    ],
    hints: ['Enemy bullets kill enemies. Crossfire kills score triple.', 'Shoot a bullet out of the air for a PARRY.', 'Jump onto the rail and grind it: kills on a rail score ×1.5.'],
  },
  {
    id: 'l3',
    stars: [6000, 10000], // scores for 2 and 3 stars; clearing gives 1
    need: 4, // stars needed in total to unlock
    name: 'Atrium',
    blurb: 'They come in waves. Keep the combo alive.',
    par: 30,
    charges: 3,
    size: [26, 26],
    spawn: { x: 0, z: 10, yaw: 0 },
    startWeapon: null,
    walls: [
      ...room(26, 26),
      deco(box(0, 0, 4, 4, 5), 'pillar'),
      deco(box(-8, -8, 2, 2, 2.4), 'crate'),
      deco(box(8, -8, 2, 2, 2.4), 'crate'),
      deco(box(-8, 6, 2, 2, 2.4), 'crate'),
      deco(box(8, 6, 2, 2, 2.4), 'crate'),
      deco(box(-3, 8, 2.4, 0.8, 0.9), 'table'),
      deco(box(3, 8, 2.4, 0.8, 0.9), 'table'),
    ],
    rails: [rail(-6, -5.2, 6, -5.2), rail(-6, 4.6, 6, 4.6)],
    pickups: [
      { type: 'pistol', x: -3, z: 8, y: 0.95 },
      { type: 'shotgun', x: 3, z: 8, y: 0.95 },
    ],
    enemies: [
      { type: 'gunner', x: -9, z: -11 },
      { type: 'gunner', x: 9, z: -11 },
      { type: 'rusher', x: 0, z: -11 },
      { type: 'rusher', x: -11, z: 0, t: 5 },
      { type: 'rusher', x: 11, z: 0, t: 5 },
      { type: 'shotgunner', x: 0, z: -11, t: 8 },
      { type: 'gunner', x: -11, z: 11, t: 11 },
      { type: 'gunner', x: 11, z: 11, t: 11 },
      { type: 'drone', x: -10, z: -10, t: 7 },
      { type: 'drone', x: 10, z: -10, t: 7 },
    ],
    hints: ['Drones fly over cover. Shoot them down, or jump and kick one out of the air for a CRASH.', 'Kills within 2.5 seconds of each other chain a combo, up to x5. Stunts (kicks, disarms, juggles) keep a chain alive.', 'Rushers cannot reach you on a rail or a table.'],
  },
  {
    id: 'l4',
    stars: [6000, 9500], // scores for 2 and 3 stars; clearing gives 1
    need: 6, // stars needed in total to unlock
    name: 'Sightlines',
    blurb: 'Snipers paint you before they fire. Read the lasers, slow time, move.',
    par: 32,
    charges: 3,
    size: [36, 36],
    spawn: { x: 0, z: 15, yaw: 0 },
    startWeapon: { type: 'pistol', ammo: 8 },
    walls: [
      ...room(36, 36),
      deco(box(-6, 8, 6, 0.8, 2.2), 'wall'),
      deco(box(7, 4, 0.8, 6, 2.2), 'wall'),
      deco(box(-9, -2, 0.8, 7, 2.2), 'wall'),
      deco(box(2, -4, 6, 0.8, 2.2), 'wall'),
      deco(box(10, -10, 0.8, 6, 2.2), 'wall'),
      deco(box(-4, -12, 6, 0.8, 2.2), 'wall'),
      deco(box(-14, 12, 2, 2, 2.4), 'crate'),
      deco(box(14, 12, 2, 2, 2.4), 'crate'),
    ],
    rails: [rail(-14.6, 9, -14.6, -12, 1.1)],
    pickups: [{ type: 'rifle', x: -12, z: 14, y: 0.1 }],
    enemies: [
      { type: 'sniper', x: -15, z: -15 },
      { type: 'sniper', x: 15, z: -15 },
      { type: 'gunner', x: -2, z: -8 },
      { type: 'gunner', x: 4, z: -12 },
      { type: 'rusher', x: 13, z: 2, t: 3 },
      { type: 'rusher', x: -13, z: 4, t: 3 },
      { type: 'shotgunner', x: 0, z: -15, t: 9 },
      { type: 'drone', x: 0, z: -14, t: 6 },
    ],
    hints: ['A red line is a shot about to happen. It brightens just before it fires. Stop time and read them.'],
  },
  {
    id: 'l5',
    stars: [9000, 14000], // scores for 2 and 3 stars; clearing gives 1
    need: 9, // stars needed in total to unlock
    name: 'Last Stand',
    blurb: 'Fourteen of them from every side, two in the air. Rewind your mistakes.',
    par: 40,
    charges: 5,
    size: [28, 28],
    spawn: { x: 0, z: 0, yaw: 0 },
    startWeapon: { type: 'shotgun', ammo: 4 },
    walls: [
      ...room(28, 28),
      deco(box(-6, -6, 2.4, 2.4, 3.2), 'pillar'),
      deco(box(6, -6, 2.4, 2.4, 3.2), 'pillar'),
      deco(box(-6, 6, 2.4, 2.4, 3.2), 'pillar'),
      deco(box(6, 6, 2.4, 2.4, 3.2), 'pillar'),
      deco(box(0, -12, 8, 0.8, 1.0), 'table'),
      deco(box(0, 12, 8, 0.8, 1.0), 'table'),
    ],
    rails: [rail(-10.5, 8, -10.5, -8), rail(10.5, -8, 10.5, 8)],
    pickups: [
      { type: 'pistol', x: -2, z: 1.5, y: 0.1 },
      { type: 'pistol', x: 2, z: 1.5, y: 0.1 },
      { type: 'rifle', x: 0, z: -2.5, y: 0.1 },
    ],
    enemies: [
      { type: 'gunner', x: -12, z: -12 },
      { type: 'gunner', x: 12, z: -12 },
      { type: 'gunner', x: -12, z: 12 },
      { type: 'gunner', x: 12, z: 12 },
      { type: 'rusher', x: 0, z: -13, t: 3 },
      { type: 'rusher', x: 0, z: 13, t: 3 },
      { type: 'shotgunner', x: -13, z: 0, t: 6 },
      { type: 'shotgunner', x: 13, z: 0, t: 6 },
      { type: 'sniper', x: -12.5, z: -12.5, t: 10 },
      { type: 'sniper', x: 12.5, z: 12.5, t: 10 },
      { type: 'gunner', x: 0, z: -13, t: 13 },
      { type: 'gunner', x: 0, z: 13, t: 13 },
      { type: 'drone', x: -12, z: 0, t: 8 },
      { type: 'drone', x: 12, z: 0, t: 8 },
    ],
    hints: ['Five rewinds here. Stop time, scrub back, try the moment again.'],
  },
]

// 0 = not cleared, 1 = cleared, 2 and 3 = score thresholds
export function starsFor(level, score) {
  if (!score || !level.stars) return score ? 1 : 0
  return score >= level.stars[1] ? 3 : score >= level.stars[0] ? 2 : 1
}
export function totalStars(best) {
  return LEVELS.reduce((a, l) => a + starsFor(l, best[l.id] ? best[l.id].score : 0), 0)
}

export const levelById = (id) => (id === TUTORIAL.id ? TUTORIAL : LEVELS.find((l) => l.id === id))
