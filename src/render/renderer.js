import * as THREE from 'three'
import { makeHumanoid, makeDrone, makeGun, makeHand, blobTexture, gridTexture, ENEMY_COLORS } from './models.js'
import { rayWalls } from '../sim/dmath.js'
import { ENEMY, EYE, TPS } from '../sim/sim.js'

const lerp = (a, b, t) => a + (b - a) * t
const MAX_SHARDS = 900
const MAX_BULLETS = 160

const POST_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const POST_FRAG = `
uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uTime, uPause, uRewind, uFF, uDead, uHit, uFlash;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec2 uv = vUv;
  vec2 c = uv - 0.5;
  float r = length(c);
  if (uRewind > 0.0) uv.x += sin(uv.y * 40.0 + uTime * 30.0) * 0.0025 * uRewind * step(0.8, hash(vec2(floor(uv.y * 60.0), floor(uTime * 20.0))));
  float ca = 0.0012 + uRewind * 0.007 + uFF * 0.003 + uHit * 0.01;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + c * ca).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - c * ca).b;
  if (uFF > 0.0) {
    vec3 acc = col;
    for (int i = 1; i < 5; i++) acc += texture2D(tDiffuse, uv - c * float(i) * 0.012 * uFF).rgb;
    col = mix(col, acc / 5.0, uFF * 0.8);
    col *= vec3(1.08, 1.0, 0.9);
  }
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(lum) * vec3(0.86, 0.97, 1.02), uPause * 0.75);
  vec3 rw = vec3(lum * 0.78, lum * 1.0, lum * 1.02);
  col = mix(col, rw, uRewind * 0.7);
  col -= uRewind * 0.03 * (0.5 + 0.5 * sin(vUv.y * uRes.y * 1.4 + uTime * 50.0));
  col = mix(col, vec3(lum * 1.05, lum * 0.32, lum * 0.3), uDead * 0.8);
  col = mix(col, vec3(0.9, 0.12, 0.1), uHit * 0.3 * smoothstep(0.25, 0.8, r));
  col += uFlash * 0.12;
  col *= 1.0 - smoothstep(0.55, 1.05, r) * (0.22 + uPause * 0.18 + uRewind * 0.25);
  col += (hash(vUv * uRes + uTime) - 0.5) * (0.012 + uRewind * 0.04);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas
    const r = (this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }))
    r.autoClear = false
    r.toneMapping = THREE.NeutralToneMapping
    r.toneMappingExposure = 1.0
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
    r.setPixelRatio(this.pixelRatio)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0xe6e8ec)
    this.scene.fog = new THREE.Fog(0xe6e8ec, 26, 95)
    this.camera = new THREE.PerspectiveCamera(78, 1, 0.05, 200)
    this.camera.rotation.order = 'YXZ'

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa0ab, 2.1))
    const sun = new THREE.DirectionalLight(0xffffff, 1.25)
    sun.position.set(-8, 14, 6)
    this.scene.add(sun)
    this.flash = new THREE.PointLight(0xffe2c0, 0, 9, 2)
    this.scene.add(this.flash)
    this.scene.add(this.makeSky())

    // first-person view model, drawn over the world
    this.vmScene = new THREE.Scene()
    this.vmScene.add(new THREE.HemisphereLight(0xffffff, 0x8a909c, 2.2))
    const vl = new THREE.DirectionalLight(0xffd8b0, 1.4)
    vl.position.set(1, 2, 1)
    this.vmScene.add(vl)
    this.vmCamera = new THREE.PerspectiveCamera(60, 1, 0.01, 10)
    this.vmMat = new THREE.MeshStandardMaterial({ color: 0x6b717b, roughness: 0.5, metalness: 0.1, flatShading: true })
    this.vmAccent = new THREE.MeshStandardMaterial({ color: 0x19c3c3, emissive: 0x0aa3a8, emissiveIntensity: 0.55, flatShading: true })
    this.gloveMat = new THREE.MeshStandardMaterial({ color: 0x7c828c, roughness: 0.7, flatShading: true })
    this.sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.9, flatShading: true })
    this.vmGuns = {}
    for (const t of ['pistol', 'shotgun', 'rifle', 'ar', 'boomerang']) {
      const g = makeGun(t, this.vmMat, this.vmAccent)
      g.add(makeHand(this.gloveMat, this.sleeveMat))
      if (t !== 'pistol' && t !== 'boomerang') {
        // the other hand on the pump or handguard
        const lh = makeHand(this.gloveMat, this.sleeveMat, true)
        lh.position.set(-0.07, -0.05, t === 'shotgun' ? -0.36 : t === 'ar' ? -0.3 : -0.27)
        lh.rotation.set(0.1, -0.5, 0.25)
        g.add(lh)
      }
      g.visible = false
      this.vmScene.add(g)
      this.vmGuns[t] = g
    }
    const fistMat = this.gloveMat
    this.fist = makeHand(this.gloveMat, this.sleeveMat, true)
    this.vmScene.add(this.fist)
    // the kicking boot, swung up from below the view
    this.boot = new THREE.Group()
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.13), fistMat)
    shin.position.y = 0.21
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.26), this.vmMat)
    sole.position.set(0, 0.45, -0.06)
    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.02, 0.1), this.vmAccent)
    toe.position.set(0, 0.5, -0.14)
    this.boot.add(shin, sole, toe)
    this.boot.visible = false
    this.vmScene.add(this.boot)
    this.vm = { reloadK: 0, kick: 0, punch: 0, swayX: 0, swayY: 0, bob: 0, type: null, throwT: 0, pick: 0, kickT: 0 }
    this.zoom = 0
    this.zoomAmt = 0.3 // how far a full aim narrows the view: set from the gun in hand
    this.lowHp = 0 // 0..1: how hurt the player is, for the red edge of the view
    this.fxWorldDt = 0
    this.baseFov = 78
    this.railMat = new THREE.MeshStandardMaterial({ color: 0x19c3c3, emissive: 0x0aa3a8, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.5 })
    this.postMat = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.6, metalness: 0.2, flatShading: true })

    // post
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    this.post = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.rt.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
        uPause: { value: 0 }, uRewind: { value: 0 }, uFF: { value: 0 }, uDead: { value: 0 }, uHit: { value: 0 }, uFlash: { value: 0 },
      },
      vertexShader: POST_VERT, fragmentShader: POST_FRAG, depthTest: false, depthWrite: false,
    })
    this.postScene = new THREE.Scene()
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post))
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

    this.blobTex = blobTexture()
    this.blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    this.blobMat = new THREE.MeshBasicMaterial({ map: this.blobTex, transparent: true, depthWrite: false })
    this.gunMat = new THREE.MeshStandardMaterial({ color: 0x2b2e34, roughness: 0.4, metalness: 0.5, flatShading: true })
    this.pickMat = new THREE.MeshStandardMaterial({ color: 0x46505e, emissive: 0x0aa3a8, emissiveIntensity: 0.22, roughness: 0.35, metalness: 0.3, flatShading: true })
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x14b4b8, transparent: true, opacity: 0.7, depthWrite: false })
    this.enemyMats = {}
    for (const [t, c] of Object.entries(ENEMY_COLORS)) {
      this.enemyMats[t] = {
        body: new THREE.MeshStandardMaterial({ color: 0x4a4f58, roughness: 0.5, metalness: 0.1, flatShading: true }),
        joint: new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.7, flatShading: true }),
        head: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, roughness: 0.3, flatShading: true }),
      }
    }
    this.echoMat = new THREE.MeshBasicMaterial({ color: 0x14b4b8, transparent: true, opacity: 0.32, depthWrite: false })
    this.echoHead = new THREE.MeshBasicMaterial({ color: 0x0a9fa4, transparent: true, opacity: 0.6, depthWrite: false })
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x5f8fa6, transparent: true, opacity: 0.2, depthWrite: false })
    this.ghostHead = new THREE.MeshBasicMaterial({ color: 0x14b4b8, transparent: true, opacity: 0.45, depthWrite: false })
    this.ghostGroup = new THREE.Group()
    this.scene.add(this.ghostGroup)
    this.ghostKey = ''
    this.selfMat = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.6, flatShading: true })
    this.selfHead = new THREE.MeshStandardMaterial({ color: 0x14b4b8, emissive: 0x0aa3a8, emissiveIntensity: 0.8, flatShading: true })

    this.initBullets()
    this.initShards()
    this.initLines()

    this.dynamic = new THREE.Group()
    this.scene.add(this.dynamic)
    this.levelGroup = null
    this.enemyObjs = new Map()
    this.actorObjs = new Map()
    this.pickObjs = new Map()
    this.throwObjs = new Map()
    this.lasers = new Map()
    this.time = 0
    this.fx = { hit: 0, flash: 0, shake: 0 }
    this.resize()
  }

  makeSky() {
    const geo = new THREE.SphereGeometry(150, 24, 12)
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vP; void main(){ float h = normalize(vP).y;
        vec3 top = vec3(0.95,0.96,0.97), hor = vec3(0.86,0.875,0.9);
        vec3 c = mix(hor, top, smoothstep(0.0, 0.5, h));
        c = mix(c, vec3(0.8,0.815,0.84), smoothstep(0.0, -0.2, h));
        gl_FragColor = vec4(c, 1.0); }`,
    })
    const m = new THREE.Mesh(geo, mat)
    m.renderOrder = -1
    m.frustumCulled = false
    this.sky = m
    return m
  }

  initBullets() {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2)
    const mk = (c) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false }), MAX_BULLETS)
      m.frustumCulled = false
      m.count = 0
      this.scene.add(m)
      return m
    }
    this.bulletP = mk(0x0fb0b4)
    this.bulletE = mk(0xff4d2e)
    const hg = new THREE.IcosahedronGeometry(1, 0)
    const mkh = (c) => {
      const m = new THREE.InstancedMesh(hg, new THREE.MeshBasicMaterial({ color: c }), MAX_BULLETS)
      m.frustumCulled = false
      m.count = 0
      this.scene.add(m)
      return m
    }
    this.headP = mkh(0x066f73)
    this.headE = mkh(0xb32a10)
    this._m = new THREE.Matrix4()
    this._q = new THREE.Quaternion()
    this._v = new THREE.Vector3()
    this._s = new THREE.Vector3()
    this._z = new THREE.Vector3(0, 0, 1)
  }

  initShards() {
    const geo = new THREE.TetrahedronGeometry(1, 0)
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.12, flatShading: true, roughness: 0.4 })
    this.shardMesh = new THREE.InstancedMesh(geo, mat, MAX_SHARDS)
    this.shardMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHARDS * 3), 3)
    this.shardMesh.frustumCulled = false
    this.shardMesh.count = 0
    this.scene.add(this.shardMesh)
    this.shards = []
  }

  initLines() {
    const n = 256
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3))
    geo.setDrawRange(0, 0)
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }))
    this.lines.frustumCulled = false
    this.scene.add(this.lines)
    this.lineN = 0
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this.gl.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.vmCamera.aspect = w / h
    this.vmCamera.updateProjectionMatrix()
    const pw = Math.floor(w * this.pixelRatio), ph = Math.floor(h * this.pixelRatio)
    this.rt.setSize(pw, ph)
    this.post.uniforms.uRes.value.set(pw, ph)
  }

  setQuality(q) {
    this.pixelRatio = q === 'low' ? 0.75 : q === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 1.5)
    this.rt.samples = q === 'low' ? 0 : 4
    this.gl.setPixelRatio(this.pixelRatio)
    this.resize()
  }

  buildLevel(level) {
    if (this.levelGroup) {
      this.scene.remove(this.levelGroup)
      this.levelGroup.traverse((o) => { if (o.geometry) o.geometry.dispose() })
    }
    this.clearDynamic()
    this.setGhosts([])
    this.level = level
    const g = (this.levelGroup = new THREE.Group())
    const [w, d] = level.size
    const tex = gridTexture()
    tex.repeat.set((w + 40) / 4, (d + 40) / 4)
    // the Backrooms: yellow wallpaper, damp carpet, a low ceiling of humming lights, a yellow haze
    const bk = level.theme === 'backrooms'
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w + 40, d + 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, color: bk ? 0xb8a25e : 0xffffff, roughness: bk ? 1 : 0.85, metalness: 0.05 }))
    g.add(floor)
    this.scene.fog.color.set(bk ? 0xcbb873 : 0xe6e8ec)
    this.scene.fog.near = bk ? 5 : 26
    this.scene.fog.far = bk ? 38 : 95
    this.scene.background.set(bk ? 0xcbb873 : 0xe6e8ec)
    if (this.sky) this.sky.visible = !bk
    this.flickers = []
    const mats = {
      outer: new THREE.MeshStandardMaterial({ color: 0xeff1f4, roughness: 0.9, flatShading: true }),
      pillar: new THREE.MeshStandardMaterial({ color: 0xfafbfc, roughness: 0.7, flatShading: true }),
      crate: new THREE.MeshStandardMaterial({ color: 0xd6dae0, roughness: 0.8, flatShading: true }),
      table: new THREE.MeshStandardMaterial({ color: 0xbfc5cd, roughness: 0.5, metalness: 0.1, flatShading: true }),
      wall: new THREE.MeshStandardMaterial({ color: 0xe9ecf0, roughness: 0.8, flatShading: true }),
      metal: new THREE.MeshStandardMaterial({ color: 0xa8b0bb, roughness: 0.55, metalness: 0.2, flatShading: true }),
      paper: new THREE.MeshStandardMaterial({ color: 0xd9c66f, roughness: 0.95, flatShading: true }),
    }
    if (bk) mats.outer.color.set(0xcfbb66)
    // cheap contact darkening near the floor and a soft top light on every level surface
    for (const m of Object.values(mats)) {
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;')
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb *= mix(0.7, 1.0, smoothstep(0.0, 1.2, vWY)) * (1.0 + 0.04 * smoothstep(2.0, 5.0, vWY));')
      }
    }
    const edgePos = []
    for (const b of level.walls) {
      const sx = b.x1 - b.x0, sy = b.y1 - b.y0, sz = b.z1 - b.z0
      const geo = new THREE.BoxGeometry(sx, sy, sz)
      const m = new THREE.Mesh(geo, mats[b.deco || 'outer'])
      m.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2)
      g.add(m)
      if (b.deco) {
        const e = new THREE.EdgesGeometry(geo)
        const p = e.attributes.position.array
        for (let i = 0; i < p.length; i += 3) edgePos.push(p[i] + m.position.x, p[i + 1] + m.position.y, p[i + 2] + m.position.z)
        e.dispose()
      }
      if (b.deco) {
        const blob = new THREE.Mesh(this.blobGeo, this.blobMat)
        blob.scale.set(sx + 1.2, 1, sz + 1.2)
        blob.position.set(m.position.x, 0.01, m.position.z)
        g.add(blob)
      }
    }
    // painted floor areas: no collision, only colour
    const FLOOR = { damp: [0x8f7c43, 0.55], pool: [0x7fd6bd, 0.85], tile: [0xd5dbe2, 0.9], pad: [0x9fdfe1, 0.6], rust: [0xc99a78, 0.7], sand: [0xe8dcc0, 0.8], road: [0xa7acb3, 0.85], grass: [0xbcd6b0, 0.75] }
    for (const f of level.floors || []) {
      const [col, op] = FLOOR[f.kind] || FLOOR.tile
      const m = new THREE.Mesh(new THREE.PlaneGeometry(f.x1 - f.x0, f.z1 - f.z0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: col, roughness: f.kind === 'pool' ? 0.25 : 0.85, transparent: op < 1, opacity: op, depthWrite: false }))
      m.position.set((f.x0 + f.x1) / 2, 0.008, (f.z0 + f.z1) / 2)
      g.add(m)
    }
    // glowing trim along the base of the outer walls
    const trim = []
    const hw = w / 2, hd = d / 2
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4]
      for (const y of [0.02, 3.2]) trim.push(ax, y, az, bx, y, bz)
    }
    const eg = new THREE.BufferGeometry()
    eg.setAttribute('position', new THREE.Float32BufferAttribute(edgePos.concat(trim), 3))
    g.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x23262c, transparent: true, opacity: 0.3 })))
    // distant monoliths to give the horizon a shape
    const mono = new THREE.MeshStandardMaterial({ color: 0xd3d7dd, roughness: 1, flatShading: true })
    for (let i = 0; i < (bk ? 0 : 14); i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3
      const dist = 55 + (i % 3) * 12
      const h = 10 + ((i * 37) % 23)
      const m = new THREE.Mesh(new THREE.BoxGeometry(4 + (i % 4) * 2, h, 4 + ((i + 2) % 3) * 2), mono)
      m.position.set(Math.cos(a) * dist, h / 2 - 1, Math.sin(a) * dist)
      m.rotation.y = a
      g.add(m)
    }
    // grind rails: a glowing bar on posts
    for (const r of level.rails || []) {
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0
      const len = Math.hypot(dx, dz)
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 8).rotateX(Math.PI / 2), this.railMat)
      bar.position.set((r.x0 + r.x1) / 2, r.y, (r.z0 + r.z1) / 2)
      bar.rotation.y = Math.atan2(dx, dz)
      g.add(bar)
      const posts = Math.max(2, Math.round(len / 2.5) + 1)
      for (let i = 0; i < posts; i++) {
        const t = i / (posts - 1)
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, r.y, 0.08), this.postMat)
        p.position.set(r.x0 + dx * t, r.y / 2, r.z0 + dz * t)
        g.add(p)
      }
      const glow = new THREE.Mesh(this.blobGeo, new THREE.MeshBasicMaterial({ color: 0x14b4b8, transparent: true, opacity: 0.12, depthWrite: false }))
      glow.scale.set(Math.abs(dx) + 0.8, 1, Math.abs(dz) + 0.8)
      glow.position.set(bar.position.x, 0.012, bar.position.z)
      g.add(glow)
    }
    if (bk) {
      // a low ceiling tiled with fluorescent panels; a few of them flicker
      const ch = 3.05
      // lit by its own lamps: a plain colour, so the light from above does not leave it in shadow
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xbdb38a, side: THREE.DoubleSide }))
      ceil.position.y = ch
      g.add(ceil)
      const lamp = new THREE.MeshBasicMaterial({ color: 0xfffbe6 })
      const panel = new THREE.BoxGeometry(1.2, 0.04, 0.6)
      let n = 0
      for (let x = -w / 2 + 3; x < w / 2; x += 4.5) {
        for (let z = -d / 2 + 3; z < d / 2; z += 4.5) {
          const flick = n++ % 7 === 3
          const m = new THREE.Mesh(panel, flick ? lamp.clone() : lamp)
          m.position.set(x, ch - 0.02, z)
          g.add(m)
          if (flick) this.flickers.push({ m, seed: n * 1.7 })
        }
      }
    }
    this.scene.add(g)
  }

  // Still, see-through copies of the player at each moment time was stopped.
  setGhosts(list, uptoTick = Infinity) {
    const shown = list.filter((g) => g.tick <= uptoTick)
    const key = shown.map((g) => g.tick + ':' + g.x).join('|')
    if (key === this.ghostKey) return
    this.ghostKey = key
    for (const o of [...this.ghostGroup.children]) this.ghostGroup.remove(o)
    for (const g of shown) {
      const o = makeHumanoid(this.ghostMat, this.ghostHead, null, null)
      this.setHeldGun(o, g.w || null, this.ghostMat)
      o.root.position.set(g.x, g.y || 0, g.z)
      o.root.rotation.y = g.yaw + Math.PI
      o.armR.rotation.x = g.w ? -Math.PI / 2 - g.pitch : -0.2
      o.armL.rotation.x = g.w ? -1.2 : 0.2
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.42, 24).rotateX(-Math.PI / 2), this.ringMat)
      ring.position.y = 0.02
      o.root.add(ring)
      this.ghostGroup.add(o.root)
    }
  }

  clearDynamic() {
    for (const o of [...this.dynamic.children]) this.dynamic.remove(o)
    this.enemyObjs.clear(); this.actorObjs.clear(); this.pickObjs.clear(); this.throwObjs.clear(); this.lasers.clear()
    this.shards.length = 0
    this.shardMesh.count = 0
  }

  enemyObj(e) {
    let o = this.enemyObjs.get(e.id)
    if (!o) {
      const m = this.enemyMats[e.type]
      o = e.type === 'drone' ? makeDrone(m.body, m.head, m.joint, this.gunMat) : makeHumanoid(m.body, m.head, ENEMY[e.type].weapon, this.gunMat, m.joint)
      o.root.rotation.order = 'YXZ'
      if (e.type === 'rusher') { o.root.scale.setScalar(0.92) }
      if (e.type === 'sniper') { o.head.scale.set(0.8, 1.35, 0.8) }
      const blob = new THREE.Mesh(this.blobGeo, this.blobMat)
      blob.scale.set(1.3, 1, 1.3)
      blob.position.y = 0.015
      if (o.drone) { o.shadow = blob; this.dynamic.add(blob) } else o.root.add(blob)
      this.dynamic.add(o.root)
      const lg = new THREE.BufferGeometry()
      lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3))
      o.laser = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: e.type === 'sniper' ? 0x8a3ffc : 0xff3020, transparent: true, opacity: 0, depthWrite: false }))
      o.laser.frustumCulled = false
      this.dynamic.add(o.laser)
      // a health bar over the head, shown once it has been hurt
      o.hpBar = new THREE.Group()
      const barMat = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false, depthWrite: false })
      const bg = new THREE.Mesh(this.hpGeo || (this.hpGeo = new THREE.PlaneGeometry(0.72, 0.08)), barMat(0x15171c, 0.55))
      o.hpFill = new THREE.Mesh(this.hpGeo, barMat(ENEMY_COLORS[e.type] || 0xe0261c, 0.95))
      o.hpFill.position.z = 0.001
      bg.renderOrder = 10; o.hpFill.renderOrder = 11
      o.hpBar.add(bg, o.hpFill)
      o.hpBar.visible = false
      this.dynamic.add(o.hpBar)
      o.spawnT = 0
      this.enemyObjs.set(e.id, o)
    }
    return o
  }

  actorObj(a) {
    let o = this.actorObjs.get(a.id)
    if (!o) {
      const echo = a.kind === 'echo'
      o = makeHumanoid(echo ? this.echoMat : this.selfMat, echo ? this.echoHead : this.selfHead, null, null)
      o.gunType = null
      this.dynamic.add(o.root)
      this.actorObjs.set(a.id, o)
    }
    return o
  }

  setHeldGun(o, type, mat) {
    if (o.gunType === type) return
    if (o.gun) o.grip.remove(o.gun)
    o.gun = null
    o.gunType = type
    if (type) {
      o.gun = makeGun(type, mat)
      o.gun.rotation.x = Math.PI / 2
      o.gun.position.set(0, 0, 0.03)
      o.grip.add(o.gun)
    }
  }

  // The red line of a shot being wound up, from (sx, sy, sz) to the first wall. k: 0..1 windup.
  aimLaser(o, e, sx, sy, sz, k) {
    const L = e.type === 'sniper' ? 80 : 40
    const ex = sx + e.ax * L, ey = sy + e.ay * L, ez = sz + e.az * L
    const t = rayWalls(this.level.walls, sx, sy, sz, ex, ey, ez)
    const tt = t < 0 ? 1 : t
    const p = o.laser.geometry.attributes.position.array
    p[0] = sx; p[1] = sy; p[2] = sz
    p[3] = sx + (ex - sx) * tt; p[4] = Math.max(0, sy + (ey - sy) * tt); p[5] = sz + (ez - sz) * tt
    o.laser.geometry.attributes.position.needsUpdate = true
    o.laser.visible = true
    o.laser.material.opacity = 0.15 + 0.85 * k * k
  }

  // A drone hovers, faces its target (or its aim while winding up), banks into its motion
  // and tumbles when knocked out of the air.
  poseDrone(e, o, x, y, z, alpha) {
    const wind = e.state === 'windup'
    const fx = wind ? e.ax : e.fx, fz = wind ? e.az : e.fz
    o.root.position.set(x, y, z)
    o.root.rotation.y = Math.atan2(fx, fz)
    o.shadow.position.set(x, 0.015, z)
    const sc = Math.max(0.4, 1.2 - y * 0.2)
    o.shadow.scale.set(sc, 1, sc)
    // bank: forward motion pitches the nose down, sideways motion rolls
    const vx = (e.x - e.px) * TPS, vz = (e.z - e.pz) * TPS
    const cs = Math.cos(o.root.rotation.y), sn = Math.sin(o.root.rotation.y)
    const fwd = vx * sn + vz * cs, side = vx * cs - vz * sn
    if (e.air) {
      o.tilt.rotation.x = (e.airT + alpha) * 0.22
      o.tilt.rotation.z = (e.airT + alpha) * 0.13
    } else {
      o.tilt.rotation.x += (Math.max(-0.35, Math.min(0.35, fwd * 0.12)) - o.tilt.rotation.x) * 0.15
      o.tilt.rotation.z += (Math.max(-0.35, Math.min(0.35, -side * 0.12)) - o.tilt.rotation.z) * 0.15
    }
    // rotors turn with the world's clock, so they crawl in bullet time and stop when time does
    const spin = e.air ? 0.15 : 1.2
    o.rotorT = (o.rotorT || 0) + this.fxWorldDt * 60 * spin
    o.rotors[0].rotation.y = o.rotorT
    o.rotors[1].rotation.y = -o.rotorT
    const k = wind ? 1 - e.timer / ENEMY.drone.windup : 0
    this.enemyMats.drone.head.emissiveIntensity = 1.3
    o.head.scale.setScalar(1 + (wind ? 0.2 * Math.sin(this.time * 30) * k : 0))
    if (o.spawnT < 1) { o.spawnT = Math.min(1, o.spawnT + 0.05); o.root.scale.setScalar(0.2 + 0.8 * o.spawnT) }
    if (wind && !e.air) this.aimLaser(o, e, x + e.ax * 0.6, y - 0.25, z + e.az * 0.6, k)
  }

  // Bring meshes in line with a sim state. alpha interpolates from the previous tick.
  sync(s, alpha, opts = {}) {
    const seen = new Set()
    for (const e of s.enemies) {
      if (!e.active) continue
      const o = this.enemyObj(e)
      seen.add(e.id)
      o.root.visible = e.alive
      o.laser.visible = false
      o.hpBar.visible = false
      if (o.shadow) o.shadow.visible = e.alive
      if (!e.alive) continue
      const x = lerp(e.px, e.x, alpha), z = lerp(e.pz, e.z, alpha), y = lerp(e.py ?? e.y, e.y || 0, alpha)
      if (e.maxHp && e.hp < e.maxHp) {
        const f = Math.max(0, e.hp / e.maxHp)
        o.hpBar.visible = true
        o.hpBar.position.set(x, y + (o.drone ? 0.75 : e.down > 0 && !e.air ? 0.9 : 2.25), z)
        o.hpBar.quaternion.copy(this.camera.quaternion)
        o.hpFill.scale.x = Math.max(0.001, f)
        o.hpFill.position.x = -0.36 * (1 - f)
      }
      if (o.drone) { this.poseDrone(e, o, x, y, z, alpha); continue }
      const melee = e.type === 'rusher' || e.disarmed
      const lying = e.down > 0 && !e.air
      o.root.position.set(x, y + (lying ? 0.22 : 0), z)
      if (o.gun) o.gun.visible = !!e.weapon
      const wind = e.state === 'windup'
      const fx = wind && !melee ? e.ax : e.fx, fz = wind && !melee ? e.az : e.fz
      o.root.rotation.y = Math.atan2(fx, fz)
      const ph = e.walk * 2.6
      const moving = Math.abs(e.x - e.px) + Math.abs(e.z - e.pz) > 1e-4
      const amp = moving ? (e.type === 'rusher' ? 0.75 : 0.5) : 0.04
      o.legL.rotation.x = Math.sin(ph) * amp
      o.legR.rotation.x = -Math.sin(ph) * amp
      o.kneeL.rotation.x = Math.max(0, Math.sin(ph)) * amp * 1.5 + 0.05
      o.kneeR.rotation.x = Math.max(0, -Math.sin(ph)) * amp * 1.5 + 0.05
      o.elbowL.rotation.x = -0.35; o.elbowR.rotation.x = -0.15
      o.hips.position.y = 0.95 + Math.abs(Math.cos(ph)) * 0.05 * (moving ? 1 : 0)
      o.hips.rotation.z = Math.sin(this.time * 1.7 + e.id) * 0.02
      // tumbling in the air, flat on the back after landing (getting up near the end)
      o.root.rotation.x = lying ? -Math.PI / 2 * Math.min(1, e.down / 12) : 0
      if (e.air) {
        o.hips.rotation.x = -(e.airT + alpha) * 0.16
        o.armL.rotation.x = -2.4 + Math.sin(this.time * 18) * 0.4
        o.armR.rotation.x = -2.4 - Math.sin(this.time * 18) * 0.4
        o.legL.rotation.x = 0.6; o.legR.rotation.x = -0.3
        o.kneeL.rotation.x = 1.1; o.kneeR.rotation.x = 0.5
      } else if (lying) {
        o.hips.rotation.x = 0
        o.armL.rotation.x = -2.8; o.armR.rotation.x = -2.6
        o.legL.rotation.x = 0.1; o.legR.rotation.x = -0.1
      } else if (melee) {
        const up = wind ? 1 - e.timer / ENEMY.rusher.windup : 0
        o.armL.rotation.x = wind ? -2.6 * up : Math.sin(ph) * 0.8
        o.armR.rotation.x = wind ? -2.6 * up : -Math.sin(ph) * 0.8
        o.hips.rotation.x = wind ? 0.25 * up : 0.18
      } else {
        const aimUp = wind ? 1 : 0.55
        o.armR.rotation.x = -Math.PI / 2 * aimUp - (wind ? Math.asin(Math.max(-1, Math.min(1, e.ay))) : 0)
        o.armL.rotation.x = -Math.PI / 2 * aimUp * 0.85
        o.armL.rotation.z = -0.35 * aimUp
        o.hips.rotation.x = 0
      }
      const mat = this.enemyMats[e.type].head
      const def = ENEMY[e.type]
      const k = wind ? 1 - e.timer / def.windup : 0
      mat.emissiveIntensity = 1.3
      o.head.scale.setScalar(1 + (wind ? 0.12 * Math.sin(this.time * 30) * k : 0))
      if (o.spawnT < 1) { o.spawnT = Math.min(1, o.spawnT + 0.05); o.root.scale.setScalar((e.type === 'rusher' ? 0.92 : 1) * (0.2 + 0.8 * o.spawnT)) }
      if (wind && !melee && !e.air && !lying) this.aimLaser(o, e, x + e.ax * 0.5, 1.45, z + e.az * 0.5, k)
    }
    for (const [id, o] of this.enemyObjs) if (!seen.has(id)) { o.root.visible = false; o.laser.visible = false }

    const seenA = new Set()
    for (const a of s.actors) {
      const hide = a.kind === 'player' && !opts.showSelf
      if (!a.alive || !a.active || hide) continue
      const o = this.actorObj(a)
      seenA.add(a.id)
      o.root.visible = true
      const x = lerp(a.px, a.x, alpha), z = lerp(a.pz, a.z, alpha)
      const dist = Math.hypot(a.x - a.px, a.z - a.pz)
      o.walk = (o.walk || 0) + dist * 2.6
      o.root.position.set(x, lerp(a.py ?? a.y ?? 0, a.y || 0, alpha), z)
      o.root.scale.y = a.low ? 0.62 : 1
      o.root.rotation.y = a.yaw + Math.PI
      o.legL.rotation.x = Math.sin(o.walk) * 0.5 * Math.min(1, dist * 30)
      o.legR.rotation.x = -o.legL.rotation.x
      this.setHeldGun(o, a.weapon ? a.weapon.type : null, a.kind === 'echo' ? this.echoMat : this.gunMat)
      o.armR.rotation.x = a.weapon ? -Math.PI / 2 - a.pitch : -0.2
      o.armL.rotation.x = a.weapon ? -1.2 : 0.2
      if (a.kind === 'echo') o.root.position.y = Math.sin(this.time * 3 + a.id) * 0.03
    }
    for (const [id, o] of this.actorObjs) if (!seenA.has(id)) o.root.visible = false

    const seenP = new Set()
    for (const p of s.pickups) {
      let o = this.pickObjs.get(p.id)
      if (!o) {
        o = new THREE.Group()
        const gun = makeGun(p.type, this.pickMat)
        gun.rotation.y = Math.PI / 2
        o.add(gun)
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 24).rotateX(-Math.PI / 2), this.ringMat)
        ring.position.y = -p.y + 0.03
        o.add(ring)
        o.gun = gun
        this.dynamic.add(o)
        this.pickObjs.set(p.id, o)
      }
      seenP.add(p.id)
      o.visible = true
      o.position.set(p.x, p.y + 0.25 + Math.sin(this.time * 2.5 + p.id) * 0.06, p.z)
      o.gun.rotation.y = this.time * 1.4 + p.id
    }
    for (const [id, o] of this.pickObjs) if (!seenP.has(id)) { this.dynamic.remove(o); this.pickObjs.delete(id) }

    const seenT = new Set()
    for (const t of s.throws) {
      let o = this.throwObjs.get(t.id)
      if (!o) { o = makeGun(t.type, this.pickMat); this.dynamic.add(o); this.throwObjs.set(t.id, o) }
      seenT.add(t.id)
      o.position.set(lerp(t.px, t.x, alpha), lerp(t.py, t.y, alpha), lerp(t.pz, t.z, alpha))
      if (t.boomer) o.rotation.set(0, (t.spin + alpha) * 0.55, 0) // spins flat
      else o.rotation.set((t.spin + alpha) * 0.5, Math.atan2(t.vx, t.vz), 0)
    }
    for (const [id, o] of this.throwObjs) if (!seenT.has(id)) { this.dynamic.remove(o); this.throwObjs.delete(id) }

    // bullets as streaks
    let np = 0, ne = 0
    for (const b of s.bullets) {
      const team = b.team === 'p'
      if ((team ? np : ne) >= MAX_BULLETS) continue
      const x = lerp(b.px, b.x, alpha), y = lerp(b.py, b.y, alpha), z = lerp(b.pz, b.z, alpha)
      const sp = Math.hypot(b.vx, b.vy, b.vz)
      const dx = b.vx / sp, dy = b.vy / sp, dz = b.vz / sp
      // the tail starts a little past the muzzle so a fresh shot never streaks through the lens
      const travelled = (4 * 60 - b.life + alpha) / 60 * sp - (team ? 0.9 : 0.3)
      if (travelled <= 0.05) continue
      const len = Math.min(team ? 2.4 : 1.6, travelled)
      const rad = team ? 0.018 : 0.03
      this._v.set(dx, dy, dz)
      this._q.setFromUnitVectors(this._z, this._v)
      this._s.set(rad, rad, len)
      this._m.compose(this._v.set(x - dx * len / 2, y - dy * len / 2, z - dz * len / 2), this._q, this._s)
      const mesh = team ? this.bulletP : this.bulletE
      const head = team ? this.headP : this.headE
      const i = team ? np++ : ne++
      mesh.setMatrixAt(i, this._m)
      this._s.setScalar(team ? 0.035 : 0.055)
      this._m.compose(this._v.set(x, y, z), this._q, this._s)
      head.setMatrixAt(i, this._m)
    }
    for (const [m, n] of [[this.bulletP, np], [this.headP, np], [this.bulletE, ne], [this.headE, ne]]) {
      m.count = n
      m.instanceMatrix.needsUpdate = true
    }

    // predicted bullet paths while time is frozen
    this.lineN = 0
    if (opts.predict) {
      const pos = this.lines.geometry.attributes.position.array
      const col = this.lines.geometry.attributes.color.array
      for (const b of s.bullets) {
        if (this.lineN >= 256) break
        const ex = b.x + b.vx * 1.6, ey = b.y + b.vy * 1.6, ez = b.z + b.vz * 1.6
        let t = rayWalls(this.level.walls, b.x, b.y, b.z, ex, ey, ez)
        if (t < 0) t = 1
        const i = this.lineN++ * 6
        pos[i] = b.x; pos[i + 1] = b.y; pos[i + 2] = b.z
        pos[i + 3] = b.x + (ex - b.x) * t; pos[i + 4] = b.y + (ey - b.y) * t; pos[i + 5] = b.z + (ez - b.z) * t
        const c = b.team === 'p' ? [0.3, 0.9, 1] : [1, 0.3, 0.15]
        col[i] = c[0]; col[i + 1] = c[1]; col[i + 2] = c[2]
        col[i + 3] = c[0] * 0.15; col[i + 4] = c[1] * 0.15; col[i + 5] = c[2] * 0.15
      }
      this.lines.geometry.attributes.position.needsUpdate = true
      this.lines.geometry.attributes.color.needsUpdate = true
    }
    this.lines.geometry.setDrawRange(0, this.lineN * 2)
  }

  burst(x, y, z, color, n, speed, dir, size = 0.09) {
    const c = new THREE.Color(color)
    for (let i = 0; i < n; i++) {
      if (this.shards.length >= MAX_SHARDS) this.shards.shift()
      const r = () => Math.random() * 2 - 1
      const s = speed * (0.4 + Math.random())
      this.shards.push({
        x: x + r() * 0.25, y: y + r() * 0.4, z: z + r() * 0.25,
        vx: r() * s + (dir ? dir[0] * speed * 1.2 : 0), vy: Math.random() * s * 0.9 + 1 + (dir ? dir[1] * speed : 0), vz: r() * s + (dir ? dir[2] * speed * 1.2 : 0),
        rx: Math.random() * 6, ry: Math.random() * 6, wx: r() * 12, wy: r() * 12,
        size: size * (0.5 + Math.random()), life: 2.5 + Math.random() * 2, c, rest: false,
      })
    }
  }

  onEvent(ev, s) {
    switch (ev.t) {
      case 'kill': {
        const col = ENEMY_COLORS[ev.etype]
        this.burst(ev.x, 1.25 + (ev.y || 0), ev.z, col, 46, 3.2, [ev.dx, ev.dy || 0, ev.dz], 0.11)
        this.burst(ev.x, 1.7 + (ev.y || 0), ev.z, 0x2a2d33, 18, 2.4, [ev.dx, 0.3, ev.dz], 0.07)
        this.fx.flash = Math.max(this.fx.flash, 0.25)
        this.fx.shake = Math.max(this.fx.shake, 0.18)
        break
      }
      case 'actorDie':
        this.burst(ev.x, 1.2 + (ev.y || 0), ev.z, ev.kind === 'echo' ? 0x14b4b8 : 0x2a2d33, 40, 3, [ev.dx, 0, ev.dz])
        break
      case 'spark':
        this.burst(ev.x, ev.y, ev.z, ev.team === 'p' ? 0x0fb0b4 : 0xff6a3a, 5, 1.5, null, 0.03)
        break
      case 'parry':
        this.burst(ev.x, ev.y, ev.z, 0x14b4b8, 18, 3, null, 0.05)
        this.fx.flash = Math.max(this.fx.flash, 0.35)
        break
      case 'echoSpawn':
      case 'echoEnd':
        this.burst(ev.x, 1, ev.z, 0x14b4b8, 24, 1.6, null, 0.05)
        break
      case 'shot': {
        this.flash.position.set(ev.x, ev.y, ev.z)
        this.flash.color.set(ev.team === 'p' ? 0xc8ffff : 0xffb080)
        this.flash.intensity = 14
        break
      }
      case 'spawn':
        this.burst(ev.x, 1, ev.z, 0xff6a2b, 20, 1.2, [0, 1, 0], 0.05)
        break
    }
  }

  // World-time particles: they hang in the air while time is stopped.
  updateFx(worldDt, realDt) {
    this.time += realDt
    this.fxWorldDt = worldDt
    const g = 9.8
    let n = 0
    const m = this._m, q = this._q, e = new THREE.Euler()
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const p = this.shards[i]
      p.life -= worldDt
      if (p.life <= 0) { this.shards.splice(i, 1); continue }
    }
    for (const p of this.shards) {
      if (!p.rest) {
        p.vy -= g * worldDt
        p.x += p.vx * worldDt; p.y += p.vy * worldDt; p.z += p.vz * worldDt
        p.rx += p.wx * worldDt; p.ry += p.wy * worldDt
        if (p.y < p.size * 0.5) {
          p.y = p.size * 0.5
          p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; p.wx *= 0.5; p.wy *= 0.5
          if (Math.abs(p.vy) < 0.4) p.rest = true
        }
      }
      const sc = p.size * Math.min(1, p.life * 1.5)
      e.set(p.rx, p.ry, 0)
      q.setFromEuler(e)
      this._s.setScalar(sc)
      m.compose(this._v.set(p.x, p.y, p.z), q, this._s)
      this.shardMesh.setMatrixAt(n, m)
      this.shardMesh.setColorAt(n, p.c)
      n++
    }
    this.shardMesh.count = n
    this.shardMesh.instanceMatrix.needsUpdate = true
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true
    this.flash.intensity *= Math.exp(-realDt * 25)
    this.fx.flash *= Math.exp(-realDt * 8)
    this.fx.hit *= Math.exp(-realDt * 3)
    this.fx.shake *= Math.exp(-realDt * 9)
  }

  setCamera(x, y, z, yaw, pitch, roll = 0) {
    const sh = this.fx.shake * (this.shakeScale ?? 1)
    this.camera.position.set(x + (Math.random() - 0.5) * sh * 0.2, y + (Math.random() - 0.5) * sh * 0.2, z)
    this.camera.rotation.set(pitch, yaw, roll)
  }
  lookAt(px, py, pz, tx, ty, tz) {
    this.camera.position.set(px, py, pz)
    this.camera.lookAt(tx, ty, tz)
  }

  // View model: held weapon or fist, with kick, sway and bob.
  updateViewModel(realDt, held, moving, visible) {
    const vm = this.vm
    vm.kick *= Math.exp(-realDt * 14)
    vm.punch = Math.max(0, vm.punch - realDt * 4.5)
    vm.throwT = Math.max(0, vm.throwT - realDt * 4)
    vm.pick = Math.max(0, vm.pick - realDt * 3)
    vm.kickT = Math.max(0, vm.kickT - realDt * 3.6)
    const kk = vm.kickT > 0 ? Math.sin((1 - vm.kickT) * Math.PI) : 0
    this.boot.visible = visible && kk > 0.01
    this.boot.position.set(0.06, -0.95 + kk * 0.5, -0.55 - kk * 0.2)
    this.boot.rotation.set(-0.2 - kk * 1.1, 0, 0)
    vm.swayX *= Math.exp(-realDt * 8)
    vm.swayY *= Math.exp(-realDt * 8)
    if (moving) vm.bob += realDt * 9
    const bx = Math.sin(vm.bob) * 0.012 * (moving ? 1 : 0.2)
    const by = Math.abs(Math.cos(vm.bob)) * 0.012 * (moving ? 1 : 0.2)
    for (const [t, g] of Object.entries(this.vmGuns)) {
      g.visible = visible && held === t
      if (!g.visible) continue
      // reloading: the gun dips and rolls inward, then comes back up
      const rk = vm.reloadK > 0 ? Math.sin(Math.min(1, vm.reloadK) * Math.PI) : 0
      const drop = vm.pick * 0.25 + vm.throwT * 0.3 + rk * 0.16
      // held off to the right; aiming brings it toward the centre of the view
      const z = this.zoom
      const fwd = t === 'rifle' ? 0.16 : t === 'shotgun' ? 0.1 : t === 'ar' ? 0.12 : 0 // long guns sit further out so the stock stays off the lens
      // the assault rifle comes right up to the eye, its red dot on the centre of the view
      const cx = t === 'ar' ? 0.19 * z : 0.12 * z, cy = t === 'ar' ? 0.06 * z : 0.05 * z
      g.position.set(0.19 - cx + bx * (1 - z) + vm.swayX, -0.17 + cy - by * (1 - z) + vm.swayY - drop + vm.kick * 0.03, -0.5 - fwd + 0.06 * z + vm.kick * 0.1)
      g.rotation.set(vm.kick * 0.45 + vm.swayY * 2 + rk * 0.5, 0.06 + vm.swayX * 2 - rk * 0.25, rk * 0.6)
    }
    const p = vm.punch
    const jab = p > 0 ? Math.sin((1 - p) * Math.PI) : 0
    this.fist.visible = visible && !held
    this.fist.position.set(0.2 - jab * 0.14 + bx, -0.16 - by + jab * 0.08, -0.5 - jab * 0.26)
    this.fist.rotation.set(0.15, 0.25 - jab * 0.3, 0)
  }

  project(x, y, z) {
    const v = this._v.set(x, y, z).project(this.camera)
    return { x: (v.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-v.y * 0.5 + 0.5) * this.canvas.clientHeight, vis: v.z < 1 }
  }

  render(post, showVm) {
    const r = this.gl
    const u = this.post.uniforms
    u.uTime.value = this.time
    const fov = this.baseFov * (1 - this.zoomAmt * this.zoom)
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix() }
    u.uPause.value = post.pause || 0
    u.uRewind.value = post.rewind || 0
    u.uFF.value = post.ff || 0
    u.uDead.value = post.dead || 0
    u.uHit.value = Math.max(this.fx.hit, this.lowHp * 0.7)
    u.uFlash.value = this.fx.flash
    this.sky.position.copy(this.camera.position)
    // the Backrooms' faulty lights: mostly on, now and then a stutter
    for (const f of this.flickers || []) {
      const t = this.time * 3 + f.seed
      const off = Math.sin(t * 7.3) * Math.sin(t * 2.1) > 0.82 || (Math.sin(t * 0.7) > 0.97 && Math.sin(t * 40) > 0)
      f.m.material.color.setScalar(off ? 0.45 : 1)
    }
    // a ghost standing where the camera is would fill the screen from the inside
    const cp = this.camera.position
    for (const o of this.ghostGroup.children) o.visible = Math.hypot(o.position.x - cp.x, o.position.z - cp.z) > 0.9
    r.setRenderTarget(this.rt)
    r.clear()
    r.render(this.scene, this.camera)
    if (showVm) {
      r.clearDepth()
      r.render(this.vmScene, this.vmCamera)
    }
    r.setRenderTarget(null)
    r.clear()
    r.render(this.postScene, this.postCam)
  }
}
