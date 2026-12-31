# New Year 2027 — For Krishma (`new-year-krishma-2027`)

A standalone, mobile-first cinematic 3D New Year 2027 web experience personalized for Krishma, built with React 18, Three.js (`@react-three/fiber`, `@react-three/postprocessing`), GSAP, and Vite. Ready for zero-backend deployment on Vercel.

## Narrative Sequence

1. **Midnight Celestial Sky**: Deep midnight sapphire dome, crescent moon halo, 4-point twinkling stars, and floating champagne-gold stardust over a reflective midnight lake.
2. **Opening Surprise**: Reveals *"A little surprise for you, Krishma."* alongside a 3D golden celestial timepiece synchronized to Nepal Standard Time (`UTC+05:45`).
3. **Live Nepal Midnight Countdown**: Counts down live to **January 1, 2027, 00:00:00 NPT** (`Asia/Kathmandu`) and automatically launches the celebration at midnight. When opened after midnight, the celebration is immediately available.
4. **2027 & 3D Fireworks**: Rising golden mortar comets burst into multi-shell 3D chrysanthemum, willow, and peony fireworks as 4,400 particles crystallize mid-air into a shimmering 3D **2027**.
5. **Rose-Gold Particle Flower**: The **2027** sky particles spiral down into a 30,000-particle, 68-petal Fibonacci rose-gold and champagne flower blooming over the reflective floor.
6. **Greeting**: Reveals *"Happy New Year, Krishma!"* above the glowing bloom.
7. **Personal Note & Interactive Finale**: Unfolds Rishav's personal message signed *"— Rishav"*, with a **Replay** button, free touch/mouse 3D orbit, and tap-the-sky celebratory fireworks.

## Local Development & Build

```bash
npm install
npm run dev      # local Vite dev server
npm run build    # production build to dist/
npm run preview  # preview production bundle
```

### Testing Helpers
- `?celebrate=1` — preview the post-midnight experience immediately
- `?left=8` — test the live final 8-second Nepal midnight countdown strike

## Deploy to Vercel

Deploy the `new-year-krishma-2027` directory directly to Vercel (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`). `vercel.json` is pre-configured.
