// Parametric 68-petal phyllotaxis peony-rose built entirely from luminous particles
// (no mesh exists). Evaluates closed-bud (pose 0) and full-bloom (pose 1) 3D positions
// and normals so the GPU vertex shader unfolds whole petals organically around their hinges.
import * as THREE from 'three'

const DEG = Math.PI / 180
const GOLDEN = 137.50776 * DEG
const clamp = THREE.MathUtils.clamp
const smooth = THREE.MathUtils.smoothstep
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

export const COMP = { STEM: 0, LEAF: 1, CENTRE: 2, PETAL: 3, SEPAL: 4 }

export const STEM = {
  P0: v3(0, 0, 0),
  P1: v3(0.68, 2.1, -0.35),
  P2: v3(-0.52, 4.1, 0.35),
  P3: v3(0.04, 5.75, 0.1),
}

function rng32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function lerpStops(stops, t) {
  const x = clamp(t, 0, 1)
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [t0, c0] = stops[i - 1]
      const [t1, c1] = stops[i]
      return new THREE.Color(c0).lerp(new THREE.Color(c1), (x - t0) / (t1 - t0))
    }
  }
  return new THREE.Color(stops[stops.length - 1][1])
}

// Luxury Midnight, Champagne-Gold & Rose-Gold botanical palette
const PAL = {
  petal: [
    [0.0, '#4f1828'],
    [0.24, '#8f334b'],
    [0.50, '#cc6a79'],
    [0.74, '#eba2a6'],
    [0.90, '#f8cfb4'],
    [1.0, '#fff0dc'],
  ],
  innerPetal: [
    [0.0, '#5a1b2d'],
    [0.38, '#a64159'],
    [0.72, '#e28892'],
    [1.0, '#fad4bc'],
  ],
  rim: [
    [0.0, '#f7c5be'],
    [0.5, '#fbe0be'],
    [1.0, '#fff6e5'],
  ],
  centre: [
    [0.0, '#fff6dc'],
    [0.48, '#f7cf86'],
    [1.0, '#df8a7e'],
  ],
  stem: [
    [0.0, '#122b29'],
    [0.5, '#28564b'],
    [1.0, '#789e7e'],
  ],
  leaf: [
    [0.0, '#163532'],
    [0.52, '#346b5c'],
    [0.88, '#8cb396'],
    [1.0, '#e8cfa4'],
  ],
  sepal: [
    [0.0, '#1e423b'],
    [0.75, '#648f78'],
    [1.0, '#dfc59c'],
  ],
}

