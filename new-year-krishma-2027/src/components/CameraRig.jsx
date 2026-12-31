import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { STEM } from '../utils/roseGoldParticles'

const DEG = Math.PI / 180

/**
 * Smoothly blends between:
 *  - Moonlit sky & timepiece framing during Prelude / Countdown
 *  - Skyward tilt for 3D "2027" & Fireworks
 *  - Swooping stem-follow & elevated Fibonacci spiral view for the Rose-Gold Particle Flower
 *  - Free touch/mouse OrbitControls in the Finale
 */
export default function CameraRig({ cam, uniforms, free }) {
  const { camera, size } = useThree()
  const controlsRef = useRef()
  const targetRef = useRef(new THREE.Vector3(0, 3.2, -1.5))
  const stemCurve = useMemo(() => new THREE.CubicBezierCurve3(STEM.P0, STEM.P1, STEM.P2, STEM.P3), [])
  const tmpBud = useMemo(() => new THREE.Vector3(), [])
  const tmpFixed = useMemo(() => new THREE.Vector3(), [])

  useFrame(() => {
    if (free) return

    stemCurve.getPoint(uniforms.uGrow.value, tmpBud)
    tmpBud.y += 0.35 + (cam.headLift ?? 0.5) * uniforms.uBudScale.value

    tmpFixed.set(0, cam.ty, cam.tz ?? 0)
    targetRef.current.copy(tmpFixed).lerp(tmpBud, cam.follow)

    const aspect = size.width / Math.max(1, size.height)
    // Mobile-first aspect compensation + gentle landscape pull-back so top/bottom UI never overlaps the flower
    const portraitScale = Math.min(1, aspect * 1.04)
    const landscapeScale = aspect > 1.1 ? 1 + Math.min(0.24, (aspect - 1.1) * 0.34) : 1
    const r = (cam.radius / Math.max(0.52, portraitScale)) * landscapeScale
    const az = cam.az * DEG
    const el = cam.el * DEG

    const t = uniforms.uTime.value
    const driftAz = cam.idleDrift * Math.sin(t * 0.24) * 3.5 * DEG
    const driftEl = cam.idleDrift * Math.cos(t * 0.19) * 1.4 * DEG

    camera.position.set(
      targetRef.current.x + r * Math.cos(el + driftEl) * Math.sin(az + driftAz),
      Math.max(0.32, targetRef.current.y + r * Math.sin(el + driftEl)),
      targetRef.current.z + r * Math.cos(el + driftEl) * Math.cos(az + driftAz)
    )
    camera.lookAt(targetRef.current)
  })

  useEffect(() => {
    if (free && controlsRef.current) {
      controlsRef.current.target.copy(targetRef.current)
      controlsRef.current.update()
    }
  }, [free])

  return (
    <OrbitControls
      ref={controlsRef}
      enabled={free}
      enableDamping
      dampingFactor={0.06}
      autoRotate={free}
      autoRotateSpeed={0.38}
      minDistance={3.2}
      maxDistance={32}
      maxPolarAngle={Math.PI / 2 - 0.04}
      enablePan={false}
    />
  )
}
