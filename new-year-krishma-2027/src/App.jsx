import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import cormorant500Url from './fonts/cormorant-500.woff2?url'
import cormorant600Url from './fonts/cormorant-600.woff2?url'
import cormorant500iUrl from './fonts/cormorant-500i.woff2?url'
import jakarta400Url from './fonts/jakarta-400.woff2?url'
import jakarta500Url from './fonts/jakarta-500.woff2?url'
import jakarta600Url from './fonts/jakarta-600.woff2?url'
import { buildRoseGoldFlower } from './utils/roseGoldParticles'
import { createTimeSource, getNepalClockState, pad2 } from './utils/nepalTime'
import NewYearExperience from './components/NewYearExperience'

async function preloadLocalFonts() {
  const specs = [
    ['Cormorant Garamond', cormorant500Url, { weight: '500', style: 'normal' }],
    ['Cormorant Garamond', cormorant600Url, { weight: '600', style: 'normal' }],
    ['Cormorant Garamond', cormorant500iUrl, { weight: '500', style: 'italic' }],
    ['Plus Jakarta Sans', jakarta400Url, { weight: '400', style: 'normal' }],
    ['Plus Jakarta Sans', jakarta500Url, { weight: '500', style: 'normal' }],
    ['Plus Jakarta Sans', jakarta600Url, { weight: '600', style: 'normal' }],
  ]
  await Promise.all(
    specs.map(async ([family, url, desc]) => {
      try {
        const face = new FontFace(family, `url(${url})`, desc)
        await face.load()
        document.fonts.add(face)
      } catch (err) {
        console.warn('Font load warning:', family, err)
      }
    })
  )
}

