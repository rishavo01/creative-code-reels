import { useMemo } from 'react'
import * as THREE from 'three'

/**
 * Renders the 68-petal Rose-Gold & Champagne Particle Flower in a single GPU draw call.
 */
export default function RoseGoldFlower({ flower, uniforms }) {
  const [geometry, material] = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const { attributes } = flower
    g.setAttribute('position', new THREE.BufferAttribute(attributes.position, 3))
    g.setAttribute('aPos0', new THREE.BufferAttribute(attributes.aPos0, 3))
    g.setAttribute('aNrm0', new THREE.BufferAttribute(attributes.aNrm0, 3))
    g.setAttribute('aNrm1', new THREE.BufferAttribute(attributes.aNrm1, 3))
    g.setAttribute('aHinge', new THREE.BufferAttribute(attributes.aHinge, 3))
    g.setAttribute('aFrom', new THREE.BufferAttribute(attributes.aFrom, 4))
    g.setAttribute('aColor', new THREE.BufferAttribute(attributes.aColor, 4))
    g.setAttribute('aMeta', new THREE.BufferAttribute(attributes.aMeta, 4))

    const m = new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aPos0, aNrm0, aNrm1, aHinge;
        attribute vec4 aFrom, aColor, aMeta;

        uniform float uTime, uFlowerVis, uGrow, uAssemble, uBudScale, uBloom, uLeaf, uLeafOpen, uSway, uPulse, uPx;
        uniform vec3 uB0, uB1, uB2, uB3, uHeadBase;

        varying vec3 vColor;
        varying float vAlpha;

        vec3 bez(float t) {
          float s = 1.0 - t;
          return s*s*s*uB0 + 3.0*s*s*t*uB1 + 3.0*s*t*t*uB2 + t*t*t*uB3;
        }
        mat3 rotZX(float az, float ax) {
          float cz = cos(az), sz = sin(az), cx = cos(ax), sx = sin(ax);
          return mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
        }
        mat2 rot2(float a) {
          float c = cos(a), s = sin(a);
          return mat2(c, -s, s, c);
        }

        void main() {
          if (uFlowerVis < 0.002) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            return;
          }

          float comp = aMeta.x;
          float openDelay = aMeta.y;
          float swayWeight = aMeta.z;
          float sizeMul = aMeta.w;
          float seed = aColor.w;

          float local, uo;
          if (comp < 0.5) {
            local = clamp((uGrow * 1.08 - aFrom.w) / 0.09, 0.0, 1.0);
            uo = 1.0;
          } else if (comp < 1.5) {
            local = clamp((uLeaf - aFrom.w * 0.70) / 0.30, 0.0, 1.0);
            uo = smoothstep(0.0, 1.0, clamp((uLeafOpen - openDelay * 0.58) / 0.42, 0.0, 1.0));
          } else {
            local = clamp((uAssemble - aFrom.w * 0.90) / 0.10, 0.0, 1.0);
            uo = comp < 2.5 ? 1.0 : smoothstep(0.0, 1.0, clamp((uBloom - openDelay) / 0.28, 0.0, 1.0));
          }

          if (local <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            return;
          }

          // Organic petal breathing once unfolded
          float breath = 0.0;
          if (comp > 2.5) {
            breath = uSway * uo * 0.046 * sin(uTime * 1.1 - openDelay * 5.2 + seed * 2.2);
          } else if (comp > 0.5 && comp < 1.5) {
            breath = uSway * uo * 0.036 * sin(uTime * 0.9 + seed * 3.8);
          }
          float uoLive = clamp(uo + breath, 0.0, 1.06);

          vec3 d0 = aPos0 - aHinge;
          vec3 d1 = position - aHinge;
          vec3 target = aHinge + normalize(mix(d0, d1, uoLive) + 1e-6) * mix(length(d0), length(d1), clamp(uoLive, 0.0, 1.0));
          vec3 N = normalize(mix(aNrm0, aNrm1, clamp(uoLive, 0.0, 1.0)));

          if (comp > 1.5) {
            target = bez(uGrow) + uBudScale * (target - uHeadBase);
          }

          // Gentle midnight breeze sway
          float sw = swayWeight * uSway;
          float azSway = sw * (0.030 * sin(uTime * 0.52) + 0.011 * sin(uTime * 1.18 + 0.7));
          float axSway = sw * (0.022 * sin(uTime * 0.40 + 1.3) + 0.008 * cos(uTime * 1.02));
          mat3 R = rotZX(azSway, axSway);
          target = R * target;
          N = R * N;

          // Swirling helix arrival from above
          float e = 1.0 - pow(1.0 - local, 3.1);
          vec3 O = target + aFrom.xyz;
          float twist = (1.0 - e) * (2.2 + seed * 1.8) * (fract(seed * 9.0) > 0.5 ? 1.0 : -1.0);
          O.xz = target.xz + rot2(twist) * (O.xz - target.xz);
          vec3 midCtrl = mix(O, target, 0.46) + vec3(sin(seed * 67.0), 0.7, cos(seed * 53.0)) * 0.85;
          vec3 wp = (1.0 - e) * (1.0 - e) * O + 2.0 * (1.0 - e) * e * midCtrl + e * e * target;

          if (wp.y < 0.01) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            return;
          }

          float fly = 1.0 - smoothstep(0.52, 1.0, local);
          float radialLayer = comp > 1.5 ? (1.0 - openDelay) : 0.0;
          float wave = 0.5 + 0.5 * sin(uTime * 1.45 - radialLayer * 6.2 + seed * 2.0);
          float shimmer = uPulse * pow(wave, 3.0) * (comp > 1.5 ? 1.0 : 0.3);

          vec3 V = normalize(cameraPosition - wp);
          vec3 L = normalize(vec3(0.42, 0.86, 0.52));
          float diff = abs(dot(N, L));
          float rim = pow(1.0 - abs(dot(N, V)), 2.5);

          vec3 base = aColor.rgb;
          vColor = base * (0.46 + 0.84 * diff)
                 + vec3(1.0, 0.88, 0.66) * rim * (0.26 + 0.20 * shimmer)
                 + vec3(1.0, 0.84, 0.72) * (fly * 0.42 + shimmer * 0.16);

          vAlpha = uFlowerVis * smoothstep(0.01, 0.38, local) * (0.78 + 0.22 * fly + 0.18 * shimmer);

          vec4 mv = viewMatrix * vec4(wp, 1.0);
          float ptSize = sizeMul * (2.45 + fly * 1.35 + shimmer * 0.75) * uPx * (11.2 / max(1.6, -mv.z));
          gl_PointSize = clamp(ptSize, 1.2, 20.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.004) discard;
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.0, d);
          float core = pow(smoothstep(0.32, 0.0, d), 2.0);
          vec3 c = vColor * (soft * 0.48 + core * 0.72);
          gl_FragColor = vec4(c * vAlpha, 1.0);
        }
      `,
    })

    return [g, m]
  }, [flower, uniforms])

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />
}
