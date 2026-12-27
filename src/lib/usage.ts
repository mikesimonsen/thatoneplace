/**
 * Optional, opt-in usage counter. Sends nothing but an event name, and only when:
 *  1. this build was given a counter address (VITE_COUNTER_URL), and
 *  2. the person ticked "Share app usage counts".
 * The request is a tiny image GET with no cookies, no referrer, no place, no date, no ID.
 */
export type UsageEvent = 'checkin' | 'manual_add'

const KEY = 'thatoneplace.shareUsage'
const base = (): string => (import.meta.env.VITE_COUNTER_URL as string | undefined)?.trim() ?? ''

export const counterAvailable = (): boolean => /^https:\/\//.test(base())
export const getUsageOptIn = (): boolean => localStorage.getItem(KEY) === '1'
export const setUsageOptIn = (on: boolean) => localStorage.setItem(KEY, on ? '1' : '0')

/** GoatCounter-style event URL: <base>?p=/event/<name>&t=<name>. Other counters that count image hits work too. */
export function buildPingUrl(baseUrl: string, event: UsageEvent): string {
  const sep = baseUrl.includes('?') ? '&' : '?'
  return `${baseUrl}${sep}p=${encodeURIComponent('/event/' + event)}&t=${encodeURIComponent(event)}&e=1`
}

/** Fire and forget. Never throws, never retries, never blocks the app. */
export function ping(event: UsageEvent): void {
  try {
    if (!counterAvailable() || !getUsageOptIn()) return
    const img = new Image()
    img.referrerPolicy = 'no-referrer'
    img.src = buildPingUrl(base(), event)
  } catch { /* counting must never break the app */ }
}