export default function App() {
  const isMobile = useMemo(() => {
    if (typeof window === 'undefined') return false
    return Math.min(window.innerWidth, window.innerHeight) < 760 || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  }, [])

  const getNow = useMemo(() => createTimeSource(), [])
  const [clock, setClock] = useState(() => getNepalClockState(getNow()))
  const clockRef = useRef(clock)

  const [ready, setReady] = useState(false)
  const [flower, setFlower] = useState(null)

  // Narrative states:
  //  - 'intro'     : Act 1 & 2 ("A little surprise for you, Krishma.")
  //  - 'countdown' : Act 3 (Live countdown to Jan 1, 2027 00:00 NPT, or immediate launch when past midnight)
  //  - 'launching' : Brief transition as golden dial implodes
  //  - 'fireworks' : Act 4 (2027 + 3D Fireworks)
  //  - 'bloom'     : Act 5 (Rose-Gold Particle Flower blooming)
  //  - 'greeting'  : Act 6 ("Happy New Year, Krishma!")
  //  - 'message'   : Act 7 (Personal message + "— Rishav")
  //  - 'finale'    : Act 7 settled + free 3D orbit & tap-for-fireworks
  const [celebrating, setCelebrating] = useState(false)
  const [stage, setStage] = useState('intro')
  const [replayKey, setReplayKey] = useState(0)
  const [cardMinimized, setCardMinimized] = useState(false)
  const [tapBurstId, setTapBurstId] = useState(0)

  const progressFillRef = useRef(null)
  const autoTriggeredRef = useRef(false)
  const startedBeforeMidnightRef = useRef(!clock.reached)
  const replayTimerRef = useRef(null)

  // Load self-hosted fonts & build particle flower buffer
  useEffect(() => {
    let mounted = true
    preloadLocalFonts().then(() => {
      if (!mounted) return
      const built = buildRoseGoldFlower({ isMobile })
      setFlower(built)
      setReady(true)
    })
    return () => {
      mounted = false
    }
  }, [isMobile])

  const startCelebration = useCallback(() => {
    if (replayTimerRef.current) {
      clearTimeout(replayTimerRef.current)
      replayTimerRef.current = null
    }
    autoTriggeredRef.current = true
    setCardMinimized(false)
    setStage('launching')
    setCelebrating(true)
  }, [])

  // Initial Act 1 -> Act 3 progression once scene is ready
  useEffect(() => {
    if (!ready || celebrating) return
    const nowState = getNepalClockState(getNow())
    if (nowState.reached) {
      // Opened at or after Nepal midnight: keep celebration immediately available via button
      // AND auto-begin smoothly after a brief prelude beat so no tap is required
      const t = setTimeout(() => {
        if (!autoTriggeredRef.current) startCelebration()
      }, 3600)
      return () => clearTimeout(t)
    } else {
      const t = setTimeout(() => {
        setStage((s) => (s === 'intro' ? 'countdown' : s))
      }, 2100)
      return () => clearTimeout(t)
    }
  }, [ready, celebrating, getNow, startCelebration])

  // Real-time Nepal clock ticker (updates 4x/sec for crisp midnight strike accuracy)
  useEffect(() => {
    const tick = () => {
      const next = getNepalClockState(getNow())
      clockRef.current = next
      setClock((prev) => {
        if (
          prev.reached !== next.reached ||
          prev.hours !== next.hours ||
          prev.minutes !== next.minutes ||
          prev.seconds !== next.seconds
        ) {
          return next
        }
        return prev
      })
      if (startedBeforeMidnightRef.current && next.reached && !autoTriggeredRef.current && ready) {
        startCelebration()
      }
    }
    const id = setInterval(tick, 200)
    return () => clearInterval(id)
  }, [getNow, ready, startCelebration])

  const handleReplay = useCallback(() => {
    if (replayTimerRef.current) clearTimeout(replayTimerRef.current)
    setCardMinimized(false)
    setCelebrating(false)
    setStage('intro')
    if (progressFillRef.current) {
      progressFillRef.current.style.transform = 'scaleX(0)'
    }
    replayTimerRef.current = setTimeout(() => {
      setReplayKey((k) => k + 1)
      setStage('launching')
      setCelebrating(true)
    }, 2400)
  }, [])

  const handleBackToCountdown = useCallback(() => {
    if (replayTimerRef.current) clearTimeout(replayTimerRef.current)
    autoTriggeredRef.current = false
    startedBeforeMidnightRef.current = true
    setCardMinimized(false)
    setCelebrating(false)
    setStage('countdown')
  }, [])

  const handleProgress = useCallback((pct) => {
    if (progressFillRef.current) {
      progressFillRef.current.style.transform = `scaleX(${pct})`
    }
  }, [])

  const showTopGreeting = stage === 'greeting' || stage === 'message' || stage === 'finale'
  const showMessageCard = stage === 'message' || stage === 'finale'
  const isFinalTen = !clock.reached && clock.totalSeconds <= 10 && clock.totalSeconds > 0

  return (
    <div
      className="ny-root"
      onPointerDown={(e) => {
        if (stage === 'finale' && e.target.tagName === 'CANVAS') {
          setTapBurstId((n) => n + 1)
        }
      }}
    >
      <Canvas
        dpr={[1, isMobile ? 1.75 : 2]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: 40, near: 0.05, far: 260, position: [0, 3.6, 8.6] }}
      >
        {flower && (
          <NewYearExperience
            flower={flower}
            isMobile={isMobile}
            celebrating={celebrating}
            replayKey={replayKey}
            clockRef={clockRef}
            tapBurstId={tapBurstId}
            onStageChange={setStage}
            onProgress={handleProgress}
          />
        )}
      </Canvas>

      <div className="ny-scrim" aria-hidden="true" />

      {/* Velvet Midnight Loader */}
      <div className={`ny-loader ${ready ? 'is-ready' : ''}`} aria-hidden={ready}>
        <div className="ny-loader-orb">
          <span className="ny-loader-ring" />
          <span className="ny-loader-star" />
        </div>
        <p className="ny-loader-text">Preparing your midnight sky…</p>
      </div>

      {ready && (
        <>
          {/* Top Utility Bar */}
          <header className="ny-topbar">
            <div className="ny-badge">
              <span>{clock.reached || celebrating ? 'New Year 2027' : 'Kathmandu, Nepal (UTC+05:45)'}</span>
            </div>

            <div className="ny-top-actions">
              {!clock.reached && celebrating && (
                <button
                  type="button"
                  className="ny-ghost-pill"
                  onClick={handleBackToCountdown}
                >
                  Live countdown
                </button>
              )}
              {celebrating && (
                <button
                  type="button"
                  className="ny-icon-pill"
                  onClick={handleReplay}
                  aria-label="Replay celebration"
                  title="Replay from beginning"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="15"
                    height="15"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3.5 12a8.5 8.5 0 1 0 2.4-5.95L3.5 8.4" />
                    <path d="M3.5 3.9v4.5H8" />
                  </svg>
                  <span>Replay</span>
                </button>
              )}
            </div>
          </header>

          {/* Acts 1–3: Prelude ("A little surprise for you, Krishma.") & Live Nepal Midnight Countdown */}
          {!celebrating && (
            <main className="ny-prelude">
              <div className="ny-prelude-inner">
                <h1 className="ny-surprise-title">A little surprise for you, Krishma.</h1>

                {clock.reached ? (
                  <div className="ny-ready-wrap">
                    <p className="ny-prelude-sub">Midnight has arrived in Nepal. Your 2027 celebration awaits.</p>
                    <button type="button" className="ny-primary-btn" onClick={startCelebration}>
                      <span>Open Your 2027 Surprise</span>
                    </button>
                  </div>
                ) : (
                  <div className={`ny-countdown-panel ${stage === 'countdown' ? 'is-visible' : ''}`}>
                    <p className="ny-countdown-caption">Counting down to January 1, 2027 at midnight Nepal time</p>

                    <div className={`ny-timer-grid ${isFinalTen ? 'is-final-ten' : ''}`} role="timer" aria-live="off">
                      <div className="ny-time-cell">
                        <span className="ny-time-digits">{pad2(clock.hours)}</span>
                        <span className="ny-time-unit">Hours</span>
                      </div>
                      <span className="ny-time-colon" aria-hidden="true">:</span>
                      <div className="ny-time-cell">
                        <span className="ny-time-digits">{pad2(clock.minutes)}</span>
                        <span className="ny-time-unit">Minutes</span>
                      </div>
                      <span className="ny-time-colon" aria-hidden="true">:</span>
                      <div className="ny-time-cell">
                        <span className="ny-time-digits">{pad2(clock.seconds)}</span>
                        <span className="ny-time-unit">Seconds</span>
                      </div>
                    </div>

                    <button type="button" className="ny-preview-link" onClick={startCelebration}>
                      Preview celebration now
                    </button>
                  </div>
                )}
              </div>
            </main>
          )}

          {/* Act 4 Whisper Caption below the 3D "2027" Fireworks Sky */}
          {celebrating && stage === 'fireworks' && (
            <div className="ny-stage-whisper" key="whisper-fw">
              <p className="ny-whisper-line">Welcome to a luminous new year</p>
            </div>
          )}

          {/* Act 5 Whisper Caption during Rose-Gold Particle Flower Bloom */}
          {celebrating && stage === 'bloom' && (
            <div className="ny-stage-whisper" key="whisper-bloom">
              <p className="ny-whisper-line">A rose-gold bloom woven from starlight</p>
            </div>
          )}

          {/* Act 6 & 7: "Happy New Year, Krishma!" Crown Heading */}
          {celebrating && showTopGreeting && (
            <section className="ny-greeting-crown" aria-live="polite">
              <div className="ny-ornament-rule" aria-hidden="true">
                <span className="ny-rule-wing" />
                <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" className="ny-star-mark">
                  <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6Z" />
                </svg>
                <span className="ny-rule-wing" />
              </div>
              <h2 className="ny-newyear-heading">Happy New Year, Krishma!</h2>
            </section>
          )}

          {/* Act 7: Personal Letter Card from Rishav + Replay */}
          {celebrating && showMessageCard && (
            <section className={`ny-letter-dock ${cardMinimized ? 'is-minimized' : ''}`}>
              {!cardMinimized ? (
                <article className="ny-letter-card">
                  <p className="ny-letter-body">
                    May 2027 bring you endless reasons to smile, beautiful memories, and everything you’ve been quietly
                    wishing for. Stay happy, keep shining, and never stop being you.
                  </p>

                  <div className="ny-letter-footer">
                    <span className="ny-signature">— Rishav</span>

                    <div className="ny-card-actions">
                      <button
                        type="button"
                        className="ny-secondary-btn"
                        onClick={() => setCardMinimized(true)}
                      >
                        Explore 3D bloom
                      </button>
                      <button type="button" className="ny-primary-btn is-compact" onClick={handleReplay}>
                        <svg
                          viewBox="0 0 24 24"
                          width="14"
                          height="14"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M3.5 12a8.5 8.5 0 1 0 2.4-5.95L3.5 8.4" />
                          <path d="M3.5 3.9v4.5H8" />
                        </svg>
                        <span>Replay</span>
                      </button>
                    </div>
                  </div>
                </article>
              ) : (
                <div className="ny-minimized-bar">
                  <span className="ny-orbit-tip">Drag to orbit · Tap the sky for fireworks</span>
                  <div className="ny-card-actions">
                    <button
                      type="button"
                      className="ny-secondary-btn"
                      onClick={() => setCardMinimized(false)}
                    >
                      Read message
                    </button>
                    <button type="button" className="ny-primary-btn is-compact" onClick={handleReplay}>
                      <span>Replay</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Subtle Celebration Progress Filament */}
          {celebrating && (
            <div className="ny-progress-track" aria-hidden="true">
              <div ref={progressFillRef} className="ny-progress-fill" />
            </div>
          )}
        </>
      )}
    </div>
  )
}
