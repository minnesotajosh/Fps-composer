import * as THREE from 'three'

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)

export const ENEMY_COLORS = {
  gunner: 0xff5a1f,
  shotgunner: 0xf2a900,
  rusher: 0xe8194a,
  sniper: 0x8a3ffc,
  drone: 0x2f6bff,
}

const cyl = (rt, rb, h, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg)

// Guns face -z, grip at the origin. `accent` marks sights, lenses and a stripe.
export function makeGun(type, mat, accent = mat) {
  const g = new THREE.Group()
  const add = (geo, x, y, z, m = mat) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o }
  const tube = (r, len, x, y, z, m = mat, seg = 8) => { const o = add(cyl(r, r, len, seg), x, y, z, m); o.rotation.x = Math.PI / 2; return o }
  if (type === 'pistol') {
    add(box(0.044, 0.05, 0.2), 0, 0.01, -0.04) // frame
    add(box(0.05, 0.046, 0.22), 0, 0.055, -0.045) // slide
    add(box(0.052, 0.012, 0.07), 0, 0.06, 0.02, accent) // slide serrations
    tube(0.012, 0.03, 0, 0.05, -0.165) // muzzle
    add(box(0.012, 0.014, 0.012), 0, 0.085, -0.145, accent) // front sight
    add(box(0.03, 0.012, 0.012), 0, 0.085, 0.05) // rear sight
    add(box(0.036, 0.01, 0.07), 0, -0.035, -0.02) // trigger guard
    add(box(0.008, 0.03, 0.008), 0, -0.02, -0.005) // trigger
    add(box(0.044, 0.135, 0.066), 0, -0.07, 0.055).rotation.x = 0.22 // grip
    add(box(0.048, 0.016, 0.07), 0, -0.135, 0.075) // magazine base
  } else if (type === 'shotgun') {
    add(box(0.062, 0.085, 0.24), 0, 0.02, -0.02) // receiver
    tube(0.021, 0.56, 0, 0.045, -0.42) // barrel
    tube(0.017, 0.46, 0, 0.0, -0.37) // tube magazine
    add(box(0.066, 0.055, 0.17), 0, 0.0, -0.36, accent).scale.set(1, 1, 1) // pump
    for (let i = 0; i < 4; i++) add(box(0.068, 0.006, 0.01), 0, 0.0, -0.31 - i * 0.03) // pump ridges
    add(box(0.01, 0.014, 0.01), 0, 0.072, -0.68, accent) // bead sight
    add(box(0.04, 0.012, 0.06), 0, -0.035, 0.03) // trigger guard
    add(box(0.044, 0.12, 0.06), 0, -0.07, 0.1).rotation.x = 0.3 // grip
    add(box(0.05, 0.1, 0.26), 0, -0.04, 0.27).rotation.x = 0.12 // stock
    add(box(0.054, 0.11, 0.02), 0, -0.06, 0.4) // butt pad
  } else if (type === 'ar') {
    add(box(0.058, 0.085, 0.3), 0, 0.02, -0.02) // receiver
    add(box(0.054, 0.06, 0.24), 0, 0.03, -0.29) // handguard
    for (let i = 0; i < 3; i++) add(box(0.06, 0.008, 0.012), 0, 0.064, -0.2 - i * 0.06, accent) // rail slots
    tube(0.012, 0.2, 0, 0.035, -0.5) // barrel
    tube(0.018, 0.05, 0, 0.035, -0.62) // flash hider
    add(box(0.044, 0.15, 0.06), 0, -0.1, -0.1).rotation.x = -0.32 // curved magazine
    add(box(0.044, 0.12, 0.06), 0, -0.07, 0.1).rotation.x = 0.3 // grip
    add(box(0.04, 0.012, 0.06), 0, -0.035, 0.02) // trigger guard
    add(box(0.05, 0.08, 0.24), 0, -0.005, 0.25) // stock
    add(box(0.054, 0.1, 0.02), 0, -0.01, 0.37) // butt pad
    add(box(0.05, 0.05, 0.1), 0, 0.09, -0.04) // red-dot housing
    add(box(0.036, 0.036, 0.008), 0, 0.095, -0.09, accent) // its lens
  } else if (type === 'boomerang') {
    // two flat arms meeting at an elbow in the hand; it spins flat in flight
    for (const sd of [-1, 1]) {
      const arm = add(box(0.075, 0.022, 0.4), sd * 0.12, 0, -0.08)
      arm.rotation.y = sd * 0.95
      const tip = add(box(0.078, 0.026, 0.07), sd * 0.24, 0, -0.165, accent)
      tip.rotation.y = sd * 0.95
    }
    add(box(0.09, 0.03, 0.09), 0, 0, 0.04) // the elbow, wrapped
  } else {
    add(box(0.056, 0.08, 0.32), 0, 0.02, -0.04) // receiver
    tube(0.013, 0.52, 0, 0.04, -0.46) // barrel
    tube(0.02, 0.06, 0, 0.04, -0.73) // muzzle brake
    add(box(0.05, 0.045, 0.2), 0, 0.0, -0.27) // handguard
    tube(0.028, 0.24, 0, 0.11, -0.06) // scope
    tube(0.032, 0.03, 0, 0.11, -0.19, accent) // objective lens
    tube(0.03, 0.03, 0, 0.11, 0.07, accent) // eyepiece
    add(box(0.02, 0.03, 0.02), 0, 0.075, -0.1); add(box(0.02, 0.03, 0.02), 0, 0.075, 0.0) // scope mounts
    add(box(0.04, 0.12, 0.06), 0, -0.08, -0.05).rotation.x = -0.15 // magazine
    add(box(0.044, 0.12, 0.06), 0, -0.07, 0.1).rotation.x = 0.3 // grip
    add(box(0.05, 0.095, 0.27), 0, -0.01, 0.29) // stock
    add(box(0.054, 0.012, 0.12), 0, 0.04, 0.27) // cheek rest
  }
  return g
}

