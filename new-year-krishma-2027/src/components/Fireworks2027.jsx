import { useMemo } from 'react'
import * as THREE from 'three'
import { buildFireworksBuffers, build2027Particles } from '../utils/fireworksBuilder'

/**
 * Renders:
 *  1) 3D Volumetric Multi-Shell Fireworks with rising mortar comets, air drag, gravity & strobe twinkle
 *  2) Luminous 3D "2027" Particle Constellation that crystallizes from the central burst and later
 *     spirals down as a golden-rose vortex to seed the blooming flower.
 */
export default function Fireworks2027({ uniforms, extraBurstUniforms, isMobile }) {
  // 1) Scheduled 3D Fireworks
  const [fwGeo, fwMat] = useMemo(() => {
    const fw = buildFireworksBuffers({ isMobile })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(fw.attributes.position, 3))
    g.setAttribute('aVel', new THREE.BufferAttribute(fw.attributes.aVel, 3))
    g.setAttribute('aTiming', new THREE.BufferAttribute(fw.attributes.aTiming, 4))
    g.setAttribute('aColor', new THREE.BufferAttribute(fw.attributes.aColor, 4))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        uCelTime: uniforms.uCelTime,
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aVel;
        attribute vec4 aTiming;
        attribute vec4 aColor;
        uniform float uCelTime, uPx;
        varying vec3 vCol;
        varying float vA;

        void main() {
          float tBurst = aTiming.x;
          float dur = aTiming.y;
          float kDrag = aTiming.z;
          float mode = aTiming.w;
          float seed = aColor.w;

          if (mode > 0.9) {
            // Rising mortar comet before burst
            float tStart = tBurst - dur;
            float age = uCelTime - tStart;
            float frac = aVel.y;
            float headP = clamp(age / dur, 0.0, 1.0);
            float trailAge = headP - (1.0 - frac) * 0.24;
            if (age < 0.0 || age > dur || trailAge < 0.0 || trailAge > headP) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              gl_PointSize = 0.0;
              vA = 0.0;
              return;
            }
            float p = clamp(trailAge, 0.0, 1.0);
            float easeY = 1.0 - pow(1.0 - p, 1.65);
            vec3 wp = vec3(
              position.x * p + aVel.x * (1.0 - p) * 0.5,
              mix(0.05, position.y, easeY),
              position.z + aVel.z * (1.0 - p) * 0.5
            );
            vec4 mv = viewMatrix * vec4(wp, 1.0);
            float tailFade = smoothstep(headP - 0.24, headP, trailAge);
            vA = tailFade * 0.9;
            vCol = aColor.rgb;
            gl_PointSize = (1.6 + tailFade * 2.4) * uPx * (12.0 / max(2.0, -mv.z));
            gl_Position = projectionMatrix * mv;
            return;
          }

          // Explosive 3D burst with air drag + gravity
          float dt = uCelTime - tBurst;
          if (dt < 0.0 || dt > dur) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vA = 0.0;
            return;
          }
          float life = dt / dur;
          float reach = (1.0 - exp(-kDrag * dt)) / kDrag;
          vec3 wp = position + aVel * reach;
          wp.y -= 0.5 * 1.45 * dt * dt;
          if (wp.y < 0.02) {
            vA = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            return;
          }

          vec4 mv = viewMatrix * vec4(wp, 1.0);
          float flash = exp(-dt * 4.5);
          float strobe = life > 0.52 ? (0.45 + 0.55 * pow(0.5 + 0.5 * sin(uCelTime * 26.0 + seed * 80.0), 3.0)) : 1.0;
          float fade = pow(1.0 - smoothstep(0.18, 1.0, life), 1.45);
          float trailDim = 1.0 - mode * 0.65;
          vA = fade * strobe * trailDim;
          vCol = mix(aColor.rgb, vec3(1.0, 0.98, 0.92), flash * 0.75);
          float sz = (2.1 + seed * 2.3 + flash * 2.2) * (1.0 - mode * 0.42);
          gl_PointSize = sz * uPx * (13.5 / max(2.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        varying float vA;
        void main() {
          if (vA < 0.004) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.0, d);
          float hot = pow(smoothstep(0.28, 0.0, d), 2.0);
          vec3 c = vCol * (glow * 0.55 + hot * 0.85);
          gl_FragColor = vec4(c * vA, 1.0);
        }
      `,
    })
    return [g, m]
  }, [isMobile, uniforms])

  // 2) Interactive Tap-to-Celebrate Bonus Firework Shell (for finale user taps!)
  const [tapGeo, tapMat] = useMemo(() => {
    const count = isMobile ? 360 : 540
    const vel = new Float32Array(count * 3)
    const col = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1
      const phi = Math.random() * Math.PI * 2
      const s = Math.sqrt(Math.max(0, 1 - u * u))
      const sp = 3.4 + Math.random() * 1.6
      vel.set([s * Math.cos(phi) * sp, u * sp, s * Math.sin(phi) * sp], i * 3)
      const gold = Math.random() > 0.42
      col.set(gold ? [1.0, 0.88, 0.62, Math.random()] : [0.98, 0.72, 0.70, Math.random()], i * 4)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('aVel', new THREE.BufferAttribute(vel, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 4))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uTapOrigin: extraBurstUniforms.uTapOrigin,
        uTapStart: extraBurstUniforms.uTapStart,
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aVel;
        attribute vec4 aColor;
        uniform float uTime, uTapStart, uPx;
        uniform vec3 uTapOrigin;
        varying vec3 vCol;
        varying float vA;
        void main() {
          float dt = uTime - uTapStart;
          float dur = 2.8;
          if (uTapStart < 0.0 || dt < 0.0 || dt > dur) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vA = 0.0;
            return;
          }
          float reach = (1.0 - exp(-1.3 * dt)) / 1.3;
          vec3 wp = uTapOrigin + aVel * reach;
          wp.y -= 0.5 * 1.4 * dt * dt;
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          float life = dt / dur;
          float strobe = 0.55 + 0.45 * sin(uTime * 22.0 + aColor.w * 60.0);
          vA = pow(1.0 - life, 1.5) * strobe;
          vCol = aColor.rgb;
          gl_PointSize = (2.2 + aColor.w * 2.2) * uPx * (13.0 / max(2.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        varying float vA;
        void main() {
          if (vA < 0.004) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float a = pow(smoothstep(0.5, 0.0, d), 1.8) * vA;
          gl_FragColor = vec4(vCol * a, 1.0);
        }
      `,
    })
    return [g, m]
  }, [isMobile, uniforms, extraBurstUniforms])

  // 3) Luminous 3D "2027" Particle Constellation
  const [yearGeo, yearMat] = useMemo(() => {
    const yr = build2027Particles({ isMobile })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(yr.pos, 3))
    g.setAttribute('aScatter', new THREE.BufferAttribute(yr.scatter, 3))
    g.setAttribute('aMeta', new THREE.BufferAttribute(yr.meta, 3))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uYearIn: uniforms.uYearIn,
        uYearOut: uniforms.uYearOut,
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aScatter;
        attribute vec3 aMeta;
        uniform float uTime, uYearIn, uYearOut, uPx;
        varying vec3 vCol;
        varying float vA;

        void main() {
          float seed = aMeta.x;
          float isEdge = aMeta.y;
          float normX = aMeta.z;

          // Staggered crystallization across digits 2-0-2-7
          float enter = smoothstep(0.0, 1.0, clamp((uYearIn * 1.32 - normX * 0.24 - seed * 0.08) / 0.68, 0.0, 1.0));
          float leave = smoothstep(0.0, 1.0, clamp((uYearOut * 1.28 - seed * 0.28) / 0.72, 0.0, 1.0));

          if (enter < 0.002 || leave > 0.998) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vA = 0.0;
            return;
          }

          vec3 burstCenter = vec3(0.0, 5.15, -2.0);
          vec3 startPos = burstCenter + aScatter * 1.85;
          vec3 settled = position;
          // Subtle living shimmer while hovering in the midnight sky
          settled.y += sin(uTime * 1.4 + normX * 6.0 + seed * 4.0) * 0.035;
          settled.z += cos(uTime * 1.1 + seed * 10.0) * 0.03;

          vec3 wp = mix(startPos, settled, 1.0 - pow(1.0 - enter, 3.0));

          // Spiral downward into the flower bud origin [0, 0.7, 0] as uYearOut advances
          if (leave > 0.001) {
            float ang = leave * (4.5 + seed * 2.5);
            float rVortex = (1.0 - leave) * (1.6 + seed * 1.1) + 0.12;
            vec3 seedTarget = vec3(cos(ang) * rVortex, mix(wp.y, 0.75, pow(leave, 1.35)), sin(ang) * rVortex);
            wp = mix(wp, seedTarget, smoothstep(0.0, 1.0, leave));
          }

          vec4 mv = viewMatrix * vec4(wp, 1.0);
          float shimmer = 0.5 + 0.5 * sin(uTime * 3.0 - normX * 7.0 + seed * 20.0);
          vec3 champagne = vec3(1.0, 0.90, 0.66);
          vec3 roseGold = vec3(0.98, 0.73, 0.69);
          vec3 whiteGold = vec3(1.0, 0.97, 0.90);
          vCol = mix(champagne, roseGold, 0.32 * sin(normX * 3.14 + seed));
          vCol = mix(vCol, whiteGold, isEdge * 0.45 + pow(shimmer, 4.0) * 0.38);

          vA = enter * (1.0 - pow(leave, 1.8)) * (0.82 + 0.24 * shimmer);
          float sz = (isEdge > 0.5 ? 3.25 : 2.35) + pow(shimmer, 3.0) * 1.15;
          gl_PointSize = sz * uPx * (12.2 / max(1.8, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        varying float vA;
        void main() {
          if (vA < 0.004) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float halo = smoothstep(0.5, 0.0, d);
          float core = pow(smoothstep(0.32, 0.0, d), 2.1);
          gl_FragColor = vec4(vCol * (halo * 0.42 + core * 0.78) * vA, 1.0);
        }
      `,
    })
    return [g, m]
  }, [isMobile, uniforms])

  return (
    <group>
      <points geometry={fwGeo} material={fwMat} frustumCulled={false} />
      <points geometry={tapGeo} material={tapMat} frustumCulled={false} />
      <points geometry={yearGeo} material={yearMat} frustumCulled={false} />
    </group>
  )
}
