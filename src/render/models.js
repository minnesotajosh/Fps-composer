import * as THREE from 'three'

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)

export const ENEMY_COLORS = {
  gunner: 0xff6a2b,
  shotgunner: 0xffb020,
  rusher: 0xff3355,
  sniper: 0xc65cff,
}

export function makeGun(type, mat) {
  const g = new THREE.Group()
  const add = (geo, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m }
  if (type === 'pistol') {
    add(box(0.07, 0.09, 0.26), 0, 0.03, -0.05)
    add(box(0.06, 0.15, 0.07), 0, -0.07, 0.04).rotation.x = 0.25
  } else if (type === 'shotgun') {
    add(box(0.08, 0.09, 0.62), 0, 0.02, -0.18)
    add(box(0.05, 0.05, 0.5), 0, -0.05, -0.26)
    add(box(0.07, 0.14, 0.24), 0, -0.04, 0.2).rotation.x = 0.35
  } else {
    add(box(0.06, 0.08, 0.85), 0, 0.02, -0.25)
    add(box(0.05, 0.06, 0.22), 0, 0.11, -0.12)
    add(box(0.06, 0.15, 0.22), 0, -0.04, 0.22).rotation.x = 0.3
  }
  return g
}

// A humanoid made of facets. Faces +z. Returns refs for animation.
export function makeHumanoid(bodyMat, headMat, gunType, gunMat) {
  const root = new THREE.Group()
  const hips = new THREE.Group()
  hips.position.y = 0.95
  root.add(hips)
  const torso = new THREE.Mesh(box(0.52, 0.66, 0.3), bodyMat)
  torso.position.y = 0.36
  hips.add(torso)
  const chest = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), headMat)
  chest.scale.set(1, 0.7, 0.45)
  chest.position.set(0, 0.42, 0.13)
  hips.add(chest)
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 0), headMat)
  head.position.y = 0.8
  hips.add(head)
  const mkLimb = (w, h, x, y, parent) => {
    const pivot = new THREE.Group()
    pivot.position.set(x, y, 0)
    const m = new THREE.Mesh(box(w, h, w), bodyMat)
    m.position.y = -h / 2
    pivot.add(m)
    parent.add(pivot)
    return pivot
  }
  const legL = mkLimb(0.18, 0.92, -0.14, 0, hips)
  const legR = mkLimb(0.18, 0.92, 0.14, 0, hips)
  const armL = mkLimb(0.14, 0.62, -0.35, 0.64, hips)
  const armR = mkLimb(0.14, 0.62, 0.35, 0.64, hips)
  let gun = null
  if (gunType) {
    gun = makeGun(gunType, gunMat)
    gun.rotation.x = Math.PI / 2
    gun.position.set(0, -0.62, 0.05)
    armR.add(gun)
  }
  return { root, hips, torso, head, legL, legR, armL, armR, gun }
}

export function blobTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32)
  gr.addColorStop(0, 'rgba(0,0,0,0.55)')
  gr.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

export function gridTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = '#26223c'
  g.fillRect(0, 0, 256, 256)
  // subtle tile variation
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    g.fillStyle = `rgba(255,255,255,${0.012 + ((i * 7 + j * 3) % 5) * 0.006})`
    g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60)
  }
  g.strokeStyle = 'rgba(125,227,255,0.28)'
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
