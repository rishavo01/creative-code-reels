// Midnight on January 1, 2027 in Nepal Standard Time (Asia/Kathmandu, UTC+05:45)
// 2027-01-01T00:00:00+05:45 === 2026-12-31T18:15:00.000Z
export const NEPAL_MIDNIGHT_2027_MS = Date.parse('2027-01-01T00:00:00+05:45')
const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60 * 1000

/**
 * Optional URL helpers for testing before/after midnight:
 *   ?celebrate=1 or ?after=1   -> acts as if midnight has already arrived
 *   ?left=10                   -> starts a live 10-second countdown to midnight
 */
export function createTimeSource() {
  const q = new URLSearchParams(window.location.search)
  if (q.has('celebrate') || q.has('after')) {
    return () => NEPAL_MIDNIGHT_2027_MS + 1000
  }
  if (q.has('left')) {
    const secs = Math.max(1, Number(q.get('left')) || 10)
    const mountedAt = Date.now()
    const targetOverride = mountedAt + secs * 1000
    return () => NEPAL_MIDNIGHT_2027_MS - (targetOverride - Date.now())
  }
  return () => Date.now()
}

export function getNepalClockState(virtualNowMs) {
  const diffMs = NEPAL_MIDNIGHT_2027_MS - virtualNowMs
  const reached = diffMs <= 0
  const clamped = Math.max(0, diffMs)
  const totalSeconds = Math.ceil(clamped / 1000)

  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600) + days * 24
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  // Exact Nepal wall-clock time (UTC+05:45) for the 3D golden timepiece hands
  const nptDate = new Date(virtualNowMs + NEPAL_OFFSET_MS)
  const nptHours = nptDate.getUTCHours()
  const nptMinutes = nptDate.getUTCMinutes()
  const nptSeconds = nptDate.getUTCSeconds() + nptDate.getUTCMilliseconds() / 1000

  return {
    diffMs,
    reached,
    totalSeconds,
    hours,
    minutes,
    seconds,
    nptHours,
    nptMinutes,
    nptSeconds,
  }
}

export function pad2(n) {
  return String(Math.max(0, n | 0)).padStart(2, '0')
}
