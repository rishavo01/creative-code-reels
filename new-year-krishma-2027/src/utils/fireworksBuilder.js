// Builds deterministic GPU buffers for:
//  1) Multi-burst 3D ballistic fireworks + rising mortar comet trails
//  2) Sampled 3D "2027" champagne & rose-gold particle constellation

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Choreographed firework schedule across the celebration timeline (seconds from celebration start)
const SHELLS = [
  // Opening midnight volley (0.4s - 8.8s)
  { t: 0.65, x: 0.0, y: 5.2, z: -2.0, power: 4.6, drag: 1.25, dur: 3.1, style: 0 }, // Grand central gold burst -> reveals 2027
  { t: 1.35, x: -3.2, y: 6.1, z: -3.5, power: 4.0, drag: 1.35, dur: 2.9, style: 1 }, // Rose-gold chrysanthemum left
  { t: 1.85, x: 3.3, y: 6.3, z: -3.4, power: 4.1, drag: 1.35, dur: 2.9, style: 2 },  // Champagne & sapphire peony right
  { t: 2.75, x: -1.9, y: 7.2, z: -4.2, power: 4.5, drag: 1.15, dur: 3.3, style: 0 }, // Golden willow high left
  { t: 3.35, x: 2.1, y: 7.4, z: -4.0, power: 4.5, drag: 1.15, dur: 3.3, style: 1 },  // Rose-gold willow high right
  { t: 4.25, x: 0.2, y: 7.9, z: -4.8, power: 5.2, drag: 1.1, dur: 3.6, style: 0 },   // Crown golden burst above 2027
  { t: 5.15, x: -3.9, y: 5.6, z: -3.8, power: 3.8, drag: 1.4, dur: 2.8, style: 2 },
  { t: 5.75, x: 3.8, y: 5.8, z: -3.8, power: 3.9, drag: 1.4, dur: 2.8, style: 1 },
  { t: 6.65, x: -1.4, y: 6.8, z: -3.6, power: 4.3, drag: 1.2, dur: 3.2, style: 0 },
  { t: 7.15, x: 1.5, y: 6.9, z: -3.6, power: 4.3, drag: 1.2, dur: 3.2, style: 1 },
  // Gentle celebratory distant sky bursts behind the bloomed flower & "Happy New Year, Krishma!" (19.5s - 28s)
  { t: 19.6, x: -4.4, y: 7.8, z: -8.5, power: 4.6, drag: 1.2, dur: 3.4, style: 0 },
  { t: 20.4, x: 4.5, y: 8.1, z: -8.8, power: 4.6, drag: 1.2, dur: 3.4, style: 1 },
  { t: 22.2, x: 0.0, y: 8.8, z: -9.5, power: 5.2, drag: 1.15, dur: 3.6, style: 0 },
  { t: 24.4, x: -3.4, y: 7.6, z: -8.6, power: 4.3, drag: 1.25, dur: 3.3, style: 2 },
  { t: 25.4, x: 3.5, y: 7.9, z: -8.6, power: 4.3, drag: 1.25, dur: 3.3, style: 1 },
]

const PALETTES = [
  // 0: Champagne Gold & Warm Ivory
  [[1.0, 0.93, 0.75], [0.98, 0.80, 0.46], [1.0, 0.97, 0.90]],
  // 1: Rose-Gold & Blush Copper
  [[1.0, 0.76, 0.73], [0.95, 0.56, 0.58], [1.0, 0.90, 0.82]],
  // 2: Moonlit Sapphire Rim & Champagne Core
  [[0.72, 0.86, 1.0], [1.0, 0.88, 0.64], [0.96, 0.74, 0.74]],
]

