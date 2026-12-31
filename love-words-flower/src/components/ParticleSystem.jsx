import { useMemo } from 'react'
import * as THREE from 'three'

/**
 * Dual-layer magical atmosphere:
 *  - Inner golden-rose firefly embers spiraling upward around the flower
 *  - Soft champagne & blush bokeh starlight drifting in the dark studio space
 */
export default function ParticleSystem({ uniforms, count = 1350 }) {
  const [geometry, material] = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const meta = new Float32Array(count * 3) // [seed, kind (0=vortex ember, 1=ambient bokeh), radius]
    for (let i = 0; i < count; i++) {
      const isEmber = i < count * 0.42
      const a = Math.random() * Math.PI * 2
      const r = isEmber ? 0.65 + Math.pow(Math.random(), 0.85) * 4.2 : 3.0 + Math.pow(Math.random(), 0.7) * 16.5
      const y = Math.random() * (isEmber ? 10.5 : 14.0)
      pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3)
      meta.set([Math.random(), isEmber ? 0 : 1, r], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aMeta', new THREE.BufferAttribute(meta, 3))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uDust: uniforms.uDust,
        uBloom: uniforms.uBloom,
        uPx: { value: Math.min(window.devicePixelRatio, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aMeta;
        uniform float uTime, uDust, uBloom, uPx;
        varying float vA;
        varying float vSeed;
        varying float vKind;

        void main() {
          float seed = aMeta.x;
          float kind = aMeta.y;
          float baseR = aMeta.z;
          vec3 p = position;

          if (kind < 0.5) {
            // Inner swirling rose-gold embers spiraling around the rising bloom
            float hSpan = 10.5;
            p.y = mod(p.y + uTime * (0.16 + seed * 0.22), hSpan);
            float ang = atan(position.z, position.x) + uTime * (0.28 + seed * 0.24) + p.y * 0.25;
            float rad = baseR * (0.72 + 0.35 * uBloom) + sin(uTime * 0.7 + seed * 20.0) * 0.22;
            p.x = cos(ang) * rad;
            p.z = sin(ang) * rad;
          } else {
            // Outer floating bokeh motes
            p.y = mod(p.y + uTime * (0.045 + seed * 0.075), 14.0);
            p.x += sin(uTime * 0.22 + seed * 40.0) * 0.48;
            p.z += cos(uTime * 0.18 + seed * 23.0) * 0.48;
          }

          vec4 mv = viewMatrix * vec4(p, 1.0);
          float sizeBase = kind < 0.5 ? (1.8 + seed * 3.1) : (1.4 + seed * 3.6);
          gl_PointSize = sizeBase * uPx * (10.0 / max(1.5, -mv.z));

          float twinkle = pow(0.5 + 0.5 * sin(uTime * (1.1 + seed * 1.6) + seed * 60.0), 2.0);
          float fadeEnds = smoothstep(0.0, 1.1, p.y) * smoothstep(13.8, 9.5, p.y);
          vA = uDust * (0.22 + 0.78 * twinkle) * fadeEnds * (kind < 0.5 ? (0.45 + 0.55 * uBloom) : 0.85);
          vSeed = seed;
          vKind = kind;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vA;
        varying float vSeed;
        varying float vKind;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          float hot = pow(smoothstep(0.32, 0.0, d), 2.2);
          vec3 rose = vec3(1.0, 0.64, 0.78);
          vec3 gold = vec3(1.0, 0.87, 0.64);
          vec3 c = mix(rose, gold, vKind < 0.5 ? (0.35 + 0.65 * vSeed) : vSeed);
          float alpha = (core * 0.48 + hot * 0.52) * vA;
          gl_FragColor = vec4(c * alpha, 1.0);
        }`,
    })
    return [g, m]
  }, [count, uniforms])
  return <points geometry={geometry} material={material} frustumCulled={false} />
}
