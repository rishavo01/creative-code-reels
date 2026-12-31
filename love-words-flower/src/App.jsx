import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import languages from './utils/languageData.json'
import { loadFonts, UI_SERIF } from './utils/fonts'
import { buildAtlas } from './utils/textAtlas'
import { buildFlower } from './utils/petalCoordinates'
import { DURATION } from './animations/growthTimeline'
import Experience from './components/Experience'

const TOTAL_LANGS = languages.length

function getPhaseLabel(t) {
  if (t < 4.8) return 'Gathering Bud'
  if (t < 10.0) return 'Rising Stem'
  if (t < 16.0) return 'Outer Petals'
  if (t < 23.0) return 'Inner Bloom'
  if (t < 27.4) return 'Full Blossom'
  return 'In Full Bloom'
}

function getStageAtTime(t) {
  if (t < 2.4) {
    return { kind: 'intro-hero', key: 'intro-0', langIndex: -1 }
  }
  if (t < 4.4) {
    return { kind: 'intro-count', key: 'intro-1', langIndex: -1 }
  }
  if (t < 5.65) {
    // Let #01 Nepali ("माफ गर्नुहोस्") linger gently before cascading through #02..#101
    return { kind: 'lang', key: 'lang-0', langIndex: 0, heroLang: true }
  }
  if (t < 27.4) {
    const span = 27.4 - 5.65
    const restCount = TOTAL_LANGS - 1
    const idx = 1 + Math.min(restCount - 1, Math.max(0, Math.floor(((t - 5.65) / span) * restCount)))
    return { kind: 'lang', key: `lang-${idx}`, langIndex: idx, heroLang: false }
  }
  return { kind: 'finale', key: 'finale', langIndex: TOTAL_LANGS - 1 }
}

function padIndex(n) {
  return String(n).padStart(2, '0')
}