export function buildFireworksBuffers({ isMobile = false } = {}) {
  const rnd = mulberry32(2027)
  const perShell = isMobile ? 420 : 680
  const trailPerShell = isMobile ? 45 : 70
  const total = SHELLS.length * (perShell + trailPerShell)

  const aOrigin = new Float32Array(total * 3)
  const aVel = new Float32Array(total * 3)
  const aTiming = new Float32Array(total * 4) // [tBurst, dur, drag, isComet]
  const aColor = new Float32Array(total * 4)  // [r, g, b, seed]

  let o = 0
  for (const sh of SHELLS) {
    const pal = PALETTES[sh.style]

    // Rising mortar comet sparks (before tBurst)
    for (let i = 0; i < trailPerShell; i++) {
      const frac = i / trailPerShell
      aOrigin.set([sh.x, sh.y, sh.z], o * 3)
      aVel.set([(rnd() - 0.5) * 0.45, frac, (rnd() - 0.5) * 0.45], o * 3)
      aTiming.set([sh.t, 0.82, sh.drag, 1.0], o * 4)
      aColor.set([1.0, 0.88, 0.62, rnd()], o * 4)
      o++
    }

    // Main spherical burst + ghost trail sub-particles
    const rays = Math.floor(perShell / 3)
    for (let r = 0; r < rays; r++) {
      const u = rnd() * 2 - 1
      const phi = rnd() * Math.PI * 2
      const s = Math.sqrt(Math.max(0, 1 - u * u))
      const dx = s * Math.cos(phi)
      const dy = u
      const dz = s * Math.sin(phi)
      const ringFactor = r % 5 === 0 ? 0.58 + rnd() * 0.12 : 0.82 + rnd() * 0.26
      const speed = sh.power * ringFactor
      const col = pal[Math.floor(rnd() * pal.length)]
      const seed = rnd()

      // 3 stepped particles per ray create silky glowing willow streamer trails!
      for (let step = 0; step < 3; step++) {
        if (o >= total) break
        const lag = 1 - step * 0.11
        aOrigin.set([sh.x, sh.y, sh.z], o * 3)
        aVel.set([dx * speed * lag, dy * speed * lag, dz * speed * lag], o * 3)
        aTiming.set([sh.t + step * 0.028, sh.dur * (1 - step * 0.08), sh.drag, step === 0 ? 0.0 : 0.35 * step], o * 4)
        aColor.set([col[0], col[1], col[2], seed], o * 4)
        o++
      }
    }
  }

  return {
    count: o,
    attributes: {
      position: aOrigin.slice(0, o * 3),
      aVel: aVel.slice(0, o * 3),
      aTiming: aTiming.slice(0, o * 4),
      aColor: aColor.slice(0, o * 4),
    },
  }
}

export function build2027Particles({ isMobile = false } = {}) {
  const rnd = mulberry32(20270101)
  const W = 760
  const H = 240
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '600 172px "Cormorant Garamond", Georgia, "Times New Roman", serif'
  ctx.fillText('2027', W / 2, H / 2 + 6)

  const data = ctx.getImageData(0, 0, W, H).data
  const candidates = []
  const stride = isMobile ? 3 : 2
  for (let y = 0; y < H; y += stride) {
    for (let x = 0; x < W; x += stride) {
      const a = data[(y * W + x) * 4 + 3]
      if (a > 96) {
        // Detect glyph edge for brighter specular rim particles
        const left = x > stride ? data[(y * W + (x - stride)) * 4 + 3] : 0
        const right = x + stride < W ? data[(y * W + (x + stride)) * 4 + 3] : 0
        const up = y > stride ? data[((y - stride) * W + x) * 4 + 3] : 0
        const down = y + stride < H ? data[((y + stride) * W + x) * 4 + 3] : 0
        const isEdge = left < 96 || right < 96 || up < 96 || down < 96 ? 1 : 0
        candidates.push([x, y, isEdge])
      }
    }
  }

  const maxPts = isMobile ? 2600 : 4400
  // Shuffle deterministically so subsampling stays uniform
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    const tmp = candidates[i]
    candidates[i] = candidates[j]
    candidates[j] = tmp
  }
  const picked = candidates.slice(0, maxPts)
  const count = picked.length

  const pos = new Float32Array(count * 3)
  const scatter = new Float32Array(count * 3)
  const meta = new Float32Array(count * 3) // [seed, isEdge, normX]

  const scaleX = 7.4 / W
  const scaleY = 7.4 / W
  for (let i = 0; i < count; i++) {
    const [px, py, isEdge] = picked[i]
    const wx = (px - W / 2) * scaleX + (rnd() - 0.5) * 0.025
    const wy = 4.95 - (py - H / 2) * scaleY + (rnd() - 0.5) * 0.025
    const wz = -2.0 + (rnd() - 0.5) * (isEdge ? 0.08 : 0.22)
    pos.set([wx, wy, wz], i * 3)

    // Initial radial burst vector from [0, 5.1, -2.0]
    const a = rnd() * Math.PI * 2
    const u = rnd() * 2 - 1
    const s = Math.sqrt(Math.max(0, 1 - u * u))
    const r = 0.25 + rnd() * 1.9
    scatter.set([s * Math.cos(a) * r, u * r, s * Math.sin(a) * r], i * 3)
    meta.set([rnd(), isEdge, px / W], i * 3)
  }

  return { count, pos, scatter, meta }
}
