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
      'Hold {aim} to aim: for a couple of seconds the world slows right down and you barely do. Kills refill the meter.',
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
    hints: ['Rewinds are unlimited. Stop time, scrub back, try the moment again.'],
  },
  {
    // a nod to the hangar that opened a famous 90s demon shooter: zigzag entry, a toxic channel,
    // a pillared hall
    id: 'l6',
    stars: [7000, 11000],
    need: 11,
    name: 'Hangar Zero',
    blurb: 'A zigzag in, a toxic channel, a pillared hall. Rip and tear, politely.',
    par: 34,
    charges: 3,
    size: [30, 40],
    spawn: { x: -10, z: 17.5, yaw: -Math.PI / 2 },
    startWeapon: null,
    walls: [
      ...room(30, 40),
      deco(box(-6, 14, 18, 0.8, 3.2), 'wall'),
      deco(box(6, 8, 18, 0.8, 3.2), 'wall'),
      deco(box(-7, -10, 2, 2, 5), 'pillar'),
      deco(box(7, -10, 2, 2, 5), 'pillar'),
      deco(box(-7, -16, 2, 2, 5), 'pillar'),
      deco(box(7, -16, 2, 2, 5), 'pillar'),
      deco(box(-11, 4, 2, 2, 1.2), 'crate'),
      deco(box(11, -4, 2, 2, 1.2), 'crate'),
      deco(box(0, -13, 3, 1, 1.0), 'table'),
    ],
    // painted on the floor only: it neither blocks nor hurts
    floors: [{ x0: -15, x1: 15, z0: -2, z1: 2, kind: 'pool' }],
    rails: [rail(-13, 6, -13, -12, 1.0)],
    pickups: [
      { type: 'pistol', x: -6, z: 17, y: 0.1 },
      { type: 'shotgun', x: 12, z: 12, y: 0.1 },
      { type: 'rifle', x: 11, z: -4, y: 1.3 },
    ],
    enemies: [
      { type: 'gunner', x: 10, z: 11 },
      { type: 'rusher', x: -10, z: 11, t: 2 },
      { type: 'gunner', x: -8, z: 4 },
      { type: 'shotgunner', x: 8, z: 4, t: 4 },
      { type: 'drone', x: 0, z: 0, t: 5 },
      { type: 'gunner', x: -4, z: -13 },
      { type: 'gunner', x: 4, z: -13 },
      { type: 'rusher', x: 12, z: -7, t: 8 },
      { type: 'rusher', x: -12, z: -7, t: 8 },
      { type: 'drone', x: -10, z: -4, t: 9 },
      { type: 'sniper', x: 13, z: -18 },
    ],
    hints: ['The green channel is only paint. The rifle sits on the crate across it.'],
  },
  {
    // a nod to the restroom firefight in a 64-era spy shooter: a row of stalls, a row of sinks
    id: 'l7',
    stars: [6000, 9500],
    need: 13,
    name: 'Stalls',
    blurb: 'Someone is in every stall. Check under the doors.',
    par: 24,
    charges: 3,
    size: [22, 26],
    spawn: { x: 3, z: 11, yaw: 0 },
    startWeapon: { type: 'pistol', ammo: 8 },
    walls: [
      ...room(22, 26),
      ...[-9, -6, -3, 0, 3, 6].map((z) => deco(box(-9.5, z, 3, 0.15, 2.2), 'wall')),
      deco(box(10.4, -2, 1.2, 14, 0.9), 'table'),
      deco(box(-2, -8, 1.2, 1.2, 3.2), 'pillar'),
      deco(box(3, -8, 1.2, 1.2, 3.2), 'pillar'),
      deco(box(0, 6, 8, 0.6, 1.2), 'wall'),
    ],
    floors: [{ x0: -11, x1: -8, z0: -9, z1: 6, kind: 'tile' }],
    rails: [rail(8.6, 4, 8.6, -8, 1.0)],
    pickups: [{ type: 'shotgun', x: 0, z: 8.5, y: 0.1 }],
    enemies: [
      { type: 'gunner', x: -9.6, z: -7.5 },
      { type: 'gunner', x: -9.6, z: -1.5 },
      { type: 'shotgunner', x: -9.6, z: 4.5, t: 6 },
      { type: 'gunner', x: 8, z: -10 },
      { type: 'rusher', x: 0, z: -11, t: 3 },
      { type: 'drone', x: 4, z: -4, t: 7 },
      { type: 'rusher', x: -9.6, z: -4.5, t: 9 },
      { type: 'gunner', x: 6, z: 11, t: 11 },
    ],
    hints: ['They hide in the stalls. A thrown gun that kills comes back to you.'],
  },
  {
    // played entirely on a rail loop: an on-rails shooter
    id: 'l8',
    stars: [8000, 12500],
    need: 15,
    name: 'Express',
    blurb: 'You never touch the floor. Ride the loop, jump the cross-track.',
    par: 40,
    charges: 3,
    size: [40, 40],
    spawn: { x: -16, z: 10, y: 2.2, yaw: 0, rail: 3 },
    startWeapon: { type: 'pistol', ammo: 8 },
    walls: [
      ...room(40, 40, 6),
      deco(box(-16, 0, 2, 2, 1.2), 'crate'),
      deco(box(16, 0, 2, 2, 1.2), 'crate'),
      deco(box(0, -16, 2, 2, 1.2), 'crate'),
      deco(box(0, 16, 2, 2, 1.2), 'crate'),
      deco(box(-6, -6, 3, 3, 1.6), 'crate'),
      deco(box(6, 6, 3, 3, 1.6), 'crate'),
    ],
    // a closed loop (ends meet, so the ride carries on round the corners) and a higher
    // cross-track over the middle: jump where it crosses the loop to switch onto it
    rails: [
      rail(-16, 16, 16, 16, 2.2),
      rail(16, 16, 16, -16, 2.2),
      rail(16, -16, -16, -16, 2.2),
      rail(-16, -16, -16, 16, 2.2),
      rail(-16, 0, 16, 0, 3.2),
    ],
    pickups: [
      { type: 'rifle', x: 16, z: 0, y: 1.3 },
      { type: 'shotgun', x: 0, z: -16, y: 1.3 },
    ],
    enemies: [
      { type: 'gunner', x: -8, z: 8 },
      { type: 'gunner', x: 8, z: -8 },
      { type: 'drone', x: -10, z: -12, t: 2 },
      { type: 'gunner', x: 0, z: 8, t: 4 },
      { type: 'sniper', x: 18.5, z: -18.5, t: 5 },
      { type: 'drone', x: 12, z: 10, t: 6 },
      { type: 'shotgunner', x: -10, z: -3, t: 8 },
      { type: 'drone', x: 0, z: -6, t: 10 },
      { type: 'sniper', x: -18.5, z: 18.5, t: 12 },
      { type: 'gunner', x: 10, z: 3, t: 14 },
    ],
    hints: [
      'The rail carries you round the corners. {jump} jumps off; land on the loop again or ride it all the way.',
      'Jump where the high cross-track passes over the loop to switch onto it. Every kill on a rail scores ×1.5.',
      'Fall off? Climb a crate under the loop and jump to catch it again.',
    ],
  },
  {
    // a nod to capture-the-flag maps: two matching bases at either end of a long field
    id: 'l9',
    stars: [7000, 11000],
    need: 18,
    name: 'Two Bases',
    blurb: 'Their base, your base, a long field between. Snipers on both ends.',
    par: 36,
    charges: 3,
    size: [20, 56],
    spawn: { x: 0, z: 25, yaw: 0 },
    startWeapon: { type: 'rifle', ammo: 5 },
    walls: [
      ...room(20, 56),
      // north base
      deco(box(-5, -22, 0.8, 8, 3.2), 'wall'),
      deco(box(5, -22, 0.8, 8, 3.2), 'wall'),
      deco(box(-7.5, -18, 5, 0.8, 3.2), 'wall'),
      deco(box(7.5, -18, 5, 0.8, 3.2), 'wall'),
      // south base
      deco(box(-5, 22, 0.8, 8, 3.2), 'wall'),
      deco(box(5, 22, 0.8, 8, 3.2), 'wall'),
      deco(box(-7.5, 18, 5, 0.8, 3.2), 'wall'),
      deco(box(7.5, 18, 5, 0.8, 3.2), 'wall'),
      // the field
      deco(box(-5, -7, 2, 2, 1.2), 'crate'),
      deco(box(5, 7, 2, 2, 1.2), 'crate'),
      deco(box(5, -3, 1.4, 1.4, 2.2), 'crate'),
      deco(box(-5, 3, 1.4, 1.4, 2.2), 'crate'),
    ],
    floors: [
      { x0: -4.6, x1: 4.6, z0: -28, z1: -18, kind: 'pad' },
      { x0: -4.6, x1: 4.6, z0: 18, z1: 28, kind: 'pad' },
    ],
    rails: [rail(0, 14, 0, -14, 1.6)],
    pickups: [
      { type: 'pistol', x: 2, z: 23, y: 0.1 },
      { type: 'shotgun', x: -5, z: -7, y: 1.3 },
    ],
    enemies: [
      { type: 'sniper', x: -3, z: -26 },
      { type: 'sniper', x: 3, z: -26 },
      { type: 'gunner', x: -7, z: -14 },
      { type: 'gunner', x: 7, z: -14 },
      { type: 'rusher', x: -8, z: -4, t: 3 },
      { type: 'rusher', x: 8, z: 4, t: 3 },
      { type: 'drone', x: 0, z: -8, t: 5 },
      { type: 'shotgunner', x: 0, z: -22, t: 8 },
      { type: 'drone', x: -6, z: 10, t: 10 },
      // they come round behind you to your own base
      { type: 'gunner', x: -8, z: 26, t: 13 },
      { type: 'gunner', x: 8, z: 26, t: 13 },
    ],
    hints: ['Grind the centre rail across the field. Watch your own base: they come round behind.'],
  },
  {
    // a nod to the tight square yards of classic duel maps: a tower, containers, a ring rail
    id: 'l10',
    stars: [11000, 17000],
    need: 21,
    name: 'Rust Yard',
    blurb: 'A tight yard, a tower, a ring rail round it. Everything at once.',
    par: 45,
    charges: 5,
    size: [24, 24],
    spawn: { x: 0, z: 9.5, yaw: 0 },
    startWeapon: { type: 'shotgun', ammo: 4 },
    walls: [
      ...room(24, 24),
      deco(box(0, 0, 4, 4, 5), 'pillar'),
      deco(box(-7, 6, 6, 2.4, 2.6), 'metal'),
      deco(box(7, -6, 2.4, 6, 2.6), 'metal'),
      deco(box(-7, -8, 2.4, 2.4, 1.2), 'crate'),
      deco(box(7, 8, 2.4, 2.4, 1.2), 'crate'),
      deco(box(-9.5, -2, 1.4, 1.4, 2.2), 'crate'),
    ],
    floors: [{ x0: -4.2, x1: 4.2, z0: -4.2, z1: 4.2, kind: 'rust' }],
    rails: [
      rail(-3.4, -3.4, 3.4, -3.4, 1.5),
      rail(3.4, -3.4, 3.4, 3.4, 1.5),
      rail(3.4, 3.4, -3.4, 3.4, 1.5),
      rail(-3.4, 3.4, -3.4, -3.4, 1.5),
    ],
    pickups: [
      { type: 'pistol', x: -7, z: -8, y: 1.3 },
      { type: 'rifle', x: 7, z: 8, y: 1.3 },
    ],
    enemies: [
      { type: 'gunner', x: -10, z: -10 },
      { type: 'gunner', x: 10, z: -10 },
      { type: 'rusher', x: 0, z: -10, t: 2 },
      { type: 'drone', x: -8, z: 0, t: 4 },
      { type: 'shotgunner', x: 10, z: 2, t: 5 },
      { type: 'gunner', x: -10, z: 10, t: 7 },
      { type: 'drone', x: 8, z: 0, t: 8 },
      { type: 'sniper', x: 10.5, z: 10.5, t: 9 },
      { type: 'rusher', x: -10, z: 2, t: 10 },
      { type: 'rusher', x: 10, z: -2, t: 10 },
      { type: 'shotgunner', x: 0, z: -10, t: 12 },
      { type: 'drone', x: 0, z: 8, t: 13 },
      { type: 'gunner', x: 10, z: 10, t: 15 },
      { type: 'gunner', x: -10, z: -10, t: 16 },
    ],
    hints: ['The ring rail goes round the tower forever. Rewind as often as you need.'],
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