export default function App() {
  const [data, setData] = useState(null)
  const [playId, setPlayId] = useState(0)
  const [paused, setPaused] = useState(() => new URLSearchParams(window.location.search).has('pause'))
  const [cleanHud, setCleanHud] = useState(() => new URLSearchParams(window.location.search).has('clean'))
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pinnedLang, setPinnedLang] = useState(null)
  const [query, setQuery] = useState('')
  const [orbited, setOrbited] = useState(false)

  const [stage, setStage] = useState(() => ({
    ...getStageAtTime(0),
    phase: getPhaseLabel(0),
    free: false,
  }))

  const tlRef = useRef(null)
  const stageRef = useRef(stage)
  const progressFillRef = useRef(null)
  const progressDotRef = useRef(null)
  const trackRef = useRef(null)
  const scrubbingRef = useRef(false)

  useEffect(() => {
    loadFonts().then((stacks) => {
      const atlas = buildAtlas(languages, stacks)
      const small = Math.min(window.innerWidth, window.innerHeight) < 700
      const t0 = performance.now()
      const flower = buildFlower(atlas.entries, { density: small ? 0.6 : 1 })
      console.info(`[flower] ${flower.count} sentences · ${flower.languages} languages · ${(performance.now() - t0) | 0} ms`)
      setData({ atlas, flower, stacks })
    })
  }, [])

  const handleTimeline = useCallback((tl) => {
    tlRef.current = tl
  }, [])

  const handleTick = useCallback((t, free) => {
    const pct = Math.min(1, Math.max(0, t / DURATION))
    if (progressFillRef.current) {
      progressFillRef.current.style.transform = `scaleX(${pct})`
    }
    if (progressDotRef.current) {
      progressDotRef.current.style.left = `${pct * 100}%`
    }

    const nextStep = getStageAtTime(t)
    const nextPhase = getPhaseLabel(t)
    const prev = stageRef.current
    if (prev.key !== nextStep.key || prev.phase !== nextPhase || prev.free !== free) {
      const merged = { ...nextStep, phase: nextPhase, free }
      stageRef.current = merged
      setStage(merged)
    }
  }, [])

  const handleReplay = useCallback(() => {
    setPinnedLang(null)
    setPaused(false)
    setOrbited(false)
    setPlayId((n) => n + 1)
  }, [])

  const handleTogglePlay = useCallback(() => {
    const tl = tlRef.current
    if (tl && tl.progress() >= 0.999) {
      handleReplay()
      return
    }
    setPaused((p) => !p)
  }, [handleReplay])

  const seekToClientX = useCallback((clientX) => {
    const el = trackRef.current
    const tl = tlRef.current
    if (!el || !tl) return
    const rect = el.getBoundingClientRect()
    const pct = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)))
    tl.time(pct * DURATION, false)
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') setDrawerOpen(false)
        return
      }
      if (e.key === 'r' || e.key === 'R') {
        handleReplay()
      } else if (e.code === 'Space') {
        e.preventDefault()
        handleTogglePlay()
      } else if (e.key === 'l' || e.key === 'L') {
        setDrawerOpen((o) => !o)
      } else if (e.key === 'h' || e.key === 'H') {
        setCleanHud((c) => !c)
      } else if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false)
        else if (pinnedLang !== null) setPinnedLang(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleReplay, handleTogglePlay, drawerOpen, pinnedLang])

  useEffect(() => {
    const onMove = (e) => {
      if (!scrubbingRef.current) return
      seekToClientX(e.clientX)
    }
    const onUp = () => {
      scrubbingRef.current = false
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [seekToClientX])

  const filteredLanguages = useMemo(() => {
    const q = query.trim().toLowerCase()
    return languages
      .map((item, idx) => ({ ...item, idx }))
      .filter((item) => !q || item.lang.toLowerCase().includes(q) || item.text.toLowerCase().includes(q))
  }, [query])

  const activeLangIndex = pinnedLang !== null ? pinnedLang : stage.langIndex
  const activeLang = activeLangIndex >= 0 ? languages[activeLangIndex] : null
  const displayCounter =
    pinnedLang !== null
      ? `${padIndex(pinnedLang + 1)} / ${TOTAL_LANGS}`
      : stage.kind === 'lang'
      ? `${padIndex(stage.langIndex + 1)} / ${TOTAL_LANGS}`
      : stage.kind === 'finale'
      ? `${TOTAL_LANGS} / ${TOTAL_LANGS}`
      : `00 / ${TOTAL_LANGS}`

  return (
    <div
      className="experience-root"
      style={{ '--ui-serif': UI_SERIF }}
      onPointerDown={() => {
        if (stage.free && !orbited) setOrbited(true)
      }}
    >
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: 38, near: 0.05, far: 250, position: [3, 2, 4] }}
      >
        {data && (
          <Experience
            key={playId}
            atlas={data.atlas}
            flower={data.flower}
            playId={playId}
            paused={paused}
            onTimeline={handleTimeline}
            onTick={handleTick}
          />
        )}
      </Canvas>

      {/* Subtle atmospheric top & bottom framing */}
      <div className="ambient-scrim" aria-hidden="true" />

      {/* Velvet initial loader */}
      <div className={`loading-veil ${data ? 'is-loaded' : ''}`} aria-hidden={Boolean(data)}>
        <div className="loader-bloom">
          <span className="loader-ring" />
          <span className="loader-core" />
        </div>
        <div className="loader-label">Weaving 101 Languages…</div>
      </div>

      {data && (
        <>
          {/* Top Editorial Bar */}
          <header className="hud-top">
            <div className="brand-crest">
              <span className={`gem-dot ${stage.free ? 'is-bloomed' : ''}`} aria-hidden="true" />
              <div className="brand-copy">
                <span className="brand-eyebrow">FOR KRISHMA</span>
                <span className="brand-title">101 Languages of Sorry</span>
              </div>
            </div>

            <div className="hud-right">
              <div className="phase-pill" title="Current bloom stage">
                <span className="phase-name">{pinnedLang !== null ? 'Pinned Phrase' : stage.phase}</span>
                <span className="phase-sep" aria-hidden="true">·</span>
                <span className="phase-count">{displayCounter}</span>
              </div>

              {!cleanHud && (
                <div className="control-cluster" role="toolbar" aria-label="Playback and language controls">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={handleTogglePlay}
                    aria-label={paused || stage.free ? 'Play' : 'Pause'}
                    title={stage.free ? 'Replay (R)' : paused ? 'Play (Space)' : 'Pause (Space)'}
                  >
                    {paused || stage.free ? (
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                        <path d="M7.5 5.6v12.8L18.4 12 7.5 5.6z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                        <rect x="6.5" y="5.5" width="3.6" height="13" rx="1" />
                        <rect x="13.9" y="5.5" width="3.6" height="13" rx="1" />
                      </svg>
                    )}
                  </button>

                  <button
                    type="button"
                    className="icon-btn"
                    onClick={handleReplay}
                    aria-label="Replay bloom"
                    title="Replay from bud (R)"
                  >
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
                  </button>

                  <button
                    type="button"
                    className={`pill-btn ${drawerOpen ? 'is-active' : ''}`}
                    onClick={() => setDrawerOpen((o) => !o)}
                    aria-expanded={drawerOpen}
                    title="Browse all 101 languages (L)"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="14"
                      height="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M3.6 9h16.8M3.6 15h16.8" />
                      <path d="M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18" />
                    </svg>
                    <span className="pill-btn-label">Languages</span>
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* Lower-Third Caption Sanctuary */}
          <main className="stage-lower">
            {pinnedLang !== null && activeLang ? (
              <div className="apology-card is-hero" key={`pinned-${pinnedLang}`}>
                <div className="apology-meta">
                  <span className="apology-index">{padIndex(pinnedLang + 1)} / {TOTAL_LANGS}</span>
                  <span className="apology-dot" aria-hidden="true">·</span>
                  <span className="apology-lang">{activeLang.lang}</span>
                  <button
                    type="button"
                    className="unpin-chip"
                    onClick={() => setPinnedLang(null)}
                    title="Return to live bloom captions"
                  >
                    Resume ×
                  </button>
                </div>
                <div
                  className="apology-phrase"
                  dir={activeLang.rtl ? 'rtl' : 'ltr'}
                  style={{ fontFamily: data.stacks[activeLang.font] }}
                >
                  {activeLang.text}
                </div>
              </div>
            ) : stage.kind === 'intro-hero' ? (
              <div className="editorial-hero" key="intro-hero">
                <div className="ornament-eyebrow">
                  <span className="ornament-line" />
                  <span className="ornament-star">✦</span>
                  <span className="eyebrow-copy">A TYPOGRAPHIC BLOOM FOR YOU</span>
                  <span className="ornament-star">✦</span>
                  <span className="ornament-line" />
                </div>
                <h1 className="hero-heading">Sorry Krishma</h1>
                <p className="hero-subline">Every petal woven from words of forgiveness</p>
              </div>
            ) : stage.kind === 'intro-count' ? (
              <div className="editorial-hero" key="intro-count">
                <div className="ornament-eyebrow">
                  <span className="ornament-line" />
                  <span className="ornament-star">✦</span>
                  <span className="eyebrow-copy">EVERY TONGUE · EVERY SCRIPT</span>
                  <span className="ornament-star">✦</span>
                  <span className="ornament-line" />
                </div>
                <h2 className="hero-heading">{`In ${TOTAL_LANGS} languages`}</h2>
                <p className="hero-subline">23,000 whispered apologies rising into bloom</p>
              </div>
            ) : stage.kind === 'finale' ? (
              <div className="editorial-hero is-finale" key="finale">
                <div className="ornament-eyebrow">
                  <span className="ornament-line" />
                  <span className="ornament-star">✦</span>
                  <span className="eyebrow-copy">{`${TOTAL_LANGS} / ${TOTAL_LANGS} · IN FULL BLOOM`}</span>
                  <span className="ornament-star">✦</span>
                  <span className="ornament-line" />
                </div>
                <h2 className="hero-heading">Sorry Krishma</h2>
                <p className="hero-subline hero-subline-finale">
                  <span
                    className="finale-native"
                    style={{ fontFamily: data.stacks[languages[0].font] }}
                  >
                    {languages[0].text}
                  </span>
                  <span className="finale-divider" aria-hidden="true">·</span>
                  <span>{`Across all ${TOTAL_LANGS} languages`}</span>
                </p>
              </div>
            ) : (
              activeLang && (
                <div className={`apology-card ${stage.heroLang ? 'is-hero' : ''}`}>
                  <div className="apology-meta">
                    <span className="apology-index">
                      {padIndex(stage.langIndex + 1)} / {TOTAL_LANGS}
                    </span>
                    <span className="apology-dot" aria-hidden="true">·</span>
                    <span className="apology-lang">{activeLang.lang}</span>
                  </div>
                  <div
                    key={stage.key}
                    className={`apology-phrase ${stage.heroLang ? 'is-slow' : 'is-cascade'}`}
                    dir={activeLang.rtl ? 'rtl' : 'ltr'}
                    style={{ fontFamily: data.stacks[activeLang.font] }}
                  >
                    {activeLang.text}
                  </div>
                </div>
              )
            )}

            {/* Luminous Timeline Progress / Interactive Scrubber */}
            <div
              ref={trackRef}
              className={`timeline-scrubber ${cleanHud ? 'is-passive' : ''}`}
              role="slider"
              tabIndex={cleanHud ? -1 : 0}
              aria-label="Bloom timeline"
              aria-valuemin={0}
              aria-valuemax={DURATION}
              onPointerDown={(e) => {
                if (cleanHud) return
                e.stopPropagation()
                scrubbingRef.current = true
                seekToClientX(e.clientX)
              }}
            >
              <div className="timeline-rail">
                <div ref={progressFillRef} className="timeline-fill" />
                <span ref={progressDotRef} className="timeline-pearl" />
              </div>
            </div>
          </main>

          {/* Bottom Bar: Orbit Hint & Artisanal Signature */}
          <footer className="hud-bottom">
            <div className={`orbit-hint ${stage.free && !orbited && !cleanHud ? 'is-visible' : ''}`}>
              <span>Drag to orbit</span>
              <span className="hint-sep">·</span>
              <span>Scroll to zoom</span>
              <span className="hint-sep hint-desktop">·</span>
              <span className="hint-desktop">Press R to replay</span>
            </div>

            <div className="credit-signature">
              <span className="signature-spark" aria-hidden="true">✦</span>
              <span className="signature-prefix">Made by</span>
              <span className="signature-author">Rishav</span>
            </div>
          </footer>

          {/* 101 Languages Explorer Drawer */}
          <div
            className={`drawer-backdrop ${drawerOpen ? 'is-open' : ''}`}
            onClick={() => setDrawerOpen(false)}
            aria-hidden={!drawerOpen}
          />
          <aside
            className={`lang-drawer ${drawerOpen ? 'is-open' : ''}`}
            aria-label="101 Languages Explorer"
            aria-hidden={!drawerOpen}
          >
            <div className="drawer-header">
              <div>
                <div className="drawer-eyebrow">EXPLORE EVERY PETAL</div>
                <h3 className="drawer-title">{`${TOTAL_LANGS} Languages of Sorry`}</h3>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close languages drawer"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <div className="drawer-search-wrap">
              <svg
                className="search-icon"
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.8-3.8" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                className="drawer-search"
                placeholder="Search Nepali, Hindi, Japanese, French…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {pinnedLang !== null && (
                <button
                  type="button"
                  className="drawer-reset-btn"
                  onClick={() => setPinnedLang(null)}
                >
                  Unpin
                </button>
              )}
            </div>

            <div className="drawer-list" role="listbox" aria-label="Languages">
              {filteredLanguages.map((item) => {
                const isSelected = pinnedLang === item.idx || (pinnedLang === null && activeLangIndex === item.idx)
                return (
                  <button
                    key={item.lang}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`lang-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      setPinnedLang(item.idx)
                      if (window.innerWidth < 760) setDrawerOpen(false)
                    }}
                  >
                    <div className="lang-item-top">
                      <span className="lang-item-num">{padIndex(item.idx + 1)}</span>
                      <span className="lang-item-name">{item.lang}</span>
                    </div>
                    <div
                      className="lang-item-native"
                      dir={item.rtl ? 'rtl' : 'ltr'}
                      style={{ fontFamily: data.stacks[item.font] }}
                    >
                      {item.text}
                    </div>
                  </button>
                )
              })}
              {filteredLanguages.length === 0 && (
                <div className="drawer-empty">No matching language found.</div>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  )
}
