// Records the replay into a video file: each frame the WebGL canvas is composited into a
// 1280x720 2D canvas with a burned-in caption, and that canvas plus the game audio is recorded.

const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4']

export function canRecord() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function'
}

export class Recorder {
  constructor(srcCanvas, audioStream) {
    this.src = srcCanvas
    this.W = 1280
    this.H = 720
    this.canvas = document.createElement('canvas')
    this.canvas.width = this.W
    this.canvas.height = this.H
    this.g = this.canvas.getContext('2d')
    this.audioStream = audioStream
    this.chunks = []
  }
  start() {
    const stream = this.canvas.captureStream(60)
    if (this.audioStream) for (const t of this.audioStream.getAudioTracks()) stream.addTrack(t)
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || ''
    this.type = type || 'video/webm'
    this.rec = new MediaRecorder(stream, { mimeType: type || undefined, videoBitsPerSecond: 8_000_000 })
    this.rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data) }
    this.rec.start(250)
  }
  // Call right after the WebGL frame is rendered, in the same task.
  frame(drawOverlay) {
    const g = this.g, s = this.src
    const sw = s.width, sh = s.height
    const scale = Math.max(this.W / sw, this.H / sh)
    const dw = sw * scale, dh = sh * scale
    g.drawImage(s, (this.W - dw) / 2, (this.H - dh) / 2, dw, dh)
    drawOverlay && drawOverlay(g, this.W, this.H)
  }
  stop() {
    return new Promise((res) => {
      this.rec.onstop = () => res(new Blob(this.chunks, { type: this.type.split(';')[0] }))
      this.rec.stop()
    })
  }
  get ext() { return this.type.includes('mp4') ? 'mp4' : 'webm' }
}
