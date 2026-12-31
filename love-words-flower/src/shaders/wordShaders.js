// Every sentence is one instanced quad. The vertex shader flies it along a swirling
// helix vortex, lands it on its petal/leaf/stem guide, unfolds it about its hinge with
// organic petal breathing, bends it onto the surface, carries the head up the growing stem
// and illuminates it with a radial bloom shimmer wave.

const vertex = /* glsl */ `
  attribute vec3 iPos0, iPos1, iTan0, iTan1, iNrm0, iNrm1, iHinge;
  attribute vec4 iUV, iShape, iFrom, iColor, iMeta;

  uniform float uTime, uGrow, uAssemble, uBudScale, uBloom, uLeaf, uLeafOpen, uSway, uPulse;
  uniform vec3 uB0, uB1, uB2, uB3, uHeadBase;

  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vColor;
  varying float vVis, vFly, vShimmer;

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
    float comp = iMeta.x;
    float seed = iColor.w;
    vUv = uv;
    vRect = iUV;
    vec2 p = position.xy;
    float len = iShape.x, h = iShape.y;

    // ---- where in its life is this sentence?
    float local, uo;
    if (comp < 0.5) {                    // stem: sentences arrive just behind the growing tip
      local = clamp((uGrow * 1.08 - iFrom.w) / 0.08, 0.0, 1.0);
      uo = 1.0;
    } else if (comp < 1.5) {             // leaves
      local = clamp((uLeaf - iFrom.w * 0.70) / 0.30, 0.0, 1.0);
      uo = smoothstep(0.0, 1.0, clamp((uLeafOpen - iMeta.y * 0.58) / 0.42, 0.0, 1.0));
    } else {                             // centre, petals, sepals
      local = clamp((uAssemble - iFrom.w * 0.91) / 0.09, 0.0, 1.0);
      uo = comp < 2.5 ? 1.0 : smoothstep(0.0, 1.0, clamp((uBloom - iMeta.y) / 0.28, 0.0, 1.0));
    }

    // ---- organic individual petal & leaf breathing ripple once unfolded
    float breath = 0.0;
    if (comp > 2.5) {
      breath = uSway * uo * 0.045 * sin(uTime * 1.15 - iMeta.y * 5.2 + seed * 2.4);
    } else if (comp > 0.5 && comp < 1.5) {
      breath = uSway * uo * 0.038 * sin(uTime * 0.95 + seed * 4.0);
    }
    float uoLive = clamp(uo + breath, 0.0, 1.06);

    // ---- unfold: rotate about the petal/leaf hinge, preserving distance
    vec3 d0 = iPos0 - iHinge, d1 = iPos1 - iHinge;
    vec3 target = iHinge + normalize(mix(d0, d1, uoLive) + 1e-6) * mix(length(d0), length(d1), clamp(uoLive, 0.0, 1.0));
    vec3 T = normalize(mix(iTan0, iTan1, clamp(uoLive, 0.0, 1.0)));
    vec3 N = normalize(mix(iNrm0, iNrm1, clamp(uoLive, 0.0, 1.0)));
    N = normalize(N - dot(N, T) * T);

    // ---- the head rides the tip of the growing stem; the bud itself grows
    float scale = 1.0;
    if (comp > 1.5) {
      target = bez(uGrow) + uBudScale * (target - uHeadBase);
      scale = uBudScale;
    }

    // ---- multi-harmonic wind sway about the base of the stem
    float sw = iMeta.z * uSway;
    float azSway = sw * (0.032 * sin(uTime * 0.55) + 0.012 * sin(uTime * 1.23 + 0.7));
    float axSway = sw * (0.024 * sin(uTime * 0.42 + 1.3) + 0.009 * cos(uTime * 1.05));
    mat3 R = rotZX(azSway, axSway);
    target = R * target; T = R * T; N = R * N;
    vec3 B = cross(N, T);

    len *= scale; h *= scale;
    vec3 surf = T * (p.x * len) + B * (p.y * h)
              + N * (iShape.z * scale * 4.0 * p.x * p.x + iShape.w * scale * 4.0 * p.y * p.y);

    // ---- swirling helix flight from the surrounding dark into place
    float e = 1.0 - pow(1.0 - local, 3.2);
    vec3 O = target + iFrom.xyz * 1.25;
    // spiral twist around Y as the word flies inward
    float vortexAngle = (1.0 - e) * (1.8 + seed * 1.6) * (fract(seed * 7.0) > 0.5 ? 1.0 : -1.0);
    O.xz = target.xz + rot2(vortexAngle) * (O.xz - target.xz);
    if (O.y < 0.2) O.y = 0.2 + fract(seed * 13.0) * 1.2;

    vec3 swirl = vec3(sin(seed * 81.0 + uTime * 0.6), 0.55 + cos(seed * 37.0) * 0.55, cos(seed * 53.0 + uTime * 0.6)) * 1.05;
    vec3 C = mix(O, target, 0.45) + swirl + cross(normalize(target - O + 1e-5), vec3(0.0, 1.0, 0.0)) * 1.35;
    vec3 pos = (1.0 - e) * (1.0 - e) * O + 2.0 * (1.0 - e) * e * C + e * e * target;

    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float settle = smoothstep(0.50, 1.0, local);
    // gentle flutter while airborne
    float flutter = (1.0 - settle) * 0.25 * sin(uTime * 5.0 + seed * 30.0);
    vec3 billRight = camRight * cos(flutter) + camUp * sin(flutter);
    vec3 billUp    = -camRight * sin(flutter) + camUp * cos(flutter);
    vec3 bill = (billRight * p.x * len + billUp * p.y * h) * mix(0.32, 1.0, e);
    vec3 wp = pos + mix(bill, surf, settle);

    vVis = smoothstep(0.015, 0.42, local);
    vFly = 1.0 - settle;

    // ---- radial golden-rose shimmer wave rippling across the bloom
    float radialLayer = comp > 1.5 ? (1.0 - iMeta.y) : 0.0;
    float wave = 0.5 + 0.5 * sin(uTime * 1.4 - radialLayer * 6.5 + seed * 1.5);
    vShimmer = uPulse * pow(wave, 3.0) * (comp > 1.5 ? 1.0 : 0.25);

    // ---- light: soft pink key, champagne rim, bloom shimmer
    vec3 V = normalize(cameraPosition - wp);
    vec3 L = normalize(vec3(0.45, 0.85, 0.55));
    float diff = abs(dot(N, L));
    float rim = pow(1.0 - abs(dot(N, V)), 2.8);
    vec3 base = iColor.rgb;
    vColor = base * (0.28 + 0.82 * diff) * vec3(1.0, 0.95, 0.97)
           + vec3(1.0, 0.86, 0.64) * rim * (0.13 + 0.12 * vShimmer) * (0.3 + dot(base, vec3(0.33)))
           + vec3(1.0, 0.82, 0.88) * vShimmer * 0.11;
    if (wp.y < 0.0) vVis = 0.0;

    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`