// A jointed figure of faceted parts. Faces +z, feet at the origin. Returns refs for animation;
// `grip` sits in the right hand.
export function makeHumanoid(bodyMat, headMat, gunType, gunMat, jointMat = bodyMat) {
  const root = new THREE.Group()
  const hips = new THREE.Group()
  hips.position.y = 0.95
  root.add(hips)
  const part = (geo, m, x, y, z, parent) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o }
  part(box(0.34, 0.15, 0.22), jointMat, 0, 0.02, 0, hips) // pelvis
  part(cyl(0.15, 0.16, 0.2, 6), bodyMat, 0, 0.18, 0, hips).scale.z = 0.75 // abdomen
  const torso = part(cyl(0.27, 0.19, 0.36, 6), bodyMat, 0, 0.44, 0, hips) // chest
  torso.scale.z = 0.62
  const core = part(new THREE.OctahedronGeometry(0.085, 0), headMat, 0, 0.47, 0.12, hips) // glowing core
  core.scale.set(1, 1.25, 0.5)
  part(box(0.16, 0.05, 0.14), jointMat, 0, 0.255, 0.0, hips) // belt
  for (const sx of [-1, 1]) part(box(0.15, 0.09, 0.2), jointMat, sx * 0.27, 0.6, 0, hips) // shoulder pads
  part(cyl(0.055, 0.065, 0.1, 6), jointMat, 0, 0.68, 0, hips) // neck
  const head = new THREE.Group()
  head.position.y = 0.82
  hips.add(head)
  part(new THREE.IcosahedronGeometry(0.15, 1), bodyMat, 0, 0, 0, head).scale.set(0.9, 1.08, 1)
  part(box(0.2, 0.05, 0.06), headMat, 0, 0.015, 0.115, head) // visor
  part(box(0.04, 0.09, 0.08), jointMat, -0.135, -0.01, 0, head); part(box(0.04, 0.09, 0.08), jointMat, 0.135, -0.01, 0, head) // ear plates

  const limb = (x, y, parent, upper, lower, end) => {
    const pivot = new THREE.Group()
    pivot.position.set(x, y, 0)
    parent.add(pivot)
    part(box(upper[0], upper[1], upper[0] * 1.05), bodyMat, 0, -upper[1] / 2, 0, pivot)
    const joint = new THREE.Group()
    joint.position.y = -upper[1] - 0.015
    pivot.add(joint)
    part(new THREE.OctahedronGeometry(upper[0] * 0.55, 0), jointMat, 0, 0, 0, joint)
    part(box(lower[0], lower[1], lower[0] * 1.05), bodyMat, 0, -lower[1] / 2 - 0.01, 0, joint)
    const tip = new THREE.Group()
    tip.position.y = -lower[1] - 0.02
    joint.add(tip)
    part(box(end[0], end[1], end[2]), jointMat, 0, -end[1] / 2 + end[3], end[4], tip)
    return { pivot, joint, tip }
  }
  const legL = limb(-0.12, 0, hips, [0.15, 0.42], [0.12, 0.4], [0.13, 0.07, 0.26, 0.0, 0.05])
  const legR = limb(0.12, 0, hips, [0.15, 0.42], [0.12, 0.4], [0.13, 0.07, 0.26, 0.0, 0.05])
  const armL = limb(-0.33, 0.6, hips, [0.11, 0.29], [0.1, 0.26], [0.09, 0.1, 0.11, 0.02, 0])
  const armR = limb(0.33, 0.6, hips, [0.11, 0.29], [0.1, 0.26], [0.09, 0.1, 0.11, 0.02, 0])
  const grip = new THREE.Group()
  grip.position.y = -0.05
  armR.tip.add(grip)
  let gun = null
  if (gunType) {
    gun = makeGun(gunType, gunMat)
    gun.rotation.x = Math.PI / 2
    gun.position.set(0, 0, 0.03)
    grip.add(gun)
  }
  return {
    root, hips, torso, head, core, grip, gun,
    legL: legL.pivot, legR: legR.pivot, kneeL: legL.joint, kneeR: legR.joint,
    armL: armL.pivot, armR: armR.pivot, elbowL: armL.joint, elbowR: armR.joint,
  }
}

