import { useMemo } from 'react'
import * as THREE from 'three'

/**
 * Deep midnight sapphire sky dome with subtle moonlit crescent & horizon warmth,
 * 4-point twinkling starfield, shooting stars, and floating champagne/rose-gold dust.
 */
export default function MidnightSky({ uniforms, isMobile }) {
  const starCount = isMobile ? 1200 : 1900
  const dustCount = isMobile ? 680 : 1150

  // 1) Celestial Sky Dome Shader (midnight indigo -> royal sapphire -> warm champagne mist at horizon + moon glow)
  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: uniforms.uTime,
          uSkyFlash: uniforms.uSkyFlash,
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime, uSkyFlash;
          varying vec3 vWorld;
          void main() {
            vec3 d = normalize(vWorld);
            float h = clamp(d.y, -0.1, 1.0);

            // Linear-space midnight sapphire palette matching Three.js #040a18 fog at y=0 (seamless horizon!)
            vec3 fogCol  = vec3(0.0012, 0.0030, 0.0092);   // exact #040a18 in linear sRGB
            vec3 lowSky  = vec3(0.0032, 0.0095, 0.0285);   // deep royal midnight sapphire
            vec3 midSky  = vec3(0.0018, 0.0055, 0.0180);   // dark celestial navy
            vec3 zenith  = vec3(0.0006, 0.0016, 0.0062);   // velvet obsidian-indigo zenith
            vec3 goldMist = vec3(0.022, 0.012, 0.007);     // subtle warm champagne horizon glow

            vec3 col = mix(fogCol, lowSky, smoothstep(0.0, 0.14, h));
            col = mix(col, midSky, smoothstep(0.14, 0.42, h));
            col = mix(col, zenith, smoothstep(0.38, 0.90, h));

            // Soft golden-champagne horizon glow that fades cleanly to 0 at h=0 so no seam ever appears
            float hBand = smoothstep(0.0, 0.07, h) * exp(-max(0.0, h - 0.05) * 9.5);
            col += goldMist * hBand * 0.55;

            // Subtle crescent moon & soft lunar halo high in the midnight sky
            vec3 moonDir = normalize(vec3(-0.38, 0.46, -0.80));
            float mDot = max(0.0, dot(d, moonDir));
            float halo = pow(mDot, 26.0) * 0.018 + pow(mDot, 180.0) * 0.055;
            col += vec3(0.35, 0.52, 0.95) * halo;

            // Crisp golden crescent disc
            float ang = acos(clamp(dot(d, moonDir), -1.0, 1.0));
            vec3 shadowDir = normalize(moonDir + vec3(-0.011, 0.006, 0.0));
            float angShadow = acos(clamp(dot(d, shadowDir), -1.0, 1.0));
            float disc = smoothstep(0.017, 0.0155, ang);
            float cut = smoothstep(0.0158, 0.0142, angShadow);
            float crescent = clamp(disc - cut, 0.0, 1.0);
            col = mix(col, vec3(0.95, 0.78, 0.44), crescent * 0.92);

            // Subtle sky illumination when fireworks burst
            col += vec3(0.032, 0.019, 0.012) * uSkyFlash * smoothstep(0.0, 0.12, h) * smoothstep(0.85, 0.12, h);

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [uniforms]
  )

  // 2) Twinkling Starfield with 4-point celestial diffraction stars
  const [starGeo, starMat] = useMemo(() => {
    const pos = new Float32Array(starCount * 3)
    const attr = new Float32Array(starCount * 3) // [seed, size, tint]
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2
      const u = Math.pow(Math.random(), 0.78) // bias slightly toward horizon-mid sky
      const el = 0.03 + u * (Math.PI * 0.47)
      const r = 78 + Math.random() * 24
      pos.set(
        [r * Math.cos(el) * Math.cos(theta), r * Math.sin(el), r * Math.cos(el) * Math.sin(theta)],
        i * 3
      )
      const bright = Math.random() > 0.88 ? 1.8 + Math.random() * 1.8 : 0.65 + Math.random() * 1.05
      attr.set([Math.random(), bright, Math.random()], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aStar', new THREE.BufferAttribute(attr, 3))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aStar;
        uniform float uTime, uPx;
        varying float vAlpha;
        varying float vTint;
        varying float vHero;
        void main() {
          float seed = aStar.x;
          float sz = aStar.y;
          vTint = aStar.z;
          vHero = step(2.1, sz);
          vec4 mv = viewMatrix * vec4(position, 1.0);
          float tw = 0.55 + 0.45 * sin(uTime * (1.2 + seed * 3.4) + seed * 62.8);
          vAlpha = (0.35 + 0.65 * pow(tw, 1.8));
          gl_PointSize = sz * (vHero > 0.5 ? 6.5 : 2.6) * uPx;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vTint;
        varying float vHero;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float core = pow(smoothstep(0.5, 0.0, d), vHero > 0.5 ? 2.6 : 1.7);
          float spikes = 0.0;
          if (vHero > 0.5) {
            float sx = exp(-abs(uv.y) * 34.0) * smoothstep(0.5, 0.0, abs(uv.x));
            float sy = exp(-abs(uv.x) * 34.0) * smoothstep(0.5, 0.0, abs(uv.y));
            spikes = (sx + sy) * 0.65;
          }
          vec3 ice = vec3(0.84, 0.91, 1.0);
          vec3 gold = vec3(1.0, 0.89, 0.70);
          vec3 rose = vec3(1.0, 0.78, 0.76);
          vec3 c = vTint < 0.55 ? mix(ice, gold, vTint / 0.55) : mix(gold, rose, (vTint - 0.55) / 0.45);
          float a = clamp(core + spikes, 0.0, 1.0) * vAlpha;
          gl_FragColor = vec4(c * a, 1.0);
        }
      `,
    })
    return [g, m]
  }, [starCount, uniforms])

  // 3) Floating Champagne & Rose-Gold Dust Particles in 3D Studio Space
  const [dustGeo, dustMat] = useMemo(() => {
    const pos = new Float32Array(dustCount * 3)
    const meta = new Float32Array(dustCount * 3)
    for (let i = 0; i < dustCount; i++) {
      const inner = i < dustCount * 0.45
      const a = Math.random() * Math.PI * 2
      const r = inner ? 0.8 + Math.pow(Math.random(), 0.85) * 5.2 : 3.5 + Math.pow(Math.random(), 0.75) * 18.0
      const y = Math.random() * 14.5
      pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3)
      meta.set([Math.random(), inner ? 0 : 1, r], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aMeta', new THREE.BufferAttribute(meta, 3))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uFlowerVis: uniforms.uFlowerVis,
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aMeta;
        uniform float uTime, uFlowerVis, uPx;
        varying float vA;
        varying float vSeed;
        void main() {
          float seed = aMeta.x;
          float kind = aMeta.y;
          float baseR = aMeta.z;
          vec3 p = position;

          if (kind < 0.5) {
            p.y = mod(p.y + uTime * (0.14 + seed * 0.22), 12.5);
            float ang = atan(position.z, position.x) + uTime * (0.20 + seed * 0.18) + p.y * 0.18;
            float rad = baseR + sin(uTime * 0.65 + seed * 18.0) * 0.28;
            p.x = cos(ang) * rad;
            p.z = sin(ang) * rad;
          } else {
            p.y = mod(p.y + uTime * (0.04 + seed * 0.08), 14.5);
            p.x += sin(uTime * 0.24 + seed * 38.0) * 0.55;
            p.z += cos(uTime * 0.19 + seed * 25.0) * 0.55;
          }

          vec4 mv = viewMatrix * vec4(p, 1.0);
          float sz = (1.5 + seed * 3.4) * (kind < 0.5 ? (0.85 + 0.35 * uFlowerVis) : 1.0);
          gl_PointSize = sz * uPx * (10.5 / max(1.6, -mv.z));
          float tw = pow(0.5 + 0.5 * sin(uTime * (0.9 + seed * 1.7) + seed * 50.0), 2.0);
          float edge = smoothstep(0.0, 1.0, p.y) * smoothstep(14.5, 10.0, p.y);
          vA = (0.22 + 0.78 * tw) * edge * 0.82;
          vSeed = seed;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.0, d);
          float core = pow(smoothstep(0.32, 0.0, d), 2.2);
          vec3 champagne = vec3(0.99, 0.86, 0.63);
          vec3 roseGold = vec3(0.96, 0.69, 0.66);
          vec3 c = mix(champagne, roseGold, vSeed * 0.75);
          float a = (soft * 0.45 + core * 0.55) * vA;
          gl_FragColor = vec4(c * a, 1.0);
        }
      `,
    })
    return [g, m]
  }, [dustCount, uniforms])

  return (
    <group>
      <mesh material={skyMat} frustumCulled={false}>
        <sphereGeometry args={[125, 32, 24]} />
      </mesh>
      <points geometry={starGeo} material={starMat} frustumCulled={false} />
      <points geometry={dustGeo} material={dustMat} frustumCulled={false} />
    </group>
  )
}