const fragHead = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uAtlasSize;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec3 vColor;
  varying float vVis, vFly, vShimmer;
  vec2 atlasUv() {
    float x = gl_FrontFacing ? vUv.x : 1.0 - vUv.x;   // readable from behind as well
    return vec2(mix(vRect.x, vRect.z, x), mix(vRect.y, vRect.w, vUv.y));
  }
`

export const solidVertex = vertex
export const solidFragment = fragHead + /* glsl */ `
  void main() {
    if (vVis < 0.002) discard;
    vec2 uv = atlasUv();
    float a = texture2D(uMap, uv).a;
    // keep thin strokes from vanishing in small mip levels
    vec2 dx = dFdx(uv * uAtlasSize), dy = dFdy(uv * uAtlasSize);
    float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
    a *= 1.0 + lod * 0.28;
    float th = mix(1.0, 0.42, vVis);
    float cov = smoothstep(th - 0.14, th + 0.14, a);
    if (cov < 0.01) discard;
    vec3 col = vColor * (1.0 + 0.55 * vFly) + vec3(1.0, 0.88, 0.72) * (0.14 * vFly + 0.08 * vShimmer);
    gl_FragColor = vec4(col, cov);
  }
`

export const glowVertex = vertex
export const glowFragment = fragHead + /* glsl */ `
  void main() {
    float glowAmt = max(vFly * 0.42, vShimmer * 0.16);
    if (glowAmt < 0.01 || vVis < 0.01) discard;
    float halo = texture2D(uMap, atlasUv(), 2.5).a;
    gl_FragColor = vec4(vColor * halo * glowAmt * vVis, 1.0);
  }
`
