import gsap from 'gsap'

/**
 * Master GSAP timeline (~25.5 s) for the post-midnight New Year 2027 Celebration:
 *
 *  0.0 – 1.0s   Golden timepiece implodes & launches upward into the midnight sky
 *  0.8 – 8.0s   Spectacular 3D fireworks volley + luminous 3D "2027" particle constellation
 *  7.6 – 19.2s  "2027" spirals down to seed a blooming 68-petal rose-gold particle flower
 *  19.2 – 23.4s Grand pullback revealing full flower + mirror reflection + "Happy New Year, Krishma!"
 *  23.4 – 25.5s Personal message card from Rishav unfolds + free touch/mouse orbit unlocked
 */
export const CELEBRATION_DURATION = 25.5

export function resetPreludeState(u, cam) {
  u.uCelTime.value = -1
  u.uDial.value = 1
  u.uSkyFlash.value = 0
  u.uYearIn.value = 0
  u.uYearOut.value = 0
  u.uFlowerVis.value = 0
  u.uGrow.value = 0.06
  u.uAssemble.value = 0
  u.uBudScale.value = 0.16
  u.uBloom.value = 0
  u.uLeaf.value = 0
  u.uLeafOpen.value = 0
  u.uSway.value = 0
  u.uPulse.value = 0

  Object.assign(cam, {
    radius: 8.6,
    az: 0,
    el: 6.5,
    ty: 3.35,
    tz: -1.6,
    follow: 0,
    headLift: 0.45,
    idleDrift: 1,
  })
}

export function createCelebrationTimeline(u, cam, { onStage, onComplete } = {}) {
  resetPreludeState(u, cam)
  u.uCelTime.value = 0

  const tl = gsap.timeline({ defaults: { lazy: false }, onComplete })

  // Drive deterministic firework clock across entire 28s span
  tl.to(u.uCelTime, { value: 28.0, duration: 28.0, ease: 'none' }, 0)

  // 1) Golden timepiece collapses & launches upward (0.0 - 1.05s)
  tl.to(u.uDial, { value: 0, duration: 1.05, ease: 'power2.in' }, 0)
    .to(cam, { idleDrift: 0, radius: 9.6, az: 4, el: 9.5, ty: 4.55, tz: -1.8, duration: 1.5, ease: 'power2.inOut' }, 0)

  // 2) Act 4: 2027 & Spectacular 3D Fireworks (0.65 - 8.0s)
  tl.call(() => onStage?.('fireworks'), [], 0.65)
    .to(u.uSkyFlash, { value: 0.9, duration: 0.25, ease: 'power2.out' }, 0.65)
    .to(u.uSkyFlash, { value: 0.25, duration: 1.4, ease: 'sine.out' }, 0.9)
    .to(u.uYearIn, { value: 1, duration: 2.1, ease: 'power2.out' }, 0.78)
    .to(cam, { radius: 10.4, az: -9, el: 8.0, ty: 4.7, tz: -1.8, duration: 6.2, ease: 'sine.inOut' }, 1.5)
    .to(u.uSkyFlash, { value: 0.75, duration: 0.3, ease: 'power2.out' }, 4.25)
    .to(u.uSkyFlash, { value: 0.0, duration: 2.4, ease: 'sine.out' }, 4.55)

  // 3) Act 5: "2027" spirals down -> Rose-Gold Particle Flower blooms (7.5 - 19.2s)
  tl.call(() => onStage?.('bloom'), [], 7.6)
    .to(u.uYearOut, { value: 1, duration: 2.5, ease: 'power2.inOut' }, 7.5)
    .set(u.uFlowerVis, { value: 1 }, 7.7)
    // Swoop camera down to meet the nascent rose-gold bud
    .to(cam, { radius: 5.4, az: 28, el: 13, ty: 1.4, tz: 0, follow: 1, duration: 2.6, ease: 'power2.inOut' }, 7.5)
    // Stem rises, particles assemble, leaves & 68 rose-gold petals unfold
    .to(u.uAssemble, { value: 1, duration: 10.4, ease: 'power1.inOut' }, 7.9)
    .to(u.uBudScale, { value: 1, duration: 5.8, ease: 'power2.inOut' }, 8.0)
    .to(u.uGrow, { value: 1, duration: 7.4, ease: 'sine.inOut' }, 8.2)
    .to(u.uLeaf, { value: 1, duration: 5.2, ease: 'sine.inOut' }, 9.8)
    .to(u.uLeafOpen, { value: 1, duration: 4.8, ease: 'power2.out' }, 11.4)
    .to(u.uBloom, { value: 1, duration: 8.2, ease: 'power2.inOut' }, 11.2)
    .to(u.uSway, { value: 1, duration: 3.5, ease: 'sine.inOut' }, 16.0)
    .to(u.uPulse, { value: 1, duration: 4.0, ease: 'sine.inOut' }, 16.8)
    // Swooping 3D camera arc: crane up into elevated Fibonacci spiral peek, then circle outer petals
    .to(cam, { radius: 7.6, az: 118, el: 37, headLift: 0.55, duration: 4.6, ease: 'sine.inOut' }, 10.1)
    .to(cam, { radius: 8.8, az: 214, el: 21, follow: 0.65, ty: 5.4, duration: 4.3, ease: 'sine.inOut' }, 14.7)

  // 4) Act 6: Reveal "Happy New Year, Krishma!" + full flower & reflection + celebratory distant sky bursts (19.0 - 23.3s)
  tl.call(() => onStage?.('greeting'), [], 19.1)
    .to(cam, { radius: 17.5, az: 292, el: 14.5, follow: 0, ty: 2.95, tz: 0, duration: 4.0, ease: 'power2.inOut' }, 19.0)
    .to(u.uSkyFlash, { value: 0.32, duration: 0.4, ease: 'sine.out' }, 19.6)
    .to(u.uSkyFlash, { value: 0.0, duration: 2.6, ease: 'sine.out' }, 20.0)

  // 5) Act 7: Personal message from Rishav unfolds + gentle settle into free orbit (23.3 - 25.5s)
  tl.call(() => onStage?.('message'), [], 23.3)
    .to(cam, { radius: 17.2, az: 324, el: 13.5, ty: 2.55, duration: 2.2, ease: 'sine.out' }, 23.0)

  return tl
}
