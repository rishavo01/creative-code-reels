import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import TypographyFlower from './TypographyFlower'
import ReflectiveFloor from './ReflectiveFloor'
import ParticleSystem from './ParticleSystem'
import CameraController from './CameraController'
import { createGrowthTimeline, DURATION } from '../animations/growthTimeline'
import { STEM } from '../utils/petalCoordinates'

function Lighting() {
  // lights for the glossy floor; the sentences carry their own pink key / champagne rim in-shader
  return (
    <>
      <ambientLight intensity={1} color="#ffe6ee" />
      <pointLight position={[3, 8, 5]} intensity={40} distance={30} color="#ffb3c8" />
      <spotLight position={[-6, 10, -4]} angle={0.5} penumbra={1} intensity={60} color="#ffe2b8" />
    </>
  )
}

export default function Experience({ atlas, flower, playId, paused, onTimeline, onTick }) {
  const [free, setFree] = useState(false)
  const freeRef = useRef(false)
  const tlRef = useRef(null)

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 }, uGrow: { value: 0 }, uAssemble: { value: 0 }, uBudScale: { value: 0.16 },
      uBloom: { value: 0 }, uLeaf: { value: 0 }, uLeafOpen: { value: 0 }, uSway: { value: 0 }, uDust: { value: 0 },
      uPulse: { value: 0 },
      uB0: { value: STEM.P0 }, uB1: { value: STEM.P1 }, uB2: { value: STEM.P2 }, uB3: { value: STEM.P3 },
      uHeadBase: { value: flower.headBase },
    }),
    [flower]
  )
  const cam = useMemo(() => ({}), [])

  useLayoutEffect(() => {
    freeRef.current = false
    setFree(false)
    const tl = createGrowthTimeline(uniforms, cam, {
      onComplete: () => {
        freeRef.current = true
        setFree(true)
      },
    })
    tlRef.current = tl
    onTimeline?.(tl)

    // dev helpers: ?seek=12 jumps into the growth, &pause freezes it there
    const q = new URLSearchParams(window.location.search)
    const seek = Number(q.get('seek'))
    if (seek && playId === 0) {
      tl.seek(seek, false)
      if (seek >= DURATION - 0.02) {
        freeRef.current = true
        setFree(true)
      }
    }
    if ((q.has('pause') && playId === 0) || paused) {
      tl.pause()
    }

    onTick?.(tl.time(), freeRef.current)

    return () => {
      onTimeline?.(null)
      tlRef.current = null
      tl.kill()
    }
  }, [uniforms, cam, playId, onTimeline, onTick])

  useEffect(() => {
    const tl = tlRef.current
    if (!tl) return
    if (paused) tl.pause()
    else if (tl.progress() < 1) tl.play()
  }, [paused])

  useFrame((_, dt) => {
    uniforms.uTime.value += Math.min(dt, 0.05)
    const tl = tlRef.current
    if (!tl) return
    const t = tl.time()
    const atEnd = t >= DURATION - 0.02
    if (atEnd !== freeRef.current) {
      freeRef.current = atEnd
      setFree(atEnd)
    }
    onTick?.(t, atEnd)
  })

  return (
    <>
      <color attach="background" args={['#070306']} />
      <fogExp2 attach="fog" args={['#070306', 0.03]} />
      <Lighting />
      <TypographyFlower atlas={atlas} flower={flower} uniforms={uniforms} />
      <ParticleSystem uniforms={uniforms} />
      <ReflectiveFloor />
      <CameraController cam={cam} uniforms={uniforms} free={free} />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.86} luminanceSmoothing={0.2} intensity={0.35} radius={0.6} />
        <Vignette eskil={false} offset={0.3} darkness={0.6} />
      </EffectComposer>
    </>
  )
}