export function buildRoseGoldFlower({ isMobile = false, seed = 2027 } = {}) {
  const rnd = rng32(seed)
  const density = isMobile ? 0.82 : 1.38
  const recs = []

  const stemCurve = new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3)
  const headBase = STEM.P3.clone()
  const axis = STEM.P3.clone().sub(STEM.P2).normalize().lerp(v3(0, 1, 0), 0.56).normalize()
  const headQ = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), axis)
  const headM = new THREE.Matrix4().compose(headBase, headQ, v3(1, 1, 1))
  const toWorld = (p) => p.applyMatrix4(headM)
  const swayAt = (P) => clamp(P.y / headBase.y, 0, 1.3)

  const pushParticle = ({ p0, p1, n0, n1, hinge, color, comp, delay, open = 0, sway = 1, size = 1 }) => {
    recs.push({ p0, p1, n0, n1, hinge, color, comp, delay, open, sway, size })
  }

  /* ---------------- 1. Stem ---------------- */
  const SEG = 200
  const normals = []
  const binormals = []
  {
    let Nn = v3(1, 0, 0)
    for (let i = 0; i <= SEG; i++) {
      const T = stemCurve.getTangent(i / SEG).normalize()
      Nn = Nn.clone().addScaledVector(T, -Nn.dot(T)).normalize()
      normals.push(Nn)
      binormals.push(T.clone().cross(Nn).normalize())
    }
  }
  const stemR = (t) => 0.068 + 0.042 * Math.pow(1 - t, 1.4) + 0.05 * Math.pow(1 - smooth(t, 0, 0.05), 2)
  const stemCount = Math.round(2400 * density)
  for (let i = 0; i < stemCount; i++) {
    const t = 0.004 + rnd() * 0.99
    const strand = i % 9
    const ang = (strand / 9) * Math.PI * 2 + t * Math.PI * 3.2 + (rnd() - 0.5) * 0.24
    const C = stemCurve.getPoint(t)
    const idx = Math.round(t * SEG)
    const r = stemR(t) * (0.78 + rnd() * 0.26)
    const nrm = normals[idx].clone().multiplyScalar(Math.cos(ang)).addScaledVector(binormals[idx], Math.sin(ang)).normalize()
    const P = C.clone().addScaledVector(nrm, r)
    const goldKiss = strand === 0 ? 0.35 : 0
    const col = lerpStops(PAL.stem, t + (rnd() - 0.5) * 0.16)
    if (goldKiss) col.lerp(new THREE.Color('#f2cf9c'), 0.45)
    pushParticle({
      p0: P,
      p1: P,
      n0: nrm,
      n1: nrm,
      hinge: P,
      color: col,
      comp: COMP.STEM,
      delay: t,
      sway: swayAt(P),
      size: strand === 0 ? 1.25 : 0.95,
    })
  }

  /* ---------------- 2. Sculpted Leaves ---------------- */
  const leaves = [
    { t: 0.25, az: 205, L: 2.15, W: 0.62, elev: [80, 27], droop: [4, 44], fold: [1.15, 0.32], twist: 0.34 },
    { t: 0.44, az: 28, L: 1.88, W: 0.54, elev: [82, 31], droop: [4, 40], fold: [1.15, 0.30], twist: -0.38 },
    { t: 0.63, az: 118, L: 1.38, W: 0.42, elev: [84, 36], droop: [4, 35], fold: [1.15, 0.32], twist: 0.28 },
  ]
  const leafShape = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.62))), 0.85)

  leaves.forEach((lf, li) => {
    const base = stemCurve.getPoint(lf.t)
    const D = v3(Math.cos(lf.az * DEG), 0, Math.sin(lf.az * DEG))
    base.addScaledVector(D, stemR(lf.t) * 0.8)
    const up = v3(0, 1, 0)
    const Lt = D.clone().cross(up).normalize()
    const N = 56
    const mid = [0, 1].map((pose) => {
      const arr = []
      let x = 0
      let y = 0
      for (let i = 0; i <= N; i++) {
        const e = (lf.elev[pose] - lf.droop[pose] * Math.pow(i / N, 1.4)) * DEG
        arr.push([x, y, e])
        x += (Math.cos(e) * lf.L) / N
        y += (Math.sin(e) * lf.L) / N
      }
      return arr
    })
    const evalLeaf = (u, v, pose) => {
      const f = clamp(u, 0, 1) * N
      const i = Math.min(N - 1, Math.floor(f))
      const k = f - i
      const A = mid[pose][i]
      const B = mid[pose][i + 1]
      const x = A[0] + (B[0] - A[0]) * k
      const y = A[1] + (B[1] - A[1]) * k
      const e = A[2] + (B[2] - A[2]) * k
      const nUp = D.clone().multiplyScalar(-Math.sin(e)).addScaledVector(up, Math.cos(e))
      const tw = lf.twist * u
      const lat = Lt.clone().multiplyScalar(Math.cos(tw)).addScaledVector(nUp, Math.sin(tw))
      const nn = Lt.clone().multiplyScalar(-Math.sin(tw)).addScaledVector(nUp, Math.cos(tw)).normalize()
      const w = lf.W * leafShape(u) * (pose === 0 ? 0.42 : 1)
      const pt = base
        .clone()
        .addScaledVector(D, x)
        .addScaledVector(up, y)
        .addScaledVector(lat, v * w)
        .addScaledVector(nn, lf.fold[pose] * Math.abs(v) * w * 0.78)
      return { pt, nn }
    }

    const hinge = evalLeaf(0, 0, 1).pt
    const cnt = Math.round((1350 - li * 220) * density)
    for (let c = 0; c < cnt; c++) {
      let u
      let v
      let isEdge = false
      let isRib = false
      if (c % 7 === 0) {
        u = 0.03 + rnd() * 0.95
        v = (rnd() < 0.5 ? -1 : 1) * (0.96 + rnd() * 0.04)
        isEdge = true
      } else if (c % 11 === 0) {
        u = 0.02 + rnd() * 0.95
        v = (rnd() - 0.5) * 0.05
        isRib = true
      } else {
        u = Math.pow(rnd(), 0.88)
        v = rnd() * 2 - 1
      }
      const s0 = evalLeaf(u, v, 0)
      const s1 = evalLeaf(u, v, 1)
      const tone = isEdge ? 0.96 : isRib ? 0.86 : 0.3 + 0.55 * Math.abs(v) + (rnd() - 0.5) * 0.12
      const col = lerpStops(PAL.leaf, tone)
      pushParticle({
        p0: s0.pt,
        p1: s1.pt,
        n0: s0.nn,
        n1: s1.nn,
        hinge,
        color: col,
        comp: COMP.LEAF,
        delay: clamp(li * 0.14 + u * 0.52 + Math.abs(v) * 0.15 + rnd() * 0.08, 0, 1),
        open: li * 0.2,
        sway: swayAt(hinge),
        size: isEdge ? 1.28 : isRib ? 1.15 : 0.92,
      })
    }
  })

  /* ---------------- 3. Shared Petal & Sepal Surface Evaluator ---------------- */
  const petalShape = (u) => {
    const x = 2 * Math.pow(clamp(u, 0, 1), 1.3) - 1
    return Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x), 2.4)))
  }
  const sepalShape = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.55))), 1.1)

  function makePetalGuide(P) {
    const N = 48
    const er = v3(Math.cos(P.theta), 0, Math.sin(P.theta))
    const cl = [0, 1].map((pose) => {
      const phi = P.phi[pose] * DEG
      const bend = P.bend[pose] * DEG
      const arr = []
      let rho = 0
      let y = 0
      for (let k = 0; k <= N; k++) {
        const a = phi + bend * Math.pow(k / N, 1.5)
        arr.push([rho, y, a])
        rho += (Math.sin(a) * P.L) / N
        y += (Math.cos(a) * P.L) / N
      }
      return arr
    })
    const up = v3(0, 1, 0)
    return (u, v, pose) => {
      const f = clamp(u, 0, 1) * N
      const k = Math.min(N - 1, Math.floor(f))
      const q = f - k
      const A = cl[pose][k]
      const B = cl[pose][k + 1]
      const rho = P.r0 + A[0] + (B[0] - A[0]) * q
      const y = A[1] + (B[1] - A[1]) * q
      const a = A[2] + (B[2] - A[2]) * q
      const w = P.W * P.shape(u)
      const s = v * w
      const Rw = Math.max(rho, 0.1) / Math.max(P.wrap[pose], 0.05)
      const al = clamp(s / Rw, -2.6, 2.6)
      const c = er.clone().multiplyScalar(rho - Rw)
      const ea = v3(Math.cos(P.theta + al), 0, Math.sin(P.theta + al))
      const nin = ea.clone().multiplyScalar(-Math.cos(a)).addScaledVector(up, Math.sin(a)).normalize()
      const cup = P.cup[pose] * w * v * v * (0.4 + 0.6 * u)
      const roll = P.roll[pose] * w * (smooth(u, 0.45, 1) * Math.pow(Math.abs(v), 2.5) + 0.45 * smooth(u, 0.8, 1))
      const ruffle = 0.048 * P.W * Math.sin(u * 11 + v * 4 + P.seed) * v * v * u
      const worldPt = toWorld(
        c.addScaledVector(ea, Rw).addScaledVector(up, y + P.lift).addScaledVector(nin, cup - roll + ruffle)
      )
      const worldNrm = nin.clone().applyQuaternion(headQ).normalize()
      return { pt: worldPt, nn: worldNrm }
    }
  }

  const TINTS = [
    new THREE.Color('#d46a7e'), // warm rose
    new THREE.Color('#eca195'), // rose-gold copper
    new THREE.Color('#f7d4aa'), // champagne gold
    new THREE.Color('#fbe4d8'), // blush pearl
  ]

  function populatePetal(P, comp, palette, k, dBase, openDelay, count) {
    const evalP = makePetalGuide(P)
    const hinge = evalP(0, 0, 1).pt
    const tint = TINTS[Math.floor(rnd() * TINTS.length)]
    const tintAmt = comp === COMP.PETAL ? 0.14 + rnd() * 0.22 : 0

    for (let i = 0; i < count; i++) {
      let u
      let v
      let isRim = false
      let isVein = false

      if (i % 5 === 0) {
        // Luminous champagne-gold rim particles tracing every petal silhouette
        isRim = true
        if (rnd() < 0.36) {
          u = 0.93 + rnd() * 0.07
          v = rnd() * 2 - 1
        } else {
          u = 0.06 + rnd() * 0.94
          v = (rnd() < 0.5 ? -1 : 1) * (0.95 + rnd() * 0.05)
        }
      } else if (i % 8 === 0) {
        // Delicate glowing petal vein filaments
        isVein = true
        const veinIdx = ((i / 8) | 0) % 7
        const vCenter = -0.75 + (veinIdx / 6) * 1.5
        u = 0.04 + rnd() * 0.94
        v = clamp(vCenter + (rnd() - 0.5) * 0.04, -0.98, 0.98)
      } else {
        u = 0.03 + Math.pow(rnd(), 0.82) * 0.96
        v = rnd() * 2 - 1
      }

      const s0 = evalP(u, v, 0)
      const s1 = evalP(u, v, 1)

      let col
      if (isRim && comp === COMP.PETAL) {
        col = lerpStops(PAL.rim, 0.25 + 0.75 * u + (rnd() - 0.5) * 0.15).lerp(tint, tintAmt * 0.4)
      } else {
        const tone = 0.08 + u * 0.78 + Math.abs(v) * 0.1 + (rnd() - 0.5) * 0.1
        col = lerpStops(palette, tone).lerp(tint, tintAmt)
        if (isVein) col.lerp(new THREE.Color('#fce2c4'), 0.28)
      }

      pushParticle({
        p0: s0.pt,
        p1: s1.pt,
        n0: s0.nn,
        n1: s1.nn,
        hinge,
        color: col,
        comp,
        delay: clamp(dBase + u * 0.07 + rnd() * 0.05, 0, 1),
        open: openDelay,
        sway: 1,
        size: isRim ? 1.38 : isVein ? 1.12 : 0.9 + 0.25 * u,
      })
    }
  }

  /* ---------------- 4. Five Sepals ---------------- */
  for (let i = 0; i < 5; i++) {
    populatePetal(
      {
        theta: (i / 5) * Math.PI * 2 + 0.3,
        r0: 0.34,
        L: 1.05 + rnd() * 0.18,
        W: 0.29,
        lift: -0.12,
        seed: rnd() * 6,
        shape: sepalShape,
        phi: [12, 116 + rnd() * 10],
        bend: [-14, 26],
        wrap: [0.9, 0.2],
        cup: [0.6, 0.3],
        roll: [0, 0],
      },
      COMP.SEPAL,
      PAL.sepal,
      0.5,
      0.14 + rnd() * 0.06,
      rnd() * 0.04,
      Math.round(230 * density)
    )
  }

  /* ---------------- 5. 68 Phyllotaxis Rose-Gold Petals ---------------- */
  const NP = 68
  for (let i = 0; i < NP; i++) {
    const k = i / (NP - 1)
    const j = () => rnd() - 0.5
    const areaWeight = 0.42 + 0.95 * Math.pow(k, 0.85)
    const cnt = Math.round(350 * areaWeight * density)
    populatePetal(
      {
        theta: i * GOLDEN + j() * 0.14,
        r0: 0.25 + 0.34 * k,
        L: (0.5 + 1.88 * Math.pow(k, 0.75)) * (0.93 + rnd() * 0.14),
        W: (0.34 + 0.96 * Math.pow(k, 0.62)) * (0.91 + rnd() * 0.18),
        lift: 0.16 * (1 - k) - 0.04,
        seed: rnd() * 6,
        shape: petalShape,
        phi: [3 + 16 * k, 5 + 99 * Math.pow(k, 1.3) + j() * 9],
        bend: [-(8 + 56 * Math.pow(k, 1.2)), -14 + 52 * k + j() * 8],
        wrap: [1.0, Math.max(0.12, 0.95 - 0.8 * k)],
        cup: [1.0, 0.95 - 0.5 * k],
        roll: [0, 0.42 * k],
      },
      COMP.PETAL,
      k < 0.32 ? PAL.innerPetal : PAL.petal,
      k,
      (1 - k) * 0.66,
      clamp((1 - k) * 0.72 + rnd() * 0.05, 0, 1),
      cnt
    )
  }

  /* ---------------- 6. Golden Spiral Heart ---------------- */
  const centerCount = Math.round(1450 * density)
  for (let i = 0; i < centerCount; i++) {
    const t = Math.pow(rnd(), 0.72)
    const r = 0.29 * t
    const ang = i * GOLDEN + t * 5.2
    const dome = 0.18 * Math.pow(Math.max(0, 1 - t * t), 0.7)
    const pt = toWorld(v3(r * Math.cos(ang), 0.09 + dome, r * Math.sin(ang)))
    const nrm = v3(Math.cos(ang) * 0.35, 1, Math.sin(ang) * 0.35).normalize().applyQuaternion(headQ)
    const col = lerpStops(PAL.centre, t * 0.9 + (rnd() - 0.5) * 0.12)
    pushParticle({
      p0: pt,
      p1: pt,
      n0: nrm,
      n1: nrm,
      hinge: pt,
      color: col,
      comp: COMP.CENTRE,
      delay: clamp(0.9 - t * 0.16 + rnd() * 0.04, 0, 1),
      sway: 1,
      size: 1.15 + (1 - t) * 0.45,
    })
  }

  /* ---------------- Pack into TypedArrays for GPU ---------------- */
  const n = recs.length
  const A = (k) => new Float32Array(n * k)
  const attributes = {
    position: A(3), // iPos1 (full bloom reference)
    aPos0: A(3),
    aNrm0: A(3),
    aNrm1: A(3),
    aHinge: A(3),
    aFrom: A(4),
    aColor: A(4),
    aMeta: A(4), // [comp, open, sway, size]
  }

  recs.forEach((w, i) => {
    w.p1.toArray(attributes.position, i * 3)
    w.p0.toArray(attributes.aPos0, i * 3)
    w.n0.toArray(attributes.aNrm0, i * 3)
    w.n1.toArray(attributes.aNrm1, i * 3)
    w.hinge.toArray(attributes.aHinge, i * 3)

    // Particles spiral down from the night sky (seeding from the 2027 constellation!)
    const a = rnd() * Math.PI * 2
    const rad = 1.1 + rnd() * 2.9
    const liftY = 1.4 + rnd() * 3.6
    attributes.aFrom.set([Math.cos(a) * rad, liftY, Math.sin(a) * rad, w.delay], i * 4)
    attributes.aColor.set([w.color.r, w.color.g, w.color.b, rnd()], i * 4)
    attributes.aMeta.set([w.comp, w.open, w.sway, w.size], i * 4)
  })

  return { count: n, attributes, headBase }
}
