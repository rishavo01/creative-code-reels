import gsap from 'gsap'

/**
 * Master timeline (~30 s) driving the flower, petal shimmer, and multi-angle swooping cinematography:
 *
 *  0.0–4.5   Intimate low-angle macro orbit around the glowing nascent bud as sentences spiral in
 *  4.5–10.5  Rising crane & spiral sweep up the S-curved stem as leaves unfurl
 *  10.5–17.5 Elevated crown arc looking down into the opening 72-petal Fibonacci rose spiral
 *  17.5–23.5 Sweeping close-up orbit gliding past the lush outer petals as the golden heart ignites
 *  23.5–30.0 Grand cinematic pullback revealing the breathing bloom & full mirror reflection
 */
export const DURATION = 30

export function createGrowthTimeline(u, cam, { onComplete } = {}) {
  const set = {
    uGrow: 0.06,
    uAssemble: 0,
    uBudScale: 0.16,
    uBloom: 0,
    uLeaf: 0,
    uLeafOpen: 0,
    uSway: 0,
    uDust: 0,
    uPulse: 0,
  }
  for (const [k, v] of Object.entries(set)) {
    if (u[k]) u[k].value = v
  }
  Object.assign(cam, { radius: 3.9, az: 18, el: 9, follow: 1, ty: 1.5, headLift: 0.45 })

  const tl = gsap.timeline({ defaults: { lazy: false }, onComplete })
  tl.to(u.uDust, { value: 1, duration: 3.5, ease: 'sine.out' }, 0)
    .to(u.uAssemble, { value: 1, duration: 21.5, ease: 'power1.inOut' }, 0.3)
    .to(u.uBudScale, { value: 1, duration: 9.8, ease: 'power2.inOut' }, 0.4)
    .to(u.uGrow, { value: 1, duration: 13.2, ease: 'sine.inOut' }, 0.9)
    .to(u.uLeaf, { value: 1, duration: 8.2, ease: 'sine.inOut' }, 4.2)
    .to(u.uLeafOpen, { value: 1, duration: 7.5, ease: 'power2.out' }, 8.0)
    .to(u.uBloom, { value: 1, duration: 13.2, ease: 'power2.inOut' }, 9.6)
    .to(u.uSway, { value: 1, duration: 4.5, ease: 'sine.inOut' }, 19.5)
    .to(u.uPulse, { value: 1, duration: 6.5, ease: 'sine.inOut' }, 21.0)
    // Dynamic 360° swooping cinematography with overhead spiral peek + grand mirror reveal
    .to(cam, { radius: 6.8, az: 86, el: 17, headLift: 0.55, duration: 9.5, ease: 'sine.inOut' }, 0)
    .to(cam, { radius: 8.5, az: 168, el: 39, headLift: 0.6, duration: 6.8, ease: 'power1.inOut' }, 9.5)
    .to(cam, { radius: 9.8, az: 254, el: 22, follow: 0.65, ty: 5.9, headLift: 0.55, duration: 6.7, ease: 'sine.inOut' }, 16.3)
    .to(cam, { radius: 23.2, az: 332, el: 7.5, follow: 0, ty: 2.05, headLift: 0.45, duration: 4.2, ease: 'power2.inOut' }, 23.0)
    .to(cam, { radius: 21.6, az: 376, el: 5.8, ty: 1.35, duration: 2.8, ease: 'sine.out' }, 27.2)
  return tl
}
