import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import MidnightSky from './MidnightSky'
import MidnightFloor from './MidnightFloor'
import CelestialDial from './CelestialDial'
import Fireworks2027 from './Fireworks2027'
import RoseGoldFlower from './RoseGoldFlower'
import CameraRig from './CameraRig'
import { STEM } from '../utils/roseGoldParticles'
import { createCelebrationTimeline, resetPreludeState } from '../animations/celebrationTimeline'

export default function NewYearExperience({
  flower,
  isMobile,
  celebrating,
  replayKey,
  clockRef,
  tapBurstId,
  onStageChange,
  onProgress,
}) {
  const [free, setFree] = useState(false)
  const tlRef = useRef(null)

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCelTime: { value: -1 },
      uDial: { value: 1 },
      uSkyFlash: { value: 0 },
      uYearIn: { value: 0 },
      uYearOut: { value: 0 },
      uFlowerVis: { value: 0 },
      uGrow: { value: 0.06 },
      uAssemble: { value: 0 },
      uBudScale: { value: 0.16 },
      uBloom: { value: 0 },
      uLeaf: { value: 0 },
      uLeafOpen: { value: 0 },
      uSway: { value: 0 },
      uPulse: { value: 0 },
      uB0: { value: STEM.P0 },
      uB1: { value: STEM.P1 },
      uB2: { value: STEM.P2 },
      uB3: { value: STEM.P3 },
      uHeadBase: { value: flower.headBase },
    }),
    [flower]
  )

  const extraBurstUniforms = useMemo(
    () => ({
      uTapOrigin: { value: new THREE.Vector3(0, 6.8, -5.0) },
      uTapStart: { value: -10 },
    }),
    []
  )

  const cam = useMemo(() => ({}), [])

  useEffect(() => {
    if (tlRef.current) {
      tlRef.current.kill()
      tlRef.current = null
    }
    setFree(false)

    if (!celebrating) {
      resetPreludeState(uniforms, cam)
      return
    }

    const tl = createCelebrationTimeline(uniforms, cam, {
      onStage: (st) => onStageChange?.(st),
      onComplete: () => {
        setFree(true)
        onStageChange?.('finale')
      },
    })
    tlRef.current = tl
    return () => {
      tl.kill()
      tlRef.current = null
    }
  }, [celebrating, replayKey, uniforms, cam, onStageChange])

  // Launch a celebratory sky firework whenever user taps during finale
  useEffect(() => {
    if (!tapBurstId) return
    const rx = (Math.random() - 0.5) * 7.2
    const ry = 5.8 + Math.random() * 2.8
    const rz = -5.5 - Math.random() * 3.5
    extraBurstUniforms.uTapOrigin.value.set(rx, ry, rz)
    extraBurstUniforms.uTapStart.value = uniforms.uTime.value
  }, [tapBurstId, extraBurstUniforms, uniforms])

  useFrame((_, dt) => {
    uniforms.uTime.value += Math.min(dt, 0.05)
    if (tlRef.current) {
      onProgress?.(Math.min(1, tlRef.current.time() / 25.5))
    }
  })

  return (
    <>
      <color attach="background" args={['#040a18']} />
      <fogExp2 attach="fog" args={['#040a18', 0.018]} />

      {/* Lights illuminating the glossy midnight floor */}
      <ambientLight intensity={0.85} color="#dce8ff" />
      <pointLight position={[3, 8, 5]} intensity={36} distance={34} color="#f8d29c" />
      <spotLight position={[-6, 11, -4]} angle={0.55} penumbra={1} intensity={52} color="#f2a9a2" />

      <MidnightSky uniforms={uniforms} isMobile={isMobile} />
      <CelestialDial uniforms={uniforms} clockRef={clockRef} isMobile={isMobile} />
      <Fireworks2027 uniforms={uniforms} extraBurstUniforms={extraBurstUniforms} isMobile={isMobile} />
      <RoseGoldFlower flower={flower} uniforms={uniforms} />
      <MidnightFloor isMobile={isMobile} />
      <CameraRig cam={cam} uniforms={uniforms} free={free} />

      {/* multisampling=0 on mobile prevents iOS Safari WebGL2 MSAA framebuffer spikes */}
      <EffectComposer multisampling={isMobile ? 0 : 4}>
        <Bloom mipmapBlur luminanceThreshold={0.78} luminanceSmoothing={0.24} intensity={0.48} radius={0.62} />
        <Vignette eskil={false} offset={0.28} darkness={0.56} />
      </EffectComposer>
    </>
  )
}
