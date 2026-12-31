import { useMemo } from 'react'
import * as THREE from 'three'
import { MeshReflectorMaterial } from '@react-three/drei'

function useRippleTexture() {
  return useMemo(() => {
    const s = 128
    const c = document.createElement('canvas')
    c.width = c.height = s
    const g = c.getContext('2d')
    const img = g.createImageData(s, s)
    for (let i = 0; i < s * s; i++) {
      const v = 112 + Math.random() * 36
      img.data.set([v, v, v, 255], i * 4)
    }
    g.putImageData(img, 0, 0)
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(7, 7)
    return t
  }, [])
}

function useGlowDiscTexture() {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    grd.addColorStop(0, 'rgba(3, 7, 18, 0.88)')
    grd.addColorStop(0.42, 'rgba(4, 9, 22, 0.44)')
    grd.addColorStop(1, 'rgba(4, 9, 22, 0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 256, 256)
    return new THREE.CanvasTexture(c)
  }, [])
}

/**
 * Glossy midnight-sapphire reflective floor mirroring the golden timepiece,
 * 3D fireworks, "2027" constellation, and rose-gold particle flower.
 */
export default function MidnightFloor({ isMobile }) {
  const noise = useRippleTexture()
  const shadow = useGlowDiscTexture()

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={0}>
        <planeGeometry args={[320, 320]} />
        <MeshReflectorMaterial
          resolution={isMobile ? 512 : 1024}
          blur={isMobile ? [120, 32] : [180, 44]}
          mixBlur={0.28}
          mixStrength={56}
          mixContrast={1.06}
          mirror={0.95}
          depthScale={0.38}
          minDepthThreshold={0.35}
          maxDepthThreshold={1.65}
          distortion={0.055}
          distortionMap={noise}
          color="#0b1324"
          metalness={0.05}
          roughness={0.74}
        />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, 0]} renderOrder={0}>
        <planeGeometry args={[2.0, 2.0]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.003, 0.1]} renderOrder={0}>
        <planeGeometry args={[7.5, 7.5]} />
        <meshBasicMaterial map={shadow} transparent opacity={0.45} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}