// First-person right hand and sleeve, posed around a gun's grip (or as a fist).
export function makeHand(glove, sleeve, fist = false) {
  const g = new THREE.Group()
  const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o }
  if (fist) {
    add(box(0.085, 0.08, 0.1), glove, 0, 0, 0)
    add(box(0.088, 0.03, 0.03), glove, 0, 0.028, -0.05) // knuckles
    add(box(0.03, 0.04, 0.06), glove, -0.05, -0.01, -0.02) // thumb
    // forearm drops away down and back, so it leaves the frame at the bottom edge
    add(box(0.072, 0.072, 0.3), glove, 0.012, -0.08, 0.17, 0.42)
    add(box(0.092, 0.092, 0.14), sleeve, 0.016, -0.16, 0.34, 0.42)
    return g
  }
  add(box(0.06, 0.1, 0.09), glove, 0.004, -0.075, 0.06, 0.22) // fingers round the grip
  add(box(0.068, 0.07, 0.1), glove, 0.03, -0.06, 0.1, 0.22) // palm
  add(box(0.022, 0.024, 0.07), glove, -0.03, -0.01, 0.03) // thumb along the frame
  add(box(0.075, 0.075, 0.34), glove, 0.05, -0.13, 0.28, -0.35) // forearm
  add(box(0.095, 0.095, 0.16), sleeve, 0.06, -0.19, 0.44, -0.35) // sleeve cuff
  return g
}

export function blobTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32)
  gr.addColorStop(0, 'rgba(20,24,32,0.38)')
  gr.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export function gridTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = '#e3e5e9'
  g.fillRect(0, 0, 256, 256)
  // subtle tile variation
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    g.fillStyle = `rgba(0,0,0,${0.006 + ((i * 7 + j * 3) % 5) * 0.005})`
    g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60)
  }
  g.strokeStyle = 'rgba(30,34,42,0.13)'
  g.lineWidth = 2
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke()
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// The flying enemy: a round hull with one eye in front (+z), two rotor pods and a gun slung
// underneath. tilt banks with its motion; rotors spin.
export function makeDrone(bodyMat, eyeMat, jointMat, gunMat) {
  const root = new THREE.Group()
  const tilt = new THREE.Group()
  root.add(tilt)
  const add = (geo, m, x, y, z, parent = tilt) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o }
  const hull = add(new THREE.IcosahedronGeometry(0.34, 1), bodyMat, 0, 0, 0)
  hull.scale.set(1, 0.78, 1.12)
  add(new THREE.TorusGeometry(0.35, 0.03, 6, 20), jointMat, 0, -0.02, 0).rotation.x = Math.PI / 2 // belly band
  add(box(0.04, 0.15, 0.32), bodyMat, 0, 0.3, -0.06) // dorsal fin
  add(box(0.2, 0.05, 0.12), jointMat, 0, -0.27, 0.02) // gun mount
  // the eye: a dark socket ring and a glowing lens
  const ring = add(cyl(0.17, 0.17, 0.08, 12), jointMat, 0, 0.02, 0.33)
  ring.rotation.x = Math.PI / 2
  const eye = add(new THREE.SphereGeometry(0.11, 12, 8), eyeMat, 0, 0.02, 0.36)
  eye.scale.z = 0.6
  for (const side of [-1, 1]) {
    add(box(0.05, 0.07, 0.08), eyeMat, side * 0.25, 0.06, 0.24) // side running lights
    add(box(0.42, 0.05, 0.09), jointMat, side * 0.5, 0.04, 0) // arm
    add(cyl(0.075, 0.06, 0.14, 10), bodyMat, side * 0.74, 0.06, 0) // motor pod
    const guard = add(new THREE.TorusGeometry(0.21, 0.018, 5, 22), jointMat, side * 0.74, 0.15, 0)
    guard.rotation.x = Math.PI / 2
  }
  const rotors = [-1, 1].map((side) => {
    const r = new THREE.Group()
    r.position.set(side * 0.74, 0.15, 0)
    for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(box(0.36, 0.008, 0.045), jointMat); b.rotation.y = i * Math.PI / 2; r.add(b) }
    tilt.add(r)
    return r
  })
  const gun = makeGun('pistol', gunMat)
  gun.rotation.y = Math.PI
  gun.position.set(0, -0.36, 0.06)
  tilt.add(gun)
  return { root, tilt, rotors, head: eye, gun, drone: true }
}
