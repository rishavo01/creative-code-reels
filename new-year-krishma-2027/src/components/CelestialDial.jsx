import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * 3D Champagne-Gold Celestial Timepiece floating in the midnight sky during Acts 1–3,
 * inspired by an antique golden midnight clock surrounded by cascading starlight.
 * Its hands reflect real Nepal Standard Time; when midnight strikes (uDial -> 0),
 * its particles spiral inward and ascend into the first firework burst.
 */
export default function CelestialDial({ uniforms, clockRef, isMobile }) {
  const groupRef = useRef()
  const hourHandRef = useRef()
  const minHandRef = useRef()
  const secHandRef = useRef()

  const ringCount = isMobile ? 1600 : 2500

  const [geo, mat] = useMemo(() => {
    const pos = new Float32Array(ringCount * 3)
    const meta = new Float32Array(ringCount * 3) // [seed, size, kind]
    let idx = 0
    const put = (x, y, z, sz, kind) => {
      if (idx >= ringCount) return
      pos.set([x, y, z], idx * 3)
      meta.set([Math.random(), sz, kind], idx * 3)
      idx++
    }

    // Outer & inner brushed-gold bezel particle rings
    const rings = [
      { r: 2.15, n: Math.round(ringCount * 0.34), sz: 1.5 },
      { r: 1.98, n: Math.round(ringCount * 0.22), sz: 1.15 },
      { r: 1.28, n: Math.round(ringCount * 0.16), sz: 1.05 },
    ]
    for (const rg of rings) {
      for (let i = 0; i < rg.n; i++) {
        const a = (i / rg.n) * Math.PI * 2 + (Math.random() - 0.5) * 0.015
        const rr = rg.r + (Math.random() - 0.5) * 0.035
        put(Math.cos(a) * rr, Math.sin(a) * rr, (Math.random() - 0.5) * 0.04, rg.sz, 0)
      }
    }

    // Crown loop at the top of the pocket timepiece (12 o'clock)
    const crownN = Math.round(ringCount * 0.08)
    for (let i = 0; i < crownN; i++) {
      const a = (i / crownN) * Math.PI * 2
      put(Math.cos(a) * 0.34, 2.48 + Math.sin(a) * 0.34, 0, 1.35, 0)
    }

    // 12 hour markers + 60 minute ticks
    for (let m = 0; m < 60; m++) {
      const a = (m / 60) * Math.PI * 2
      const isHour = m % 5 === 0
      const isTwelve = m === 15 // +Y is pi/2 (index 15)
      const steps = isHour ? 7 : 2
      for (let s = 0; s < steps; s++) {
        const r0 = isHour ? 1.62 : 1.82
        const r1 = 1.92
        const rr = r0 + (r1 - r0) * (s / Math.max(1, steps - 1))
        put(Math.cos(a) * rr, Math.sin(a) * rr, 0.02, isTwelve ? 2.8 : isHour ? 2.1 : 1.2, 1)
      }
    }

    // Cascading stardust waterfall beside & beneath the timepiece
    while (idx < ringCount) {
      const x = -2.2 + Math.random() * 1.65
      const y = -3.4 + Math.random() * 5.8
      const z = (Math.random() - 0.5) * 0.9
      put(x, y, z, 1.2 + Math.random() * 2.1, 2)
    }

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aMeta', new THREE.BufferAttribute(meta, 3))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uDial: uniforms.uDial,
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aMeta;
        uniform float uTime, uDial, uPx;
        varying float vA;
        varying float vSeed;
        void main() {
          if (uDial < 0.004) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vA = 0.0;
            return;
          }
          float seed = aMeta.x;
          float sz = aMeta.y;
          float kind = aMeta.z;
          vec3 p = position;

          if (kind > 1.5) {
            // Gently cascading golden sparks beside the timepiece
            float span = 5.8;
            p.y = -3.4 + mod(p.y + 3.4 - uTime * (0.28 + seed * 0.35), span);
            p.x += sin(uTime * 0.8 + seed * 15.0) * 0.14;
          }

          // Implode & launch upward when uDial transitions from 1 -> 0
          float collapse = 1.0 - smoothstep(0.0, 1.0, uDial);
          float spin = collapse * (3.2 + seed * 2.0);
          float cs = cos(spin), sn = sin(spin);
          vec2 xy = mat2(cs, -sn, sn, cs) * p.xy * mix(1.0, 0.04, pow(collapse, 1.3));
          p.xy = xy;
          p.y += pow(collapse, 2.2) * 3.8;

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float tw = 0.62 + 0.38 * sin(uTime * (1.8 + seed * 2.5) + seed * 40.0);
          vA = uDial * tw * (kind > 1.5 ? smoothstep(-3.4, -1.8, p.y) * smoothstep(2.4, 0.8, p.y) * 0.85 : 0.92);
          vSeed = seed;
          gl_PointSize = sz * uPx * (9.5 / max(1.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5 || vA < 0.005) discard;
          float core = pow(smoothstep(0.5, 0.0, d), 1.9);
          vec3 gold = vec3(1.0, 0.87, 0.60);
          vec3 rose = vec3(0.98, 0.73, 0.68);
          vec3 c = mix(gold, rose, vSeed * 0.4);
          gl_FragColor = vec4(c * core * vA, 1.0);
        }
      `,
    })
    return [g, m]
  }, [ringCount, uniforms])

  const handMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fbe0a8',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    []
  )

  useFrame(() => {
    const g = groupRef.current
    if (!g) return
    const vis = uniforms.uDial.value
    g.visible = vis > 0.01
    if (!g.visible) return

    const t = uniforms.uTime.value
    g.rotation.y = Math.sin(t * 0.32) * 0.14
    g.position.y = 3.65 + Math.sin(t * 0.55) * 0.09
    handMat.opacity = Math.pow(vis, 1.5) * 0.88

    const clk = clockRef?.current
    if (clk && hourHandRef.current && minHandRef.current && secHandRef.current) {
      const secAngle = -(clk.nptSeconds / 60) * Math.PI * 2
      const minAngle = -((clk.nptMinutes + clk.nptSeconds / 60) / 60) * Math.PI * 2
      const hrAngle = -(((clk.nptHours % 12) + clk.nptMinutes / 60) / 12) * Math.PI * 2
      secHandRef.current.rotation.z = secAngle
      minHandRef.current.rotation.z = minAngle
      hourHandRef.current.rotation.z = hrAngle
    }
  })

  return (
    <group ref={groupRef} position={[0, 3.65, -2.2]}>
      <points geometry={geo} material={mat} frustumCulled={false} />
      {/* Center pivot jewel */}
      <mesh material={handMat}>
        <circleGeometry args={[0.075, 20]} />
      </mesh>
      {/* Hour Hand */}
      <group ref={hourHandRef}>
        <mesh position={[0, 0.52, 0.03]} material={handMat}>
          <planeGeometry args={[0.055, 1.05]} />
        </mesh>
      </group>
      {/* Minute Hand */}
      <group ref={minHandRef}>
        <mesh position={[0, 0.74, 0.04]} material={handMat}>
          <planeGeometry args={[0.036, 1.48]} />
        </mesh>
      </group>
      {/* Second Hand */}
      <group ref={secHandRef}>
        <mesh position={[0, 0.82, 0.05]} material={handMat}>
          <planeGeometry args={[0.018, 1.68]} />
        </mesh>
      </group>
    </group>
  )
}
